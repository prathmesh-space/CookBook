import { describe, expect, it } from "vitest";
import type { GroceryItem, PlannedMeal, Recipe } from "@/lib/domain/types";
import {
  addMealPlanToGroceryListSchema,
  addRecipeToGroceryListSchema,
  aggregateMealPlanIngredients,
  aggregateRecipeIngredients,
  formatGroceryDateRange,
  manualGroceryItemSchema,
  mergeGroceryItemDrafts,
  normalizeGroceryUnit,
  normalizeIngredientName,
  toggleGroceryItemSchema,
} from "@/lib/grocery/aggregator";

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "recipe-1",
    ownerId: "user-1",
    source: "custom",
    isPublic: false,
    title: "Overnight Oats",
    summary: "Quick breakfast",
    cuisines: ["American"],
    mealSlots: ["breakfast"],
    dietTags: ["vegetarian"],
    intolerances: [],
    servings: 2,
    prepMinutes: 10,
    imageUrl: null,
    ingredients: [
      { name: "rolled oats", amount: 1, unit: "cup" },
      { name: "chia seeds", amount: 2, unit: "tbsp" },
    ],
    instructions: [{ stepNumber: 1, text: "Mix and chill." }],
    nutritionPerServing: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeMeal(overrides: Partial<PlannedMeal> = {}): PlannedMeal {
  return {
    id: "meal-1",
    userId: "user-1",
    planDate: "2026-12-01",
    mealSlot: "breakfast",
    recipeId: "recipe-1",
    servingsMultiplier: 2,
    recipe: makeRecipe(),
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeGroceryItem(overrides: Partial<GroceryItem> = {}): GroceryItem {
  return {
    id: "item-1",
    userId: "user-1",
    name: "rolled oats",
    amount: 1,
    unit: "cup",
    checked: false,
    sourceRecipeId: null,
    sourceDateRange: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Pure Grocery Aggregator", () => {
  it("normalizes ingredient names and canonicalizes common unit synonyms", () => {
    expect(normalizeIngredientName("  Rolled   Oats  ")).toBe("rolled oats");
    expect(normalizeGroceryUnit("Cups.")).toBe("cup");
    expect(normalizeGroceryUnit("Tablespoons")).toBe("tbsp");
    expect(normalizeGroceryUnit("teaspoon")).toBe("tsp");
    expect(normalizeGroceryUnit("grams")).toBe("g");
    expect(normalizeGroceryUnit("Cloves")).toBe("clove");
    expect(normalizeGroceryUnit("   ")).toBe("");
  });

  it("scales a single recipe's ingredients by targetServings / baseServings and merges duplicate lines", () => {
    const recipe = makeRecipe({
      id: "recipe-oats",
      servings: 2,
      ingredients: [
        { name: "Rolled Oats", amount: 1, unit: "cups" },
        { name: "rolled   oats", amount: 0.5, unit: "cup" },
        { name: "olive oil", amount: 0.1, unit: "tablespoons" },
      ],
    });

    // Target 3 servings on a 2-serving recipe => 1.5x
    const scaled = aggregateRecipeIngredients(recipe, 3);
    expect(scaled).toEqual([
      {
        name: "Rolled Oats",
        amount: 2.25,
        unit: "cup",
        sourceRecipeId: "recipe-oats",
        sourceDateRange: null,
      },
      {
        name: "olive oil",
        amount: 0.15,
        unit: "tbsp",
        sourceRecipeId: "recipe-oats",
        sourceDateRange: null,
      },
    ]);
  });

  it("aggregates scheduled meals scaled by servingsMultiplier / recipe.servings, merges compatible units, and separates incompatible units", () => {
    const oatsMeal = makeMeal({
      id: "m1",
      recipeId: "r-oats",
      servingsMultiplier: 1, // 1 serving of a 2-serving recipe => 0.5x
      recipe: makeRecipe({
        id: "r-oats",
        servings: 2,
        ingredients: [
          { name: "rolled oats", amount: 1, unit: "cup" },
          { name: "baby spinach", amount: 2, unit: "cups" },
          { name: "garlic", amount: 2, unit: "cloves" },
        ],
      }),
    });

    const dinnerMeal = makeMeal({
      id: "m2",
      mealSlot: "dinner",
      recipeId: "r-salmon",
      servingsMultiplier: 4, // 4 servings of a 2-serving recipe => 2x
      recipe: makeRecipe({
        id: "r-salmon",
        servings: 2,
        ingredients: [
          { name: "Baby Spinach", amount: 100, unit: "grams" }, // incompatible unit with cups
          { name: "garlic", amount: 1, unit: "clove" },
          { name: "salmon fillet", amount: 2, unit: "pieces" },
        ],
      }),
    });

    const dateRange = formatGroceryDateRange("2026-12-01", "2026-12-07");
    expect(dateRange).toBe("2026-12-01..2026-12-07");

    const aggregated = aggregateMealPlanIngredients(
      [oatsMeal, dinnerMeal],
      dateRange,
    );

    expect(aggregated).toEqual([
      {
        name: "rolled oats",
        amount: 0.5,
        unit: "cup",
        sourceRecipeId: "r-oats",
        sourceDateRange: "2026-12-01..2026-12-07",
      },
      {
        name: "baby spinach",
        amount: 1,
        unit: "cup",
        sourceRecipeId: "r-oats",
        sourceDateRange: "2026-12-01..2026-12-07",
      },
      {
        name: "garlic",
        amount: 3, // (2 * 0.5) + (1 * 2) = 1 + 2 = 3
        unit: "clove",
        sourceRecipeId: null, // contributed by multiple recipes
        sourceDateRange: "2026-12-01..2026-12-07",
      },
      {
        name: "Baby Spinach",
        amount: 200,
        unit: "g",
        sourceRecipeId: "r-salmon",
        sourceDateRange: "2026-12-01..2026-12-07",
      },
      {
        name: "salmon fillet",
        amount: 4,
        unit: "piece",
        sourceRecipeId: "r-salmon",
        sourceDateRange: "2026-12-01..2026-12-07",
      },
    ]);
  });

  it("merges incoming drafts into matching unchecked items while leaving checked items untouched", () => {
    const existing: GroceryItem[] = [
      makeGroceryItem({
        id: "unchecked-oats",
        name: "rolled oats",
        amount: 1.5,
        unit: "cup",
        checked: false,
        sourceRecipeId: "r-oats",
      }),
      makeGroceryItem({
        id: "unchecked-milk",
        name: "almond milk",
        amount: 1,
        unit: "cup",
        checked: false,
        sourceRecipeId: "r-other",
      }),
      makeGroceryItem({
        id: "checked-garlic",
        name: "garlic",
        amount: 2,
        unit: "clove",
        checked: true,
      }),
      makeGroceryItem({
        id: "unchecked-towels",
        name: "Paper towels",
        amount: null,
        unit: "",
        checked: false,
      }),
    ];

    const plan = mergeGroceryItemDrafts(existing, [
      {
        name: "Rolled Oats",
        amount: 0.75,
        unit: "cups",
        sourceRecipeId: "r-oats",
        sourceDateRange: null,
      },
      {
        name: "almond milk",
        amount: 0.5,
        unit: "cup",
        sourceRecipeId: "r-oats",
        sourceDateRange: null,
      },
      {
        name: "garlic",
        amount: 3,
        unit: "clove",
        sourceRecipeId: "r-salmon",
        sourceDateRange: "2026-12-01",
      },
      {
        name: "paper towels",
        amount: null,
        unit: "",
        sourceRecipeId: null,
        sourceDateRange: null,
      },
    ]);

    expect(plan.updates).toEqual([
      {
        id: "unchecked-oats",
        amount: 2.25,
        sourceRecipeId: "r-oats",
        sourceDateRange: null,
      },
      {
        id: "unchecked-milk",
        amount: 1.5,
        sourceRecipeId: null, // cleared because two different recipes contributed
        sourceDateRange: null,
      },
    ]);
    // Checked garlic should not be merged into; new unchecked garlic is inserted.
    // Duplicate null-amount unchecked paper towels should not insert a duplicate row.
    expect(plan.inserts).toEqual([
      {
        name: "garlic",
        amount: 3,
        unit: "clove",
        sourceRecipeId: "r-salmon",
        sourceDateRange: "2026-12-01",
      },
    ]);

    // Deleted upstream recipe (recipeId: null) should not fall back to recipe.id
    const deletedMealDrafts = aggregateMealPlanIngredients(
      [
        {
          recipeId: null,
          servingsMultiplier: 2,
          recipe: makeRecipe({ id: "deleted-recipe-uuid", servings: 2 }),
        },
      ],
      "2026-12-01",
    );
    expect(deletedMealDrafts[0].sourceRecipeId).toBeNull();
  });

  it("validates manual, recipe, meal plan, and toggle payloads cleanly", () => {
    expect(
      manualGroceryItemSchema.safeParse({
        name: "  Paper towels ",
        amount: null,
        unit: "",
      }).success,
    ).toBe(true);

    expect(
      manualGroceryItemSchema.safeParse({
        name: "",
        amount: 1,
      }).success,
    ).toBe(false);

    expect(
      manualGroceryItemSchema.safeParse({
        name: "Milk",
        amount: -2,
      }).success,
    ).toBe(false);

    expect(
      addRecipeToGroceryListSchema.safeParse({
        recipeId: "r-1",
        targetServings: 4,
      }).success,
    ).toBe(true);

    expect(
      addMealPlanToGroceryListSchema.parse({
        startDate: "2026-12-07",
        endDate: "2026-12-01",
      }),
    ).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    });

    expect(toggleGroceryItemSchema.safeParse({ checked: true }).success).toBe(
      true,
    );
  });
});
