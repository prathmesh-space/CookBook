import { describe, expect, it } from "vitest";
import type { Recipe } from "@/lib/domain/types";
import {
  buildCookbookSearchParams,
  parseCookbookSearchParams,
  queryCookbookRecipes,
} from "@/lib/recipes/cookbook";

function makeCookbookRecipe(overrides: Partial<Recipe>): Recipe {
  return {
    id: "cookbook-1",
    ownerId: "user-1",
    source: "saved_copy",
    isPublic: false,
    sourceRecipeId: "catalog-1",
    authorName: "CookBook Test Kitchen",
    title: "Saved Berry Oats",
    summary: "Chilled rolled oats",
    cuisines: ["American"],
    mealSlots: ["breakfast"],
    dietTags: ["vegetarian"],
    intolerances: [],
    servings: 2,
    prepMinutes: 10,
    imageUrl: null,
    ingredients: [{ name: "rolled oats", amount: 1, unit: "cup" }],
    instructions: [{ stepNumber: 1, text: "Mix and chill." }],
    nutritionPerServing: null,
    isFavorite: false,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("Cookbook pure filtering, counts, and URL params", () => {
  const sampleRecipes: Recipe[] = [
    makeCookbookRecipe({
      id: "curated-ignored",
      ownerId: null,
      source: "curated",
      isPublic: true,
      title: "Curated Should Be Excluded",
      updatedAt: "2026-11-25T00:00:00.000Z",
    }),
    makeCookbookRecipe({
      id: "saved-1",
      source: "saved_copy",
      title: "Mediterranean Chickpea Bowl",
      authorName: "Chef Elena",
      ingredients: [{ name: "chickpeas", amount: 2, unit: "cups" }],
      isFavorite: true,
      updatedAt: "2026-11-24T00:00:00.000Z",
    }),
    makeCookbookRecipe({
      id: "custom-1",
      source: "custom",
      sourceRecipeId: null,
      authorName: "Chef Ada",
      title: "Grandma Tomato Soup",
      ingredients: [{ name: "san marzano tomatoes", amount: 3, unit: "cups" }],
      isFavorite: false,
      updatedAt: "2026-11-23T00:00:00.000Z",
    }),
    makeCookbookRecipe({
      id: "ai-1",
      source: "ai",
      sourceRecipeId: null,
      authorName: "AI Chef",
      title: "Ginger Tofu Skillet",
      ingredients: [{ name: "extra-firm tofu", amount: 300, unit: "g" }],
      isFavorite: true,
      updatedAt: "2026-11-22T00:00:00.000Z",
    }),
  ];

  it("unifies saved_copy, custom, and ai entries sorted by updatedAt desc and computes counts", () => {
    const result = queryCookbookRecipes(sampleRecipes);

    expect(result.items.map((r) => r.id)).toEqual([
      "saved-1",
      "custom-1",
      "ai-1",
    ]);
    expect(result.counts).toEqual({
      all: 3,
      savedCopy: 1,
      custom: 1,
      ai: 1,
      imported: 0,
      favorites: 2,
    });
  });

  it("filters by source, favoritesOnly, and multi-token keyword search while preserving overall counts", () => {
    const aiFavs = queryCookbookRecipes(sampleRecipes, {
      source: "ai",
      favoritesOnly: true,
      query: "tofu skillet",
    });

    expect(aiFavs.items.map((r) => r.id)).toEqual(["ai-1"]);
    expect(aiFavs.counts).toEqual({
      all: 3,
      savedCopy: 1,
      custom: 1,
      ai: 1,
      imported: 0,
      favorites: 2,
    });

    const authorSearch = queryCookbookRecipes(sampleRecipes, {
      query: "elena chickpeas",
    });
    expect(authorSearch.items.map((r) => r.id)).toEqual(["saved-1"]);
  });

  it("round-trips Cookbook URL search parameters safely", () => {
    const parsed = parseCookbookSearchParams({
      q: "  chickpea ",
      source: "saved_copy",
      favorites: "1",
    });
    expect(parsed).toEqual({
      query: "chickpea",
      source: "saved_copy",
      favoritesOnly: true,
    });

    const fallback = parseCookbookSearchParams({
      source: "curated",
      favorites: "false",
    });
    expect(fallback).toEqual({
      query: "",
      source: "all",
      favoritesOnly: false,
    });

    const params = buildCookbookSearchParams(parsed);
    expect(params.toString()).toBe("q=chickpea&source=saved_copy&favorites=1");
    expect(buildCookbookSearchParams(fallback).toString()).toBe("");
  });
});
