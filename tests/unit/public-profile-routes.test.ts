// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createSignupPostHandler } from "@/app/api/auth/signup/route";
import { createProfileHandlers } from "@/app/api/profile/route";
import { createProfileAvatarHandlers } from "@/app/api/profile/avatar/route";
import { createProfileTopRecipesHandlers } from "@/app/api/profile/top-recipes/route";
import { createPublicProfileGetHandler } from "@/app/api/u/[username]/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { Recipe } from "@/lib/domain/types";

function createContextHarness() {
  const store = createInMemoryStore({ recipes: BASELINE_CATALOG_RECIPES });
  let token: string | null = null;
  const resolveContext = async (): Promise<CookBookRouteContext> => ({
    app: createCookBookApp(
      createInMemoryPersistenceAdapter({
        store,
        getSessionToken: () => token,
        setSessionToken: (next) => {
          token = next;
        },
      }),
    ),
    applyCookies(response: NextResponse) {
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    },
  });
  return {
    store,
    getToken: () => token,
    setToken: (next: string | null) => {
      token = next;
    },
    resolveContext,
  };
}

function makeCustomInput(title: string) {
  return {
    title,
    summary: `Summary for ${title}`,
    cuisines: ["Italian"],
    mealSlots: ["dinner" as const],
    dietTags: ["vegetarian"],
    intolerances: [],
    servings: 2,
    prepMinutes: 20,
    imageUrl: null,
    ingredients: [{ name: "pasta", amount: 200, unit: "g" }],
    instructions: [{ stepNumber: 1, text: "Boil pasta." }],
  };
}

