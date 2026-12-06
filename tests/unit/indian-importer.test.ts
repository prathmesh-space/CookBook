import { describe, expect, it, vi } from "vitest";
import type { UsdaFoodProfile } from "@/lib/domain/types";
import { createInMemoryUsdaFoodCache } from "@/lib/nutrition/cache";
import {
  buildIndianDishPhotoEntries,
  buildIndianNutritionLookupMap,
  fetchAndNormalizeIndianRecipes,
  indianRecipeIdToUuid,
  matchIndianDishPhoto,
  normalizeIndianDatasetRow,
  parseIndianIngredientLine,
  parseIndianInstructionsText,
  resolveIndianCuisines,
  splitCommaOutsideParens,
} from "@/lib/recipes/indian-importer";
import {
  buildUsdaLookupMap,
  inferIntolerances,
} from "@/lib/recipes/importer-shared";

describe("indianRecipeIdToUuid", () => {
  it("produces deterministic UUIDs in the 40000000 namespace", () => {
    expect(indianRecipeIdToUuid("1")).toBe(
      "40000000-0000-4000-8000-000000000001",
    );
    expect(indianRecipeIdToUuid("6871")).toBe(
      "40000000-0000-4000-8000-000000006871",
    );
  });
});

describe("resolveIndianCuisines", () => {
  it("maps regional cuisines to include both Indian and the normalized region while stripping BOM", () => {
    expect(resolveIndianCuisines("Indian", "Masala Karela")).toEqual([
      "Indian",
    ]);
    expect(
      resolveIndianCuisines("South Indian Recipes", "Ragi Semiya Upma"),
    ).toEqual(["Indian", "South Indian"]);
    expect(
      resolveIndianCuisines("\uFEFFGujarati Recipes\uFEFF", "Methi Thepla"),
    ).toEqual(["Indian", "Gujarati"]);
    expect(resolveIndianCuisines("Continental", "Baked Mac and Cheese")).toBeNull();
    expect(
      resolveIndianCuisines("Continental", "Tandoori Paneer Bites"),
    ).toEqual(["Indian"]);
  });
});

describe("splitCommaOutsideParens and parseIndianIngredientLine", () => {
  it("splits comma lists outside parentheses and handles Archana mixed-fraction hyphens", () => {
    const items = splitCommaOutsideParens(
      "1-1/2 cups Gram flour (besan, chana), 2-1 / 2 cups Rice - cooked, Salt - to taste, Sunflower Oil - as required",
    );
    expect(items).toHaveLength(4);

    expect(parseIndianIngredientLine(items[0])).toEqual({
      name: "Gram flour (besan, chana)",
      amount: 1.5,
      unit: "cup",
    });
    expect(parseIndianIngredientLine(items[1])).toEqual({
      name: "Rice - cooked",
      amount: 2.5,
      unit: "cup",
    });
    expect(parseIndianIngredientLine(items[2])).toMatchObject({
      amount: 1,
      unit: "pinch",
    });
    expect(parseIndianIngredientLine(items[3])).toMatchObject({
      amount: 1,
      unit: "tbsp",
    });

    // Naturally gluten-free Indian besan & coconut milk must not trigger gluten/dairy intolerances
    const intolerances = inferIntolerances([
      { name: "Gram flour (besan)", amount: 1, unit: "cup" },
      { name: "Coconut milk", amount: 1, unit: "cup" },
    ]);
    expect(intolerances).not.toContain("gluten");
    expect(intolerances).not.toContain("dairy");
  });
});

describe("parseIndianInstructionsText", () => {
  it("splits run-on sentences without spaces after periods into clean numbered steps", () => {
    const steps = parseIndianInstructionsText(
      "Heat oil in a kadhai.Add mustard seeds and let crackle.Stir in chopped onions.",
    );
    expect(steps).toEqual([
      { stepNumber: 1, text: "Heat oil in a kadhai." },
      { stepNumber: 2, text: "Add mustard seeds and let crackle." },
      { stepNumber: 3, text: "Stir in chopped onions." },
    ]);
  });
});

describe("Indian dish photo matching", () => {
  it("prefers longer multi-word dish matches and supports regional spelling aliases", () => {
    const entries = buildIndianDishPhotoEntries([
      ["paneer", "https://huggingface.co/paneer.jpg"],
      ["palak_paneer", "https://huggingface.co/palak_paneer.jpg"],
      ["dal_tadka", "https://huggingface.co/dal_tadka.jpg"],
    ]);

    expect(matchIndianDishPhoto("Creamy Palak Paneer Recipe", entries)).toBe(
      "https://huggingface.co/palak_paneer.jpg",
    );
    expect(matchIndianDishPhoto("Dhaba Daal Tadka", entries)).toBe(
      "https://huggingface.co/dal_tadka.jpg",
    );
    expect(matchIndianDishPhoto("Mystery Green Salad", entries)).toBeNull();
  });
});

