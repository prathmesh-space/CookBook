import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createCatalogGetHandler } from "@/app/api/catalog/route";
import { createCatalogRecipeGetHandler } from "@/app/api/catalog/[id]/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { Recipe } from "@/lib/domain/types";

function makeRouteContext(recipes: Recipe[]): CookBookRouteContext {
  const app = createCookBookApp(createInMemoryPersistenceAdapter({ recipes }));
  return {
    app,
    applyCookies(response: NextResponse) {
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    },
  };
}

describe("Catalog API Route Handlers", () => {
  it("returns mode random_picks with 6 public recipes (curated + community) and totalCount when unfiltered", async () => {
    const communityRecipe: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "community-public-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: true,
      title: "Community Sourdough Toast",
    };
    const privateRecipe: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "private-recipe-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      title: "Hidden Private Oats",
    };

    const handler = createCatalogGetHandler(async () =>
      makeRouteContext([
        ...BASELINE_CATALOG_RECIPES,
        communityRecipe,
        privateRecipe,
      ]),
    );

    const response = await handler(new Request("http://localhost/api/catalog"));
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.mode).toBe("random_picks");
    expect(body.items).toHaveLength(6);
    expect(body.totalCount).toBe(BASELINE_CATALOG_RECIPES.length + 1);
    expect(body.totalPages).toBe(1);
    expect(body.items.every((recipe: Recipe) => recipe.isPublic)).toBe(true);
    expect(body.items.every((recipe: Recipe) => recipe.ownerId === null)).toBe(
      true,
    );
    expect(
      body.items.some((recipe: Recipe) => recipe.id === "private-recipe-1"),
    ).toBe(false);
  });

  it("serves anonymous filtered and paginated Catalog results via GET /api/catalog", async () => {
    const privateRecipe: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "private-recipe-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      title: "Hidden Private Oats",
    };

    const handler = createCatalogGetHandler(async () =>
      makeRouteContext([...BASELINE_CATALOG_RECIPES, privateRecipe]),
    );

    const response = await handler(
      new Request(
        "http://localhost/api/catalog?diet=vegan&diet=gluten-free&exclude=sesame&slot=dinner&page=1&pageSize=4",
      ),
    );
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.mode).toBe("search");
    expect(body.items.length).toBeGreaterThan(0);
    expect(
      body.items.every(
        (recipe: Recipe) =>
          recipe.isPublic &&
          recipe.dietTags.includes("vegan") &&
          recipe.dietTags.includes("gluten-free") &&
          !(recipe.intolerances ?? []).includes("sesame") &&
          recipe.mealSlots.includes("dinner"),
      ),
    ).toBe(true);
    expect(
      body.items.every((recipe: Recipe) => recipe.ownerId === null),
    ).toBe(true);
    expect(
      body.items.some((recipe: Recipe) => recipe.id === "private-recipe-1"),
    ).toBe(false);
  });

  it("returns full public Recipe details via GET /api/catalog/[id] and 404 for private or unknown IDs", async () => {
    const privateRecipe: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "private-recipe-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      title: "Hidden Private Recipe",
    };

    const handler = createCatalogRecipeGetHandler(async () =>
      makeRouteContext([...BASELINE_CATALOG_RECIPES, privateRecipe]),
    );

    const publicId = BASELINE_CATALOG_RECIPES[0].id;
    const found = await handler(
      new Request(`http://localhost/api/catalog/${publicId}`),
      { params: Promise.resolve({ id: publicId }) },
    );
    expect(found.status).toBe(200);
    const foundBody = await found.json();
    expect(foundBody.recipe.id).toBe(publicId);
    expect(foundBody.recipe.instructions.length).toBeGreaterThan(0);

    const hidden = await handler(
      new Request("http://localhost/api/catalog/private-recipe-1"),
      { params: Promise.resolve({ id: "private-recipe-1" }) },
    );
    expect(hidden.status).toBe(404);

    const missing = await handler(
      new Request("http://localhost/api/catalog/missing-id"),
      { params: Promise.resolve({ id: "missing-id" }) },
    );
    expect(missing.status).toBe(404);
  });
});
