import { describe, expect, it, vi } from "vitest";
import type { UsdaFoodProfile } from "@/lib/domain/types";
import {
  foodComIdToUuid,
  normalizeFoodComRecipe,
  parseCsvStream,
  parseIsoDurationMinutes,
  parseRVector,
  streamFoodComRecipes,
} from "@/lib/recipes/foodcom-importer";
import { buildUsdaLookupMap } from "@/lib/recipes/importer-shared";

describe("foodComIdToUuid", () => {
  it("produces deterministic UUIDs in the 30000000 namespace", () => {
    expect(foodComIdToUuid("39")).toBe(
      "30000000-0000-4000-8000-000000000039",
    );
    expect(foodComIdToUuid("123456")).toBe(
      "30000000-0000-4000-8000-000000123456",
    );
  });
});

describe("parseRVector", () => {
  it("parses c(...) vectors, NA placeholders, escaped quotes, and single strings", () => {
    expect(parseRVector('c("blueberries", NA, "sugar, raw")')).toEqual([
      "blueberries",
      "",
      "sugar, raw",
    ]);
    expect(parseRVector('"https://img.sndimg.com/test.jpg"')).toEqual([
      "https://img.sndimg.com/test.jpg",
    ]);
    expect(parseRVector("character(0)")).toEqual([]);
    expect(parseRVector("NA")).toEqual([]);
  });
});

describe("parseIsoDurationMinutes", () => {
  it("converts ISO-8601 durations within 1..1440 minutes", () => {
    expect(parseIsoDurationMinutes("PT45M")).toBe(45);
    expect(parseIsoDurationMinutes("PT1H30M")).toBe(90);
    expect(parseIsoDurationMinutes("PT2H")).toBe(120);
    expect(parseIsoDurationMinutes("PT25H")).toBeNull();
    expect(parseIsoDurationMinutes("NA")).toBeNull();
  });
});

describe("normalizeFoodComRecipe", () => {
  const usdaFoods: UsdaFoodProfile[] = [
    {
      fdcId: 171077,
      description: "Boneless chicken",
      nutrientsPer100g: {
        calories: 165,
        proteinG: 31,
        carbsG: 0,
        fatG: 3.6,
        sugarG: 0,
      },
    },
  ];
  const usdaMap = buildUsdaLookupMap(usdaFoods);

  const validRow = {
    RecipeId: "39",
    Name: "Classic Biryani &amp; Rice",
    AuthorName: "Chef Elly",
    PrepTime: "PT45M",
    TotalTime: "PT1H15M",
    DatePublished: "2008-08-29T13:12:00Z",
    Description: "Make and share this Classic Biryani & Rice recipe from Food.com.",
    Images:
      'c("https://img.sndimg.com/food/image/upload/v1/img/recipes/39/picM9Mhnw.jpg")',
    RecipeCategory: "Chicken Breast",
    Keywords: 'c("Indian", "< 60 Mins", "Weeknight", "Dairy Free")',
    RecipeIngredientQuantities: 'c("1", NA, "2")',
    RecipeIngredientParts: 'c("boneless chicken", "salt", "basmati rice")',
    AggregatedRating: "4.5",
    ReviewCount: "12",
    Calories: "540.4",
    ProteinContent: "38.2",
    CarbohydrateContent: "52.1",
    FatContent: "16.4",
    SugarContent: "3.2",
    RecipeServings: "6",
    RecipeInstructions:
      'c("1. Marinate chicken &amp; spices.", "2. Cook with basmati rice.")',
  };

  it("normalizes high-quality Food.com rows with entities decoded, canonical cuisines, and USDA FDC linking", () => {
    const recipe = normalizeFoodComRecipe(validRow, { usdaFoodByQuery: usdaMap });
    expect(recipe).not.toBeNull();
    if (!recipe) return;

    expect(recipe.id).toBe("30000000-0000-4000-8000-000000000039");
    expect(recipe.title).toBe("Classic Biryani & Rice");
    expect(recipe.authorName).toBe("Chef Elly");
    expect(recipe.source).toBe("curated");
    expect(recipe.isPublic).toBe(true);
    expect(recipe.prepMinutes).toBe(45);
    expect(recipe.cuisines).toEqual(["Indian"]);
    expect(recipe.cuisines).not.toContain("< 60 Mins");
    expect(recipe.ingredients[0]?.usdaFdcId).toBe(171077);
    expect(recipe.nutritionPerServing).toEqual({
      calories: 540,
      proteinG: 38.2,
      carbsG: 52.1,
      fatG: 16.4,
      sugarG: 3.2,
      source: "estimated",
    });
    expect(recipe.summary).not.toContain("Make and share this");
    expect(recipe.instructions[0]?.text).toBe("Marinate chicken & spices.");
  });

  it("skips rows without images or below rating/servings thresholds", () => {
    expect(
      normalizeFoodComRecipe({ ...validRow, Images: "character(0)" }),
    ).toBeNull();
    expect(
      normalizeFoodComRecipe({ ...validRow, AggregatedRating: "2.0" }),
    ).toBeNull();
    expect(
      normalizeFoodComRecipe({ ...validRow, RecipeServings: "48" }),
    ).toBeNull();
  });

  it("supports cuisineFilter='Indian' to isolate Indian recipes and attach Indian cuisine tag", () => {
    const indianDish = normalizeFoodComRecipe(
      {
        ...validRow,
        Keywords: 'c("Weeknight", "Quick")',
        RecipeCategory: "Curries",
        Name: "Restaurant Style Butter Chicken",
      },
      { cuisineFilter: "Indian" },
    );
    expect(indianDish).not.toBeNull();
    expect(indianDish?.cuisines).toContain("Indian");

    const italianDish = normalizeFoodComRecipe(
      {
        ...validRow,
        Keywords: 'c("Italian", "Pasta")',
        RecipeCategory: "Spaghetti",
        Name: "Classic Spaghetti Carbonara",
      },
      { cuisineFilter: "Indian" },
    );
    expect(italianDish).toBeNull();
  });
});