describe("normalizeIndianDatasetRow and fetchAndNormalizeIndianRecipes", () => {
  it("computes nutrition using both USDA profiles (with FDC ID) and NIN profiles (without fake FDC ID)", () => {
    const usdaFood: UsdaFoodProfile = {
      fdcId: 170457,
      description: "Onions raw",
      nutrientsPer100g: {
        calories: 40,
        proteinG: 1.1,
        carbsG: 9.3,
        fatG: 0.1,
        sugarG: 4.2,
      },
    };
    const usdaMap = buildUsdaLookupMap([usdaFood]);
    const indianMap = buildIndianNutritionLookupMap([
      { name: "Bengal gram flour", hindi: "Besan", cal: 387, pro: 22, fat: 5.2, carb: 58 },
    ]);
    const photoEntries = buildIndianDishPhotoEntries([
      ["besan_chilla", "https://huggingface.co/besan_chilla.jpg"],
    ]);

    const recipe = normalizeIndianDatasetRow(
      {
        Srno: "42",
        TranslatedRecipeName: "Crispy Besan Chilla Recipe",
        TranslatedIngredients:
          "1 cup Gram flour (besan), 1/2 cup Onions raw - finely chopped, Salt - to taste",
        PrepTimeInMins: "10",
        TotalTimeInMins: "25",
        Servings: "2",
        Cuisine: "North Indian Recipes",
        Course: "North Indian Breakfast",
        Diet: "High Protein Vegetarian",
        TranslatedInstructions:
          "Whisk besan with water and onions.Cook on hot tawa until crisp.",
      },
      {
        usdaFoodByQuery: usdaMap,
        indianNutritionByQuery: indianMap,
        photoEntries,
      },
    );

    expect(recipe).not.toBeNull();
    if (!recipe) return;

    expect(recipe.id).toBe("40000000-0000-4000-8000-000000000042");
    expect(recipe.cuisines).toEqual(["Indian", "North Indian"]);
    expect(recipe.mealSlots).toEqual(["breakfast"]);
    expect(recipe.dietTags).toContain("vegetarian");
    expect(recipe.dietTags).toContain("high-protein");
    expect(recipe.imageUrl).toBe("https://huggingface.co/besan_chilla.jpg");
    // NIN item must not receive negative synthetic usdaFdcId
    expect(recipe.ingredients[0]?.usdaFdcId).toBeUndefined();
    // USDA item should carry positive fdcId
    expect(recipe.ingredients[1]?.usdaFdcId).toBe(170457);
    expect(recipe.nutritionPerServing).not.toBeNull();
    expect(recipe.nutritionPerServing!.calories).toBeGreaterThan(200);
    expect(recipe.nutritionPerServing!.source).toBe("estimated");
  });

  it("streams CSV, loads NIN nutrition JSON, queries top missing USDA ingredients, and skips non-Indian dishes", async () => {
    const csv = [
      "Srno,RecipeName,TranslatedRecipeName,Ingredients,TranslatedIngredients,PrepTimeInMins,CookTimeInMins,TotalTimeInMins,Servings,Cuisine,Course,Diet,Instructions,TranslatedInstructions,URL",
      '1,Masala Karela,Masala Karela,"6 Karela, 2 tsp Turmeric powder","6 Karela, 2 teaspoons Turmeric powder",15,30,45,4,Indian,Side Dish,Vegetarian,"Cook karela.","Cook karela cleanly.",https://example.com/1',
      '2,French Fries,French Fries,"2 Potatoes, 1 tsp Salt","2 Potatoes, 1 teaspoon Salt",10,15,25,2,French,Snack,Vegetarian,"Fry.","Fry.",https://example.com/2',
    ].join("\n");

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("foods-simple.json")) {
        return new Response(
          JSON.stringify([{ name: "Karela", hindi: "Bitter gourd", cal: 25, pro: 1.6, fat: 0.2, carb: 4.2 }]),
          { status: 200 },
        );
      }
      const bytes = new TextEncoder().encode(csv);
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes);
          c.close();
        },
      });
      return new Response(stream, { status: 200 });
    }) as unknown as typeof fetch;

    const cache = createInMemoryUsdaFoodCache();
    const searchUsdaFoods = vi.fn(async (query: string) => [
      {
        fdcId: 172231,
        description: query,
        nutrientsPer100g: {
          calories: 312,
          proteinG: 9.7,
          carbsG: 67,
          fatG: 3.3,
          sugarG: 3.2,
        },
      },
    ]);

    const result = await fetchAndNormalizeIndianRecipes({
      fetchFn: mockFetch,
      usdaProvider: { searchUsdaFoods },
      usdaCache: cache,
      maxLiveUsdaQueries: 10,
    });

    expect(result.scanned).toBe(2);
    expect(result.recipes).toHaveLength(1);
    expect(result.skipped).toBe(1);
    expect(result.recipes[0]?.title).toBe("Masala Karela");
    expect(searchUsdaFoods).toHaveBeenCalledWith("turmeric", 1);
    expect(result.enrichedNutrition).toBe(1);
  });
});
