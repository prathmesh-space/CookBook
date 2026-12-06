import { describe, expect, it } from "vitest";
import type { Recipe } from "@/lib/domain/types";
import {
  buildCatalogSearchParams,
  parseCatalogSearchParams,
  queryCatalogRecipes,
  redactPublicCatalogRecipe,
} from "@/lib/recipes/catalog";

function makeRecipe(overrides: Partial<Recipe>): Recipe {
  return {
    id: "recipe-1",
    ownerId: null,
    source: "curated",
    isPublic: true,
    authorName: "CookBook Test Kitchen",
    title: "Sample Recipe",
    summary: "Tasty dish",
    cuisines: ["American"],
    mealSlots: ["dinner"],
    dietTags: [],
    intolerances: [],
    servings: 2,
    prepMinutes: 20,
    imageUrl: null,
    ingredients: [{ name: "olive oil", amount: 1, unit: "tbsp" }],
    instructions: [{ stepNumber: 1, text: "Cook thoroughly." }],
    nutritionPerServing: {
      calories: 300,
      proteinG: 15,
      carbsG: 30,
      fatG: 10,
      sugarG: 4,
      source: "estimated",
    },
    createdAt: "2026-11-10T00:00:00.000Z",
    updatedAt: "2026-11-10T00:00:00.000Z",
    ...overrides,
  };
}

const SAMPLE_RECIPES: Recipe[] = [
  makeRecipe({
    id: "r1",
    title: "Berry Overnight Oats",
    summary: "Yogurt oats with mixed berries",
    cuisines: ["American"],
    mealSlots: ["breakfast"],
    dietTags: ["vegetarian"],
    intolerances: ["dairy"],
    ingredients: [
      { name: "rolled oats", amount: 1, unit: "cup" },
      { name: "plain yogurt", amount: 0.5, unit: "cup" },
    ],
    createdAt: "2026-11-15T00:00:00.000Z",
  }),
  makeRecipe({
    id: "r2",
    title: "Mediterranean Chickpea Bowl",
    summary: "Spiced chickpeas with cucumber and tahini",
    cuisines: ["Mediterranean"],
    mealSlots: ["lunch"],
    dietTags: ["vegan", "vegetarian", "gluten-free", "dairy-free"],
    intolerances: ["sesame"],
    ingredients: [
      { name: "chickpeas", amount: 2, unit: "cups" },
      { name: "tahini", amount: 2, unit: "tbsp" },
    ],
    createdAt: "2026-11-14T00:00:00.000Z",
  }),
  makeRecipe({
    id: "r3",
    title: "Tuscan White Bean Soup",
    summary: "Hearty cannellini beans and tuscan kale",
    cuisines: ["Italian"],
    mealSlots: ["lunch", "dinner"],
    dietTags: ["vegan", "vegetarian", "gluten-free", "dairy-free"],
    intolerances: [],
    ingredients: [
      { name: "cannellini beans", amount: 2, unit: "cups" },
      { name: "kale", amount: 3, unit: "cups" },
    ],
    createdAt: "2026-11-13T00:00:00.000Z",
  }),
  makeRecipe({
    id: "r4",
    title: "Private Family Lasagna",
    ownerId: "user-1",
    source: "custom",
    isPublic: false,
    cuisines: ["Italian"],
    mealSlots: ["dinner"],
    dietTags: ["vegetarian"],
    intolerances: ["dairy", "gluten"],
    createdAt: "2026-11-16T00:00:00.000Z",
  }),
];

