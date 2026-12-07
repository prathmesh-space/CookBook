// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createGroceryListHandlers } from "@/app/api/grocery-list/route";
import { createGroceryListItemHandlers } from "@/app/api/grocery-list/[id]/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { GroceryItem, UserProfile } from "@/lib/domain/types";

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

describe("Grocery List API Route Handlers", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };
  const bob: UserProfile = {
    id: "user-bob",
    email: "bob@example.com",
    displayName: "Chef Bob",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  it("rejects guest requests with 401 across all Grocery List endpoints", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const guestCtx = () => Promise.resolve(makeContextForUser(store));
    const listHandlers = createGroceryListHandlers(guestCtx);
    const itemHandlers = createGroceryListItemHandlers(guestCtx);

    expect(
      (await listHandlers.GET(new Request("http://localhost/api/grocery-list")))
        .status,
    ).toBe(401);

    expect(
      (
        await listHandlers.POST(
          new Request("http://localhost/api/grocery-list", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "manual", name: "Sea salt" }),
          }),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await listHandlers.DELETE(
          new Request("http://localhost/api/grocery-list", {
            method: "DELETE",
          }),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await itemHandlers.PATCH(
          new Request("http://localhost/api/grocery-list/item-1", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checked: true }),
          }),
          { params: Promise.resolve({ id: "item-1" }) },
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await itemHandlers.DELETE(
          new Request("http://localhost/api/grocery-list/item-1", {
            method: "DELETE",
          }),
          { params: Promise.resolve({ id: "item-1" }) },
        )
      ).status,
    ).toBe(401);
  });

  it("validates payloads and supports recipe push, meal-plan push, manual item, toggle, clear checked, delete, and user isolation", async () => {
    const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
    const adaCtx = () => Promise.resolve(makeContextForUser(store, ada));
    const bobCtx = () => Promise.resolve(makeContextForUser(store, bob));
    const adaList = createGroceryListHandlers(adaCtx);
    const adaItem = createGroceryListItemHandlers(adaCtx);
    const bobItem = createGroceryListItemHandlers(bobCtx);

    // Invalid payload returns 400
    const badRes = await adaList.POST(
      new Request("http://localhost/api/grocery-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "manual", name: "" }),
      }),
    );
    expect(badRes.status).toBe(400);

    // Push Recipe scaled to 4 servings (base 2)
    const oats = BASELINE_CATALOG_RECIPES[0];
    const recipeRes = await adaList.POST(
      new Request("http://localhost/api/grocery-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "recipe",
          recipeId: oats.id,
          targetServings: 4,
        }),
      }),
    );
    expect(recipeRes.status).toBe(201);
    const recipeBody = (await recipeRes.json()) as { items: GroceryItem[] };
    const oatsEntry = recipeBody.items.find((i) => i.name === "rolled oats");
    expect(oatsEntry?.amount).toBe(2);

    // Schedule a meal for Ada and push Meal Plan range
    const adaApp = makeContextForUser(store, ada).app;
    await adaApp.scheduleMeal({
      planDates: ["2026-12-01"],
      mealSlot: "breakfast",
      recipeId: oats.id,
      servingsMultiplier: 1,
    });

    const planRes = await adaList.POST(
      new Request("http://localhost/api/grocery-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "meal_plan",
          startDate: "2026-12-01",
          endDate: "2026-12-02",
        }),
      }),
    );
    expect(planRes.status).toBe(201);
    const planBody = (await planRes.json()) as {
      items: GroceryItem[];
      mealCount?: number;
    };
    expect(planBody.mealCount).toBe(1);
    expect(
      planBody.items.find((i) => i.name === "rolled oats")?.amount,
    ).toBe(2.5);

    // Add manual item
    const manualRes = await adaList.POST(
      new Request("http://localhost/api/grocery-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual",
          name: "Paper towels",
          amount: null,
          unit: "",
        }),
      }),
    );
    expect(manualRes.status).toBe(201);
    const manualBody = (await manualRes.json()) as { items: GroceryItem[] };
    const towels = manualBody.items.find((i) => i.name === "Paper towels")!;

    // Bob cannot toggle or delete Ada's item -> 404
    const bobPatch = await bobItem.PATCH(
      new Request(`http://localhost/api/grocery-list/${towels.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checked: true }),
      }),
      { params: Promise.resolve({ id: towels.id }) },
    );
    expect(bobPatch.status).toBe(404);

    // Ada checks off rolled oats, clears checked, and deletes Paper towels
    const patchRes = await adaItem.PATCH(
      new Request(`http://localhost/api/grocery-list/${oatsEntry!.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checked: true }),
      }),
      { params: Promise.resolve({ id: oatsEntry!.id }) },
    );
    expect(patchRes.status).toBe(200);
    expect(((await patchRes.json()) as { item: GroceryItem }).item.checked).toBe(
      true,
    );

    const clearRes = await adaList.DELETE(
      new Request("http://localhost/api/grocery-list", { method: "DELETE" }),
    );
    expect(clearRes.status).toBe(200);
    expect(await clearRes.json()).toEqual({ deletedCount: 1 });

    const delItemRes = await adaItem.DELETE(
      new Request(`http://localhost/api/grocery-list/${towels.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: towels.id }) },
    );
    expect(delItemRes.status).toBe(200);

    const finalGet = await adaList.GET(
      new Request("http://localhost/api/grocery-list"),
    );
    expect(finalGet.status).toBe(200);
    const finalBody = (await finalGet.json()) as { items: GroceryItem[] };
    expect(
      finalBody.items.some(
        (i) => i.id === oatsEntry!.id || i.id === towels.id,
      ),
    ).toBe(false);
  });
});
