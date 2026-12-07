// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { createCookbookImportHandlers } from "@/app/api/cookbook/import/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import type { UserProfile } from "@/lib/domain/types";
import type { CulinaryNutritionService } from "@/lib/nutrition/usda";

function makeContext(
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
      return response;
    },
  };
}

describe("POST /api/cookbook/import", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  const mockUsdaNutritionService = (
    calories: number | null,
  ): CulinaryNutritionService => ({
    async searchIngredients() {
      return [];
    },
    async computeRecipeNutrition() {
      return {
        nutritionPerServing:
          calories === null
            ? null
            : {
                calories,
                proteinG: 12,
                carbsG: 40,
                fatG: 10,
                sugarG: 4,
                source: "usda",
              },
        resolvedIngredients: [],
        unresolvedIngredients: [],
      };
    },
  });

  it("rejects unauthenticated requests with 401", async () => {
    const store = createInMemoryStore();
    const handlers = createCookbookImportHandlers({
      resolveContext: async () => makeContext(store),
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/cookbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "url", url: "https://example.com/recipe" }),
      }),
    );

    expect(res.status).toBe(401);
  });

  it("extracts JSON-LD from URL and uses USDA nutrition when available, else falls back to JSON-LD nutrition", async () => {
    const store = createInMemoryStore();
    const htmlWithJsonLd = `
      <html><head><script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Recipe",
        "name": "Tomato Basil Soup",
        "prepTime": "PT10M",
        "cookTime": "PT20M",
        "recipeYield": "4",
        "recipeIngredient": ["4 cups tomatoes", "1 tbsp olive oil"],
        "recipeInstructions": ["Simmer tomatoes and blend."],
        "nutrition": { "@type": "NutritionInformation", "calories": "210 kcal", "proteinContent": "4 g" }
      }
      </script></head><body></body></html>
    `;

    const extractWithLlm = vi.fn();
    const usdaHandlers = createCookbookImportHandlers({
      resolveContext: async () => makeContext(store, ada),
      fetchHtml: async () => ({
        ok: true,
        html: htmlWithJsonLd,
        finalUrl: "https://blog.example.com/tomato-soup",
        contentType: "text/html",
      }),
      extractWithLlm,
      nutritionService: mockUsdaNutritionService(245),
    });

    const usdaRes = await usdaHandlers.POST(
      new Request("http://localhost/api/cookbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "url", url: "https://blog.example.com/tomato-soup" }),
      }),
    );

    expect(usdaRes.status).toBe(200);
    expect(extractWithLlm).not.toHaveBeenCalled();
    const usdaBody = await usdaRes.json();
    expect(usdaBody.extractionMethod).toBe("json_ld");
    expect(usdaBody.draft.title).toBe("Tomato Basil Soup");
    expect(usdaBody.draft.nutritionPerServing.calories).toBe(245);
    expect(usdaBody.draft.nutritionPerServing.source).toBe("usda");

    // Now test fallback to JSON-LD nutrition when USDA returns null
    const fallbackHandlers = createCookbookImportHandlers({
      resolveContext: async () => makeContext(store, ada),
      fetchHtml: async () => ({
        ok: true,
        html: htmlWithJsonLd,
        finalUrl: "https://blog.example.com/tomato-soup",
        contentType: "text/html",
      }),
      extractWithLlm,
      nutritionService: mockUsdaNutritionService(null),
    });

    const fallbackRes = await fallbackHandlers.POST(
      new Request("http://localhost/api/cookbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "url", url: "https://blog.example.com/tomato-soup" }),
      }),
    );

    expect(fallbackRes.status).toBe(200);
    const fallbackBody = await fallbackRes.json();
    expect(fallbackBody.draft.nutritionPerServing.calories).toBe(210);
    expect(fallbackBody.draft.nutritionPerServing.source).toBe("estimated");
  });

  it("falls back to extractWithLlm when page has no JSON-LD, and returns fetch_blocked on 403/WAF", async () => {
    const store = createInMemoryStore();

    const blockedHandlers = createCookbookImportHandlers({
      resolveContext: async () => makeContext(store, ada),
      fetchHtml: async () => ({
        ok: false,
        reason: "fetch_blocked",
        status: 403,
        message: "Blocked by site.",
      }),
      nutritionService: mockUsdaNutritionService(null),
    });

    const blockedRes = await blockedHandlers.POST(
      new Request("http://localhost/api/cookbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "url", url: "https://protected.example.com/recipe" }),
      }),
    );
    expect(blockedRes.status).toBe(422);
    const blockedBody = await blockedRes.json();
    expect(blockedBody.error.code).toBe("fetch_blocked");

    const llmHandlers = createCookbookImportHandlers({
      resolveContext: async () => makeContext(store, ada),
      fetchHtml: async () => ({
        ok: true,
        html: "<html><body><h1>Skillet Eggs</h1><p>2 eggs, 1 tbsp butter</p></body></html>",
        finalUrl: "https://plain.example.com/eggs",
        contentType: "text/html",
      }),
      extractWithLlm: async () =>
        JSON.stringify({
          isRecipeFound: true,
          title: "Skillet Eggs",
          servings: 1,
          prepMinutes: 2,
          cookMinutes: 5,
          ingredients: [{ name: "Eggs", amount: 2, unit: "whole" }],
          instructions: [{ text: "Fry eggs in butter." }],
        }),
      nutritionService: mockUsdaNutritionService(190),
    });

    const llmRes = await llmHandlers.POST(
      new Request("http://localhost/api/cookbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "url", url: "https://plain.example.com/eggs" }),
      }),
    );
    expect(llmRes.status).toBe(200);
    const llmBody = await llmRes.json();
    expect(llmBody.extractionMethod).toBe("llm");
    expect(llmBody.draft.title).toBe("Skillet Eggs");
    expect(llmBody.draft.sourceUrl).toBe("https://plain.example.com/eggs");
  });

  it("extracts from pasted text mode", async () => {
    const store = createInMemoryStore();
    const handlers = createCookbookImportHandlers({
      resolveContext: async () => makeContext(store, ada),
      extractWithLlm: async () =>
        JSON.stringify({
          isRecipeFound: true,
          title: "Pasted Pancakes",
          servings: 2,
          prepMinutes: 5,
          cookMinutes: 10,
          ingredients: [{ name: "Oats, rolled", amount: 100, unit: "g" }],
          instructions: [{ text: "Cook on griddle." }],
        }),
      nutritionService: mockUsdaNutritionService(320),
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/cookbook/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "text",
          text: "Pasted Pancakes\n100g rolled oats\nCook on griddle.",
          sourceUrl: "https://blocked.example.com/pancakes",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.extractionMethod).toBe("llm");
    expect(body.draft.title).toBe("Pasted Pancakes");
    expect(body.draft.sourceUrl).toBe("https://blocked.example.com/pancakes");
    expect(body.draft.nutritionPerServing.calories).toBe(320);
  });
});
