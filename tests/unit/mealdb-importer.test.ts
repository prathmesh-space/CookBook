import { describe, expect, it, vi } from "vitest";
import { createInMemoryUsdaFoodCache } from "@/lib/nutrition/cache";
import type { UsdaFoodProfile } from "@/lib/domain/types";
import {
  enrichRecipesNutritionWithUsda,
  fetchAllMealDbRecipes,
  mealDbIdToUuid,
  normalizeMealDbRecipe,
  parseMealDbInstructions,
  parseMealDbMeasure,
  simplifyIngredientForUsda,
  type MealDbRawMeal,
} from "@/lib/recipes/mealdb-importer";

describe("mealDbIdToUuid", () => {
  it("produces deterministic UUIDs matching the 20000000 namespace", () => {
    expect(mealDbIdToUuid("52772")).toBe(
      "20000000-0000-4000-8000-000000052772"
    );
    expect(mealDbIdToUuid("1")).toBe("20000000-0000-4000-8000-000000000001");
  });
});

describe("parseMealDbMeasure", () => {
  it("parses unicode fractions, mixed fractions, attached units, ranges, and tbs aliases", () => {
    expect(parseMealDbMeasure("200g")).toEqual({ amount: 200, unit: "g" });

    const mixed = parseMealDbMeasure("1 1/2 cup");
    expect(mixed.amount).toBeCloseTo(1.5, 2);
    expect(mixed.unit.toLowerCase()).toContain("cup");

    const unicodeHalf = parseMealDbMeasure("½ tsp");
    expect(unicodeHalf.amount).toBeCloseTo(0.5, 2);
    expect(unicodeHalf.unit).toBe("tsp");

    const tbs = parseMealDbMeasure("2 tbs");
    expect(tbs.amount).toBe(2);
    expect(tbs.unit).toBe("tbsp");

    const range = parseMealDbMeasure("1-2 tbsp");
    expect(range.amount).toBeGreaterThanOrEqual(1);
    expect(range.amount).toBeLessThanOrEqual(2);
    expect(range.unit).toBe("tbsp");

    const qualitative = parseMealDbMeasure("to taste");
    expect(qualitative.amount).toBeGreaterThan(0);
    expect(qualitative.unit.length).toBeGreaterThan(0);
  });
});

describe("parseMealDbInstructions", () => {
  it("splits multi-paragraph instructions into numbered steps", () => {
    const steps = parseMealDbInstructions(
      "STEP 1\r\nPreheat oven to 180C.\r\n\r\n2. Bake for 25 minutes."
    );
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps[0].stepNumber).toBe(1);
    expect(steps[0].text.toLowerCase()).toContain("preheat oven");
    expect(steps[steps.length - 1].stepNumber).toBe(steps.length);
    expect(steps[steps.length - 1].text.toLowerCase()).toContain("bake for 25");
  });

  it("returns empty array for empty input", () => {
    expect(parseMealDbInstructions("")).toEqual([]);
    expect(parseMealDbInstructions(null)).toEqual([]);
  });
});

describe("simplifyIngredientForUsda", () => {
  it("strips prep instructions and parenthetical qualifiers", () => {
    const simplified = simplifyIngredientForUsda(
      "Fresh Red Chilli (deseeded), finely chopped"
    );
    expect(simplified.length).toBeGreaterThan(0);
    expect(simplified.toLowerCase()).not.toContain("finely chopped");
    expect(simplified.toLowerCase()).not.toContain("deseeded");
  });
});