describe("Public Profile, Username & Top 3 API Routes", () => {
  it("requires unique case-insensitive username at email signup and blocks reserved slugs", async () => {
    const { resolveContext } = createContextHarness();
    const signup = createSignupPostHandler(resolveContext);

    const missingUsername = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Ada",
          email: "ada@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(missingUsername.status).toBe(400);

    const reservedUsername = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Admin",
          username: "admin",
          email: "admin-user@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(reservedUsername.status).toBe(400);

    const ok = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Ada",
          username: "Ada_Cooks",
          email: "ada@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(ok.status).toBe(201);
    const okBody = await ok.json();
    expect(okBody.session.user.username).toBe("ada_cooks");

    const duplicateUsername = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Another Chef",
          username: "ADA_COOKS",
          email: "other@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(duplicateUsername.status).toBe(409);
  });

  it("allows OAuth user to start with null username, blocks publishing until username is set, and updates profile", async () => {
    const { store, resolveContext } = createContextHarness();
    store.oauthCodes.set("google-code-1", {
      id: "oauth-user-1",
      email: "oauth@example.com",
      displayName: "OAuth Chef",
      avatarUrl: "https://example.com/avatar.png",
    });

    const ctx = await resolveContext();
    const exchanged = await ctx.app.exchangeOAuthCode("google-code-1");
    expect(exchanged.ok).toBe(true);
    if (!exchanged.ok) return;
    expect(exchanged.data.user.username).toBeNull();

    const created = await ctx.app.createRecipe(
      "custom",
      makeCustomInput("OAuth Pasta"),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const blockedPublish = await ctx.app.setRecipePublished(
      created.data.id,
      true,
    );
    expect(blockedPublish.ok).toBe(false);
    if (!blockedPublish.ok) {
      expect(blockedPublish.error.code).toBe("validation_error");
      expect(blockedPublish.error.message).toMatch(/username/i);
    }

    const profileHandlers = createProfileHandlers(resolveContext);
    const patchRes = await profileHandlers.PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "oauth_chef",
          bio: "Cooking simple weeknight meals.",
          socialLinks: {
            website: "https://oauthchef.example.com",
            instagram: "https://instagram.com/oauthchef",
          },
        }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.profile.username).toBe("oauth_chef");
    expect(patchBody.profile.bio).toBe("Cooking simple weeknight meals.");

    const allowedPublish = await ctx.app.setRecipePublished(
      created.data.id,
      true,
    );
    expect(allowedPublish.ok).toBe(true);
  });

  it("manages Top 3 public recipes, rejects private recipes, and drops unpublished/deleted recipes gracefully", async () => {
    const { store, resolveContext, setToken } = createContextHarness();

    // Create another user with a public recipe and a private recipe
    const otherApp = (await resolveContext()).app;
    await otherApp.signUpWithEmail({
      displayName: "Chef Bob",
      username: "chef_bob",
      email: "bob@example.com",
      password: "password-123",
    });
    const bobPub = await otherApp.createRecipe(
      "custom",
      makeCustomInput("Bob Public Soup"),
    );
    expect(bobPub.ok).toBe(true);
    if (!bobPub.ok) return;
    await otherApp.setRecipePublished(bobPub.data.id, true);

    const bobPriv = await otherApp.createRecipe(
      "custom",
      makeCustomInput("Bob Secret Stew"),
    );
    expect(bobPriv.ok).toBe(true);
    if (!bobPriv.ok) return;

    // Sign up Ada in a fresh session
    setToken(null);
    const adaApp = (await resolveContext()).app;
    await adaApp.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada",
      email: "ada@example.com",
      password: "password-123",
    });

    const adaPub1 = await adaApp.createRecipe(
      "custom",
      makeCustomInput("Ada Tart"),
    );
    const adaPub2 = await adaApp.createRecipe(
      "custom",
      makeCustomInput("Ada Salad"),
    );
    const adaPriv = await adaApp.createRecipe(
      "custom",
      makeCustomInput("Ada Secret Draft"),
    );
    expect(adaPub1.ok && adaPub2.ok && adaPriv.ok).toBe(true);
    if (!adaPub1.ok || !adaPub2.ok || !adaPriv.ok) return;

    await adaApp.setRecipePublished(adaPub1.data.id, true);
    await adaApp.setRecipePublished(adaPub2.data.id, true);

    const profileHandlers = createProfileHandlers(resolveContext);
    const topHandlers = createProfileTopRecipesHandlers(resolveContext);
    const publicGet = createPublicProfileGetHandler(resolveContext);

    // Reject private recipe in PATCH /api/profile topRecipeIds
    const rejectPrivatePatch = await profileHandlers.PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topRecipeIds: [bobPriv.data.id] }),
      }),
    );
    expect(rejectPrivatePatch.status).toBe(400);

    // Reject private recipe in POST /api/profile/top-recipes
    const rejectPrivatePin = await topHandlers.POST(
      new Request("http://localhost/api/profile/top-recipes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipeId: adaPriv.data.id }),
      }),
    );
    expect(rejectPrivatePin.status).toBe(400);

    // Pin Bob's public recipe + Ada's two public recipes (3 total)
    const pin1 = await topHandlers.POST(
      new Request("http://localhost/api/profile/top-recipes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipeId: bobPub.data.id }),
      }),
    );
    expect(pin1.status).toBe(200);

    const pin2 = await topHandlers.POST(
      new Request("http://localhost/api/profile/top-recipes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipeId: adaPub1.data.id }),
      }),
    );
    expect(pin2.status).toBe(200);

    const pin3 = await topHandlers.POST(
      new Request("http://localhost/api/profile/top-recipes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipeId: adaPub2.data.id }),
      }),
    );
    expect(pin3.status).toBe(200);

    // 4th pin fails with 400
    const curatedId = store.recipes.find((r) => r.isPublic && r.source === "curated")?.id;
    expect(curatedId).toBeTruthy();
    const pin4 = await topHandlers.POST(
      new Request("http://localhost/api/profile/top-recipes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recipeId: curatedId }),
      }),
    );
    expect(pin4.status).toBe(400);

    // Unpublish Ada's Salad -> gracefully dropped from public profile topRecipes
    await adaApp.setRecipePublished(adaPub2.data.id, false);

    // Delete Ada's Tart -> gracefully dropped too
    await adaApp.deleteCookbookRecipe(adaPub1.data.id);

    const res = await publicGet(
      new Request("http://localhost/api/u/CHEF_ADA"),
      { params: Promise.resolve({ username: "CHEF_ADA" }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.profile.topRecipes.map((r: Recipe) => r.id)).toEqual([
      bobPub.data.id,
    ]);
  });

  it("GET /api/u/[username] returns public profile & stats and never leaks email, dietaryPreferences, private recipes, recipe_notes, or cook_logs", async () => {
    const { store, resolveContext } = createContextHarness();
    const ctx = await resolveContext();
    const signup = await ctx.app.signUpWithEmail({
      displayName: "Chef Ada",
      username: "ada_public",
      email: "ada-secret@example.com",
      password: "password-123",
    });
    expect(signup.ok).toBe(true);

    await ctx.app.updateProfile({
      bio: "Home baker & pasta nerd.",
      dietaryPreferences: ["vegan", "peanut-free"],
      socialLinks: {
        website: "https://ada.example.com",
        youtube: "https://youtube.com/@ada",
      },
    });

    const pubRecipe = await ctx.app.createRecipe(
      "custom",
      makeCustomInput("Public Focaccia"),
    );
    const privRecipe = await ctx.app.createRecipe(
      "custom",
      makeCustomInput("Private Secret Sauce"),
    );
    expect(pubRecipe.ok && privRecipe.ok).toBe(true);
    if (!pubRecipe.ok || !privRecipe.ok) return;

    await ctx.app.setRecipePublished(pubRecipe.data.id, true);
    await ctx.app.setRecipeFavorite(pubRecipe.data.id, true);

    // Simulate any private notes/cook logs fields if attached to store records
    const storedPub = store.recipes.find((r) => r.id === pubRecipe.data.id) as
      | (Recipe & { recipe_notes?: unknown; cook_logs?: unknown })
      | undefined;
    if (storedPub) {
      storedPub.recipe_notes = [{ note: "secret kitchen tweak" }];
      storedPub.cook_logs = [{ cookedAt: "2026-12-01" }];
    }

    const publicGet = createPublicProfileGetHandler(resolveContext);
    const res = await publicGet(
      new Request("http://localhost/api/u/ada_public"),
      { params: Promise.resolve({ username: "ada_public" }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.profile).toMatchObject({
      username: "ada_public",
      displayName: "Chef Ada",
      bio: "Home baker & pasta nerd.",
      socialLinks: {
        website: "https://ada.example.com",
        youtube: "https://youtube.com/@ada",
      },
      stats: {
        publishedRecipesCount: 1,
        likesReceivedCount: 0,
      },
    });
    expect(body.profile.publishedRecipes).toHaveLength(1);
    expect(body.profile.publishedRecipes[0].id).toBe(pubRecipe.data.id);

    // Explicit privacy assertions
    const rawJson = JSON.stringify(body);
    expect(rawJson).not.toContain("ada-secret@example.com");
    expect(rawJson).not.toContain("dietaryPreferences");
    expect(rawJson).not.toContain("peanut-free");
    expect(rawJson).not.toContain("Private Secret Sauce");
    expect(rawJson).not.toContain("recipe_notes");
    expect(rawJson).not.toContain("cook_logs");
    expect(rawJson).not.toContain("secret kitchen tweak");
    expect(body.profile.email).toBeUndefined();
    expect(body.profile.dietaryPreferences).toBeUndefined();
    expect(body.profile.publishedRecipes[0].isFavorite).toBeUndefined();
  });

  it("uploads a profile picture via /api/profile/avatar, persists it, and propagates it to feed and recipe detail", async () => {
    const { resolveContext } = createContextHarness();
    const signup = createSignupPostHandler(resolveContext);
    const avatarHandlers = createProfileAvatarHandlers(resolveContext);
    const profileHandlers = createProfileHandlers(resolveContext);

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);

    const unauthForm = new FormData();
    unauthForm.append(
      "file",
      new File([pngBytes], "avatar.png", { type: "image/png" }),
    );
    const unauthRes = await avatarHandlers.POST(
      new Request("http://localhost/api/profile/avatar", {
        method: "POST",
        body: unauthForm,
      }),
    );
    expect(unauthRes.status).toBe(401);

    await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Avatar",
          username: "chef_avatar",
          email: "avatar@example.com",
          password: "password-123",
        }),
      }),
    );

    const uploadForm = new FormData();
    uploadForm.append(
      "file",
      new File([pngBytes], "avatar.png", { type: "image/png" }),
    );
    const uploadRes = await avatarHandlers.POST(
      new Request("http://localhost/api/profile/avatar", {
        method: "POST",
        body: uploadForm,
      }),
    );
    expect(uploadRes.status).toBe(201);
    const uploadBody = await uploadRes.json();
    expect(uploadBody.avatarUrl).toMatch(/^\/api\/recipe-images\/.+\.png$/);

    const patchRes = await profileHandlers.PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ avatarUrl: uploadBody.avatarUrl }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.profile.avatarUrl).toBe(uploadBody.avatarUrl);

    const ctx = await resolveContext();
    const created = await ctx.app.createRecipe(
      "custom",
      makeCustomInput("Avatar Focaccia"),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await ctx.app.setRecipePublished(created.data.id, true);

    const feedRes = await ctx.app.queryFeedRecipes();
    expect(feedRes.ok).toBe(true);
    if (feedRes.ok) {
      expect(feedRes.data.items[0].creator.avatarUrl).toBe(
        uploadBody.avatarUrl,
      );
      expect(feedRes.data.items[0].creator.username).toBe("chef_avatar");
    }

    const detailRes = await ctx.app.getCatalogRecipeDetail(created.data.id);
    expect(detailRes.ok).toBe(true);
    if (detailRes.ok) {
      expect(detailRes.data.recipe.authorAvatarUrl).toBe(uploadBody.avatarUrl);
      expect(detailRes.data.recipe.authorUsername).toBe("chef_avatar");
    }
  });
});
