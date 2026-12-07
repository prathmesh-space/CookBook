// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createNutritionComputeHandlers } from "@/app/api/nutrition/compute/route";
import { createNutritionSearchHandlers } from "@/app/api/nutrition/search/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import type { UserProfile } from "@/lib/domain/types";
import { createInMemoryUsdaFoodCache } from "@/lib/nutrition/cache";
import { createFixtureCulinaryProvider } from "@/lib/nutrition/providers";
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

describe("Nutrition API Route Handlers", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  function makeService(store: ReturnType<typeof createInMemoryStore>) {
    return createCulinaryNutritionService({
      providers: createFixtureCulinaryProvider(),
      cache: createInMemoryUsdaFoodCache(store.usdaFoodCache),
    });
  }

  it("rejects guest requests with 401 unauthorized", async () => {
    const store = createInMemoryStore();
    const guestCtx = () => Promise.resolve(makeContextForUser(store));
    const search = createNutritionSearchHandlers({
      resolveContext: guestCtx,
      resolveService: () => Promise.resolve(makeService(store)),
    });
    const compute = createNutritionComputeHandlers({
      resolveContext: guestCtx,
      resolveService: () => Promise.resolve(makeService(store)),
    });

    const searchRes = await search.GET(
      new Request("http://localhost/api/nutrition/search?q=oats"),
    );
    expect(searchRes.status).toBe(401);

    const computeRes = await compute.POST(
      new Request("http://localhost/api/nutrition/compute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          servings: 2,
          ingredients: [{ name: "rolled oats", amount: 100, unit: "g" }],
        }),
      }),
    );
    expect(computeRes.status).toBe(401);
  });

  it("searches USDA foods and computes per-serving macros for signed-in users with validation", async () => {
    const store = createInMemoryStore();
    const adaCtx = () => Promise.resolve(makeContextForUser(store, ada));
    const search = createNutritionSearchHandlers({
      resolveContext: adaCtx,
      resolveService: () => Promise.resolve(makeService(store)),
    });
    const compute = createNutritionComputeHandlers({
      resolveContext: adaCtx,
      resolveService: () => Promise.resolve(makeService(store)),
    });

    const emptyQueryRes = await search.GET(
      new Request("http://localhost/api/nutrition/search?q="),
    );
    expect(emptyQueryRes.status).toBe(400);

    const searchRes = await search.GET(
      new Request("http://localhost/api/nutrition/search?q=oats"),
    );
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      foods: Array<{ fdcId: number; description: string }>;
    };
    expect(searchBody.foods[0].fdcId).toBe(173904);
    expect(store.usdaFoodCache.has(173904)).toBe(true);

    const invalidCompute = await compute.POST(
      new Request("http://localhost/api/nutrition/compute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          servings: 0,
          ingredients: [],
        }),
      }),
    );
    expect(invalidCompute.status).toBe(400);

    const computeRes = await compute.POST(
      new Request("http://localhost/api/nutrition/compute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          servings: 2,
          ingredients: [
            { name: "rolled oats", amount: 100, unit: "g", usdaFdcId: 173904 },
          ],
        }),
      }),
    );
    expect(computeRes.status).toBe(200);
    const computeBody = (await computeRes.json()) as {
      nutritionPerServing: { calories: number; proteinG: number; source: string };
    };
    expect(computeBody.nutritionPerServing.calories).toBe(190);
    expect(computeBody.nutritionPerServing.proteinG).toBe(6.6);
    expect(computeBody.nutritionPerServing.source).toBe("usda");
  });
});
