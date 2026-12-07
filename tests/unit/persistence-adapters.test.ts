import type { SupabaseClient, User } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  createInMemoryPersistenceAdapter,
  createInMemoryStore,
} from "@/lib/backend/in-memory-persistence";
import { createSupabasePersistenceAdapter } from "@/lib/backend/supabase-persistence";

function makeSupabaseUser(overrides: Partial<User> = {}): User {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    app_metadata: {},
    user_metadata: {
      display_name: "Chef Ada",
      username: "chef_ada",
    },
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00.000Z",
    email: "ada@example.com",
    ...overrides,
  } as User;
}

describe("PersistencePort adapters — Slice 1: Health & Auth", () => {
  it("supports health check, email signup/signin/session/signout, and sanitized OAuth in InMemoryPersistenceAdapter", async () => {
    const store = createInMemoryStore({
      oauthConfig: {
        googleAuthUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        codes: {
          "good-code": {
            id: "oauth-user-1",
            email: "oauth@example.com",
            displayName: "OAuth Chef",
          },
        },
      },
    });
    let token: string | null = null;
    const adapter = createInMemoryPersistenceAdapter({
      store,
      getSessionToken: () => token,
      setSessionToken: (next) => {
        token = next;
      },
    });

    const health = await adapter.checkHealth();
    expect(health).toEqual({
      status: "ready",
      adapter: "in-memory",
      catalogCount: 0,
    });

    const signup = await adapter.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });
    expect(signup.ok).toBe(true);
    if (!signup.ok) return;
    expect(signup.data.session?.user.email).toBe("ada@example.com");

    const session = await adapter.getSession();
    expect(session?.user.username).toBe("chef_ada");

    const dupEmail = await adapter.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Other",
      username: "other_chef",
    });
    expect(dupEmail).toEqual({
      ok: false,
      error: {
        code: "email_taken",
        message: "An account with this email already exists.",
      },
    });

    await adapter.signOut();
    expect(await adapter.getSession()).toBeNull();

    const badLogin = await adapter.signInWithEmail({
      email: "ada@example.com",
      password: "wrong",
    });
    expect(badLogin.ok).toBe(false);
    if (!badLogin.ok) {
      expect(badLogin.error.code).toBe("invalid_credentials");
    }

    const oauthBad = await adapter.exchangeOAuthCode("invalid-code");
    expect(oauthBad).toEqual({
      ok: false,
      error: {
        code: "oauth_failed",
        message: "Unable to complete Google sign-in right now.",
      },
    });
  });

  it("translates Supabase auth errors to BackendErrorCode without leaking raw provider messages", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const fakeSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        signUp: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: {
            message: "User already registered in internal auth pool xyz",
            code: "user_already_exists",
          },
        }),
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: {
            message: "Invalid login credentials for tenant db-prod-01",
          },
        }),
        signInWithOAuth: vi.fn().mockResolvedValue({
          data: { url: null },
          error: {
            message: "Provider secret mismatch at https://internal.auth/cb",
          },
        }),
        exchangeCodeForSession: vi.fn().mockResolvedValue({
          data: { user: null },
          error: {
            message: "PKCE verifier mismatch on shard 4",
          },
        }),
        signOut: vi.fn().mockResolvedValue({
          error: { message: "Internal session revoke failure" },
        }),
      },
      from: vi.fn(),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(fakeSupabase);

    const signupRes = await adapter.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });
    expect(signupRes).toEqual({
      ok: false,
      error: {
        code: "email_taken",
        message: "An account with this email already exists.",
      },
    });

    const signinRes = await adapter.signInWithEmail({
      email: "ada@example.com",
      password: "Password123!",
    });
    expect(signinRes).toEqual({
      ok: false,
      error: {
        code: "invalid_credentials",
        message: "Invalid email or password.",
      },
    });

    const oauthStart = await adapter.startGoogleOAuth({
      redirectTo: "https://example.com/auth/callback",
    });
    expect(oauthStart).toEqual({
      ok: false,
      error: {
        code: "oauth_failed",
        message: "Unable to start Google sign-in right now.",
      },
    });

    const oauthExchange = await adapter.exchangeOAuthCode("bad-code");
    expect(oauthExchange).toEqual({
      ok: false,
      error: {
        code: "oauth_failed",
        message: "Unable to start Google sign-in right now.",
      },
    });

    const signOutRes = await adapter.signOut();
    expect(signOutRes.ok).toBe(false);
    if (!signOutRes.ok) {
      expect(signOutRes.error.code).toBe("backend_error");
      expect(signOutRes.error.message).not.toContain("Internal session revoke");
    }

    consoleErrorSpy.mockRestore();
  });

  it("ensures and returns profile on getSession in SupabasePersistenceAdapter", async () => {
    const user = makeSupabaseUser();
    const profileRow = {
      id: user.id,
      display_name: "Chef Ada",
      username: "chef_ada",
      bio: null,
      social_links: {},
      avatar_url: null,
      dietary_preferences: [],
    };
    const fakeSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      },
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi
                  .fn()
                  .mockResolvedValue({ data: profileRow, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: vi
                  .fn()
                  .mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        };
      }),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(fakeSupabase);
    const session = await adapter.getSession();
    expect(session?.user.id).toBe(user.id);
    expect(session?.user.username).toBe("chef_ada");
  });
});

