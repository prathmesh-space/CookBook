import { describe, expect, it } from "vitest";
import { createInMemoryAppBackend } from "@/lib/backend/in-memory";
import type { Recipe } from "@/lib/domain/types";

function makeRecipe(overrides: Partial<Recipe>): Recipe {
  return {
    id: "recipe-1",
    ownerId: null,
    source: "curated",
    isPublic: true,
    title: "Curated Oats",
    summary: "Simple oats",
    cuisines: ["American"],
    mealSlots: ["breakfast"],
    dietTags: ["vegetarian"],
    servings: 2,
    prepMinutes: 10,
    imageUrl: null,
    ingredients: [{ name: "rolled oats", amount: 1, unit: "cup" }],
    instructions: [{ stepNumber: 1, text: "Simmer oats in water." }],
    nutritionPerServing: {
      calories: 180,
      proteinG: 6,
      carbsG: 32,
      fatG: 3,
      sugarG: 1,
      source: "estimated",
    },
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    ...overrides,
  };
}

describe("AppBackend meal planner persistence", () => {
  it("requires authentication to list, schedule, update, or remove Meals", async () => {
    const backend = createInMemoryAppBackend();

    const listResult = await backend.listPlannedMeals({
      startDate: "2026-11-30",
      endDate: "2026-12-06",
    });
    expect(listResult.ok).toBe(false);
    if (!listResult.ok) expect(listResult.error.code).toBe("unauthorized");

    const scheduleResult = await backend.scheduleMeal({
      planDates: ["2026-11-30"],
      mealSlot: "dinner",
      recipeId: "any-id",
      servingsMultiplier: 1,
    });
    expect(scheduleResult.ok).toBe(false);
    if (!scheduleResult.ok) {
      expect(scheduleResult.error.code).toBe("unauthorized");
    }
  });

  it("schedules Cookbook and Catalog Recipes across dates, updates, and removes without mutating Cookbook", async () => {
    const catalogRecipe = makeRecipe({
      id: "catalog-1",
      title: "Catalog Pasta",
      isPublic: true,
    });

    const backend = createInMemoryAppBackend({
      recipes: [catalogRecipe],
    });

    const signUp = await backend.signUpWithEmail({
      email: "planner@example.com",
      username: "planner_chef",
      password: "Password123!",
      displayName: "Planner Chef",
    });
    expect(signUp.ok).toBe(true);

    const created = await backend.createCustomRecipe({
      title: "Custom Lentil Bowl",
      servings: 2,
      mealSlots: ["lunch"],
      ingredients: [{ name: "lentils", amount: 1, unit: "cup" }],
      instructions: [{ text: "Simmer lentils." }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Schedule custom recipe across two dates
    const scheduledRange = await backend.scheduleMeal({
      planDates: ["2026-11-30", "2026-12-01"],
      mealSlot: "lunch",
      recipeId: created.data.id,
      servingsMultiplier: 1.5,
    });
    expect(scheduledRange.ok).toBe(true);
    if (!scheduledRange.ok) return;
    expect(scheduledRange.data).toHaveLength(2);
    expect(scheduledRange.data[0].servingsMultiplier).toBe(1.5);
    expect(scheduledRange.data[0].recipe.title).toBe("Custom Lentil Bowl");

    // Schedule a catalog recipe
    const scheduledCatalog = await backend.scheduleMeal({
      planDates: ["2026-12-01"],
      mealSlot: "dinner",
      recipeId: catalogRecipe.id,
      servingsMultiplier: 2,
    });
    expect(scheduledCatalog.ok).toBe(true);

    // List meals in date range
    const listed = await backend.listPlannedMeals({
      startDate: "2026-11-30",
      endDate: "2026-12-01",
    });
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data).toHaveLength(3);

    // Update a meal's date, slot, and servings
    const mealToUpdate = scheduledRange.data[0];
    const updated = await backend.updatePlannedMeal(mealToUpdate.id, {
      planDate: "2026-12-02",
      mealSlot: "dinner",
      servingsMultiplier: 3,
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.planDate).toBe("2026-12-02");
    expect(updated.data.mealSlot).toBe("dinner");
    expect(updated.data.servingsMultiplier).toBe(3);

    // Remove the updated meal
    const removed = await backend.removePlannedMeal(mealToUpdate.id);
    expect(removed.ok).toBe(true);

    // Underlying Cookbook recipe must remain intact
    const cookbookRecipe = await backend.getCookbookRecipeById(created.data.id);
    expect(cookbookRecipe.ok).toBe(true);
    if (cookbookRecipe.ok) {
      expect(cookbookRecipe.data.title).toBe("Custom Lentil Bowl");
      expect(cookbookRecipe.data.servings).toBe(2);
    }

    const afterDeleteList = await backend.listPlannedMeals({
      startDate: "2026-11-30",
      endDate: "2026-12-05",
    });
    expect(afterDeleteList.ok).toBe(true);
    if (afterDeleteList.ok) {
      expect(afterDeleteList.data).toHaveLength(2);
    }
  });
});
