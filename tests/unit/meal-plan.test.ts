import { describe, expect, it } from "vitest";
import type { PlannedMeal, Recipe } from "@/lib/domain/types";
import {
  addDaysToLocalDate,
  computeMealMacros,
  expandLocalDateRange,
  getMonthCalendarGrid,
  getWeekStrip,
  groupMealsByDateAndSlot,
  isValidLocalDate,
  normalizeDateRange,
  summarizeDailyMacros,
  toLocalDateString,
} from "@/lib/planner/meal-plan";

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
    planDate: "2026-11-30",
    mealSlot: "breakfast",
    recipeId: "recipe-1",
    servingsMultiplier: 1,
    recipe: makeRecipe(),
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
    ...overrides,
  };
}

describe("Pure meal planner local-date & macro logic", () => {
  it("validates real calendar YYYY-MM-DD dates and formats Date using local components", () => {
    expect(isValidLocalDate("2026-11-30")).toBe(true);
    expect(isValidLocalDate("2024-02-29")).toBe(true);
    expect(isValidLocalDate("2026-02-29")).toBe(false);
    expect(isValidLocalDate("2026-13-01")).toBe(false);
    expect(isValidLocalDate("2026-04-31")).toBe(false);
    expect(isValidLocalDate("11-30-2026")).toBe(false);

    // Late-night local Date should never shift to next/previous UTC day
    const localLateNight = new Date(2026, 10, 30, 23, 55, 0);
    expect(toLocalDateString(localLateNight)).toBe("2026-11-30");

    const localEarlyMorning = new Date(2026, 10, 1, 0, 5, 0);
    expect(toLocalDateString(localEarlyMorning)).toBe("2026-11-01");
  });

  it("adds days across month, year, and DST boundaries without off-by-one shifts", () => {
    expect(addDaysToLocalDate("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysToLocalDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToLocalDate("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDaysToLocalDate("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("normalizes and expands single dates and reversed date ranges", () => {
    expect(normalizeDateRange("2026-11-30")).toEqual({
      startDate: "2026-11-30",
      endDate: "2026-11-30",
    });

    expect(normalizeDateRange("2026-12-03", "2026-11-30")).toEqual({
      startDate: "2026-11-30",
      endDate: "2026-12-03",
    });

    expect(expandLocalDateRange("2026-12-02", "2026-11-29")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("builds a complete Sunday-to-Saturday month calendar grid", () => {
    const grid = getMonthCalendarGrid(2026, 11);
    expect(grid.startDate).toBe("2026-11-01");
    expect(grid.weeks[0][0]).toEqual({
      date: "2026-11-01",
      day: 1,
      inCurrentMonth: true,
    });
    const lastWeek = grid.weeks[grid.weeks.length - 1];
    expect(lastWeek).toHaveLength(7);
    expect(grid.endDate).toBe(lastWeek[6].date);
  });

  it("builds a Sunday-to-Saturday 7-day week strip around any anchor date", () => {
    const crossMonth = getWeekStrip("2026-12-01");
    expect(crossMonth.startDate).toBe("2026-11-29");
    expect(crossMonth.endDate).toBe("2026-12-05");
    expect(crossMonth.weekLabel).toBe("Nov 29 – Dec 5, 2026");
    expect(crossMonth.days).toHaveLength(7);
    expect(crossMonth.days[0]).toEqual({
      date: "2026-11-29",
      day: 29,
      weekdayShort: "Sun",
      monthShort: "Nov",
    });
    expect(crossMonth.days[6]).toEqual({
      date: "2026-12-05",
      day: 5,
      weekdayShort: "Sat",
      monthShort: "Dec",
    });

    const sameMonth = getWeekStrip("2026-12-08");
    expect(sameMonth.startDate).toBe("2026-12-06");
    expect(sameMonth.endDate).toBe("2026-12-12");
    expect(sameMonth.weekLabel).toBe("Dec 6 – 12, 2026");
  });

  it("computes scaled meal macros, daily totals, and slot groupings", () => {
    const breakfast = makeMeal({
      id: "m1",
      planDate: "2026-11-30",
      mealSlot: "breakfast",
      servingsMultiplier: 1.5,
    });
    const dinner = makeMeal({
      id: "m2",
      planDate: "2026-11-30",
      mealSlot: "dinner",
      servingsMultiplier: 2,
      recipe: makeRecipe({
        id: "r2",
        nutritionPerServing: {
          calories: 450,
          proteinG: 32,
          carbsG: 35,
          fatG: 18,
          sugarG: 4,
          source: "usda",
        },
      }),
    });
    const missingNutrition = makeMeal({
      id: "m3",
      planDate: "2026-11-30",
      mealSlot: "snack",
      recipe: makeRecipe({ id: "r3", nutritionPerServing: null }),
    });

    expect(computeMealMacros(breakfast)).toEqual({
      calories: 480,
      proteinG: 21,
      carbsG: 72,
      fatG: 12,
      sugarG: 9,
    });

    expect(summarizeDailyMacros([breakfast, dinner, missingNutrition])).toEqual({
      calories: 1380,
      proteinG: 85,
      carbsG: 142,
      fatG: 48,
      sugarG: 17,
    });

    const grouped = groupMealsByDateAndSlot([breakfast, dinner, missingNutrition]);
    expect(grouped["2026-11-30"].breakfast).toHaveLength(1);
    expect(grouped["2026-11-30"].lunch).toHaveLength(0);
    expect(grouped["2026-11-30"].dinner).toHaveLength(1);
    expect(grouped["2026-11-30"].snack).toHaveLength(1);
  });
});
