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
    dishTypes: ["breakfast"],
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

describe("AppBackend (in-memory adapter)", () => {
  it("reports service readiness and public Catalog count", async () => {
    const backend = createInMemoryAppBackend({
      recipes: [
        makeRecipe({ id: "pub-1", isPublic: true }),
        makeRecipe({
          id: "priv-1",
          ownerId: "user-1",
          source: "custom",
          isPublic: false,
        }),
      ],
    });

    const health = await backend.checkHealth();

    expect(health).toEqual({
      status: "ready",
      adapter: "in-memory",
      catalogCount: 1,
    });
  });

  it("returns null session for anonymous visitors and returns profile when signed in", async () => {
    const anonymousBackend = createInMemoryAppBackend();
    expect(await anonymousBackend.getSession()).toBeNull();

    const signedInBackend = createInMemoryAppBackend({
      session: {
        user: {
          id: "user-1",
          email: "cook@example.com",
          displayName: "Chef Ada",
          avatarUrl: null,
          dietaryPreferences: ["vegetarian"],
        },
      },
    });

    const session = await signedInBackend.getSession();
    expect(session).toEqual({
      user: {
        id: "user-1",
        email: "cook@example.com",
        displayName: "Chef Ada",
        avatarUrl: null,
        dietaryPreferences: ["vegetarian"],
      },
    });

    // Mutating returned object must not corrupt adapter state
    session!.user.dietaryPreferences.push("vegan");
    const refetched = await signedInBackend.getSession();
    expect(refetched?.user.dietaryPreferences).toEqual(["vegetarian"]);
  });

  it("lists only public Catalog recipes and excludes private Cookbook recipes", async () => {
    const backend = createInMemoryAppBackend({
      session: {
        user: {
          id: "user-1",
          email: "cook@example.com",
          displayName: "Chef Ada",
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
      recipes: [
        makeRecipe({ id: "curated-1", title: "Public Curated", isPublic: true }),
        makeRecipe({
          id: "published-1",
          ownerId: "user-2",
          source: "custom",
          title: "Community Published",
          isPublic: true,
        }),
        makeRecipe({
          id: "private-1",
          ownerId: "user-1",
          source: "custom",
          title: "Private Draft",
          isPublic: false,
        }),
      ],
    });

    const catalog = await backend.listCatalogRecipes();

    expect(catalog.map((recipe) => recipe.id)).toEqual([
      "curated-1",
      "published-1",
    ]);

    catalog[0].title = "Mutated";
    const refetched = await backend.listCatalogRecipes();
    expect(refetched[0].title).toBe("Public Curated");
  });

  it("enforces public-or-owner visibility in getRecipeById", async () => {
    const recipes = [
      makeRecipe({ id: "pub-1", isPublic: true, ownerId: "user-2" }),
      makeRecipe({ id: "priv-own", isPublic: false, ownerId: "user-1" }),
      makeRecipe({ id: "priv-other", isPublic: false, ownerId: "user-2" }),
    ];

    const anonymousBackend = createInMemoryAppBackend({ recipes });
    expect((await anonymousBackend.getRecipeById("pub-1"))?.id).toBe("pub-1");
    expect(await anonymousBackend.getRecipeById("priv-own")).toBeNull();
    expect(await anonymousBackend.getRecipeById("missing")).toBeNull();

    const user1Backend = createInMemoryAppBackend({
      session: {
        user: {
          id: "user-1",
          email: "ada@example.com",
          displayName: "Ada",
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
      recipes,
    });
    expect((await user1Backend.getRecipeById("priv-own"))?.id).toBe("priv-own");
    expect(await user1Backend.getRecipeById("priv-other")).toBeNull();
  });
});
