import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createCookbookHandlers } from "@/app/api/cookbook/route";
import { createCookbookItemHandlers } from "@/app/api/cookbook/[id]/route";
import type { RouteBackendContext } from "@/lib/backend";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
} from "@/lib/backend/in-memory";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { Recipe, UserProfile } from "@/lib/domain/types";

function makeContextForUser(
  store: ReturnType<typeof createInMemoryStore>,
  user?: UserProfile,
): RouteBackendContext {
  const backend = createInMemoryAppBackend({
    store,
    session: user ? { user } : null,
  });
  return {
    backend,
    applyCookies(response: NextResponse) {
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    },
  };
}

describe("Cookbook API Route Handlers", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  it("rejects guest requests with 401 unauthorized on all Cookbook endpoints", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const guestCtx = () => Promise.resolve(makeContextForUser(store));

    const cookbookHandlers = createCookbookHandlers(guestCtx);
    const item = createCookbookItemHandlers(guestCtx);
    const catalogId = BASELINE_CATALOG_RECIPES[0].id;

    expect((await cookbookHandlers.GET(new Request("http://localhost/api/cookbook"))).status).toBe(401);
    expect(
      (
        await cookbookHandlers.POST(
          new Request("http://localhost/api/cookbook", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sourceRecipeId: catalogId }),
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await item.GET(new Request(`http://localhost/api/cookbook/${catalogId}`), {
          params: Promise.resolve({ id: catalogId }),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await item.PATCH(
          new Request(`http://localhost/api/cookbook/${catalogId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isFavorite: true }),
          }),
          { params: Promise.resolve({ id: catalogId }) },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await item.DELETE(
          new Request(`http://localhost/api/cookbook/${catalogId}`, {
            method: "DELETE",
          }),
          { params: Promise.resolve({ id: catalogId }) },
        )
      ).status,
    ).toBe(401);
  });

  it("saves snapshot copies, lists/filters Cookbook, toggles favorites, and removes entries for signed-in users", async () => {
    const customRecipe: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "custom-ada-1",
      ownerId: ada.id,
      source: "custom",
      isPublic: false,
      authorName: ada.displayName,
      title: "Ada Custom Pasta",
      isFavorite: false,
    };
    const store = createInMemoryStore({
      recipes: [...BASELINE_CATALOG_RECIPES, customRecipe],
    });
    const adaCtx = () => Promise.resolve(makeContextForUser(store, ada));

    const cookbookHandlers = createCookbookHandlers(adaCtx);
    const item = createCookbookItemHandlers(adaCtx);

    const invalidPost = await cookbookHandlers.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceRecipeId: "" }),
      }),
    );
    expect(invalidPost.status).toBe(400);

    const savedRes = await cookbookHandlers.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceRecipeId: BASELINE_CATALOG_RECIPES[0].id,
        }),
      }),
    );
    expect(savedRes.status).toBe(201);
    const savedBody = (await savedRes.json()) as { recipe: Recipe };
    expect(savedBody.recipe.source).toBe("saved_copy");
    expect(savedBody.recipe.sourceRecipeId).toBe(BASELINE_CATALOG_RECIPES[0].id);

    const favRes = await item.PATCH(
      new Request(`http://localhost/api/cookbook/${savedBody.recipe.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFavorite: true }),
      }),
      { params: Promise.resolve({ id: savedBody.recipe.id }) },
    );
    expect(favRes.status).toBe(200);
    const favBody = (await favRes.json()) as { recipe: Recipe };
    expect(favBody.recipe.isFavorite).toBe(true);

    const listRes = await cookbookHandlers.GET(
      new Request(
        "http://localhost/api/cookbook?source=saved_copy&favorites=1&q=oats",
      ),
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.items.map((r: Recipe) => r.id)).toEqual([
      savedBody.recipe.id,
    ]);
    expect(listBody.counts).toEqual({
      all: 2,
      savedCopy: 1,
      custom: 1,
      ai: 0,
      favorites: 1,
    });

    const getRes = await item.GET(
      new Request(`http://localhost/api/cookbook/${savedBody.recipe.id}`),
      { params: Promise.resolve({ id: savedBody.recipe.id }) },
    );
    expect(getRes.status).toBe(200);

    const delRes = await item.DELETE(
      new Request(`http://localhost/api/cookbook/${savedBody.recipe.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: savedBody.recipe.id }) },
    );
    expect(delRes.status).toBe(200);

    const afterDelete = await item.GET(
      new Request(`http://localhost/api/cookbook/${savedBody.recipe.id}`),
      { params: Promise.resolve({ id: savedBody.recipe.id }) },
    );
    expect(afterDelete.status).toBe(404);
  });
});
