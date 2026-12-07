// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createAiRecommendHandlers } from "@/app/api/ai/recommend/route";
import { createCookbookHandlers } from "@/app/api/cookbook/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { UserProfile } from "@/lib/domain/types";
import { createInMemoryUsdaFoodCache } from "@/lib/nutrition/cache";
import { createFixtureCulinaryProvider, type CulinaryProviders } from "@/lib/nutrition/providers";
import { createCulinaryNutritionService } from "@/lib/nutrition/usda";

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

describe("POST /api/ai/recommend and AI Recipe saving", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: ["vegetarian"],
  };

  it("rejects guest requests with 401 unauthorized", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const handlers = createAiRecommendHandlers({
      resolveContext: () => Promise.resolve(makeContextForUser(store)),
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealSlot: "dinner" }),
      }),
    );

    expect(res.status).toBe(401);
  });

  it("validates request body and returns 400 on invalid mealSlot", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const handlers = createAiRecommendHandlers({
      resolveContext: () => Promise.resolve(makeContextForUser(store, ada)),
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealSlot: "brunch" }),
      }),
    );

    expect(res.status).toBe(400);
  });

  it("generates an AI Recipe draft with cover URL, steps, and USDA nutrition, then saves as source=ai", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const fixture = createFixtureCulinaryProvider();
    const cache = createInMemoryUsdaFoodCache(store.usdaFoodCache);
    const nutritionService = createCulinaryNutritionService({
      providers: fixture,
      cache,
    });

    let capturedPrompt = "";
    const providers: CulinaryProviders = {
      ...fixture,
      async generateAiRecipe(prompt: string) {
        capturedPrompt = prompt;
        return fixture.generateAiRecipe!(prompt);
      },
    };

    const userApp = createCookBookApp(
      createInMemoryPersistenceAdapter({
        store,
        session: { user: ada },
      }),
    );
    await userApp.saveRecipeToCookbook(BASELINE_CATALOG_RECIPES[0].id);

    const handlers = createAiRecommendHandlers({
      resolveContext: () => Promise.resolve(makeContextForUser(store, ada)),
      resolveProviders: () => providers,
      resolveNutritionService: () => Promise.resolve(nutritionService),
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealSlot: "lunch",
          pantryIngredients: ["chickpeas", "spinach"],
          dietTags: ["vegan"],
          macroTargets: { maxCalories: 600 },
        }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(capturedPrompt).toContain(BASELINE_CATALOG_RECIPES[0].title);
    expect(capturedPrompt).toContain("vegetarian");
    expect(body.recipe.title).toBe("Lemon Herb Chickpea Bowl");
    expect(body.recipe.imageUrl).toBe("/images/recipes/chickpea-herb-bowl.svg");
    expect(body.recipe.instructions.length).toBeGreaterThan(0);
    expect(body.recipe.nutritionPerServing).not.toBeNull();
    expect(body.recipe.nutritionPerServing.source).toBe("usda");

    const cookbookHandlers = createCookbookHandlers(() =>
      Promise.resolve(makeContextForUser(store, ada)),
    );
    const saveRes = await cookbookHandlers.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...body.recipe,
          source: "ai",
        }),
      }),
    );

    expect(saveRes.status).toBe(201);
    const savedBody = await saveRes.json();
    expect(savedBody.recipe.source).toBe("ai");
    expect(savedBody.recipe.imageUrl).toBe("/images/recipes/chickpea-herb-bowl.svg");
    expect(savedBody.recipe.nutritionPerServing.source).toBe("usda");
  });

  it("returns explicit error when AI model outputs malformed JSON", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const fixture = createFixtureCulinaryProvider();
    const cache = createInMemoryUsdaFoodCache(store.usdaFoodCache);
    const nutritionService = createCulinaryNutritionService({
      providers: fixture,
      cache,
    });

    const handlers = createAiRecommendHandlers({
      resolveContext: () => Promise.resolve(makeContextForUser(store, ada)),
      resolveProviders: () => ({
        ...fixture,
        async generateAiRecipe() {
          return "not valid json at all";
        },
      }),
      resolveNutritionService: () => Promise.resolve(nutritionService),
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/ai/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealSlot: "dinner" }),
      }),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.message).toMatch(/invalid recipe/i);
  });
});