describe("normalizeMealDbRecipe", () => {
  const sampleMeal: MealDbRawMeal = {
    idMeal: "52772",
    strMeal: "Teriyaki Chicken Casserole",
    strCategory: "Chicken",
    strArea: "Japanese",
    strInstructions:
      "Preheat oven to 350F.\r\n\r\nCombine chicken and soy sauce in pan.\r\n\r\nBake until tender.",
    strMealThumb:
      "https://www.themealdb.com/images/media/meals/wvpsxx1468256321.jpg",
    strTags: "Meat,Casserole",
    strIngredient1: "Chicken Breast",
    strMeasure1: "500g",
    strIngredient2: "Soy Sauce",
    strMeasure2: "3 tbsp",
    strIngredient3: "Peanut Butter",
    strMeasure3: "1 tbsp",
    strIngredient4: "Coconut Milk",
    strMeasure4: "200ml",
  };

  it("normalizes valid MealDB payload into a public curated Recipe", () => {
    const recipe = normalizeMealDbRecipe(sampleMeal, {
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    expect(recipe).not.toBeNull();
    if (!recipe) return;

    expect(recipe.id).toBe("20000000-0000-4000-8000-000000052772");
    expect(recipe.title).toBe("Teriyaki Chicken Casserole");
    expect(recipe.source).toBe("curated");
    expect(recipe.ownerId).toBeNull();
    expect(recipe.isPublic).toBe(true);
    expect(recipe.cuisines).toContain("Japanese");
    expect(recipe.ingredients).toHaveLength(4);
    expect(recipe.instructions.length).toBeGreaterThanOrEqual(2);
    expect(recipe.imageUrl).toBe(sampleMeal.strMealThumb);
    // Peanut butter & coconut milk must not trigger false dairy classification
    expect(recipe.intolerances).not.toContain("dairy");
  });

  it("returns null when required title or ingredients are missing", () => {
    expect(normalizeMealDbRecipe({ idMeal: "999", strMeal: "" })).toBeNull();
    expect(
      normalizeMealDbRecipe({
        idMeal: "999",
        strMeal: "Empty Dish",
        strInstructions: "Wait.",
      })
    ).toBeNull();
  });
});

describe("fetchAllMealDbRecipes", () => {
  it("fetches a-z endpoints and deduplicates meals by idMeal", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const letter = url.split("f=")[1];
      const meals =
        letter === "a"
          ? [
              { idMeal: "100", strMeal: "Apple Tart" },
              { idMeal: "101", strMeal: "Avocado Salad" },
            ]
          : letter === "b"
            ? [{ idMeal: "100", strMeal: "Apple Tart" }]
            : [];
      return new Response(JSON.stringify({ meals }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const results = await fetchAllMealDbRecipes(mockFetch);
    expect(mockFetch).toHaveBeenCalledTimes(26);
    expect(results.map((m) => m.idMeal)).toEqual(["100", "101"]);
  });
});

describe("enrichRecipesNutritionWithUsda", () => {
  it("deduplicates ingredient lookups, uses seededFoods cache, and populates nutrition", async () => {
    const cache = createInMemoryUsdaFoodCache();
    const seededFood: UsdaFoodProfile = {
      fdcId: 171077,
      description: "Chicken breast",
      nutrientsPer100g: {
        calories: 165,
        proteinG: 31,
        carbsG: 0,
        fatG: 3.6,
        sugarG: 0,
      },
    };
    const riceFood: UsdaFoodProfile = {
      fdcId: 169756,
      description: "White rice",
      nutrientsPer100g: {
        calories: 130,
        proteinG: 2.7,
        carbsG: 28,
        fatG: 0.3,
        sugarG: 0.1,
      },
    };

    const r1 = normalizeMealDbRecipe({
      idMeal: "1001",
      strMeal: "Chicken Rice 1",
      strInstructions: "Cook chicken with rice.",
      strIngredient1: "Chicken Breast",
      strMeasure1: "200g",
      strIngredient2: "White Rice",
      strMeasure2: "100g",
    })!;
    const r2 = normalizeMealDbRecipe({
      idMeal: "1002",
      strMeal: "Chicken Rice 2",
      strInstructions: "Cook more chicken with rice.",
      strIngredient1: "Chicken Breast",
      strMeasure1: "400g",
      strIngredient2: "White Rice",
      strMeasure2: "200g",
    })!;

    const searchUsdaFoods = vi.fn(async (query: string) => {
      if (query.toLowerCase().includes("rice")) {
        return [riceFood];
      }
      return [];
    });

    const stats = await enrichRecipesNutritionWithUsda({
      recipes: [r1, r2],
      providers: { searchUsdaFoods },
      cache,
      seededFoods: [seededFood],
    });

    // Only "white rice" needed a provider lookup; "chicken breast" came from seededFoods,
    // and r2 shared both ingredients with r1.
    expect(searchUsdaFoods).toHaveBeenCalledTimes(1);
    expect(stats.usdaQueriesMade).toBe(1);
    expect(stats.usdaCacheHits).toBeGreaterThanOrEqual(1);
    expect(stats.recipesEnriched).toBe(2);
    expect(stats.rateLimited).toBe(false);
    expect(r1.nutritionPerServing).not.toBeNull();
    expect(r2.nutritionPerServing).not.toBeNull();
    expect(r1.nutritionPerServing!.calories).toBeGreaterThan(0);
    expect(r2.nutritionPerServing!.proteinG).toBeGreaterThan(
      r1.nutritionPerServing!.proteinG
    );
  });

  it("handles rate-limit errors gracefully without throwing", async () => {
    const cache = createInMemoryUsdaFoodCache();
    const r1 = normalizeMealDbRecipe({
      idMeal: "1003",
      strMeal: "Mystery Stew",
      strInstructions: "Simmer stew.",
      strIngredient1: "Venison",
      strMeasure1: "300g",
    })!;

    const searchUsdaFoods = vi.fn(async () => {
      throw new Error("USDA FDC request failed with 429 Too Many Requests");
    });

    const stats = await enrichRecipesNutritionWithUsda({
      recipes: [r1],
      providers: { searchUsdaFoods },
      cache,
      seededFoods: [],
    });

    expect(stats.rateLimited).toBe(true);
  });
});
