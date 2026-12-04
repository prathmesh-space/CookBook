import { describe, expect, it } from "vitest";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
} from "@/lib/backend/in-memory";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";

describe("AppBackend Private Notes and Cook Logs", () => {
  it("requires authentication for all note and cook log operations", async () => {
    const backend = createInMemoryAppBackend();
    const publicId = BASELINE_CATALOG_RECIPES[0].id;

    expect(await backend.getRecipeNote(publicId)).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(
      await backend.upsertRecipeNote(publicId, { note: "Add extra berries" }),
    ).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await backend.deleteRecipeNote(publicId)).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await backend.listCookLogs(publicId)).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(
      await backend.createCookLog(publicId, { note: "Made for breakfast" }),
    ).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(
      await backend.updateCookLog(publicId, "log-1", { note: "Updated" }),
    ).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await backend.deleteCookLog(publicId, "log-1")).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
  });

  it("allows reading/writing notes and CRUD on cook logs for own and public recipes, while isolating private data across users even after publishing", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const ada = createInMemoryAppBackend({ store });
    const bob = createInMemoryAppBackend({ store });

    await ada.signUpWithEmail({
      email: "ada-notes@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "ada-notes",
    });
    await bob.signUpWithEmail({
      email: "bob-notes@example.com",
      password: "Password123!",
      displayName: "Chef Bob",
      username: "bob-notes",
    });

    // 1. Public catalog recipe: Ada can add private note & cook log; Bob sees nothing of Ada's
    const publicId = BASELINE_CATALOG_RECIPES[0].id;
    const noteRes = await ada.upsertRecipeNote(publicId, {
      note: "  Use almond milk instead of dairy.  ",
    });
    expect(noteRes.ok).toBe(true);
    if (!noteRes.ok) return;
    expect(noteRes.data.note).toBe("Use almond milk instead of dairy.");
    expect(noteRes.data.recipeId).toBe(publicId);

    const bobPublicNote = await bob.getRecipeNote(publicId);
    expect(bobPublicNote).toEqual({ ok: true, data: null });

    // 2. Ada creates a private custom recipe and records a note + 2 cook logs
    const customRes = await ada.createCustomRecipe({
      title: "Ada Secret Chili",
      summary: "Rich weeknight chili.",
      servings: 4,
      prepMinutes: 35,
      ingredients: [{ name: "black beans", amount: 2, unit: "cup" }],
      instructions: [{ stepNumber: 1, text: "Simmer beans for 20 minutes." }],
    });
    expect(customRes.ok).toBe(true);
    if (!customRes.ok) return;
    const adaRecipeId = customRes.data.id;

    await ada.upsertRecipeNote(adaRecipeId, {
      note: "Secret pinch of smoked paprika.",
    });
    const log1 = await ada.createCookLog(adaRecipeId, {
      cookedAt: "2026-12-01T18:00:00.000Z",
      note: "First batch, great heat.",
    });
    const log2 = await ada.createCookLog(adaRecipeId, {
      cookedAt: "2026-12-03T19:30:00.000Z",
      note: "Doubled the beans.",
    });
    expect(log1.ok && log2.ok).toBe(true);
    if (!log1.ok || !log2.ok) return;

    // Bob cannot access Ada's private recipe notes or cook logs
    expect(await bob.getRecipeNote(adaRecipeId)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await bob.listCookLogs(adaRecipeId)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(
      await bob.createCookLog(adaRecipeId, { note: "Sneaky log" }),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    // 3. Ada publishes her recipe -> Bob can now view the recipe & add his OWN note/log,
    //    but Ada's private note and cook logs remain completely invisible to Bob.
    const pubRes = await ada.setRecipePublished(adaRecipeId, true);
    expect(pubRes.ok).toBe(true);

    expect(await bob.getRecipeNote(adaRecipeId)).toEqual({
      ok: true,
      data: null,
    });
    expect(await bob.listCookLogs(adaRecipeId)).toEqual({
      ok: true,
      data: [],
    });

    // Bob cannot mutate Ada's cook log
    expect(
      await bob.updateCookLog(adaRecipeId, log1.data.id, { note: "Hijacked" }),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await bob.deleteCookLog(adaRecipeId, log1.data.id)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    // Ada's logs are ordered newest first (log2 before log1)
    const adaLogs = await ada.listCookLogs(adaRecipeId);
    expect(adaLogs.ok).toBe(true);
    if (!adaLogs.ok) return;
    expect(adaLogs.data.map((l) => l.id)).toEqual([log2.data.id, log1.data.id]);

    // Ada can edit and delete a cook log, and delete her private note
    const updatedLog = await ada.updateCookLog(adaRecipeId, log1.data.id, {
      note: "First batch, adjusted salt.",
    });
    expect(updatedLog.ok).toBe(true);
    if (updatedLog.ok) {
      expect(updatedLog.data.note).toBe("First batch, adjusted salt.");
    }

    expect(await ada.deleteCookLog(adaRecipeId, log2.data.id)).toEqual({
      ok: true,
      data: undefined,
    });
    const remainingLogs = await ada.listCookLogs(adaRecipeId);
    expect(remainingLogs.ok && remainingLogs.data).toHaveLength(1);

    expect(await ada.deleteRecipeNote(adaRecipeId)).toEqual({
      ok: true,
      data: undefined,
    });
    expect(await ada.getRecipeNote(adaRecipeId)).toEqual({
      ok: true,
      data: null,
    });
  });
});