describe("Catalog filtering, search, pagination, and URL params", () => {
  it("returns mode random_picks with up to 6 public recipes (curated and community) when query and filters are empty", () => {
    const manyPublic: Recipe[] = [
      ...SAMPLE_RECIPES,
      ...Array.from({ length: 7 }, (_, i) =>
        makeRecipe({
          id: `extra-${i + 1}`,
          source: i % 2 === 0 ? "custom" : "curated",
          ownerId: i % 2 === 0 ? `user-${i + 1}` : null,
          title: `Extra Public Dish ${i + 1}`,
          isPublic: true,
        }),
      ),
    ];

    const picks = queryCatalogRecipes(manyPublic);
    expect(picks.mode).toBe("random_picks");
    expect(picks.items).toHaveLength(6);
    expect(picks.totalCount).toBe(10);
    expect(picks.totalPages).toBe(1);
    expect(picks.page).toBe(1);
    expect(picks.items.every((r) => r.isPublic)).toBe(true);
    expect(new Set(picks.items.map((r) => r.id)).size).toBe(6);
    expect(picks.items.some((r) => r.id === "r4")).toBe(false);
  });

  it("excludes non-public recipes unconditionally and matches keyword queries across title and ingredients in search mode", () => {
    const allPublic = queryCatalogRecipes(SAMPLE_RECIPES, { mode: "search" });
    expect(allPublic.mode).toBe("search");
    expect(allPublic.items.map((r) => r.id)).toEqual(["r1", "r2", "r3"]);
    expect(allPublic.totalCount).toBe(3);

    const byIngredient = queryCatalogRecipes(SAMPLE_RECIPES, {
      query: "tahini",
    });
    expect(byIngredient.mode).toBe("search");
    expect(byIngredient.items.map((r) => r.id)).toEqual(["r2"]);

    const multiToken = queryCatalogRecipes(SAMPLE_RECIPES, {
      query: "kale tuscan",
    });
    expect(multiToken.items.map((r) => r.id)).toEqual(["r3"]);

    const privateSearch = queryCatalogRecipes(SAMPLE_RECIPES, {
      query: "Lasagna",
    });
    expect(privateSearch.items).toEqual([]);
    expect(privateSearch.totalCount).toBe(0);
    expect(privateSearch.totalPages).toBe(0);
  });

  it("combines diet inclusions, intolerance exclusions, cuisine, and Meal Slot filters", () => {
    const veganWithoutSesame = queryCatalogRecipes(SAMPLE_RECIPES, {
      diets: ["vegan", "gluten-free"],
      intolerances: ["sesame"],
    });
    expect(veganWithoutSesame.items.map((r) => r.id)).toEqual(["r3"]);

    const lunchVegetarianDairyFree = queryCatalogRecipes(SAMPLE_RECIPES, {
      mealSlots: ["lunch"],
      diets: ["vegetarian"],
      intolerances: ["dairy"],
    });
    expect(lunchVegetarianDairyFree.items.map((r) => r.id)).toEqual(["r2", "r3"]);

    const italianOrAmericanBreakfast = queryCatalogRecipes(SAMPLE_RECIPES, {
      cuisines: ["Italian", "American"],
      mealSlots: ["breakfast"],
    });
    expect(italianOrAmericanBreakfast.items.map((r) => r.id)).toEqual(["r1"]);
  });

  it("paginates deterministically in search mode and clamps out-of-range page numbers", () => {
    const page1 = queryCatalogRecipes(SAMPLE_RECIPES, {
      mode: "search",
      page: 1,
      pageSize: 2,
    });
    expect(page1.mode).toBe("search");
    expect(page1.items.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(page1.page).toBe(1);
    expect(page1.totalPages).toBe(2);
    expect(page1.totalCount).toBe(3);

    const page2 = queryCatalogRecipes(SAMPLE_RECIPES, {
      page: 2,
      pageSize: 2,
    });
    expect(page2.mode).toBe("search");
    expect(page2.items.map((r) => r.id)).toEqual(["r3"]);
    expect(page2.page).toBe(2);

    const clampedHigh = queryCatalogRecipes(SAMPLE_RECIPES, {
      page: 99,
      pageSize: 2,
    });
    expect(clampedHigh.page).toBe(2);
    expect(clampedHigh.items.map((r) => r.id)).toEqual(["r3"]);

    const clampedLow = queryCatalogRecipes(SAMPLE_RECIPES, {
      mode: "search",
      page: -3,
      pageSize: 2,
    });
    expect(clampedLow.page).toBe(1);
    expect(clampedLow.items.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("serializes and parses Catalog URL search params cleanly", () => {
    const params = buildCatalogSearchParams({
      query: "  salmon ",
      diets: ["gluten-free", "high-protein"],
      intolerances: ["dairy", "peanut"],
      cuisines: ["Nordic"],
      mealSlots: ["dinner"],
      page: 2,
    });

    expect(params.toString()).toBe(
      "q=salmon&diet=gluten-free&diet=high-protein&exclude=dairy&exclude=peanut&cuisine=Nordic&slot=dinner&page=2",
    );

    const parsed = parseCatalogSearchParams(params);
    expect(parsed).toEqual({
      query: "salmon",
      diets: ["gluten-free", "high-protein"],
      intolerances: ["dairy", "peanut"],
      cuisines: ["Nordic"],
      mealSlots: ["dinner"],
      page: 2,
      pageSize: 6,
    });

    const parsedObject = parseCatalogSearchParams({
      q: "oats",
      slot: ["breakfast", "invalid-slot"],
      page: "not-a-number",
    });
    expect(parsedObject).toEqual({
      query: "oats",
      diets: [],
      intolerances: [],
      cuisines: [],
      mealSlots: ["breakfast"],
      page: 1,
      pageSize: 6,
    });
  });

  it("redactPublicCatalogRecipe strips ownerId and isFavorite while preserving cookMinutes, adaptedFrom, and authorUsername", () => {
    const recipe = makeRecipe({
      id: "pub-custom-1",
      ownerId: "secret-owner-uuid",
      source: "custom",
      isPublic: true,
      authorName: "Chef Ada",
      authorUsername: "chef_ada",
      authorAvatarUrl: "https://example.com/ada.png",
      cookMinutes: 25,
      adaptedFrom: { id: "orig-1", title: "Original Dish" },
      isFavorite: true,
    });

    const redacted = redactPublicCatalogRecipe(recipe);

    expect(redacted.ownerId).toBeNull();
    expect("isFavorite" in redacted).toBe(false);
    expect(redacted.cookMinutes).toBe(25);
    expect(redacted.adaptedFrom).toEqual({ id: "orig-1", title: "Original Dish" });
    expect(redacted.authorName).toBe("Chef Ada");
    expect(redacted.authorUsername).toBe("chef_ada");
    expect(redacted.authorAvatarUrl).toBe("https://example.com/ada.png");
  });
});
