// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createCookbookHandlers } from "@/app/api/cookbook/route";
import { createCookbookItemHandlers } from "@/app/api/cookbook/[id]/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import type { RouteBackendContext } from "@/lib/backend";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
} from "@/lib/backend/in-memory";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { Recipe, UserProfile } from "@/lib/domain/types";

function makeBackendContextForUser(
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

function makeContextForUser(
  store: ReturnType<typeof createInMemoryStore>,
  user?: UserProfile,
): CookBookRouteContext {
  const app = createCookBookApp(
    createInMemoryPersistenceAdapter({
      store,
      session: user ? { user } : null,
    }),
  );
  return {
    app,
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
    username: "chef-ada",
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
        await cookbookHandlers.POST(
          new Request("http://localhost/api/cookbook", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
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
        await item.PATCH(
          new Request(`http://localhost/api/cookbook/${catalogId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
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
      imported: 0,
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

  it("creates and updates custom recipes and handles cover image upload and serving", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const adaCtx = () => Promise.resolve(makeContextForUser(store, ada));
    const cookbookHandlers = createCookbookHandlers(adaCtx);
    const item = createCookbookItemHandlers(adaCtx);

    const { createCookbookImageHandlers } = await import(
      "@/app/api/cookbook/image/route"
    );
    const { createRecipeImageGetHandler } = await import(
      "@/app/api/recipe-images/[userId]/[filename]/route"
    );

    const imageHandlers = createCookbookImageHandlers(adaCtx);
    const guestImageHandlers = createCookbookImageHandlers(() =>
      Promise.resolve(makeContextForUser(store)),
    );

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02]);
    const makeImageReq = () => {
      const form = new FormData();
      form.append(
        "file",
        new File([pngBytes], "dish.png", { type: "image/png" }),
      );
      return new Request("http://localhost/api/cookbook/image", {
        method: "POST",
        body: form,
      });
    };

    expect((await guestImageHandlers.POST(makeImageReq())).status).toBe(401);

    const uploadRes = await imageHandlers.POST(makeImageReq());
    expect(uploadRes.status).toBe(201);
    const { imageUrl } = (await uploadRes.json()) as { imageUrl: string };
    expect(imageUrl).toMatch(/^\/api\/recipe-images\/user-ada\/.+\.png$/);

    const [, , , userId, filename] = imageUrl.split("/");
    const getImageHandler = createRecipeImageGetHandler(
      (u, f) => store.recipeImages.get(`${u}/${f}`) ?? null,
    );
    const served = await getImageHandler(
      new Request(`http://localhost${imageUrl}`),
      { params: Promise.resolve({ userId, filename }) },
    );
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");

    const createRes = await cookbookHandlers.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Custom Berry Oats",
          summary: "Protein-packed morning oats",
          cuisines: ["American"],
          mealSlots: ["breakfast"],
          dietTags: ["vegetarian"],
          servings: 2,
          prepMinutes: 10,
          imageUrl,
          ingredients: [{ name: "rolled oats", amount: 1, unit: "cup" }],
          instructions: [{ text: "Stir and chill." }],
          nutritionPerServing: {
            calories: 320,
            proteinG: 14,
            carbsG: 48,
            fatG: 7,
            sugarG: 6,
            source: "manual",
          },
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as { recipe: Recipe };
    expect(createdBody.recipe.source).toBe("custom");
    expect(createdBody.recipe.imageUrl).toBe(imageUrl);

    const invalidPatch = await item.PATCH(
      new Request(`http://localhost/api/cookbook/${createdBody.recipe.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFavorite: "yes" }),
      }),
      { params: Promise.resolve({ id: createdBody.recipe.id }) },
    );
    expect(invalidPatch.status).toBe(400);

    const updateRes = await item.PATCH(
      new Request(`http://localhost/api/cookbook/${createdBody.recipe.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Custom Berry Oats v2",
          servings: 4,
          ingredients: [{ name: "rolled oats", amount: 2, unit: "cups" }],
          instructions: [{ text: "Mix and chill overnight." }],
        }),
      }),
      { params: Promise.resolve({ id: createdBody.recipe.id }) },
    );
    expect(updateRes.status).toBe(200);
    const updatedBody = (await updateRes.json()) as { recipe: Recipe };
    expect(updatedBody.recipe.title).toBe("Custom Berry Oats v2");
    expect(updatedBody.recipe.servings).toBe(4);
  });

  it("toggles Published Recipe visibility via PATCH /api/cookbook/[id] while enforcing ownership and saved_copy rules", async () => {
    const bob: UserProfile = {
      id: "user-bob",
      email: "bob@example.com",
      displayName: "Chef Bob",
      avatarUrl: null,
      dietaryPreferences: [],
    };
    const adaCustom: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "ada-custom-pub",
      ownerId: ada.id,
      source: "custom",
      isPublic: false,
      sourceRecipeId: null,
      authorName: ada.displayName,
      title: "Ada Rosemary Carrots",
      isFavorite: false,
    };
    const store = createInMemoryStore({
      recipes: [...BASELINE_CATALOG_RECIPES, adaCustom],
    });

    const guestCtx = () => Promise.resolve(makeContextForUser(store));
    const adaCtx = () => Promise.resolve(makeContextForUser(store, ada));
    const bobCtx = () => Promise.resolve(makeContextForUser(store, bob));

    const guestBackendCtx = () =>
      Promise.resolve(makeBackendContextForUser(store));

    const { createCatalogGetHandler } = await import("@/app/api/catalog/route");
    const { createCatalogRecipeGetHandler } = await import(
      "@/app/api/catalog/[id]/route"
    );

    const catalogGet = createCatalogGetHandler(guestBackendCtx);
    const catalogDetailGet = createCatalogRecipeGetHandler(guestBackendCtx);
    const guestItem = createCookbookItemHandlers(guestCtx);
    const adaItem = createCookbookItemHandlers(adaCtx);
    const bobCookbook = createCookbookHandlers(bobCtx);
    const bobItem = createCookbookItemHandlers(bobCtx);

    const patchCookbook = (
      handlers: ReturnType<typeof createCookbookItemHandlers>,
      id: string,
      payload: unknown,
    ) =>
      handlers.PATCH(
        new Request(`http://localhost/api/cookbook/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        { params: Promise.resolve({ id }) },
      );

    // Guest cannot toggle publish
    expect(
      (await patchCookbook(guestItem, adaCustom.id, { isPublic: true })).status,
    ).toBe(401);

    // Invalid publish flag returns 400
    expect(
      (await patchCookbook(adaItem, adaCustom.id, { isPublic: "yes" })).status,
    ).toBe(400);

    // Ada publishes her custom recipe -> visible on /api/catalog and /api/catalog/[id]
    const publishRes = await patchCookbook(adaItem, adaCustom.id, {
      isPublic: true,
    });
    expect(publishRes.status).toBe(200);
    const publishedBody = (await publishRes.json()) as { recipe: Recipe };
    expect(publishedBody.recipe.isPublic).toBe(true);

    const catalogRes = await catalogGet(
      new Request("http://localhost/api/catalog?q=Ada+Rosemary"),
    );
    expect(catalogRes.status).toBe(200);
    const catalogBody = (await catalogRes.json()) as { items: Recipe[] };
    expect(catalogBody.items.map((r) => r.id)).toEqual([adaCustom.id]);
    expect(catalogBody.items[0].authorName).toBe("Chef Ada");

    const detailRes = await catalogDetailGet(
      new Request(`http://localhost/api/catalog/${adaCustom.id}`),
      { params: Promise.resolve({ id: adaCustom.id }) },
    );
    expect(detailRes.status).toBe(200);

    // Bob cannot unpublish Ada's recipe
    expect(
      (await patchCookbook(bobItem, adaCustom.id, { isPublic: false })).status,
    ).toBe(403);

    // Bob saves a snapshot copy and cannot re-publish it
    const saveRes = await bobCookbook.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceRecipeId: adaCustom.id }),
      }),
    );
    expect(saveRes.status).toBe(201);
    const bobSaved = ((await saveRes.json()) as { recipe: Recipe }).recipe;

    expect(
      (await patchCookbook(bobItem, bobSaved.id, { isPublic: true })).status,
    ).toBe(403);

    // Ada unpublishes -> removed from Catalog, intact in Ada's Cookbook and Bob's snapshot
    const unpublishRes = await patchCookbook(adaItem, adaCustom.id, {
      isPublic: false,
    });
    expect(unpublishRes.status).toBe(200);

    expect(
      (
        await catalogDetailGet(
          new Request(`http://localhost/api/catalog/${adaCustom.id}`),
          { params: Promise.resolve({ id: adaCustom.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await adaItem.GET(
          new Request(`http://localhost/api/cookbook/${adaCustom.id}`),
          { params: Promise.resolve({ id: adaCustom.id }) },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await bobItem.GET(
          new Request(`http://localhost/api/cookbook/${bobSaved.id}`),
          { params: Promise.resolve({ id: bobSaved.id }) },
        )
      ).status,
    ).toBe(200);
  });

  it("creates custom variations with sourceRecipeId via POST /api/cookbook without conflating them with saved_copy", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const adaCtx = () => Promise.resolve(makeContextForUser(store, ada));
    const adaCookbook = createCookbookHandlers(adaCtx);

    const catalogId = BASELINE_CATALOG_RECIPES[0].id;
    const variationRes = await adaCookbook.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${BASELINE_CATALOG_RECIPES[0].title} (Variation)`,
          summary: "Adapted with maple",
          servings: 2,
          prepMinutes: 10,
          cookMinutes: 5,
          ingredients: [{ name: "Oats", amount: 1, unit: "cup" }],
          instructions: [{ stepNumber: 1, text: "Mix and chill." }],
          sourceRecipeId: catalogId,
        }),
      }),
    );

    expect(variationRes.status).toBe(201);
    const { recipe } = (await variationRes.json()) as { recipe: Recipe };
    expect(recipe.source).toBe("custom");
    expect(recipe.isPublic).toBe(false);
    expect(recipe.sourceRecipeId).toBe(catalogId);
    expect(recipe.cookMinutes).toBe(5);
    expect(recipe.adaptedFrom).toEqual({
      id: catalogId,
      title: BASELINE_CATALOG_RECIPES[0].title,
    });

    // Rejects unknown sourceRecipeId with 404
    const missingRes = await adaCookbook.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Bad Variation",
          servings: 2,
          ingredients: [{ name: "Oats", amount: 1, unit: "cup" }],
          instructions: [{ stepNumber: 1, text: "Mix." }],
          sourceRecipeId: "missing-id",
        }),
      }),
    );
    expect(missingRes.status).toBe(404);
  });
});
