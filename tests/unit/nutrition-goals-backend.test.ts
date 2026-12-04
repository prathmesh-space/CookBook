import { describe, expect, it } from "vitest";
import { createInMemoryAppBackend, createInMemoryStore } from "@/lib/backend/in-memory";

describe("AppBackend Nutrition Goal persistence", () => {
  it("requires authentication to read or save Nutrition Goals", async () => {
    const backend = createInMemoryAppBackend();

    const getRes = await backend.getNutritionGoal();
    expect(getRes.ok).toBe(false);
    if (!getRes.ok) expect(getRes.error.code).toBe("unauthorized");

    const upsertRes = await backend.upsertNutritionGoal({
      calories: 2000,
      proteinG: 150,
      carbsG: 200,
      fatG: 65,
      sugarG: 40,
    });
    expect(upsertRes.ok).toBe(false);
    if (!upsertRes.ok) expect(upsertRes.error.code).toBe("unauthorized");
  });

  it("persists per-user Nutrition Goals including zero targets, isolates users, and rejects negative values", async () => {
    const store = createInMemoryStore();
    const adaBackend = createInMemoryAppBackend({ store });
    const bobBackend = createInMemoryAppBackend({ store });

    await adaBackend.signUpWithEmail({
      email: "ada-health@example.com",
      username: "ada_health",
      password: "Password123!",
      displayName: "Chef Ada",
    });
    await bobBackend.signUpWithEmail({
      email: "bob-health@example.com",
      username: "bob_health",
      password: "Password123!",
      displayName: "Chef Bob",
    });

    // Initially null
    expect(await adaBackend.getNutritionGoal()).toEqual({
      ok: true,
      data: null,
    });

    // Reject negative target
    const invalidRes = await adaBackend.upsertNutritionGoal({
      calories: 1800,
      proteinG: 120,
      carbsG: 200,
      fatG: 50,
      sugarG: -1,
    });
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) expect(invalidRes.error.code).toBe("validation_error");

    // Save goal with zero sugar and zero fat allowed
    const saved = await adaBackend.upsertNutritionGoal({
      calories: 1850,
      proteinG: 140,
      carbsG: 210,
      fatG: 0,
      sugarG: 0,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.data).toMatchObject({
      calories: 1850,
      proteinG: 140,
      carbsG: 210,
      fatG: 0,
      sugarG: 0,
    });

    // Read back exact zero targets
    const readBack = await adaBackend.getNutritionGoal();
    expect(readBack.ok).toBe(true);
    if (readBack.ok) {
      expect(readBack.data).toMatchObject({
        calories: 1850,
        proteinG: 140,
        carbsG: 210,
        fatG: 0,
        sugarG: 0,
      });
    }

    // Bob's goal remains independent
    expect(await bobBackend.getNutritionGoal()).toEqual({
      ok: true,
      data: null,
    });

    // Update existing goal
    const updated = await adaBackend.upsertNutritionGoal({
      calories: 2100,
      proteinG: 160,
      carbsG: 230,
      fatG: 70,
      sugarG: 25,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.data.calories).toBe(2100);
      expect(updated.data.sugarG).toBe(25);
    }
  });
});
