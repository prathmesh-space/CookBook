import { describe, expect, it } from "vitest";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
} from "@/lib/backend/in-memory";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";

describe("AppBackend Grocery List persistence", () => {
  it("requires authentication for all Grocery List operations", async () => {
    const backend = createInMemoryAppBackend();

    expect(await backend.listGroceryItems()).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(
      await backend.addManualGroceryItem({ name: "Olive oil" }),
    ).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(
      await backend.addRecipeToGroceryList({
        recipeId: BASELINE_CATALOG_RECIPES[0].id,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(
      await backend.addMealPlanToGroceryList({
        startDate: "2026-12-01",
        endDate: "2026-12-07",
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await backend.setGroceryItemChecked("item-1", true)).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await backend.deleteGroceryItem("item-1")).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await backend.clearCheckedGroceryItems()).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
  });

  it("pushes scaled Recipe and Meal Plan ingredients, merges matching items, supports manual items, check-off, clear checked, delete, and isolates users", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const ada = createInMemoryAppBackend({ store });
    const bob = createInMemoryAppBackend({ store });

    await ada.signUpWithEmail({
      email: "ada-grocery@example.com",
      username: "ada_grocery",
      password: "Password123!",
      displayName: "Chef Ada",
    });
    await bob.signUpWithEmail({
      email: "bob-grocery@example.com",
      username: "bob_grocery",
      password: "Password123!",
      displayName: "Chef Bob",
    });

    // Ada pushes Berry Overnight Oats (base servings: 2, rolled oats: 1 cup) scaled to 4 servings => 2 cups
    const oats = BASELINE_CATALOG_RECIPES[0];
    const fromRecipe = await ada.addRecipeToGroceryList({
      recipeId: oats.id,
      targetServings: 4,
    });
    expect(fromRecipe.ok).toBe(true);
    if (!fromRecipe.ok) return;
    expect(fromRecipe.data.addedCount).toBe(oats.ingredients.length);
    const oatsItem = fromRecipe.data.items.find(
      (i) => i.name.toLowerCase() === "rolled oats",
    );
    expect(oatsItem).toMatchObject({
      amount: 2,
      unit: "cup",
      checked: false,
      sourceRecipeId: oats.id,
      sourceDateRange: null,
    });

    // Ada schedules Berry Overnight Oats for 1 serving on 2026-12-01 (0.5 cup oats) and pushes date range
    await ada.scheduleMeal({
      planDates: ["2026-12-01"],
      mealSlot: "breakfast",
      recipeId: oats.id,
      servingsMultiplier: 1,
    });
    const fromPlan = await ada.addMealPlanToGroceryList({
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    });
    expect(fromPlan.ok).toBe(true);
    if (!fromPlan.ok) return;
    expect(fromPlan.data.mealCount).toBe(1);
    expect(fromPlan.data.updatedCount).toBe(oats.ingredients.length);

    const mergedOats = fromPlan.data.items.find(
      (i) => i.name.toLowerCase() === "rolled oats",
    );
    expect(mergedOats?.amount).toBe(2.5);
    expect(mergedOats?.sourceDateRange).toBe("2026-12-01..2026-12-07");

    // Ada adds a manual unmeasured item and checks off rolled oats
    const manualRes = await ada.addManualGroceryItem({
      name: "Paper towels",
      amount: null,
      unit: "",
    });
    expect(manualRes.ok).toBe(true);
    if (!manualRes.ok) return;
    const paperTowels = manualRes.data.items.find(
      (i) => i.name === "Paper towels",
    );
    expect(paperTowels).toMatchObject({
      amount: null,
      unit: "",
      sourceRecipeId: null,
      sourceDateRange: null,
    });

    // Bob cannot see or mutate Ada's grocery items
    expect(await bob.listGroceryItems()).toEqual({ ok: true, data: [] });
    expect(
      await bob.setGroceryItemChecked(mergedOats!.id, true),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await bob.deleteGroceryItem(mergedOats!.id)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    // Ada checks off rolled oats, then clears checked items, and deletes paper towels
    const checkedRes = await ada.setGroceryItemChecked(mergedOats!.id, true);
    expect(checkedRes.ok && checkedRes.data.checked).toBe(true);

    const cleared = await ada.clearCheckedGroceryItems();
    expect(cleared).toEqual({ ok: true, data: { deletedCount: 1 } });

    const deleted = await ada.deleteGroceryItem(paperTowels!.id);
    expect(deleted).toEqual({ ok: true, data: undefined });

    const remaining = await ada.listGroceryItems();
    expect(remaining.ok).toBe(true);
    if (remaining.ok) {
      expect(
        remaining.data.some((i) => i.id === mergedOats!.id || i.id === paperTowels!.id),
      ).toBe(false);
    }
  });
});
