// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createCookbookHandlers } from "@/app/api/cookbook/route";
import { createCookbookItemHandlers } from "@/app/api/cookbook/[id]/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import type { UserProfile } from "@/lib/domain/types";
import { canPublishRecipeSource, getRecipeSourceLabel } from "@/lib/recipes/cookbook";

function makeContextForUser(
  store: ReturnType<typeof createInMemoryStore>,
  user: UserProfile,
): CookBookRouteContext {
  const app = createCookBookApp(
    createInMemoryPersistenceAdapter({ store, session: { user } }),
  );
  return {
    app,
    applyCookies(response: NextResponse) {
      return response;
    },
  };
}

describe("Imported Recipe persistence and privacy boundary", () => {
  const ada: UserProfile = {
    id: "user-ada",
    email: "ada@example.com",
    displayName: "Chef Ada",
    avatarUrl: null,
    dietaryPreferences: [],
  };

  it("persists source='imported' with sourceUrl and blocks publishing to public Catalog", async () => {
    const store = createInMemoryStore();
    const ctx = () => Promise.resolve(makeContextForUser(store, ada));
    const cookbook = createCookbookHandlers(ctx);
    const item = createCookbookItemHandlers(ctx);

    const createRes = await cookbook.POST(
      new Request("http://localhost/api/cookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "imported",
          sourceUrl: "https://example.com/recipes/garlic-pasta",
          title: "Garlic Herb Pasta",
          summary: "Simple weeknight pasta.",
          servings: 2,
          prepMinutes: 10,
          cookMinutes: 15,
          ingredients: [{ name: "Pasta", amount: 200, unit: "g" }],
          instructions: [{ text: "Boil pasta and toss with garlic oil." }],
        }),
      }),
    );

    expect(createRes.status).toBe(201);
    const { recipe } = await createRes.json();
    expect(recipe.source).toBe("imported");
    expect(recipe.isPublic).toBe(false);
    expect(recipe.sourceUrl).toBe("https://example.com/recipes/garlic-pasta");
    expect(canPublishRecipeSource(recipe.source)).toBe(false);
    expect(getRecipeSourceLabel(recipe)).toBe("Imported Recipe");

    const publishRes = await item.PATCH(
      new Request(`http://localhost/api/cookbook/${recipe.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: true }),
      }),
      { params: Promise.resolve({ id: recipe.id }) },
    );

    expect(publishRes.status).toBe(403);
    const publishBody = await publishRes.json();
    expect(publishBody.error.code).toBe("forbidden");
  });
});