describe("parseCsvStream and streamFoodComRecipes", () => {
  it("parses escaped quotes and multiline fields split across tiny byte chunks", async () => {
    const csv = [
      "RecipeId,Name,Notes",
      '1,"Alpha ""Gold"" Cake","Line 1\nLine 2"',
      '2,"Beta Tart","Simple"',
    ].join("\n");

    const encoded = new TextEncoder().encode(csv);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Split into 3-byte chunks to force chunk boundaries inside quotes & escapes
        for (let i = 0; i < encoded.length; i += 3) {
          controller.enqueue(encoded.slice(i, i + 3));
        }
        controller.close();
      },
    });

    const parsed: string[][] = [];
    await parseCsvStream(stream, (fields) => {
      parsed.push(fields);
    });

    expect(parsed).toEqual([
      ["RecipeId", "Name", "Notes"],
      ["1", 'Alpha "Gold" Cake', "Line 1\nLine 2"],
      ["2", "Beta Tart", "Simple"],
    ]);
  });

  it("streams CSV batches, respects limit, and aborts early", async () => {
    const header =
      "RecipeId,Name,AuthorName,PrepTime,TotalTime,DatePublished,Description,Images,RecipeCategory,Keywords,RecipeIngredientQuantities,RecipeIngredientParts,AggregatedRating,ReviewCount,Calories,FatContent,SugarContent,CarbohydrateContent,ProteinContent,RecipeServings,RecipeInstructions";
    const mkRow = (id: number, title: string) =>
      `${id},"${title}",Cook,PT15M,PT30M,2020-01-01T00:00:00Z,"Tasty dish","""https://img.sndimg.com/${id}.jpg""",Dinner,"c(""Italian"")","c(""1"",""2"")","c(""pasta"",""tomato"")",4.8,5,400,10,4,50,15,2,"c(""Cook pasta."")"`;

    const csv = [
      header,
      mkRow(10, "Pasta One"),
      mkRow(11, "Pasta Two"),
      mkRow(12, "Pasta Three"),
    ].join("\n");

    const mockFetch = vi.fn(async () => {
      const bytes = new TextEncoder().encode(csv);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
      return new Response(body, { status: 200 });
    }) as unknown as typeof fetch;

    const batches: number[] = [];
    const summary = await streamFoodComRecipes({
      limit: 2,
      batchSize: 1,
      fetchFn: mockFetch,
      onBatch: async (batch) => {
        batches.push(batch.length);
      },
    });

    expect(batches).toEqual([1, 1]);
    expect(summary.accepted).toBe(2);
  });
});
