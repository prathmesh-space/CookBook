import { describe, expect, it } from "vitest";
import { createInMemoryAppBackend } from "@/lib/backend/in-memory";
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
      email: "ada@example.com",
      password: "password-123",
    });
    const userBResult = await backendB.signUpWithEmail({
      displayName: "Chef Ben",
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
});
