import { describe, expect, it } from "vitest";
import type { PlannedMeal, Recipe } from "@/lib/domain/types";
import {
  evaluateNutritionAgainstGoal,
  nutritionGoalInputSchema,
  parseNutritionGoalFormValues,
} from "@/lib/health/nutrition-goals";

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
    ingredients: [{ name: "oats", amount: 1, unit: "cup" }],
    instructions: [{ stepNumber: 1, text: "Mix and chill." }],
    nutritionPerServing: {
      calories: 320,
      proteinG: 14,
      carbsG: 48,
      fatG: 8,
      sugarG: 6,
      source: "manual",
    },
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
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
    servingsMultiplier: 1,
    recipe: makeRecipe(),
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Pure Nutrition Goal validation and macro evaluation", () => {
  it("accepts non-negative Nutrition Goal targets including zero and rejects negative or non-numeric inputs", () => {
    const zeroGoal = nutritionGoalInputSchema.safeParse({
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
      sugarG: 0,
    });
    expect(zeroGoal.success).toBe(true);
    if (zeroGoal.success) {
      expect(zeroGoal.data).toEqual({
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        sugarG: 0,
      });
    }

    const negativeGoal = nutritionGoalInputSchema.safeParse({
      calories: 2000,
      proteinG: -1,
      carbsG: 200,
      fatG: 60,
      sugarG: 30,
    });
    expect(negativeGoal.success).toBe(false);

    const parsedForm = parseNutritionGoalFormValues({
      calories: "1850",
      proteinG: "0",
      carbsG: "210.5",
      fatG: "55",
      sugarG: "0",
    });
    expect(parsedForm.ok).toBe(true);
    if (parsedForm.ok) {
      expect(parsedForm.data).toEqual({
        calories: 1850,
        proteinG: 0,
        carbsG: 210.5,
        fatG: 55,
        sugarG: 0,
      });
    }

    const emptyField = parseNutritionGoalFormValues({
      calories: "",
      proteinG: "100",
      carbsG: "200",
      fatG: "60",
      sugarG: "40",
    });
    expect(emptyField.ok).toBe(false);

    const nanField = parseNutritionGoalFormValues({
      calories: "abc",
      proteinG: "100",
      carbsG: "200",
      fatG: "60",
      sugarG: "40",
    });
    expect(nanField.ok).toBe(false);
  });

  it("evaluates single-day meals against goals including zero targets and missing recipe nutrition without NaN", () => {
    const breakfast = makeMeal({
      id: "m1",
      planDate: "2026-12-01",
      servingsMultiplier: 1.5,
    });
    const unmeasuredSnack = makeMeal({
      id: "m2",
      planDate: "2026-12-01",
      mealSlot: "snack",
      recipe: makeRecipe({ id: "r2", nutritionPerServing: null }),
    });

    const summary = evaluateNutritionAgainstGoal({
      meals: [breakfast, unmeasuredSnack],
      startDate: "2026-12-01",
      endDate: "2026-12-01",
      goal: {
        calories: 1000,
        proteinG: 21,
        carbsG: 100,
        fatG: 0,
        sugarG: 0,
      },
    });

    expect(summary.totalDays).toBe(1);
    expect(summary.scheduledMealCount).toBe(2);
    expect(summary.missingNutritionMealCount).toBe(1);
    expect(summary.totals).toEqual({
      calories: 480,
      proteinG: 21,
      carbsG: 72,
      fatG: 12,
      sugarG: 9,
    });
    expect(summary.comparisons.calories).toMatchObject({
      planned: 480,
      target: 1000,
      delta: -520,
      percentOfTarget: 48,
      status: "under",
    });
    expect(summary.comparisons.proteinG).toMatchObject({
      planned: 21,
      target: 21,
      delta: 0,
      percentOfTarget: 100,
      status: "on_target",
    });
    expect(summary.comparisons.fatG).toMatchObject({
      planned: 12,
      target: 0,
      delta: 12,
      percentOfTarget: null,
      status: "over",
    });
  });

  it("evaluates multi-day ranges with daily averages, per-day totals, and excludes out-of-range meals", () => {
    const day1Meal = makeMeal({
      id: "m1",
      planDate: "2026-12-01",
      servingsMultiplier: 1,
    });
    const day2Meal = makeMeal({
      id: "m2",
      planDate: "2026-12-02",
      servingsMultiplier: 2,
    });
    const outOfRangeMeal = makeMeal({
      id: "m3",
      planDate: "2026-12-05",
      servingsMultiplier: 3,
    });

    const summary = evaluateNutritionAgainstGoal({
      meals: [day1Meal, day2Meal, outOfRangeMeal],
      startDate: "2026-12-01",
      endDate: "2026-12-03",
      goal: {
        calories: 500,
        proteinG: 20,
        carbsG: 50,
        fatG: 10,
        sugarG: 10,
      },
    });

    expect(summary.totalDays).toBe(3);
    expect(summary.scheduledMealCount).toBe(2);
    expect(summary.totals).toEqual({
      calories: 960,
      proteinG: 42,
      carbsG: 144,
      fatG: 24,
      sugarG: 18,
    });
    expect(summary.dailyAverage).toEqual({
      calories: 320,
      proteinG: 14,
      carbsG: 48,
      fatG: 8,
      sugarG: 6,
    });
    expect(summary.comparisons.calories).toMatchObject({
      planned: 960,
      dailyAverage: 320,
      target: 1500,
      dailyTarget: 500,
      delta: -540,
      percentOfTarget: 64,
      status: "under",
    });
    expect(summary.days).toHaveLength(3);
    expect(summary.days[0]).toMatchObject({
      date: "2026-12-01",
      mealCount: 1,
      totals: { calories: 320, proteinG: 14, carbsG: 48, fatG: 8, sugarG: 6 },
    });
    expect(summary.days[2]).toMatchObject({
      date: "2026-12-03",
      mealCount: 0,
      totals: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, sugarG: 0 },
    });
  });

  it("handles null goals and malformed numeric fields without NaN or string concatenation", () => {
    const malformedMeal = makeMeal({
      id: "m-bad",
      planDate: "2026-12-01",
      servingsMultiplier: 1,
      recipe: makeRecipe({
        nutritionPerServing: {
          calories: "300" as unknown as number,
          proteinG: Number.NaN,
          carbsG: 20,
          fatG: -5,
          sugarG: undefined as unknown as number,
          source: "manual",
        },
      }),
    });
    const secondMeal = makeMeal({
      id: "m-ok",
      planDate: "2026-12-01",
      servingsMultiplier: 1,
      recipe: makeRecipe({
        nutritionPerServing: {
          calories: 200,
          proteinG: 10,
          carbsG: 30,
          fatG: 5,
          sugarG: 4,
          source: "manual",
        },
      }),
    });

    const summary = evaluateNutritionAgainstGoal({
      meals: [malformedMeal, secondMeal],
      startDate: "2026-12-01",
      endDate: "2026-12-01",
      goal: null,
    });

    expect(summary.totals).toEqual({
      calories: 500,
      proteinG: 10,
      carbsG: 50,
      fatG: 5,
      sugarG: 4,
    });
    expect(summary.comparisons.calories.status).toBe("unset");
    expect(summary.comparisons.calories.target).toBeNull();
  });
});
