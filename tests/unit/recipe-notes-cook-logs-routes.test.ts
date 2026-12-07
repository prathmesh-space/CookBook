// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createRecipeCookLogItemHandlers } from "@/app/api/recipes/[id]/cook-logs/[logId]/route";
import { createRecipeCookLogsHandlers } from "@/app/api/recipes/[id]/cook-logs/route";
import { createRecipeNotesHandlers } from "@/app/api/recipes/[id]/notes/route";
import { createCookBookApp, type CookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";

function makeContext(app: CookBookApp): () => Promise<CookBookRouteContext> {
  return async () => ({
    app,
    applyCookies: (response: NextResponse) => response,
  });
}

describe("Recipe Notes & Cook Logs API routes", () => {
  it("returns 401 for unauthenticated requests to notes and cook-logs endpoints", async () => {
    const store = createInMemoryStore({
      recipes: BASELINE_CATALOG_RECIPES,
    });
    const app = createCookBookApp(createInMemoryPersistenceAdapter({ store }));
    const ctx = makeContext(app);
    const notesHandlers = createRecipeNotesHandlers(ctx);
    const logsHandlers = createRecipeCookLogsHandlers(ctx);
    const logItemHandlers = createRecipeCookLogItemHandlers(ctx);
    const recipeId = BASELINE_CATALOG_RECIPES[0].id;

    const getNoteRes = await notesHandlers.GET(
      new Request(`http://localhost/api/recipes/${recipeId}/notes`),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(getNoteRes.status).toBe(401);

    const putNoteRes = await notesHandlers.PUT(
      new Request(`http://localhost/api/recipes/${recipeId}/notes`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: "Test note" }),
      }),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(putNoteRes.status).toBe(401);

    const getLogsRes = await logsHandlers.GET(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs`),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(getLogsRes.status).toBe(401);

    const postLogRes = await logsHandlers.POST(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: "Cooked it!" }),
      }),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(postLogRes.status).toBe(401);

    const patchLogRes = await logItemHandlers.PATCH(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs/log-1`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: "Edited" }),
      }),
      { params: Promise.resolve({ id: recipeId, logId: "log-1" }) },
    );
    expect(patchLogRes.status).toBe(401);
  });

  it("supports full note and cook-log CRUD for visible recipes and blocks cross-user leakage even after publishing", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const ada = createCookBookApp(createInMemoryPersistenceAdapter({ store }));
    const bob = createCookBookApp(createInMemoryPersistenceAdapter({ store }));

    await ada.signUpWithEmail({
      email: "ada-route@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "ada-route",
    });
    await bob.signUpWithEmail({
      email: "bob-route@example.com",
      password: "Password123!",
      displayName: "Chef Bob",
      username: "bob-route",
    });

    const adaNotes = createRecipeNotesHandlers(makeContext(ada));
    const adaLogs = createRecipeCookLogsHandlers(makeContext(ada));
    const adaLogItem = createRecipeCookLogItemHandlers(makeContext(ada));

    const bobNotes = createRecipeNotesHandlers(makeContext(bob));
    const bobLogs = createRecipeCookLogsHandlers(makeContext(bob));
    const bobLogItem = createRecipeCookLogItemHandlers(makeContext(bob));

    const custom = await ada.createRecipe("custom", {
      title: "Ada Lemon Soup",
      summary: "Bright broth.",
      servings: 2,
      prepMinutes: 20,
      ingredients: [{ name: "lemon", amount: 1, unit: "whole" }],
      instructions: [{ stepNumber: 1, text: "Simmer and finish with lemon." }],
    });
    expect(custom.ok).toBe(true);
    if (!custom.ok) return;
    const recipeId = custom.data.id;

    // Ada saves a private note
    const putRes = await adaNotes.PUT(
      new Request(`http://localhost/api/recipes/${recipeId}/notes`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: "Extra zest at the end." }),
      }),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(putRes.status).toBe(200);
    const putPayload = await putRes.json();
    expect(putPayload.note.note).toBe("Extra zest at the end.");

    // Ada logs a cook with empty body (quick "Cooked It!")
    const postRes = await adaLogs.POST(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(postRes.status).toBe(201);
    const postPayload = await postRes.json();
    const logId = postPayload.log.id as string;
    expect(postPayload.log.note).toBe("");

    // Bob cannot read Ada's private recipe notes/logs (404)
    const bobPrivateGet = await bobNotes.GET(
      new Request(`http://localhost/api/recipes/${recipeId}/notes`),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(bobPrivateGet.status).toBe(404);

    // Ada publishes the recipe -> Bob still sees null note & empty logs
    await ada.setRecipePublished(recipeId, true);

    const bobPubNotes = await bobNotes.GET(
      new Request(`http://localhost/api/recipes/${recipeId}/notes`),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(bobPubNotes.status).toBe(200);
    expect(await bobPubNotes.json()).toEqual({ note: null });

    const bobPubLogs = await bobLogs.GET(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs`),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(bobPubLogs.status).toBe(200);
    expect(await bobPubLogs.json()).toEqual({ logs: [], totalCount: 0 });

    // Bob cannot delete Ada's cook log
    const bobDeleteAttempt = await bobLogItem.DELETE(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs/${logId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: recipeId, logId }) },
    );
    expect(bobDeleteAttempt.status).toBe(404);

    // Ada updates and deletes her cook log, and deletes her note
    const patchRes = await adaLogItem.PATCH(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs/${logId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note: "Served with crusty bread." }),
      }),
      { params: Promise.resolve({ id: recipeId, logId }) },
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).log.note).toBe("Served with crusty bread.");

    const delLogRes = await adaLogItem.DELETE(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs/${logId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: recipeId, logId }) },
    );
    expect(delLogRes.status).toBe(200);

    const delNoteRes = await adaNotes.DELETE(
      new Request(`http://localhost/api/recipes/${recipeId}/notes`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(delNoteRes.status).toBe(200);

    const listAfter = await adaLogs.GET(
      new Request(`http://localhost/api/recipes/${recipeId}/cook-logs`),
      { params: Promise.resolve({ id: recipeId }) },
    );
    expect(await listAfter.json()).toEqual({ logs: [], totalCount: 0 });
  });
});
