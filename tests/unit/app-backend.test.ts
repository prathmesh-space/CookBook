import { describe, expect, it } from "vitest";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
} from "@/lib/backend/in-memory";
import type { Recipe } from "@/lib/domain/types";

function makeRecipe(overrides: Partial<Recipe>): Recipe {
  return {
    id: "recipe-1",
    ownerId: null,
    source: "curated",
    isPublic: true,
    title: "Curated Oats",
    summary: "Simple oats",
    cuisines: ["American"],
    mealSlots: ["breakfast"],
    dietTags: ["vegetarian"],
    servings: 2,
    prepMinutes: 10,
    imageUrl: null,
    ingredients: [{ name: "rolled oats", amount: 1, unit: "cup" }],
    instructions: [{ stepNumber: 1, text: "Simmer oats in water." }],
    nutritionPerServing: {
      calories: 180,
      proteinG: 6,
      carbsG: 32,
      fatG: 3,
      sugarG: 1,
      source: "estimated",
    },
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    ...overrides,
  };
}

describe("AppBackend (in-memory adapter)", () => {
  it("reports service readiness and public Catalog count", async () => {
    const backend = createInMemoryAppBackend({
      recipes: [
        makeRecipe({ id: "pub-1", isPublic: true }),
        makeRecipe({
          id: "priv-1",
          ownerId: "user-1",
          source: "custom",
          isPublic: false,
        }),
      ],
    });

    const health = await backend.checkHealth();

    expect(health).toEqual({
      status: "ready",
      adapter: "in-memory",
      catalogCount: 1,
    });
  });

  it("returns null session for anonymous visitors and returns profile when signed in", async () => {
    const anonymousBackend = createInMemoryAppBackend();
    expect(await anonymousBackend.getSession()).toBeNull();

    const signedInBackend = createInMemoryAppBackend({
      session: {
        user: {
          id: "user-1",
          email: "cook@example.com",
          displayName: "Chef Ada",
          avatarUrl: null,
          dietaryPreferences: ["vegetarian"],
        },
      },
    });

    const session = await signedInBackend.getSession();
    expect(session).toEqual({
      user: {
        id: "user-1",
        email: "cook@example.com",
        displayName: "Chef Ada",
        avatarUrl: null,
        dietaryPreferences: ["vegetarian"],
      },
    });

    // Mutating returned object must not corrupt adapter state
    session!.user.dietaryPreferences.push("vegan");
    const refetched = await signedInBackend.getSession();
    expect(refetched?.user.dietaryPreferences).toEqual(["vegetarian"]);
  });

  it("lists only public Catalog recipes and excludes private Cookbook recipes", async () => {
    const backend = createInMemoryAppBackend({
      session: {
        user: {
          id: "user-1",
          email: "cook@example.com",
          displayName: "Chef Ada",
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
      recipes: [
        makeRecipe({ id: "curated-1", title: "Public Curated", isPublic: true }),
        makeRecipe({
          id: "published-1",
          ownerId: "user-2",
          source: "custom",
          title: "Community Published",
          isPublic: true,
        }),
        makeRecipe({
          id: "private-1",
          ownerId: "user-1",
          source: "custom",
          title: "Private Draft",
          isPublic: false,
        }),
      ],
    });

    const catalog = await backend.listCatalogRecipes();

    expect(catalog.map((recipe) => recipe.id)).toEqual([
      "curated-1",
      "published-1",
    ]);

    catalog[0].title = "Mutated";
    const refetched = await backend.listCatalogRecipes();
    expect(refetched[0].title).toBe("Public Curated");
  });

  it("signs up a user, initializes their profile, and blocks duplicate emails", async () => {
    const backend = createInMemoryAppBackend();

    const signUpResult = await backend.signUpWithEmail({
      displayName: "  Chef Ada  ",
      username: "chef_ada",
      email: "Ada@Example.com",
      password: "password-123",
    });

    expect(signUpResult.ok).toBe(true);
    if (!signUpResult.ok) return;

    expect(signUpResult.data.requiresEmailConfirmation).toBe(false);
    expect(signUpResult.data.session?.user).toMatchObject({
      email: "ada@example.com",
      displayName: "Chef Ada",
      avatarUrl: null,
      dietaryPreferences: [],
    });

    const profileResult = await backend.getProfile();
    expect(profileResult).toEqual({
      ok: true,
      data: signUpResult.data.session?.user,
    });

    const duplicate = await backend.signUpWithEmail({
      displayName: "Imposter",
      username: "imposter_chef",
      email: "ada@example.com",
      password: "different-password",
    });

    expect(duplicate).toEqual({
      ok: false,
      error: {
        code: "email_taken",
        message: "An account with this email already exists.",
      },
    });
  });

  it("signs out cleanly, signs in with valid credentials, and rejects invalid credentials", async () => {
    const backend = createInMemoryAppBackend();

    await backend.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada",
      email: "ada@example.com",
      password: "password-123",
    });

    const signOutResult = await backend.signOut();
    expect(signOutResult).toEqual({ ok: true, data: undefined });
    expect(await backend.getSession()).toBeNull();
    expect(await backend.getProfile()).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });

    const badPassword = await backend.signInWithEmail({
      email: "ada@example.com",
      password: "wrong-password",
    });
    expect(badPassword).toEqual({
      ok: false,
      error: {
        code: "invalid_credentials",
        message: "Invalid email or password.",
      },
    });

    const unknownUser = await backend.signInWithEmail({
      email: "nobody@example.com",
      password: "password-123",
    });
    expect(unknownUser).toEqual({
      ok: false,
      error: {
        code: "invalid_credentials",
        message: "Invalid email or password.",
      },
    });

    const goodLogin = await backend.signInWithEmail({
      email: "ADA@example.com",
      password: "password-123",
    });
    expect(goodLogin.ok).toBe(true);
    if (!goodLogin.ok) return;
    expect(goodLogin.data.user.displayName).toBe("Chef Ada");
  });

  it("enforces owner isolation on reading and updating profiles across concurrent sessions", async () => {
    const store = createInMemoryAppBackend();
    expect(store).toBeDefined();

    // Shared in-memory store simulating separate cookie-backed user sessions
    const { createInMemoryStore } = await import("@/lib/backend/in-memory");
    const sharedStore = createInMemoryStore();

    let tokenA: string | null = null;
    const backendA = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => tokenA,
      setSessionToken: (token) => {
        tokenA = token;
      },
    });

    let tokenB: string | null = null;
    const backendB = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => tokenB,
      setSessionToken: (token) => {
        tokenB = token;
      },
    });

    const userAResult = await backendA.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada",
      email: "ada@example.com",
      password: "password-123",
    });
    const userBResult = await backendB.signUpWithEmail({
      displayName: "Chef Ben",
      username: "chef_ben",
      email: "ben@example.com",
      password: "password-456",
    });

    expect(userAResult.ok && userBResult.ok).toBe(true);
    if (!userAResult.ok || !userBResult.ok) return;

    const userAId = userAResult.data.session!.user.id;
    const userBId = userBResult.data.session!.user.id;

    // User A cannot read or update User B's profile
    const crossRead = await backendA.getProfile(userBId);
    expect(crossRead).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });

    const crossUpdate = await backendA.updateProfile({
      profileId: userBId,
      displayName: "Tampered",
    });
    expect(crossUpdate).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });

    // User A can update their own profile, and User B remains isolated and intact
    const ownUpdate = await backendA.updateProfile({
      profileId: userAId,
      displayName: "Ada Lovelace",
      dietaryPreferences: ["vegetarian"],
    });
    expect(ownUpdate).toMatchObject({
      ok: true,
      data: {
        id: userAId,
        displayName: "Ada Lovelace",
        dietaryPreferences: ["vegetarian"],
      },
    });

    const userBProfile = await backendB.getProfile();
    expect(userBProfile).toMatchObject({
      ok: true,
      data: {
        id: userBId,
        displayName: "Chef Ben",
        dietaryPreferences: [],
      },
    });
  });

  it("supports Google OAuth initiation, single-use code exchange, and profile bootstrap", async () => {
    const unconfigured = createInMemoryAppBackend();
    const unavailable = await unconfigured.startGoogleOAuth({
      redirectTo: "http://localhost:3000/auth/callback",
    });
    expect(unavailable).toMatchObject({
      ok: false,
      error: { code: "oauth_unavailable" },
    });

    const backend = createInMemoryAppBackend({
      oauthConfig: {
        googleAuthUrl: "https://accounts.google.example/o/oauth2/auth",
        codes: {
          "valid-code-1": {
            id: "oauth-user-1",
            email: "grace@example.com",
            displayName: "Grace Hopper",
            avatarUrl: "https://example.com/grace.png",
          },
          "valid-code-2": {
            id: "oauth-user-1",
            email: "grace@example.com",
            displayName: "Grace OAuth Name",
            avatarUrl: "https://example.com/grace.png",
          },
        },
      },
    });

    const start = await backend.startGoogleOAuth({
      redirectTo: "http://localhost:3000/auth/callback?next=%2Fcookbook",
    });
    expect(start).toEqual({
      ok: true,
      data: {
        url: "https://accounts.google.example/o/oauth2/auth?redirect_to=http%3A%2F%2Flocalhost%3A3000%2Fauth%2Fcallback%3Fnext%3D%252Fcookbook",
      },
    });

    const firstExchange = await backend.exchangeOAuthCode("valid-code-1");
    expect(firstExchange).toMatchObject({
      ok: true,
      data: {
        user: {
          id: "oauth-user-1",
          email: "grace@example.com",
          displayName: "Grace Hopper",
          avatarUrl: "https://example.com/grace.png",
        },
      },
    });

    // Reusing the same OAuth code must fail
    const replay = await backend.exchangeOAuthCode("valid-code-1");
    expect(replay).toMatchObject({
      ok: false,
      error: { code: "oauth_failed" },
    });

    // Updating profile persists across subsequent OAuth sign-ins (profile is initialized, not overwritten)
    await backend.updateProfile({ displayName: "Admiral Grace" });
    await backend.signOut();

    const secondExchange = await backend.exchangeOAuthCode("valid-code-2");
    expect(secondExchange).toMatchObject({
      ok: true,
      data: {
        user: {
          id: "oauth-user-1",
          displayName: "Admiral Grace",
        },
      },
    });
  });

  it("queries public Catalog with combined filters and pagination while keeping private recipes hidden", async () => {
    const backend = createInMemoryAppBackend({
      session: {
        user: {
          id: "user-1",
          email: "ada@example.com",
          displayName: "Chef Ada",
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
      recipes: [
        makeRecipe({
          id: "pub-oats",
          title: "Berry Oats",
          cuisines: ["American"],
          mealSlots: ["breakfast"],
          dietTags: ["vegetarian"],
          intolerances: ["dairy"],
          createdAt: "2026-11-15T00:00:00.000Z",
        }),
        makeRecipe({
          id: "pub-soup",
          title: "Tuscan Bean Soup",
          cuisines: ["Italian"],
          mealSlots: ["lunch", "dinner"],
          dietTags: ["vegan", "gluten-free"],
          intolerances: [],
          createdAt: "2026-11-14T00:00:00.000Z",
        }),
        makeRecipe({
          id: "pub-bowl",
          title: "Chickpea Tahini Bowl",
          cuisines: ["Mediterranean"],
          mealSlots: ["lunch"],
          dietTags: ["vegan", "gluten-free"],
          intolerances: ["sesame"],
          createdAt: "2026-11-13T00:00:00.000Z",
        }),
        makeRecipe({
          id: "priv-owned",
          ownerId: "user-1",
          source: "custom",
          isPublic: false,
          title: "Ada Secret Pasta",
          cuisines: ["Italian"],
          mealSlots: ["dinner"],
          dietTags: ["vegetarian"],
          intolerances: ["gluten"],
          createdAt: "2026-11-16T00:00:00.000Z",
        }),
      ],
    });

    const filtered = await backend.queryCatalogRecipes({
      diets: ["vegan", "gluten-free"],
      intolerances: ["sesame"],
      mealSlots: ["lunch"],
      page: 1,
      pageSize: 2,
    });
    expect(filtered.ok).toBe(true);
    if (!filtered.ok) return;
    expect(filtered.data.items.map((r) => r.id)).toEqual(["pub-soup"]);
    expect(filtered.data.totalCount).toBe(1);

    const paged = await backend.queryCatalogRecipes({ page: 2, pageSize: 2 });
    expect(paged.ok).toBe(true);
    if (!paged.ok) return;
    expect(paged.data.items.map((r) => r.id)).toEqual(["pub-bowl"]);
    expect(paged.data.totalPages).toBe(2);

    // Public detail succeeds and returns an isolated copy
    const publicDetail = await backend.getCatalogRecipeById("pub-soup");
    expect(publicDetail.ok).toBe(true);
    if (!publicDetail.ok) return;
    expect(publicDetail.data.title).toBe("Tuscan Bean Soup");
    publicDetail.data.title = "Mutated";
    const refetchedDetail = await backend.getCatalogRecipeById("pub-soup");
    expect(refetchedDetail.ok && refetchedDetail.data.title).toBe(
      "Tuscan Bean Soup",
    );

    // Private and unknown recipes are never exposed on the public Catalog detail seam
    const privateDetail = await backend.getCatalogRecipeById("priv-owned");
    expect(privateDetail).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    const missingDetail = await backend.getCatalogRecipeById("does-not-exist");
    expect(missingDetail).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("rejects guest Cookbook mutations and queries with unauthorized", async () => {
    const guestBackend = createInMemoryAppBackend({
      recipes: [makeRecipe({ id: "pub-1", isPublic: true })],
    });

    expect(await guestBackend.queryCookbookRecipes()).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await guestBackend.getCookbookRecipeById("pub-1")).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await guestBackend.saveRecipeToCookbook("pub-1")).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await guestBackend.setRecipeFavorite("pub-1", true)).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
    expect(await guestBackend.deleteCookbookRecipe("pub-1")).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });
  });

  it("creates an independent snapshot copy on save and isolates it when the original is edited, unpublished, or deleted", async () => {
    const { createInMemoryStore } = await import("@/lib/backend/in-memory");
    const sharedStore = createInMemoryStore({
      recipes: [
        makeRecipe({
          id: "published-by-bob",
          ownerId: "user-bob",
          source: "custom",
          isPublic: true,
          authorName: "Chef Bob",
          title: "Bob's Herb Risotto",
          summary: "Creamy Arborio rice with fresh thyme.",
          ingredients: [{ name: "arborio rice", amount: 1.5, unit: "cups" }],
          instructions: [{ stepNumber: 1, text: "Toast rice with shallots." }],
          nutritionPerServing: {
            calories: 420,
            proteinG: 11,
            carbsG: 68,
            fatG: 10,
            sugarG: 3,
            source: "manual",
          },
        }),
        makeRecipe({
          id: "private-by-bob",
          ownerId: "user-bob",
          source: "custom",
          isPublic: false,
          authorName: "Chef Bob",
          title: "Bob's Secret Sauce",
        }),
      ],
    });

    let tokenA: string | null = null;
    const backendA = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => tokenA,
      setSessionToken: (token) => {
        tokenA = token;
      },
    });
    let tokenB: string | null = null;
    const backendB = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => tokenB,
      setSessionToken: (token) => {
        tokenB = token;
      },
    });

    await backendA.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada",
      email: "ada@example.com",
      password: "password-123",
    });

    // Manually attach Bob's account to match ownerId "user-bob"
    sharedStore.accountsById.set("user-bob", {
      profile: {
        id: "user-bob",
        email: "bob@example.com",
        displayName: "Chef Bob",
        avatarUrl: null,
        dietaryPreferences: [],
      },
      passwordHash: null,
    });
    sharedStore.sessions.set("bob-token", "user-bob");
    tokenB = "bob-token";

    // Cannot snapshot another user's private recipe
    const privateSave = await backendA.saveRecipeToCookbook("private-by-bob");
    expect(privateSave).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    // Save Bob's published recipe
    const saved = await backendA.saveRecipeToCookbook("published-by-bob");
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    expect(saved.data.id).not.toBe("published-by-bob");
    expect(saved.data.source).toBe("saved_copy");
    expect(saved.data.isPublic).toBe(false);
    expect(saved.data.sourceRecipeId).toBe("published-by-bob");
    expect(saved.data.authorName).toBe("Chef Bob");
    expect(saved.data.title).toBe("Bob's Herb Risotto");

    // Re-saving the same Catalog recipe is idempotent
    const savedAgain = await backendA.saveRecipeToCookbook("published-by-bob");
    expect(savedAgain.ok && savedAgain.data.id).toBe(saved.data.id);

    // 1) Upstream edit does NOT alter Ada's snapshot copy
    const original = sharedStore.recipes.find((r) => r.id === "published-by-bob")!;
    original.title = "Bob's Spicy Tomato Risotto (Edited)";
    original.summary = "Completely changed recipe";
    original.ingredients[0].name = "chili flakes";
    original.instructions[0].text = "Stir in chili paste.";
    original.nutritionPerServing!.calories = 999;

    const afterEdit = await backendA.getCookbookRecipeById(saved.data.id);
    expect(afterEdit.ok).toBe(true);
    if (!afterEdit.ok) return;
    expect(afterEdit.data.title).toBe("Bob's Herb Risotto");
    expect(afterEdit.data.summary).toBe("Creamy Arborio rice with fresh thyme.");
    expect(afterEdit.data.ingredients[0].name).toBe("arborio rice");
    expect(afterEdit.data.instructions[0].text).toBe("Toast rice with shallots.");
    expect(afterEdit.data.nutritionPerServing?.calories).toBe(420);

    // 2) Upstream unpublish removes it from public Catalog while preserving Ada's copy
    original.isPublic = false;
    expect(await backendA.getCatalogRecipeById("published-by-bob")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    const afterUnpublish = await backendA.queryCookbookRecipes();
    expect(afterUnpublish.ok && afterUnpublish.data.items.map((r) => r.id)).toEqual([
      saved.data.id,
    ]);

    // 3) Upstream delete clears sourceRecipeId (like ON DELETE SET NULL) while keeping snapshot & attribution
    const deletedOriginal = await backendB.deleteCookbookRecipe("published-by-bob");
    expect(deletedOriginal).toEqual({ ok: true, data: undefined });

    const afterDelete = await backendA.getCookbookRecipeById(saved.data.id);
    expect(afterDelete.ok).toBe(true);
    if (!afterDelete.ok) return;
    expect(afterDelete.data.title).toBe("Bob's Herb Risotto");
    expect(afterDelete.data.authorName).toBe("Chef Bob");
    expect(afterDelete.data.sourceRecipeId).toBeNull();
  });

  it("unifies saved, custom, and AI recipes in Cookbook with search, source filter, favorites, removal, and owner isolation", async () => {
    const { createInMemoryStore } = await import("@/lib/backend/in-memory");
    const sharedStore = createInMemoryStore({
      recipes: [
        makeRecipe({
          id: "pub-oats",
          isPublic: true,
          title: "Berry Overnight Oats",
        }),
        makeRecipe({
          id: "ada-custom",
          ownerId: "user-ada",
          source: "custom",
          isPublic: false,
          authorName: "Chef Ada",
          title: "Ada Sourdough Pizza",
          updatedAt: "2026-11-28T00:00:00.000Z",
        }),
        makeRecipe({
          id: "ada-ai",
          ownerId: "user-ada",
          source: "ai",
          isPublic: false,
          authorName: "AI Chef",
          title: "AI Miso Eggplant",
          updatedAt: "2026-11-27T00:00:00.000Z",
        }),
        makeRecipe({
          id: "bob-custom",
          ownerId: "user-bob",
          source: "custom",
          isPublic: false,
          authorName: "Chef Bob",
          title: "Bob Private Chili",
        }),
      ],
    });

    sharedStore.accountsById.set("user-ada", {
      profile: {
        id: "user-ada",
        email: "ada@example.com",
        displayName: "Chef Ada",
        avatarUrl: null,
        dietaryPreferences: [],
      },
      passwordHash: null,
    });
    sharedStore.accountsById.set("user-bob", {
      profile: {
        id: "user-bob",
        email: "bob@example.com",
        displayName: "Chef Bob",
        avatarUrl: null,
        dietaryPreferences: [],
      },
      passwordHash: null,
    });
    sharedStore.sessions.set("ada-token", "user-ada");
    sharedStore.sessions.set("bob-token", "user-bob");

    const backendAda = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => "ada-token",
    });
    const backendBob = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => "bob-token",
    });

    const savedOats = await backendAda.saveRecipeToCookbook("pub-oats");
    expect(savedOats.ok).toBe(true);
    if (!savedOats.ok) return;

    const favorited = await backendAda.setRecipeFavorite("ada-ai", true);
    expect(favorited.ok && favorited.data.isFavorite).toBe(true);

    const unified = await backendAda.queryCookbookRecipes();
    expect(unified.ok).toBe(true);
    if (!unified.ok) return;
    expect(unified.data.counts).toEqual({
      all: 3,
      savedCopy: 1,
      custom: 1,
      ai: 1,
      imported: 0,
      favorites: 1,
    });
    expect(unified.data.items.map((r) => r.id)).not.toContain("bob-custom");

    const aiOnlyFav = await backendAda.queryCookbookRecipes({
      source: "ai",
      favoritesOnly: true,
      query: "miso",
    });
    expect(aiOnlyFav.ok && aiOnlyFav.data.items.map((r) => r.id)).toEqual([
      "ada-ai",
    ]);

    // Cross-user isolation on read, favorite, and delete
    expect(await backendBob.getCookbookRecipeById("ada-custom")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(
      await backendBob.setRecipeFavorite("pub-oats", true),
    ).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(
      await backendBob.deleteCookbookRecipe("ada-custom"),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    // Ada can remove her saved copy without affecting the Catalog recipe
    const removed = await backendAda.deleteCookbookRecipe(savedOats.data.id);
    expect(removed).toEqual({ ok: true, data: undefined });
    expect((await backendAda.getCatalogRecipeById("pub-oats")).ok).toBe(true);
  });

  it("creates and updates custom Cookbook recipes and user-scoped cover images with owner isolation", async () => {
    const { createInMemoryStore } = await import("@/lib/backend/in-memory");
    const sharedStore = createInMemoryStore();

    let tokenA: string | null = null;
    const backendA = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => tokenA,
      setSessionToken: (token) => {
        tokenA = token;
      },
    });
    let tokenB: string | null = null;
    const backendB = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => tokenB,
      setSessionToken: (token) => {
        tokenB = token;
      },
    });

    const guestBackend = createInMemoryAppBackend({ store: sharedStore });
    expect(
      await guestBackend.createCustomRecipe({
        title: "Guest Dish",
        servings: 2,
        ingredients: [{ name: "oats", amount: 1, unit: "cup" }],
        instructions: [{ text: "Stir." }],
      }),
    ).toMatchObject({ ok: false, error: { code: "unauthorized" } });

    await backendA.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada",
      email: "ada@example.com",
      password: "password-123",
    });
    await backendB.signUpWithEmail({
      displayName: "Chef Bob",
      username: "chef_bob",
      email: "bob@example.com",
      password: "password-456",
    });

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const uploadRes = await backendA.uploadRecipeImage({
      fileName: "pasta.png",
      contentType: "image/png",
      bytes: pngBytes,
    });
    expect(uploadRes.ok).toBe(true);
    if (!uploadRes.ok) return;
    expect(uploadRes.data.imageUrl).toMatch(/^\/api\/recipe-images\/.+\.png$/);

    const created = await backendA.createCustomRecipe({
      title: "  Ada Herb Pasta  ",
      summary: "Quick basil pasta",
      cuisines: ["Italian"],
      mealSlots: ["dinner"],
      dietTags: ["Vegetarian"],
      servings: 2,
      prepMinutes: 20,
      imageUrl: uploadRes.data.imageUrl,
      ingredients: [{ name: "pasta", amount: 200, unit: "g", usdaFdcId: 168878 }],
      instructions: [{ text: "Boil pasta and toss with herbs." }],
      nutritionPerServing: {
        calories: 371,
        proteinG: 13,
        carbsG: 74.7,
        fatG: 1.5,
        sugarG: 2.7,
        source: "usda",
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.data.source).toBe("custom");
    expect(created.data.isPublic).toBe(false);
    expect(created.data.authorName).toBe("Chef Ada");
    expect(created.data.title).toBe("Ada Herb Pasta");

    // Bob cannot update Ada's custom recipe
    expect(
      await backendB.updateCookbookRecipe(created.data.id, {
        title: "Hacked Pasta",
        servings: 2,
        ingredients: [{ name: "pasta", amount: 200, unit: "g" }],
        instructions: [{ text: "Boil." }],
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    const updated = await backendA.updateCookbookRecipe(created.data.id, {
      title: "Ada Lemon Herb Pasta",
      summary: "Updated with lemon zest",
      cuisines: ["Italian"],
      mealSlots: ["dinner", "lunch"],
      dietTags: ["vegetarian"],
      servings: 3,
      prepMinutes: 25,
      imageUrl: uploadRes.data.imageUrl,
      ingredients: [
        { name: "pasta", amount: 300, unit: "g", usdaFdcId: 168878 },
        { name: "lemon juice", amount: 2, unit: "tbsp" },
      ],
      instructions: [
        { text: "Boil pasta." },
        { text: "Toss with lemon juice." },
      ],
      nutritionPerServing: {
        calories: 400,
        proteinG: 13,
        carbsG: 75,
        fatG: 2,
        sugarG: 3,
        source: "manual",
      },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.title).toBe("Ada Lemon Herb Pasta");
    expect(updated.data.servings).toBe(3);
    expect(updated.data.instructions).toEqual([
      { stepNumber: 1, text: "Boil pasta." },
      { stepNumber: 2, text: "Toss with lemon juice." },
    ]);
    expect(updated.data.nutritionPerServing?.source).toBe("manual");
  });

  it("publishes and unpublishes custom and AI Recipes with attribution while blocking non-owners and saved copies", async () => {
    const { createInMemoryStore } = await import("@/lib/backend/in-memory");
    const sharedStore = createInMemoryStore({
      recipes: [
        makeRecipe({
          id: "curated-1",
          ownerId: null,
          source: "curated",
          isPublic: true,
          authorName: "CookBook Test Kitchen",
          title: "Curated Baseline Oats",
        }),
        makeRecipe({
          id: "ada-ai-1",
          ownerId: "user-ada",
          source: "ai",
          isPublic: false,
          authorName: null,
          title: "Ada AI Ginger Noodles",
          cuisines: ["Asian"],
          mealSlots: ["dinner"],
          dietTags: ["vegan"],
        }),
      ],
    });

    sharedStore.accountsById.set("user-ada", {
      profile: {
        id: "user-ada",
        email: "ada@example.com",
        displayName: "Chef Ada",
        avatarUrl: null,
        dietaryPreferences: [],
      },
      passwordHash: null,
    });
    sharedStore.accountsById.set("user-bob", {
      profile: {
        id: "user-bob",
        email: "bob@example.com",
        displayName: "Chef Bob",
        avatarUrl: null,
        dietaryPreferences: [],
      },
      passwordHash: null,
    });
    sharedStore.sessions.set("ada-token", "user-ada");
    sharedStore.sessions.set("bob-token", "user-bob");

    const guestBackend = createInMemoryAppBackend({ store: sharedStore });
    const backendAda = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => "ada-token",
    });
    const backendBob = createInMemoryAppBackend({
      store: sharedStore,
      getSessionToken: () => "bob-token",
    });

    // Guests cannot publish
    expect(
      await guestBackend.setRecipePublished("ada-ai-1", true),
    ).toMatchObject({ ok: false, error: { code: "unauthorized" } });

    const created = await backendAda.createCustomRecipe({
      title: "Ada Herb Focaccia",
      summary: "Crisp rosemary flatbread",
      cuisines: ["Italian"],
      mealSlots: ["dinner"],
      dietTags: ["vegan"],
      servings: 4,
      ingredients: [{ name: "bread flour", amount: 500, unit: "g" }],
      instructions: [{ text: "Bake until golden." }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Private recipes are hidden from public Catalog and unreachable by other users
    expect(
      await guestBackend.getCatalogRecipeById(created.data.id),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(
      await backendBob.setRecipePublished(created.data.id, true),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    // Ada publishes both her custom and AI recipes
    const publishedCustom = await backendAda.setRecipePublished(
      created.data.id,
      true,
    );
    expect(publishedCustom.ok).toBe(true);
    if (!publishedCustom.ok) return;
    expect(publishedCustom.data.isPublic).toBe(true);
    expect(publishedCustom.data.authorName).toBe("Chef Ada");

    const publishedAi = await backendAda.setRecipePublished("ada-ai-1", true);
    expect(publishedAi.ok).toBe(true);
    if (!publishedAi.ok) return;
    expect(publishedAi.data.isPublic).toBe(true);
    expect(publishedAi.data.authorName).toBe("Chef Ada");

    // Both appear in public Catalog search/filtering with attribution
    const catalogSearch = await guestBackend.queryCatalogRecipes({
      query: "Ada",
      diets: ["vegan"],
    });
    expect(catalogSearch.ok).toBe(true);
    if (!catalogSearch.ok) return;
    expect(catalogSearch.data.items.map((r) => r.id)).toContain(created.data.id);
    expect(catalogSearch.data.items.map((r) => r.id)).toContain("ada-ai-1");

    // Bob cannot toggle Ada's published recipe or curated recipes
    expect(
      await backendBob.setRecipePublished(created.data.id, false),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(
      await backendBob.setRecipePublished("curated-1", false),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });

    // Bob saves Ada's Published Recipe as a snapshot copy, and cannot re-publish it
    const bobSaved = await backendBob.saveRecipeToCookbook(created.data.id);
    expect(bobSaved.ok).toBe(true);
    if (!bobSaved.ok) return;
    expect(bobSaved.data.source).toBe("saved_copy");
    expect(bobSaved.data.isPublic).toBe(false);
    expect(bobSaved.data.authorName).toBe("Chef Ada");

    expect(
      await backendBob.setRecipePublished(bobSaved.data.id, true),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });

    // Ada unpublishes her custom recipe: immediately gone from Catalog, preserved in Ada's Cookbook and Bob's snapshot
    const unpublished = await backendAda.setRecipePublished(
      created.data.id,
      false,
    );
    expect(unpublished.ok && unpublished.data.isPublic).toBe(false);

    expect(
      await guestBackend.getCatalogRecipeById(created.data.id),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    const afterUnpublishCatalog = await guestBackend.queryCatalogRecipes({
      query: "Focaccia",
    });
    expect(
      afterUnpublishCatalog.ok && afterUnpublishCatalog.data.items,
    ).toEqual([]);

    const adaCookbook = await backendAda.getCookbookRecipeById(created.data.id);
    expect(adaCookbook.ok && adaCookbook.data.isPublic).toBe(false);

    const bobCopyAfterUnpublish = await backendBob.getCookbookRecipeById(
      bobSaved.data.id,
    );
    expect(bobCopyAfterUnpublish.ok).toBe(true);
    if (!bobCopyAfterUnpublish.ok) return;
    expect(bobCopyAfterUnpublish.data.title).toBe("Ada Herb Focaccia");
    expect(bobCopyAfterUnpublish.data.authorName).toBe("Chef Ada");
  });

  it("hydrates variation drafts without persisting, validates sourceRecipeId on createCustomRecipe, and resolves adaptedFrom only for public originals", async () => {
    const store = createInMemoryStore({
      recipes: [
        makeRecipe({
          id: "pub-pasta",
          ownerId: "user-ada",
          source: "custom",
          isPublic: true,
          authorName: "Chef Ada",
          title: "Lemon Garlic Pasta",
          prepMinutes: 10,
          cookMinutes: 18,
          isFavorite: true,
        }),
        makeRecipe({
          id: "ada-private",
          ownerId: "user-ada",
          source: "custom",
          isPublic: false,
          authorName: "Chef Ada",
          title: "Ada Secret Broth",
          prepMinutes: 15,
          cookMinutes: 45,
        }),
      ],
    });

    const guest = createInMemoryAppBackend({ store, session: null });
    const ada = createInMemoryAppBackend({
      store,
      session: {
        user: {
          id: "user-ada",
          email: "ada@example.com",
          displayName: "Chef Ada",
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
    });
    const bob = createInMemoryAppBackend({
      store,
      session: {
        user: {
          id: "user-bob",
          email: "bob@example.com",
          displayName: "Chef Bob",
          avatarUrl: null,
          dietaryPreferences: [],
        },
      },
    });

    // Guest cannot hydrate a variation draft
    expect(await guest.getVariationDraft("pub-pasta")).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });

    // Bob cannot hydrate Ada's private recipe
    expect(await bob.getVariationDraft("ada-private")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    // Ada can hydrate her own private recipe
    const adaOwnDraft = await ada.getVariationDraft("ada-private");
    expect(adaOwnDraft.ok).toBe(true);
    if (!adaOwnDraft.ok) return;
    expect(adaOwnDraft.data.title).toBe("Ada Secret Broth (Variation)");
    expect(adaOwnDraft.data.cookMinutes).toBe(45);
    expect(adaOwnDraft.data.sourceRecipeId).toBe("ada-private");

    // Bob hydrates public recipe without persisting any row in store
    const initialCount = store.recipes.length;
    const bobDraft = await bob.getVariationDraft("pub-pasta");
    expect(bobDraft.ok).toBe(true);
    if (!bobDraft.ok) return;
    expect(bobDraft.data.title).toBe("Lemon Garlic Pasta (Variation)");
    expect(bobDraft.data.source).toBe("custom");
    expect(bobDraft.data.isPublic).toBe(false);
    expect(bobDraft.data.isFavorite).toBe(false);
    expect(bobDraft.data.sourceRecipeId).toBe("pub-pasta");
    expect(bobDraft.data.prepMinutes).toBe(10);
    expect(bobDraft.data.cookMinutes).toBe(18);
    expect(store.recipes).toHaveLength(initialCount);

    // Bob cannot create a custom recipe referencing Ada's private recipe or a missing ID
    expect(
      await bob.createCustomRecipe({
        title: "Sneaky Variation",
        servings: 2,
        ingredients: [{ name: "Water", amount: 1, unit: "cup" }],
        instructions: [{ text: "Boil" }],
        sourceRecipeId: "ada-private",
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    expect(
      await bob.createCustomRecipe({
        title: "Missing Source Variation",
        servings: 2,
        ingredients: [{ name: "Water", amount: 1, unit: "cup" }],
        instructions: [{ text: "Boil" }],
        sourceRecipeId: "does-not-exist",
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    // Bob saves his variation of the public recipe
    const created = await bob.createCustomRecipe({
      title: bobDraft.data.title,
      summary: bobDraft.data.summary,
      servings: bobDraft.data.servings,
      prepMinutes: bobDraft.data.prepMinutes,
      cookMinutes: bobDraft.data.cookMinutes,
      ingredients: bobDraft.data.ingredients,
      instructions: bobDraft.data.instructions,
      sourceRecipeId: bobDraft.data.sourceRecipeId,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.source).toBe("custom");
    expect(created.data.isPublic).toBe(false);
    expect(created.data.sourceRecipeId).toBe("pub-pasta");
    expect(created.data.cookMinutes).toBe(18);

    // Bob publishes his variation -> Catalog & Cookbook show adaptedFrom linking to original
    const published = await bob.setRecipePublished(created.data.id, true);
    expect(published.ok && published.data.isPublic).toBe(true);

    const catalogVariation = await guest.getCatalogRecipeById(created.data.id);
    expect(catalogVariation.ok).toBe(true);
    if (!catalogVariation.ok) return;
    expect(catalogVariation.data.adaptedFrom).toEqual({
      id: "pub-pasta",
      title: "Lemon Garlic Pasta",
    });

    // If Ada unpublishes the original, adaptedFrom disappears
    await ada.setRecipePublished("pub-pasta", false);
    const afterUnpublish = await guest.getCatalogRecipeById(created.data.id);
    expect(afterUnpublish.ok).toBe(true);
    if (!afterUnpublish.ok) return;
    expect(afterUnpublish.data.adaptedFrom).toBeNull();
  });

  it("handles concurrent Top 3 pins atomically and rejects invalid Top 3 inputs in InMemoryAppBackend", async () => {
    const store = createInMemoryStore({
      recipes: [
        makeRecipe({ id: "pub-1", title: "Public One" }),
        makeRecipe({ id: "pub-2", title: "Public Two" }),
        makeRecipe({ id: "pub-3", title: "Public Three" }),
        makeRecipe({ id: "pub-4", title: "Public Four" }),
      ],
    });
    let token: string | null = null;
    const backend = createInMemoryAppBackend({
      store,
      getSessionToken: () => token,
      setSessionToken: (next) => {
        token = next;
      },
    });

    await backend.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada_top3",
      email: "ada-top3@example.com",
      password: "password-123",
    });

    const priv = await backend.createCustomRecipe({
      title: "Private Draft",
      summary: "Private",
      servings: 2,
      ingredients: [{ name: "Salt", amount: 1, unit: "tsp" }],
      instructions: [{ text: "Mix" }],
    });
    expect(priv.ok).toBe(true);
    if (!priv.ok) return;

    // Concurrent pins must not drop either pin
    const [p1, p2] = await Promise.all([
      backend.pinTopRecipe("pub-1"),
      backend.pinTopRecipe("pub-2"),
    ]);
    expect(p1.ok && p2.ok).toBe(true);
    const profileAfterConcurrent = await backend.getProfile();
    expect(profileAfterConcurrent.ok).toBe(true);
    if (profileAfterConcurrent.ok) {
      expect(profileAfterConcurrent.data.topRecipeIds).toEqual([
        "pub-1",
        "pub-2",
      ]);
    }

    // Reject empty/whitespace recipeId on pin/unpin
    expect(await backend.pinTopRecipe("   ")).toMatchObject({
      ok: false,
      error: { code: "validation_error", message: "Recipe ID is required." },
    });
    expect(await backend.unpinTopRecipe("   ")).toMatchObject({
      ok: false,
      error: { code: "validation_error", message: "Recipe ID is required." },
    });

    // Reject private recipe and >3 pins
    expect(await backend.pinTopRecipe(priv.data.id)).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });
    expect(await backend.pinTopRecipe("pub-3")).toMatchObject({ ok: true });
    expect(await backend.pinTopRecipe("pub-4")).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });
    expect(
      await backend.updateProfile({
        topRecipeIds: ["pub-1", "pub-2", "pub-3", "pub-4"],
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });
  });
});
