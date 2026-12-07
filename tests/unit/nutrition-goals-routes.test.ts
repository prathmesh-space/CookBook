// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createNutritionGoalHandlers } from "@/app/api/nutrition-goals/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import type { UserProfile } from "@/lib/domain/types";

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

describe("Nutrition Goals API Route Handlers", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  it("rejects guest requests with 401", async () => {
    const store = createInMemoryStore();
    const guestCtx = () => Promise.resolve(makeContextForUser(store));
    const handlers = createNutritionGoalHandlers(guestCtx);

    const getRes = await handlers.GET(
      new Request("http://localhost/api/nutrition-goals"),
    );
    expect(getRes.status).toBe(401);

    const putRes = await handlers.PUT(
      new Request("http://localhost/api/nutrition-goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calories: 2000,
          proteinG: 150,
          carbsG: 200,
          fatG: 65,
          sugarG: 40,
        }),
      }),
    );
    expect(putRes.status).toBe(401);
  });

  it("validates non-negative Nutrition Goal payloads and rejects negative or malformed fields", async () => {
    const store = createInMemoryStore();
    const ctx = () => Promise.resolve(makeContextForUser(store, ada));
    const handlers = createNutritionGoalHandlers(ctx);

    const negativeRes = await handlers.PUT(
      new Request("http://localhost/api/nutrition-goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calories: 2000,
          proteinG: -10,
          carbsG: 200,
          fatG: 65,
          sugarG: 40,
        }),
      }),
    );
    expect(negativeRes.status).toBe(400);

    const nanRes = await handlers.PUT(
      new Request("http://localhost/api/nutrition-goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calories: "2000",
          proteinG: 100,
          carbsG: 200,
          fatG: 65,
          sugarG: 40,
        }),
      }),
    );
    expect(nanRes.status).toBe(400);
  });

  it("reads null initially, saves non-negative Nutrition Goals including zero, and returns saved values", async () => {
    const store = createInMemoryStore();
    const ctx = () => Promise.resolve(makeContextForUser(store, ada));
    const handlers = createNutritionGoalHandlers(ctx);

    const initialRes = await handlers.GET(
      new Request("http://localhost/api/nutrition-goals"),
    );
    expect(initialRes.status).toBe(200);
    expect(await initialRes.json()).toEqual({ goal: null });

    const saveRes = await handlers.PUT(
      new Request("http://localhost/api/nutrition-goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calories: 1900,
          proteinG: 145,
          carbsG: 210,
          fatG: 0,
          sugarG: 0,
        }),
      }),
    );
    expect(saveRes.status).toBe(200);
    const saveBody = await saveRes.json();
    expect(saveBody.goal).toMatchObject({
      userId: ada.id,
      calories: 1900,
      proteinG: 145,
      carbsG: 210,
      fatG: 0,
      sugarG: 0,
    });

    const getAfterRes = await handlers.GET(
      new Request("http://localhost/api/nutrition-goals"),
    );
    expect(getAfterRes.status).toBe(200);
    const getAfterBody = await getAfterRes.json();
    expect(getAfterBody.goal).toMatchObject({
      calories: 1900,
      proteinG: 145,
      carbsG: 210,
      fatG: 0,
      sugarG: 0,
    });
  });
});