describe("PersistencePort adapters — Slice 2: Profile, Top 3 & Public Profile", () => {
  it("manages profile, atomic setTopRecipes, and unredacted getPublicProfileRecord in InMemoryPersistenceAdapter", async () => {
    const publicRecipe = {
      id: "rec-pub-1",
      ownerId: "user-1",
      source: "custom" as const,
      isPublic: true,
      authorName: "Chef Ada",
      title: "Ada Pasta",
      summary: "Tasty",
      cuisines: ["Italian"],
      mealSlots: ["dinner" as const],
      dietTags: [],
      intolerances: [],
      servings: 2,
      prepMinutes: 10,
      cookMinutes: 15,
      imageUrl: null,
      sourceUrl: "https://private-note.example/pasta",
      ingredients: [{ name: "pasta", amount: 200, unit: "g" }],
      instructions: [{ stepNumber: 1, text: "Boil" }],
      nutritionPerServing: null,
      isFavorite: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const privateRecipe = {
      ...publicRecipe,
      id: "rec-priv-1",
      isPublic: false,
      title: "Secret Draft",
    };

    const store = createInMemoryStore({
      recipes: [publicRecipe, privateRecipe],
    });
    store.recipeLikes.push({
      userId: "user-2",
      recipeId: "rec-pub-1",
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    const adapter = createInMemoryPersistenceAdapter({ store });
    const s1 = await adapter.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });
    expect(s1.ok).toBe(true);
    if (!s1.ok || !s1.data.session) return;
    const userId = s1.data.session.user.id;
    // Align recipe ownerId to created userId
    store.recipes[0] = { ...store.recipes[0], ownerId: userId };
    store.recipes[1] = { ...store.recipes[1], ownerId: userId };

    const s2 = await adapter.signUpWithEmail({
      email: "bob@example.com",
      password: "Password123!",
      displayName: "Chef Bob",
      username: "chef_bob",
    });
    expect(s2.ok).toBe(true);

    const dupUsername = await adapter.updateProfile(userId, {
      username: "chef_bob",
    });
    expect(dupUsername.ok).toBe(false);
    if (!dupUsername.ok) {
      expect(dupUsername.error.code).toBe("username_taken");
    }

    const updated = await adapter.updateProfile(userId, {
      bio: "Home cook",
      socialLinks: { website: "https://ada.example" },
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.data.bio).toBe("Home cook");
    }

    const badTop = await adapter.setTopRecipes(userId, ["rec-priv-1"]);
    expect(badTop.ok).toBe(false);
    if (!badTop.ok) {
      expect(badTop.error.code).toBe("validation_error");
    }

    const goodTop = await adapter.setTopRecipes(userId, [
      "rec-pub-1",
      "rec-pub-1",
    ]);
    expect(goodTop).toEqual({ ok: true, data: ["rec-pub-1"] });

    const profile = await adapter.getProfile(userId);
    expect(profile.ok).toBe(true);
    if (profile.ok) {
      expect(profile.data.topRecipeIds).toEqual(["rec-pub-1"]);
    }

    const pubProfile = await adapter.getPublicProfileRecord("chef_ada");
    expect(pubProfile.ok).toBe(true);
    if (pubProfile.ok) {
      expect(pubProfile.data.stats).toEqual({
        publishedRecipesCount: 1,
        likesReceivedCount: 1,
      });
      expect(pubProfile.data.topRecipes).toHaveLength(1);
      // Zero public redaction behind the seam: ownerId/sourceUrl remain raw
      expect(pubProfile.data.publishedRecipes[0].ownerId).toBe(userId);
      expect(pubProfile.data.publishedRecipes[0].sourceUrl).toBe(
        "https://private-note.example/pasta",
      );
    }

    // Atomic pinTopRecipe & unpinTopRecipe in InMemoryPersistenceAdapter
    const badPin = await adapter.pinTopRecipe(userId, "rec-priv-1");
    expect(badPin.ok).toBe(false);
    if (!badPin.ok) expect(badPin.error.code).toBe("validation_error");

    const unpinRes = await adapter.unpinTopRecipe(userId, "rec-pub-1");
    expect(unpinRes).toEqual({ ok: true, data: [] });

    const pinRes = await adapter.pinTopRecipe(userId, "rec-pub-1");
    expect(pinRes).toEqual({ ok: true, data: ["rec-pub-1"] });

    // Idempotent re-pin
    const rePinRes = await adapter.pinTopRecipe(userId, "rec-pub-1");
    expect(rePinRes).toEqual({ ok: true, data: ["rec-pub-1"] });
  });

  it("calls set_profile_top_recipes RPC, maps errors, and returns unredacted public profile in SupabasePersistenceAdapter", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const rpcMock = vi.fn(
      async (
        fn: string,
        args?: Record<string, unknown>,
      ): Promise<{
        data: unknown;
        error: { code: string; message: string } | null;
      }> => {
      void args;
      if (fn === "set_profile_top_recipes") {
        return {
          data: ["22222222-2222-4222-8222-222222222222"],
          error: null,
        };
      }
      if (fn === "pin_profile_top_recipe") {
        return {
          data: ["22222222-2222-4222-8222-222222222222"],
          error: null,
        };
      }
      if (fn === "unpin_profile_top_recipe") {
        return {
          data: [],
          error: null,
        };
      }
      if (fn === "get_public_profile") {
        return {
          data: {
            id: "11111111-1111-4111-8111-111111111111",
            username: "chef_ada",
            display_name: "Chef Ada",
            avatar_url: null,
            bio: "Pasta lover",
            social_links: {},
            total_likes_received: 5,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const recipeRow = {
      id: "22222222-2222-4222-8222-222222222222",
      owner_id: "11111111-1111-4111-8111-111111111111",
      source: "custom",
      is_public: true,
      source_recipe_id: null,
      author_name: "Chef Ada",
      title: "Ada Pasta",
      summary: "Tasty",
      cuisines: ["Italian"],
      meal_slots: ["dinner"],
      diet_tags: [],
      intolerances: [],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 15,
      image_url: null,
      source_url: "https://private.example/source",
      ingredients: [{ name: "pasta", amount: 200, unit: "g" }],
      instructions: [{ stepNumber: 1, text: "Boil" }],
      nutrition_per_serving: null,
      is_favorite: true,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const fakeSupabase = {
      rpc: (fn: string, args?: Record<string, unknown>) => {
        if (fn === "get_public_profile") {
          return {
            maybeSingle: () => rpcMock(fn, args),
          };
        }
        return rpcMock(fn, args);
      },
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            update: () => ({
              eq: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: null,
                    error: {
                      code: "23505",
                      message:
                        "duplicate key value violates unique constraint profiles_username_lower_unique_idx",
                    },
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "recipes") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: vi.fn().mockResolvedValue({
                    data: [recipeRow],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "profile_top_recipes") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: vi.fn().mockResolvedValue({
                      data: [{ position: 1, recipes: recipeRow }],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(fakeSupabase);

    const topRes = await adapter.setTopRecipes("user-1", [
      "22222222-2222-4222-8222-222222222222",
    ]);
    expect(topRes).toEqual({
      ok: true,
      data: ["22222222-2222-4222-8222-222222222222"],
    });
    expect(rpcMock).toHaveBeenCalledWith("set_profile_top_recipes", {
      p_recipe_ids: ["22222222-2222-4222-8222-222222222222"],
    });

    const pinRes = await adapter.pinTopRecipe(
      "user-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(pinRes).toEqual({
      ok: true,
      data: ["22222222-2222-4222-8222-222222222222"],
    });
    expect(rpcMock).toHaveBeenCalledWith("pin_profile_top_recipe", {
      p_recipe_id: "22222222-2222-4222-8222-222222222222",
    });

    const unpinRes = await adapter.unpinTopRecipe(
      "user-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(unpinRes).toEqual({ ok: true, data: [] });
    expect(rpcMock).toHaveBeenCalledWith("unpin_profile_top_recipe", {
      p_recipe_id: "22222222-2222-4222-8222-222222222222",
    });

    const dupRes = await adapter.updateProfile("user-1", {
      username: "taken_name",
    });
    expect(dupRes).toEqual({
      ok: false,
      error: {
        code: "username_taken",
        message: "That username is already taken.",
        fieldErrors: { username: ["That username is already taken."] },
      },
    });

    const pubRes = await adapter.getPublicProfileRecord("chef_ada");
    expect(pubRes.ok).toBe(true);
    if (pubRes.ok) {
      expect(pubRes.data.publishedRecipes[0].ownerId).toBe(
        "11111111-1111-4111-8111-111111111111",
      );
      expect(pubRes.data.stats.likesReceivedCount).toBe(5);
    }

    // Verify RPC error translation (42501 -> unauthorized, 22023 -> validation_error, 500 -> sanitized backend_error)
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "Authentication required" },
    });
    const unauthTop = await adapter.setTopRecipes("user-1", []);
    expect(unauthTop.ok).toBe(false);
    if (!unauthTop.ok) expect(unauthTop.error.code).toBe("unauthorized");

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "XX000",
        message: "pg_internal_stack_trace_leak_do_not_expose",
      },
    });
    const internalTop = await adapter.setTopRecipes("user-1", []);
    expect(internalTop.ok).toBe(false);
    if (!internalTop.ok) {
      expect(internalTop.error.code).toBe("backend_error");
      expect(internalTop.error.message).not.toContain("pg_internal_stack_trace");
    }

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "22023",
        message: "You can pin at most 3 favorite recipes.",
      },
    });
    const maxPin = await adapter.pinTopRecipe(
      "user-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(maxPin.ok).toBe(false);
    if (!maxPin.ok) {
      expect(maxPin.error.code).toBe("validation_error");
      expect(maxPin.error.fieldErrors?.topRecipeIds).toEqual([
        "You can pin at most 3 favorite recipes.",
      ]);
    }

    consoleErrorSpy.mockRestore();
  });
});

describe("PersistencePort adapters — Slice 3: Catalog, Cookbook & Recipes", () => {
  it("supports catalog facets, unified createRecipe, cookbook queries, Top 3 cleanup, and storeRecipeImage in InMemoryPersistenceAdapter", async () => {
    const store = createInMemoryStore();
    const adapter = createInMemoryPersistenceAdapter({ store });

    const signup = await adapter.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });
    expect(signup.ok).toBe(true);
    if (!signup.ok || !signup.data.session) return;
    const userId = signup.data.session.user.id;

    const created = await adapter.createRecipe(userId, {
      source: "custom",
      isPublic: true,
      authorName: "Chef Ada",
      data: {
        title: "Lemon Herb Chicken",
        summary: "Bright weeknight dinner",
        cuisines: ["Mediterranean"],
        mealSlots: ["dinner"],
        dietTags: ["gluten-free"],
        intolerances: [],
        servings: 4,
        prepMinutes: 10,
        cookMinutes: 25,
        imageUrl: null,
        sourceRecipeId: null,
        sourceUrl: null,
        ingredients: [{ name: "chicken", amount: 500, unit: "g" }],
        instructions: [{ stepNumber: 1, text: "Roast until golden." }],
        nutritionPerServing: null,
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const recipeId = created.data.id;

    const catalog = await adapter.queryCatalogWithFacets({
      query: "lemon",
      cuisines: ["Mediterranean"],
    });
    expect(catalog.ok).toBe(true);
    if (catalog.ok) {
      expect(catalog.data.mode).toBe("search");
      expect(catalog.data.items).toHaveLength(1);
      expect(catalog.data.items[0].ownerId).toBe(userId);
    }

    await adapter.setTopRecipes(userId, [recipeId]);
    const unpub = await adapter.setRecipePublished(userId, recipeId, false);
    expect(unpub.ok).toBe(true);
    const profileAfterUnpub = await adapter.getProfile(userId);
    expect(profileAfterUnpub.ok).toBe(true);
    if (profileAfterUnpub.ok) {
      expect(profileAfterUnpub.data.topRecipeIds).toEqual([]);
    }

    const fav = await adapter.setRecipeFavorite(userId, recipeId, true);
    expect(fav.ok).toBe(true);
    if (fav.ok) expect(fav.data.isFavorite).toBe(true);

    const cookbook = await adapter.queryCookbookRecipes(userId, {
      favoritesOnly: true,
    });
    expect(cookbook.ok).toBe(true);
    if (cookbook.ok) {
      expect(cookbook.data.counts.all).toBe(1);
      expect(cookbook.data.counts.favorites).toBe(1);
    }

    const uploaded = await adapter.storeRecipeImage(userId, {
      contentType: "image/png",
      extension: "png",
      bytes: new Uint8Array([1, 2, 3]),
    });
    expect(uploaded.ok).toBe(true);
    if (uploaded.ok) {
      expect(uploaded.data.imageUrl).toMatch(
        new RegExp(`^/api/recipe-images/${userId}/.+\\.png$`),
      );
    }

    const del = await adapter.deleteRecipe(userId, recipeId);
    expect(del).toEqual({ ok: true, data: undefined });
  });

  it("constructs PostgREST filters, calls get_public_catalog_facets RPC, and uploads to Storage in SupabasePersistenceAdapter", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const filterCalls: Array<{ op: string; args: unknown[] }> = [];
    const recipeRow = {
      id: "33333333-3333-4333-8333-333333333333",
      owner_id: "11111111-1111-4111-8111-111111111111",
      source: "custom",
      is_public: true,
      source_recipe_id: null,
      author_name: "Chef Ada",
      title: "Spiced Lentil Soup",
      summary: "Warming soup",
      cuisines: ["Indian"],
      meal_slots: ["dinner"],
      diet_tags: ["vegan"],
      intolerances: [],
      servings: 4,
      prep_minutes: 10,
      cook_minutes: 30,
      image_url: null,
      source_url: null,
      ingredients: [{ name: "lentils", amount: 200, unit: "g" }],
      instructions: [{ stepNumber: 1, text: "Simmer" }],
      nutrition_per_serving: null,
      is_favorite: false,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const queryBuilder = {
      eq: (col: string, val: unknown) => {
        filterCalls.push({ op: "eq", args: [col, val] });
        return queryBuilder;
      },
      ilike: (col: string, val: unknown) => {
        filterCalls.push({ op: "ilike", args: [col, val] });
        return queryBuilder;
      },
      contains: (col: string, val: unknown) => {
        filterCalls.push({ op: "contains", args: [col, val] });
        return queryBuilder;
      },
      not: (col: string, op: string, val: unknown) => {
        filterCalls.push({ op: "not", args: [col, op, val] });
        return queryBuilder;
      },
      overlaps: (col: string, val: unknown) => {
        filterCalls.push({ op: "overlaps", args: [col, val] });
        return queryBuilder;
      },
      order: () => queryBuilder,
      range: (start: number, end: number) => {
        filterCalls.push({ op: "range", args: [start, end] });
        return Promise.resolve({ data: [recipeRow], count: 1, error: null });
      },
    };

    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const getPublicUrlMock = vi.fn((path: string) => ({
      data: { publicUrl: `https://cdn.example/storage/${path}` },
    }));
    const rpcMock = vi.fn().mockResolvedValue({
      data: {
        cuisines: ["Indian", "Italian"],
        diet_tags: ["vegan"],
        intolerances: ["dairy"],
      },
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn(() => ({
        select: () => queryBuilder,
      })),
      storage: {
        from: vi.fn(() => ({
          upload: uploadMock,
          getPublicUrl: getPublicUrlMock,
        })),
      },
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(fakeSupabase);
    const catalogRes = await adapter.queryCatalogWithFacets({
      query: "lentil soup",
      diets: ["vegan"],
      intolerances: ["dairy"],
      cuisines: ["indian"],
      mealSlots: ["dinner"],
      page: 1,
      pageSize: 12,
    });

    expect(rpcMock).toHaveBeenCalledWith("get_public_catalog_facets");
    expect(catalogRes.ok).toBe(true);
    if (catalogRes.ok) {
      expect(catalogRes.data.items).toHaveLength(1);
      expect(catalogRes.data.items[0].ownerId).toBe(
        "11111111-1111-4111-8111-111111111111",
      );
    }
    expect(filterCalls).toContainEqual({
      op: "ilike",
      args: ["search_text", "%lentil%"],
    });
    expect(filterCalls).toContainEqual({
      op: "contains",
      args: ["diet_tags", ["vegan"]],
    });
    expect(filterCalls).toContainEqual({
      op: "not",
      args: ["intolerances", "ov", '{"dairy"}'],
    });
    expect(filterCalls).toContainEqual({
      op: "overlaps",
      args: ["cuisines", ["Indian"]],
    });
    expect(filterCalls).toContainEqual({
      op: "overlaps",
      args: ["meal_slots", ["dinner"]],
    });
    expect(filterCalls).toContainEqual({ op: "range", args: [0, 11] });

    const imgRes = await adapter.storeRecipeImage(
      "11111111-1111-4111-8111-111111111111",
      {
        contentType: "image/webp",
        extension: "webp",
        bytes: new Uint8Array([9, 8, 7]),
      },
    );
    expect(imgRes.ok).toBe(true);
    if (imgRes.ok) {
      expect(imgRes.data.imageUrl).toMatch(
        /^https:\/\/cdn\.example\/storage\/11111111-1111-4111-8111-111111111111\/.+\.webp$/,
      );
    }
    expect(uploadMock).toHaveBeenCalledTimes(1);

    uploadMock.mockResolvedValueOnce({
      error: { message: "s3 bucket internal access denied" },
    });
    const imgErr = await adapter.storeRecipeImage("user-1", {
      contentType: "image/webp",
      extension: "webp",
      bytes: new Uint8Array([9, 8, 7]),
    });
    expect(imgErr).toEqual({
      ok: false,
      error: {
        code: "backend_error",
        message: "Unable to upload recipe cover image.",
      },
    });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "22023",
        message: "You can pin at most 3 favorite recipes.",
      },
    });
    const maxPin = await adapter.pinTopRecipe(
      "user-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(maxPin.ok).toBe(false);
    if (!maxPin.ok) {
      expect(maxPin.error.code).toBe("validation_error");
      expect(maxPin.error.fieldErrors?.topRecipeIds).toEqual([
        "You can pin at most 3 favorite recipes.",
      ]);
    }

    consoleErrorSpy.mockRestore();
  });
});

describe("PersistencePort adapters — Slice 4: Planner, Nutrition & Grocery", () => {
  it("supports planner CRUD, nutrition goals, and atomic mergeGroceryDrafts in InMemoryPersistenceAdapter", async () => {
    const store = createInMemoryStore();
    const adapter = createInMemoryPersistenceAdapter({ store });
    const userId = "user-1";

    const recipeSnapshot = {
      id: "rec-1",
      ownerId: userId,
      source: "custom" as const,
      isPublic: false,
      authorName: "Chef Ada",
      title: "Oatmeal",
      summary: "Warm",
      cuisines: [],
      mealSlots: ["breakfast" as const],
      dietTags: [],
      intolerances: [],
      servings: 1,
      prepMinutes: 5,
      cookMinutes: 5,
      imageUrl: null,
      sourceUrl: null,
      ingredients: [{ name: "oats", amount: 50, unit: "g" }],
      instructions: [{ stepNumber: 1, text: "Cook" }],
      nutritionPerServing: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const createdMeals = await adapter.createPlannedMeals(userId, [
      {
        planDate: "2026-03-01",
        mealSlot: "breakfast",
        recipeId: "rec-1",
        recipeSnapshot,
        servingsMultiplier: 1,
      },
    ]);
    expect(createdMeals.ok).toBe(true);
    if (!createdMeals.ok) return;
    const mealId = createdMeals.data[0].id;

    const listedMeals = await adapter.listPlannedMeals(userId, {
      startDate: "2026-03-01",
      endDate: "2026-03-07",
    });
    expect(listedMeals.ok).toBe(true);
    if (listedMeals.ok) expect(listedMeals.data).toHaveLength(1);

    const updatedMeal = await adapter.updatePlannedMeal(userId, mealId, {
      servingsMultiplier: 2,
    });
    expect(updatedMeal.ok).toBe(true);
    if (updatedMeal.ok) expect(updatedMeal.data.servingsMultiplier).toBe(2);

    const delMeal = await adapter.deletePlannedMeal(userId, mealId);
    expect(delMeal).toEqual({ ok: true, data: undefined });

    expect(await adapter.getNutritionGoal(userId)).toEqual({
      ok: true,
      data: null,
    });
    const goal = await adapter.upsertNutritionGoal(userId, {
      calories: 2000,
      proteinG: 140,
      carbsG: 200,
      fatG: 65,
      sugarG: 40,
    });
    expect(goal.ok).toBe(true);
    if (goal.ok) expect(goal.data.calories).toBe(2000);

    const merge1 = await adapter.mergeGroceryDrafts(
      userId,
      [
        {
          name: "rolled oats",
          amount: 100,
          unit: "g",
          sourceRecipeId: "rec-1",
          sourceDateRange: null,
        },
      ],
      1,
    );
    expect(merge1.ok).toBe(true);
    if (!merge1.ok) return;
    expect(merge1.data.addedCount).toBe(1);
    expect(merge1.data.mealCount).toBe(1);

    const merge2 = await adapter.mergeGroceryDrafts(userId, [
      {
        name: "rolled oats",
        amount: 50,
        unit: "g",
        sourceRecipeId: "rec-1",
        sourceDateRange: null,
      },
    ]);
    expect(merge2.ok).toBe(true);
    if (merge2.ok) {
      expect(merge2.data.updatedCount).toBe(1);
      expect(merge2.data.items[0].amount).toBe(150);
    }

    const itemId = merge1.data.items[0].id;
    await adapter.setGroceryItemChecked(userId, itemId, true);
    const cleared = await adapter.clearCheckedGroceryItems(userId);
    expect(cleared).toEqual({ ok: true, data: { deletedCount: 1 } });
  });

  it("calls merge_grocery_item_drafts RPC and sanitizes errors in SupabasePersistenceAdapter", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const groceryRow = {
      id: "44444444-4444-4444-8444-444444444444",
      user_id: "11111111-1111-4111-8111-111111111111",
      name: "rolled oats",
      amount: 150,
      unit: "g",
      checked: false,
      source_recipe_id: null,
      source_date_range: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const rpcMock = vi.fn().mockResolvedValue({
      data: { addedCount: 1, updatedCount: 0 },
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "grocery_items") {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  order: () => ({
                    order: vi.fn().mockResolvedValue({
                      data: [groceryRow],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(fakeSupabase);
    const drafts = [
      {
        name: "rolled oats",
        amount: 150,
        unit: "g",
        sourceRecipeId: null,
        sourceDateRange: null,
      },
    ];
    const res = await adapter.mergeGroceryDrafts(
      "11111111-1111-4111-8111-111111111111",
      drafts,
      2,
    );

    expect(rpcMock).toHaveBeenCalledWith("merge_grocery_item_drafts", {
      p_drafts: drafts,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.addedCount).toBe(1);
      expect(res.data.mealCount).toBe(2);
      expect(res.data.items).toHaveLength(1);
    }

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: "deadlock detected on relation grocery_items_pkey" },
    });
    const errRes = await adapter.mergeGroceryDrafts(
      "11111111-1111-4111-8111-111111111111",
      drafts,
    );
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.code).toBe("backend_error");
      expect(errRes.error.message).not.toContain("grocery_items_pkey");
    }

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "22023",
        message: "You can pin at most 3 favorite recipes.",
      },
    });
    const maxPin = await adapter.pinTopRecipe(
      "user-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(maxPin.ok).toBe(false);
    if (!maxPin.ok) {
      expect(maxPin.error.code).toBe("validation_error");
      expect(maxPin.error.fieldErrors?.topRecipeIds).toEqual([
        "You can pin at most 3 favorite recipes.",
      ]);
    }

    consoleErrorSpy.mockRestore();
  });
});

describe("PersistencePort adapters — Slice 5: Notes, Cook Logs, Feed, Likes & Comments", () => {
  it("supports notes, cook logs, unredacted queryFeedRecipes, likes, and comments in InMemoryPersistenceAdapter", async () => {
    const store = createInMemoryStore();
    const adapter = createInMemoryPersistenceAdapter({ store });

    const signup = await adapter.signUpWithEmail({
      email: "ada@example.com",
      password: "Password123!",
      displayName: "Chef Ada",
      username: "chef_ada",
    });
    expect(signup.ok).toBe(true);
    if (!signup.ok || !signup.data.session) return;
    const userId = signup.data.session.user.id;

    const created = await adapter.createRecipe(userId, {
      source: "custom",
      isPublic: true,
      authorName: "Chef Ada",
      data: {
        title: "Crispy Tofu",
        summary: "Golden cubes",
        cuisines: ["Asian"],
        mealSlots: ["dinner"],
        dietTags: ["vegan"],
        intolerances: [],
        servings: 2,
        prepMinutes: 10,
        cookMinutes: 15,
        imageUrl: null,
        sourceRecipeId: null,
        sourceUrl: "https://private.example/tofu",
        ingredients: [{ name: "tofu", amount: 300, unit: "g" }],
        instructions: [{ stepNumber: 1, text: "Pan fry" }],
        nutritionPerServing: null,
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const recipeId = created.data.id;

    // Notes
    expect(await adapter.getRecipeNote(userId, recipeId)).toEqual({
      ok: true,
      data: null,
    });
    const note = await adapter.upsertRecipeNote(
      userId,
      recipeId,
      "Press tofu 15 mins",
    );
    expect(note.ok).toBe(true);
    if (note.ok) expect(note.data.note).toBe("Press tofu 15 mins");
    expect(await adapter.deleteRecipeNote(userId, recipeId)).toEqual({
      ok: true,
      data: undefined,
    });

    // Cook logs
    const log = await adapter.createCookLog(userId, recipeId, {
      cookedAt: "2026-03-01T18:00:00.000Z",
      note: "Very crispy",
    });
    expect(log.ok).toBe(true);
    if (!log.ok) return;
    const logs = await adapter.listCookLogs(userId, recipeId);
    expect(logs.ok).toBe(true);
    if (logs.ok) expect(logs.data).toHaveLength(1);
    const updatedLog = await adapter.updateCookLog(userId, recipeId, log.data.id, {
      note: "Extra crispy",
    });
    expect(updatedLog.ok).toBe(true);
    if (updatedLog.ok) expect(updatedLog.data.note).toBe("Extra crispy");
    expect(await adapter.deleteCookLog(userId, recipeId, log.data.id)).toEqual({
      ok: true,
      data: undefined,
    });

    // Likes & comments
    const liked = await adapter.likeRecipe(userId, recipeId);
    expect(liked.ok).toBe(true);
    if (liked.ok) {
      expect(liked.data.likeCount).toBe(1);
      expect(liked.data.likedByMe).toBe(true);
    }

    const comment = await adapter.createRecipeComment(
      userId,
      recipeId,
      "Delicious!",
    );
    expect(comment.ok).toBe(true);
    if (!comment.ok) return;

    // Feed projection (unredacted behind seam)
    const feed = await adapter.queryFeedRecipes({ sort: "most_liked" }, userId);
    expect(feed.ok).toBe(true);
    if (feed.ok) {
      expect(feed.data.items).toHaveLength(1);
      expect(feed.data.items[0].likeCount).toBe(1);
      expect(feed.data.items[0].likedByMe).toBe(true);
      expect(feed.data.items[0].commentCount).toBe(1);
      expect(feed.data.items[0].creator.username).toBe("chef_ada");
      expect(feed.data.items[0].recipe.ownerId).toBe(userId);
    }

    await adapter.unlikeRecipe(userId, recipeId);
    await adapter.deleteRecipeComment(userId, recipeId, comment.data.id);
    const commentsAfter = await adapter.listRecipeComments(recipeId);
    expect(commentsAfter).toEqual({ ok: true, data: [] });
  });

  it("queries public feed with get_public_profile_summaries RPC and sanitizes errors in SupabasePersistenceAdapter", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const recipeRow = {
      id: "55555555-5555-4555-8555-555555555555",
      owner_id: "11111111-1111-4111-8111-111111111111",
      source: "custom",
      is_public: true,
      source_recipe_id: null,
      author_name: "Chef Ada",
      title: "Feed Soup",
      summary: "Rich soup",
      cuisines: ["French"],
      meal_slots: ["dinner"],
      diet_tags: [],
      intolerances: [],
      servings: 2,
      prep_minutes: 10,
      cook_minutes: 20,
      image_url: null,
      source_url: "https://private.example/soup",
      ingredients: [{ name: "onion", amount: 2, unit: "" }],
      instructions: [{ stepNumber: 1, text: "Simmer" }],
      nutrition_per_serving: null,
      is_favorite: false,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const rpcMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          username: "chef_ada",
          display_name: "Chef Ada",
          avatar_url: null,
        },
      ],
      error: null,
    });

    const fakeSupabase = {
      rpc: rpcMock,
      from: vi.fn((table: string) => {
        if (table === "recipes") {
          return {
            select: () => ({
              eq: () => ({
                not: () => ({
                  neq: () => ({
                    order: () => ({
                      order: vi.fn().mockResolvedValue({
                        data: [recipeRow],
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "recipe_likes") {
          return {
            select: () => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    recipe_id: "55555555-5555-4555-8555-555555555555",
                    user_id: "11111111-1111-4111-8111-111111111111",
                  },
                ],
                error: null,
              }),
            }),
            upsert: vi.fn().mockResolvedValue({
              error: { message: "rls violation on table recipe_likes" },
            }),
          };
        }
        if (table === "recipe_comments") {
          return {
            select: () => ({
              in: vi.fn().mockResolvedValue({
                data: [{ recipe_id: "55555555-5555-4555-8555-555555555555" }],
                error: null,
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(fakeSupabase);
    const feedRes = await adapter.queryFeedRecipes(
      { sort: "newest", page: 1, pageSize: 10 },
      "11111111-1111-4111-8111-111111111111",
    );

    expect(rpcMock).toHaveBeenCalledWith("get_public_profile_summaries", {
      p_user_ids: ["11111111-1111-4111-8111-111111111111"],
    });
    expect(feedRes.ok).toBe(true);
    if (feedRes.ok) {
      expect(feedRes.data.items).toHaveLength(1);
      expect(feedRes.data.items[0].likeCount).toBe(1);
      expect(feedRes.data.items[0].likedByMe).toBe(true);
      expect(feedRes.data.items[0].commentCount).toBe(1);
      expect(feedRes.data.items[0].creator.username).toBe("chef_ada");
      // Unredacted behind seam
      expect(feedRes.data.items[0].recipe.ownerId).toBe(
        "11111111-1111-4111-8111-111111111111",
      );
    }

    const likeErr = await adapter.likeRecipe(
      "11111111-1111-4111-8111-111111111111",
      "55555555-5555-4555-8555-555555555555",
    );
    expect(likeErr.ok).toBe(false);
    if (!likeErr.ok) {
      expect(likeErr.error.code).toBe("backend_error");
      expect(likeErr.error.message).not.toContain("recipe_likes");
    }

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "22023",
        message: "You can pin at most 3 favorite recipes.",
      },
    });
    const maxPin = await adapter.pinTopRecipe(
      "user-1",
      "22222222-2222-4222-8222-222222222222",
    );
    expect(maxPin.ok).toBe(false);
    if (!maxPin.ok) {
      expect(maxPin.error.code).toBe("validation_error");
      expect(maxPin.error.fieldErrors?.topRecipeIds).toEqual([
        "You can pin at most 3 favorite recipes.",
      ]);
    }

    consoleErrorSpy.mockRestore();
  });
});

describe("PersistencePort adapters — Supabase query, coercion & error-mapping edge cases", () => {
  it("reports ready vs degraded health status in SupabasePersistenceAdapter", async () => {
    const healthyClient = {
      from: vi.fn((table: string) => {
        if (table === "recipes") {
          return {
            select: () => ({
              eq: vi.fn().mockResolvedValue({ count: 7, error: null }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    expect(await createSupabasePersistenceAdapter(healthyClient).checkHealth()).toEqual({
      status: "ready",
      adapter: "supabase",
      catalogCount: 7,
    });

    const brokenClient = {
      from: vi.fn(() => ({
        select: () => ({
          eq: vi.fn().mockResolvedValue({
            count: null,
            error: { message: "connection refused" },
          }),
        }),
      })),
    } as unknown as SupabaseClient;

    expect(await createSupabasePersistenceAdapter(brokenClient).checkHealth()).toEqual({
      status: "degraded",
      adapter: "supabase",
      catalogCount: 0,
    });
  });

  it("propagates database errors on getProfile, queryCatalogWithFacets, and getRecipeById without fallback", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const errResult = {
      data: null,
      count: null,
      error: { message: "relation public.recipes does not exist" },
    };
    const errClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "rpc err" } }),
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: null,
                  error: { message: "permission denied for table profiles" },
                }),
              }),
            }),
          };
        }
        if (table === "recipes") {
          const query = {
            select: () => query,
            eq: () => query,
            or: () => query,
            overlaps: () => query,
            lte: () => query,
            order: () => query,
            range: vi.fn().mockResolvedValue(errResult),
            maybeSingle: vi.fn().mockResolvedValue(errResult),
            then: (resolve: (val: typeof errResult) => unknown) =>
              Promise.resolve(errResult).then(resolve),
          };
          return query;
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(errClient);

    const profileRes = await adapter.getProfile("11111111-1111-4111-8111-111111111111");
    expect(profileRes).toMatchObject({
      ok: false,
      error: { code: "backend_error" },
    });

    const catalogRes = await adapter.queryCatalogWithFacets({ query: "pasta" });
    expect(catalogRes).toMatchObject({
      ok: false,
      error: { code: "backend_error" },
    });

    const recipeRes = await adapter.getRecipeById("10000000-0000-4000-8000-000000000010");
    expect(recipeRes).toMatchObject({
      ok: false,
      error: { code: "backend_error" },
    });

    consoleErrorSpy.mockRestore();
  });

  it("coerces Postgres numeric strings in getNutritionGoal", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const client = {
      from: vi.fn((table: string) => {
        if (table === "nutrition_goals") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    user_id: userId,
                    calories: "1950.50",
                    protein_g: "135",
                    carbs_g: "200.25",
                    fat_g: "0.00",
                    sugar_g: "0",
                    updated_at: "2026-01-01T00:00:00.000Z",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      }),
    } as unknown as SupabaseClient;

    const adapter = createSupabasePersistenceAdapter(client);
    const res = await adapter.getNutritionGoal(userId);
    expect(res).toEqual({
      ok: true,
      data: {
        userId,
        calories: 1950.5,
        proteinG: 135,
        carbsG: 200.25,
        fatG: 0,
        sugarG: 0,
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });
  });
});




