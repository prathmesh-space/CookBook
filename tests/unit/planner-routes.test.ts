// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createPlannerHandlers } from "@/app/api/planner/route";
import { createPlannerItemHandlers } from "@/app/api/planner/[id]/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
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

describe("Planner API Route Handlers", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  it("rejects guest requests with 401", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const guestCtx = () => Promise.resolve(makeContextForUser(store));

    const plannerHandlers = createPlannerHandlers(guestCtx);
    const item = createPlannerItemHandlers(guestCtx);

    expect(
      (
        await plannerHandlers.GET(
          new Request(
            "http://localhost/api/planner?startDate=2026-11-30&endDate=2026-12-06",
          ),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await plannerHandlers.POST(
          new Request("http://localhost/api/planner", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              planDate: "2026-11-30",
              mealSlot: "dinner",
              recipeId: BASELINE_CATALOG_RECIPES[0].id,
              servingsMultiplier: 1,
            }),
          }),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await item.PATCH(
          new Request("http://localhost/api/planner/some-id", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ servingsMultiplier: 2 }),
          }),
          { params: Promise.resolve({ id: "some-id" }) },
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await item.DELETE(
          new Request("http://localhost/api/planner/some-id", {
            method: "DELETE",
          }),
          { params: Promise.resolve({ id: "some-id" }) },
        )
      ).status,
    ).toBe(401);
  });

  it("validates query params for GET and body for POST", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const ctx = () => Promise.resolve(makeContextForUser(store, ada));

    const plannerHandlers = createPlannerHandlers(ctx);

    // Missing dates
    const badGet = await plannerHandlers.GET(
      new Request("http://localhost/api/planner"),
    );
    expect(badGet.status).toBe(400);

    // Invalid body
    const badPost = await plannerHandlers.POST(
      new Request("http://localhost/api/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mealSlot: "invalid-slot" }),
      }),
    );
    expect(badPost.status).toBe(400);
  });

  it("schedules, lists, updates, and removes meals through route handlers", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const ctx = () => Promise.resolve(makeContextForUser(store, ada));

    const plannerHandlers = createPlannerHandlers(ctx);
    const itemHandlers = createPlannerItemHandlers(ctx);
    const catalogId = BASELINE_CATALOG_RECIPES[0].id;

    // Schedule
    const postRes = await plannerHandlers.POST(
      new Request("http://localhost/api/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planDate: "2026-12-01",
          mealSlot: "dinner",
          recipeId: catalogId,
          servingsMultiplier: 2,
        }),
      }),
    );
    expect(postRes.status).toBe(201);
    const postBody = await postRes.json();
    expect(postBody.meals).toHaveLength(1);
    const mealId = postBody.meals[0].id;

    // List
    const getRes = await plannerHandlers.GET(
      new Request(
        "http://localhost/api/planner?startDate=2026-12-01&endDate=2026-12-07",
      ),
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.meals).toHaveLength(1);

    // Update
    const patchRes = await itemHandlers.PATCH(
      new Request(`http://localhost/api/planner/${mealId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servingsMultiplier: 3, mealSlot: "lunch" }),
      }),
      { params: Promise.resolve({ id: mealId }) },
    );
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.meal.servingsMultiplier).toBe(3);
    expect(patchBody.meal.mealSlot).toBe("lunch");

    // Remove
    const deleteRes = await itemHandlers.DELETE(
      new Request(`http://localhost/api/planner/${mealId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: mealId }) },
    );
    expect(deleteRes.status).toBe(200);

    // Verify empty
    const afterDelete = await plannerHandlers.GET(
      new Request(
        "http://localhost/api/planner?startDate=2026-12-01&endDate=2026-12-07",
      ),
    );
    const afterBody = await afterDelete.json();
    expect(afterBody.meals).toHaveLength(0);
  });
});
