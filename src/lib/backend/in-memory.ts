import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import {
  normalizeEmail,
  parseWithValidation,
  profileUpdateSchema,
  signInSchema,
  signUpSchema,
  usernameSchema,
} from "@/lib/auth/validation";
import type { AppBackend, BackendHealthStatus } from "@/lib/backend/port";
import type {
  AddManualGroceryItemInput,
  AddMealPlanToGroceryListInput,
  AddRecipeToGroceryListInput,
  BackendResult,
  CatalogPageResult,
  CatalogQuery,
  CookbookQuery,
  CookbookResult,
  CookLog,
  CreateCookLogInput,
  CreateRecipeCommentInput,
  FeedPageResult,
  FeedQuery,
  FeedRecipeItem,
  GroceryItem,
  GroceryListBatchResult,
  MealPlanQuery,
  NutritionGoal,
  NutritionGoalInput,
  PlannedMeal,
  ProfileUpdateInput,
  PublicProfile,
  Recipe,
  RecipeAuthorInput,
  RecipeComment,
  RecipeLiker,
  RecipeLikesSummary,
  RecipeNote,
  ScheduleMealInput,
  SignInInput,
  SignUpInput,
  SignUpResult,
  UpdateCookLogInput,
  UpdatePlannedMealInput,
  UpdateRecipeCommentInput,
  UploadRecipeImageInput,
  UpsertRecipeNoteInput,
  UserProfile,
  UserSession,
} from "@/lib/domain/types";
import {
  addMealPlanToGroceryListSchema,
  addRecipeToGroceryListSchema,
  type AggregatedIngredientDraft,
  aggregateMealPlanIngredients,
  aggregateRecipeIngredients,
  formatGroceryDateRange,
  manualGroceryItemSchema,
  mergeGroceryItemDrafts,
} from "@/lib/grocery/aggregator";
import {
  createCookLogSchema,
  updateCookLogSchema,
  upsertRecipeNoteSchema,
} from "@/lib/recipes/kitchen-log";
import { parseNutritionGoalInput } from "@/lib/health/nutrition-goals";
import type { UsdaFoodProfile } from "@/lib/nutrition/providers";
import {
  buildVariationDraftRecipe,
  parseRecipeAuthorInput,
  validateRecipeImageUpload,
} from "@/lib/recipes/authoring";
import {
  DEFAULT_FEED_PAGE_SIZE,
  MAX_FEED_PAGE_SIZE,
  recipeCommentBodySchema,
} from "@/lib/recipes/social";
import {
  queryCatalogRecipes as filterAndPaginateCatalog,
  redactPublicCatalogRecipe,
} from "@/lib/recipes/catalog";
import {
  getPublishForbiddenError,
  queryCookbookRecipes as filterAndCountCookbook,
} from "@/lib/recipes/cookbook";

interface StoredAccount {
  profile: UserProfile;
  passwordHash: string | null;
}

export interface InMemoryOAuthUserSeed {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface InMemoryOAuthConfig {
  googleAuthUrl: string;
  codes: Record<string, InMemoryOAuthUserSeed>;
}

export interface StoredRecipeImage {
  ownerId: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface InMemoryStore {
  accountsById: Map<string, StoredAccount>;
  userIdByEmail: Map<string, string>;
  userIdByUsername: Map<string, string>;
  sessions: Map<string, string>;
  recipes: Recipe[];
  plannedMeals: PlannedMeal[];
  groceryItems: GroceryItem[];
  recipeNotes: Map<string, RecipeNote>;
  cookLogs: CookLog[];
  recipeLikes: Array<{ userId: string; recipeId: string; createdAt: string }>;
  recipeComments: RecipeComment[];
  nutritionGoals: Map<string, NutritionGoal>;
  recipeImages: Map<string, StoredRecipeImage>;
  usdaFoodCache: Map<number, UsdaFoodProfile>;
  oauthCodes: Map<string, InMemoryOAuthUserSeed>;
  googleAuthUrl: string | null;
}

export interface InMemoryBackendSeed {
  session?: UserSession | null;
  recipes?: Recipe[];
  store?: InMemoryStore;
  getSessionToken?: () => string | null;
  setSessionToken?: (token: string | null) => void;
  oauthConfig?: InMemoryOAuthConfig;
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;

  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;

  return timingSafeEqual(actual, expected);
}

export function createInMemoryStore(
  initial: {
    recipes?: Recipe[];
    oauthConfig?: InMemoryOAuthConfig;
  } = {},
): InMemoryStore {
  const oauthCodes = new Map<string, InMemoryOAuthUserSeed>();
  if (initial.oauthConfig?.codes) {
    for (const [code, user] of Object.entries(initial.oauthConfig.codes)) {
      oauthCodes.set(code, structuredClone(user));
    }
  }

  return {
    accountsById: new Map(),
    userIdByEmail: new Map(),
    userIdByUsername: new Map(),
    sessions: new Map(),
    recipes: structuredClone(initial.recipes ?? []),
    plannedMeals: [],
    groceryItems: [],
    recipeNotes: new Map(),
    cookLogs: [],
    recipeLikes: [],
    recipeComments: [],
    nutritionGoals: new Map(),
    recipeImages: new Map(),
    usdaFoodCache: new Map(),
    oauthCodes,
    googleAuthUrl: initial.oauthConfig?.googleAuthUrl ?? null,
  };
}

/**
 * Creates an isolated or store-backed in-memory AppBackend adapter
 * for tests and local baseline execution.
 */
export function createInMemoryAppBackend(
  seed: InMemoryBackendSeed = {},
): AppBackend {
  const store =
    seed.store ??
    createInMemoryStore({
      recipes: seed.recipes,
      oauthConfig: seed.oauthConfig,
    });

  let localToken: string | null = null;
  const readToken = seed.getSessionToken ?? (() => localToken);
  const writeToken =
    seed.setSessionToken ??
    ((token: string | null) => {
      localToken = token;
    });

  if (seed.session) {
    const profile = structuredClone(seed.session.user);
    const emailKey = normalizeEmail(profile.email);
    profile.email = emailKey;
    if (!store.accountsById.has(profile.id)) {
      store.accountsById.set(profile.id, { profile, passwordHash: null });
      store.userIdByEmail.set(emailKey, profile.id);
      if (profile.username) {
        store.userIdByUsername.set(profile.username.toLowerCase(), profile.id);
      }
    }
    const token = randomUUID();
    store.sessions.set(token, profile.id);
    writeToken(token);
  }

  function resolveAuthenticatedAccount(): StoredAccount | null {
    const token = readToken();
    if (!token) return null;
    const userId = store.sessions.get(token);
    if (!userId) return null;
    return store.accountsById.get(userId) ?? null;
  }

  function createSessionForUser(userId: string): UserSession {
    const account = store.accountsById.get(userId);
    if (!account) {
      throw new Error(`Missing account for user ${userId}`);
    }
    const token = randomUUID();
    store.sessions.set(token, userId);
    writeToken(token);
    return { user: structuredClone(account.profile) };
  }

  function requireAuthenticatedAccount(
    actionDescription: string,
  ): BackendResult<StoredAccount> {
    const account = resolveAuthenticatedAccount();
    if (!account) {
      return {
        ok: false,
        error: {
          code: "unauthorized",
          message: `Sign in to ${actionDescription}.`,
        },
      };
    }
    return { ok: true, data: account };
  }

  function validateTargetOwnership(
    targetId: string | undefined,
    actionDescription: string,
  ): BackendResult<StoredAccount> {
    const actor = requireAuthenticatedAccount(actionDescription);
    if (!actor.ok) return actor;

    if (targetId && targetId !== actor.data.profile.id) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: `You can only ${actionDescription.replace("your ", "your own ")}.`,
        },
      };
    }

    return actor;
  }

  function requireOwnedRecipe(
    recipeId: string,
    actionDescription: string,
  ): BackendResult<{ account: StoredAccount; index: number; recipe: Recipe }> {
    const actor = requireAuthenticatedAccount(actionDescription);
    if (!actor.ok) return actor;

    const trimmedId = recipeId.trim();
    const index = trimmedId
      ? store.recipes.findIndex(
        (item) =>
          item.id === trimmedId &&
          (item.isPublic || item.ownerId === actor.data.profile.id),
      )
      : -1;

    if (index < 0) {
      return {
        ok: false,
        error: {
          code: "not_found",
          message: "Recipe not found.",
        },
      };
    }

    const recipe = store.recipes[index];
    if (recipe.ownerId !== actor.data.profile.id) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: "You can only modify recipes in your own Cookbook.",
        },
      };
    }

    return { ok: true, data: { account: actor.data, index, recipe } };
  }

  function attachAdaptedFrom(recipe: Recipe): Recipe {
    if (recipe.source !== "custom" || !recipe.sourceRecipeId) {
      return recipe;
    }
    const original = store.recipes.find(
      (item) => item.id === recipe.sourceRecipeId && item.isPublic,
    );
    return {
      ...recipe,
      adaptedFrom: original
        ? { id: original.id, title: original.title }
        : null,
    };
  }

  function createOwnedRecipe(
    input: RecipeAuthorInput,
    source: "custom" | "ai" | "imported",
  ): BackendResult<Recipe> {
    const actor = requireAuthenticatedAccount(
      source === "ai"
        ? "save AI recipes"
        : source === "imported"
          ? "import recipes"
          : "create custom recipes",
    );
    if (!actor.ok) return actor;

    const parsed = parseRecipeAuthorInput(input);
    if (!parsed.ok) return parsed;

    const { sourceRecipeId: rawSourceRecipeId, ...recipeFields } = parsed.data;
    let resolvedSourceRecipeId: string | null = null;
    if (source === "custom" && rawSourceRecipeId) {
      const sourceRecipe = store.recipes.find(
        (item) =>
          item.id === rawSourceRecipeId &&
          (item.isPublic || item.ownerId === actor.data.profile.id),
      );
      if (!sourceRecipe) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Source recipe not found.",
          },
        };
      }
      resolvedSourceRecipeId = sourceRecipe.id;
    }

    const now = new Date().toISOString();
    const recipe: Recipe = {
      id: randomUUID(),
      ownerId: actor.data.profile.id,
      source,
      isPublic: false,
      sourceRecipeId: resolvedSourceRecipeId,
      authorName: actor.data.profile.displayName,
      ...recipeFields,
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
    };

    store.recipes.push(recipe);
    return {
      ok: true,
      data: structuredClone(attachAdaptedFrom(recipe)),
    };
  }

  return {
    async checkHealth(): Promise<BackendHealthStatus> {
      const catalogCount = store.recipes.filter(
        (recipe) => recipe.isPublic,
      ).length;
      return {
        status: "ready",
        adapter: "in-memory",
        catalogCount,
      };
    },

    async getSession(): Promise<UserSession | null> {
      const account = resolveAuthenticatedAccount();
      if (!account) return null;
      return { user: structuredClone(account.profile) };
    },

    async signUpWithEmail(
      input: SignUpInput,
    ): Promise<BackendResult<SignUpResult>> {
      const parsed = parseWithValidation(
        signUpSchema,
        input,
        "Please check the highlighted sign-up fields.",
      );
      if (!parsed.ok) return parsed;

      const { displayName, username, email, password } = parsed.data;
      if (store.userIdByEmail.has(email)) {
        return {
          ok: false,
          error: {
            code: "email_taken",
            message: "An account with this email already exists.",
          },
        };
      }
      if (store.userIdByUsername.has(username)) {
        return {
          ok: false,
          error: {
            code: "username_taken",
            message: "That username is already taken.",
            fieldErrors: { username: ["That username is already taken."] },
          },
        };
      }

      const userId = randomUUID();
      const profile: UserProfile = {
        id: userId,
        email,
        displayName,
        username,
        bio: null,
        socialLinks: {},
        topRecipeIds: [],
        avatarUrl: null,
        dietaryPreferences: [],
      };

      store.accountsById.set(userId, {
        profile,
        passwordHash: hashPassword(password),
      });
      store.userIdByEmail.set(email, userId);
      store.userIdByUsername.set(username, userId);

      const session = createSessionForUser(userId);
      return {
        ok: true,
        data: {
          session,
          requiresEmailConfirmation: false,
        },
      };
    },

    async signInWithEmail(
      input: SignInInput,
    ): Promise<BackendResult<UserSession>> {
      const parsed = parseWithValidation(
        signInSchema,
        input,
        "Please enter a valid email and password.",
      );
      if (!parsed.ok) return parsed;

      const { email, password } = parsed.data;
      const userId = store.userIdByEmail.get(email);
      const account = userId ? store.accountsById.get(userId) : undefined;

      if (!account || !verifyPassword(password, account.passwordHash)) {
        return {
          ok: false,
          error: {
            code: "invalid_credentials",
            message: "Invalid email or password.",
          },
        };
      }

      return {
        ok: true,
        data: createSessionForUser(account.profile.id),
      };
    },

    async startGoogleOAuth({
      redirectTo,
    }): Promise<BackendResult<{ url: string }>> {
      if (!store.googleAuthUrl) {
        return {
          ok: false,
          error: {
            code: "oauth_unavailable",
            message:
              "Google sign-in is not configured in this local environment. Use email and password or configure Supabase OAuth.",
          },
        };
      }

      const url = new URL(store.googleAuthUrl);
      url.searchParams.set("redirect_to", redirectTo);
      return {
        ok: true,
        data: { url: url.toString() },
      };
    },

    async exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>> {
      const trimmedCode = code.trim();
      const oauthSeed = trimmedCode
        ? store.oauthCodes.get(trimmedCode)
        : undefined;

      if (!oauthSeed) {
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message: "Unable to verify Google sign-in. Please try again.",
          },
        };
      }

      // Single-use authorization code
      store.oauthCodes.delete(trimmedCode);

      const normalizedEmail = normalizeEmail(oauthSeed.email);
      const existingIdForEmail = store.userIdByEmail.get(normalizedEmail);
      const targetUserId = existingIdForEmail ?? oauthSeed.id;

      if (!store.accountsById.has(targetUserId)) {
        const profile: UserProfile = {
          id: targetUserId,
          email: normalizedEmail,
          displayName: oauthSeed.displayName.trim() || "Chef",
          username: null,
          bio: null,
          socialLinks: {},
          topRecipeIds: [],
          avatarUrl: oauthSeed.avatarUrl ?? null,
          dietaryPreferences: [],
        };
        store.accountsById.set(profile.id, { profile, passwordHash: null });
        store.userIdByEmail.set(normalizedEmail, profile.id);
      }

      return {
        ok: true,
        data: createSessionForUser(targetUserId),
      };
    },

    async signOut(): Promise<BackendResult<void>> {
      const token = readToken();
      if (token) {
        store.sessions.delete(token);
      }
      writeToken(null);
      return { ok: true, data: undefined };
    },

    async getProfile(profileId?: string): Promise<BackendResult<UserProfile>> {
      const ownership = validateTargetOwnership(profileId, "view your profile");
      if (!ownership.ok) return ownership;

      const profile = ownership.data.profile;
      if (profile.topRecipeIds?.length) {
        profile.topRecipeIds = profile.topRecipeIds.filter((id) =>
          store.recipes.some((r) => r.id === id && r.isPublic),
        );
      }

      return {
        ok: true,
        data: structuredClone(profile),
      };
    },

    async updateProfile(
      input: ProfileUpdateInput & { profileId?: string },
    ): Promise<BackendResult<UserProfile>> {
      const ownership = validateTargetOwnership(
        input.profileId,
        "update your profile",
      );
      if (!ownership.ok) return ownership;

      const parsed = parseWithValidation(
        profileUpdateSchema,
        {
          displayName: input.displayName,
          username: input.username,
          bio: input.bio,
          socialLinks: input.socialLinks,
          topRecipeIds: input.topRecipeIds,
          avatarUrl: input.avatarUrl,
          dietaryPreferences: input.dietaryPreferences,
        },
        "Please check your profile details.",
      );
      if (!parsed.ok) return parsed;

      const targetProfile = ownership.data.profile;

      if (parsed.data.username !== undefined) {
        const existingOwner = store.userIdByUsername.get(parsed.data.username);
        if (existingOwner && existingOwner !== targetProfile.id) {
          return {
            ok: false,
            error: {
              code: "username_taken",
              message: "That username is already taken.",
              fieldErrors: { username: ["That username is already taken."] },
            },
          };
        }
      }

      if (parsed.data.topRecipeIds !== undefined) {
        for (const recipeId of parsed.data.topRecipeIds) {
          const found = store.recipes.find((r) => r.id === recipeId);
          if (!found || !found.isPublic) {
            return {
              ok: false,
              error: {
                code: "validation_error",
                message: "Top 3 favorites can only include public recipes.",
                fieldErrors: {
                  topRecipeIds: ["Only public recipes can be pinned to Top 3."],
                },
              },
            };
          }
        }
        targetProfile.topRecipeIds = parsed.data.topRecipeIds;
      }

      if (parsed.data.username !== undefined) {
        if (targetProfile.username) {
          store.userIdByUsername.delete(targetProfile.username.toLowerCase());
        }
        targetProfile.username = parsed.data.username;
        store.userIdByUsername.set(parsed.data.username, targetProfile.id);
      }
      if (parsed.data.displayName !== undefined) {
        targetProfile.displayName = parsed.data.displayName;
      }
      if (parsed.data.bio !== undefined) {
        targetProfile.bio = parsed.data.bio;
      }
      if (parsed.data.socialLinks !== undefined) {
        targetProfile.socialLinks = {
          ...(targetProfile.socialLinks ?? {}),
          ...parsed.data.socialLinks,
        };
      }
      if (parsed.data.avatarUrl !== undefined) {
        targetProfile.avatarUrl = parsed.data.avatarUrl;
      }
      if (parsed.data.dietaryPreferences !== undefined) {
        targetProfile.dietaryPreferences = parsed.data.dietaryPreferences;
      }

      return {
        ok: true,
        data: structuredClone(targetProfile),
      };
    },

    async getPublicProfileByUsername(
      rawUsername: string,
    ): Promise<BackendResult<PublicProfile>> {
      const parsed = usernameSchema.safeParse(rawUsername);
      if (!parsed.success) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Public profile not found.",
          },
        };
      }

      const userId = store.userIdByUsername.get(parsed.data);
      const account = userId ? store.accountsById.get(userId) : undefined;
      if (!account || !account.profile.username) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Public profile not found.",
          },
        };
      }

      const profile = account.profile;
      const publishedRecipes = store.recipes
        .filter((recipe) => recipe.ownerId === profile.id && recipe.isPublic)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(redactPublicCatalogRecipe);

      const topRecipes = (profile.topRecipeIds ?? [])
        .map((id) => store.recipes.find((r) => r.id === id && r.isPublic))
        .filter((r): r is Recipe => Boolean(r))
        .slice(0, 3)
        .map(redactPublicCatalogRecipe);

      const publishedRecipeIds = new Set(
        publishedRecipes.map((recipe) => recipe.id),
      );
      const likesReceivedCount = store.recipeLikes.filter((like) =>
        publishedRecipeIds.has(like.recipeId),
      ).length;

      return {
        ok: true,
        data: {
          id: profile.id,
          username: profile.username!,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          bio: profile.bio ?? null,
          socialLinks: structuredClone(profile.socialLinks ?? {}),
          stats: {
            publishedRecipesCount: publishedRecipes.length,
            likesReceivedCount,
          },
          topRecipes,
          publishedRecipes,
        },
      };
    },

    async pinTopRecipe(recipeId: string): Promise<BackendResult<UserProfile>> {
      const trimmedId = recipeId.trim();
      if (!trimmedId) {
        return {
          ok: false,
          error: {
            code: "validation_error",
            message: "Recipe ID is required.",
            fieldErrors: { topRecipeIds: ["Recipe ID is required."] },
          },
        };
      }

      const actor = requireAuthenticatedAccount("pin a favorite recipe");
      if (!actor.ok) return actor;

      const recipe = store.recipes.find((r) => r.id === trimmedId);
      if (!recipe || !recipe.isPublic) {
        return {
          ok: false,
          error: {
            code: "validation_error",
            message: "Only public recipes can be pinned to Top 3.",
            fieldErrors: {
              topRecipeIds: ["Only public recipes can be pinned to Top 3."],
            },
          },
        };
      }

      const profile = actor.data.profile;
      const current = (profile.topRecipeIds ?? []).filter((id) =>
        store.recipes.some((r) => r.id === id && r.isPublic),
      );

      if (current.includes(trimmedId)) {
        profile.topRecipeIds = current;
        return { ok: true, data: structuredClone(profile) };
      }

      if (current.length >= 3) {
        return {
          ok: false,
          error: {
            code: "validation_error",
            message: "You can pin at most 3 favorite recipes.",
            fieldErrors: {
              topRecipeIds: ["You can pin at most 3 favorite recipes."],
            },
          },
        };
      }

      profile.topRecipeIds = [...current, trimmedId];
      return { ok: true, data: structuredClone(profile) };
    },

    async unpinTopRecipe(
      recipeId: string,
    ): Promise<BackendResult<UserProfile>> {
      const trimmedId = recipeId.trim();
      if (!trimmedId) {
        return {
          ok: false,
          error: {
            code: "validation_error",
            message: "Recipe ID is required.",
            fieldErrors: { topRecipeIds: ["Recipe ID is required."] },
          },
        };
      }

      const actor = requireAuthenticatedAccount("unpin a favorite recipe");
      if (!actor.ok) return actor;

      const profile = actor.data.profile;
      profile.topRecipeIds = (profile.topRecipeIds ?? []).filter(
        (id) =>
          id !== trimmedId &&
          store.recipes.some((r) => r.id === id && r.isPublic),
      );
      return { ok: true, data: structuredClone(profile) };
    },

    async listCatalogRecipes(): Promise<Recipe[]> {
      return structuredClone(
        store.recipes.filter((recipe) => recipe.isPublic),
      );
    },

    async queryCatalogRecipes(
      query?: CatalogQuery,
    ): Promise<BackendResult<CatalogPageResult>> {
      const result = filterAndPaginateCatalog(store.recipes, query);
      return {
        ok: true,
        data: structuredClone(result),
      };
    },

    async getCatalogRecipeById(
      recipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const trimmedId = recipeId.trim();
      const recipe = trimmedId
        ? store.recipes.find((item) => item.id === trimmedId && item.isPublic)
        : undefined;

      if (!recipe) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Recipe not found.",
          },
        };
      }

      const ownerAccount = recipe.ownerId
        ? store.accountsById.get(recipe.ownerId)
        : undefined;

      return {
        ok: true,
        data: structuredClone(
          attachAdaptedFrom({
            ...recipe,
            authorUsername:
              ownerAccount?.profile.username ?? recipe.authorUsername ?? null,
            authorAvatarUrl:
              ownerAccount?.profile.avatarUrl ?? recipe.authorAvatarUrl ?? null,
          }),
        ),
      };
    },

    async queryCookbookRecipes(
      query?: CookbookQuery,
    ): Promise<BackendResult<CookbookResult>> {
      const actor = requireAuthenticatedAccount("view your Cookbook");
      if (!actor.ok) return actor;

      const ownedRecipes = store.recipes.filter(
        (recipe) =>
          recipe.ownerId === actor.data.profile.id &&
          recipe.source !== "curated",
      );

      return {
        ok: true,
        data: structuredClone(filterAndCountCookbook(ownedRecipes, query)),
      };
    },

    async getCookbookRecipeById(
      recipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const actor = requireAuthenticatedAccount("view Cookbook recipes");
      if (!actor.ok) return actor;

      const trimmedId = recipeId.trim();
      const recipe = trimmedId
        ? store.recipes.find(
          (item) =>
            item.id === trimmedId &&
            item.ownerId === actor.data.profile.id &&
            item.source !== "curated",
        )
        : undefined;

      if (!recipe) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Recipe not found.",
          },
        };
      }

      const isSavedCopy = recipe.source === "saved_copy";
      const sourceRecipe =
        isSavedCopy && recipe.sourceRecipeId
          ? store.recipes.find(
              (item) => item.id === recipe.sourceRecipeId && item.isPublic,
            )
          : undefined;
      const sourceOwner = sourceRecipe?.ownerId
        ? store.accountsById.get(sourceRecipe.ownerId)
        : undefined;

      return {
        ok: true,
        data: structuredClone(
          attachAdaptedFrom({
            ...recipe,
            authorUsername: isSavedCopy
              ? (sourceOwner?.profile.username ?? null)
              : (actor.data.profile.username ?? recipe.authorUsername ?? null),
            authorAvatarUrl: isSavedCopy
              ? (sourceOwner?.profile.avatarUrl ?? null)
              : (actor.data.profile.avatarUrl ?? recipe.authorAvatarUrl ?? null),
          }),
        ),
      };
    },

    async getVariationDraft(
      sourceRecipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const actor = requireAuthenticatedAccount("create a recipe variation");
      if (!actor.ok) return actor;

      const trimmedId = sourceRecipeId.trim();
      const source = trimmedId
        ? store.recipes.find(
            (item) =>
              item.id === trimmedId &&
              (item.isPublic || item.ownerId === actor.data.profile.id),
          )
        : undefined;

      if (!source) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Recipe not found.",
          },
        };
      }

      return {
        ok: true,
        data: structuredClone(
          buildVariationDraftRecipe(
            source,
            actor.data.profile.id,
            actor.data.profile.displayName,
          ),
        ),
      };
    },

    async saveRecipeToCookbook(
      sourceRecipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const actor = requireAuthenticatedAccount("save recipes to your Cookbook");
      if (!actor.ok) return actor;

      const trimmedId = sourceRecipeId.trim();
      const source = trimmedId
        ? store.recipes.find((item) => item.id === trimmedId && item.isPublic)
        : undefined;

      if (!source) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Recipe not found.",
          },
        };
      }

      const existing = store.recipes.find(
        (item) =>
          item.ownerId === actor.data.profile.id &&
          item.source === "saved_copy" &&
          item.sourceRecipeId === source.id,
      );
      if (existing) {
        return {
          ok: true,
          data: structuredClone(existing),
        };
      }

      const now = new Date().toISOString();
      const snapshot: Recipe = {
        ...structuredClone(source),
        id: randomUUID(),
        ownerId: actor.data.profile.id,
        source: "saved_copy",
        isPublic: false,
        sourceRecipeId: source.id,
        authorName: source.authorName ?? null,
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
      };

      store.recipes.push(snapshot);
      return {
        ok: true,
        data: structuredClone(snapshot),
      };
    },

    async createCustomRecipe(
      input: RecipeAuthorInput,
    ): Promise<BackendResult<Recipe>> {
      return createOwnedRecipe(input, "custom");
    },

    async createAiRecipe(
      input: RecipeAuthorInput,
    ): Promise<BackendResult<Recipe>> {
      return createOwnedRecipe(input, "ai");
    },

    async createImportedRecipe(
      input: RecipeAuthorInput,
    ): Promise<BackendResult<Recipe>> {
      return createOwnedRecipe(input, "imported");
    },

    async updateCookbookRecipe(
      recipeId: string,
      input: RecipeAuthorInput,
    ): Promise<BackendResult<Recipe>> {
      const owned = requireOwnedRecipe(recipeId, "update Cookbook recipes");
      if (!owned.ok) return owned;

      const parsed = parseRecipeAuthorInput(input);
      if (!parsed.ok) return parsed;

      const updatableFields = { ...parsed.data };
      delete updatableFields.sourceRecipeId;
      Object.assign(owned.data.recipe, updatableFields, {
        updatedAt: new Date().toISOString(),
      });

      return {
        ok: true,
        data: structuredClone(owned.data.recipe),
      };
    },

    async uploadRecipeImage(
      input: UploadRecipeImageInput,
    ): Promise<BackendResult<{ imageUrl: string }>> {
      const actor = requireAuthenticatedAccount("upload recipe cover images");
      if (!actor.ok) return actor;

      const validated = validateRecipeImageUpload(input);
      if (!validated.ok) return validated;

      const userId = actor.data.profile.id;
      const fileName = `${randomUUID()}.${validated.data.extension}`;
      const key = `${userId}/${fileName}`;
      store.recipeImages.set(key, {
        ownerId: userId,
        contentType: validated.data.contentType,
        bytes: new Uint8Array(validated.data.bytes),
      });

      return {
        ok: true,
        data: { imageUrl: `/api/recipe-images/${key}` },
      };
    },

    async setRecipeFavorite(
      recipeId: string,
      isFavorite: boolean,
    ): Promise<BackendResult<Recipe>> {
      const owned = requireOwnedRecipe(recipeId, "update favorite recipes");
      if (!owned.ok) return owned;

      owned.data.recipe.isFavorite = Boolean(isFavorite);
      owned.data.recipe.updatedAt = new Date().toISOString();

      return {
        ok: true,
        data: structuredClone(owned.data.recipe),
      };
    },

    async setRecipePublished(
      recipeId: string,
      isPublic: boolean,
    ): Promise<BackendResult<Recipe>> {
      const owned = requireOwnedRecipe(
        recipeId,
        "publish recipes to the Catalog",
      );
      if (!owned.ok) return owned;

      const { account, recipe } = owned.data;
      const forbiddenError = getPublishForbiddenError(recipe.source);
      if (forbiddenError) {
        return { ok: false, error: forbiddenError };
      }

      const nextPublic = Boolean(isPublic);
      if (nextPublic && account.profile.username === null) {
        return {
          ok: false,
          error: {
            code: "validation_error",
            message: "Choose a @username in your Profile before publishing recipes.",
            fieldErrors: {
              username: ["Choose a @username in your Profile before publishing."],
            },
          },
        };
      }

      recipe.isPublic = nextPublic;
      if (nextPublic) {
        recipe.authorName = account.profile.displayName;
      } else {
        for (const acc of store.accountsById.values()) {
          if (acc.profile.topRecipeIds?.length) {
            acc.profile.topRecipeIds = acc.profile.topRecipeIds.filter(
              (id) => id !== recipe.id,
            );
          }
        }
      }
      recipe.updatedAt = new Date().toISOString();

      return {
        ok: true,
        data: structuredClone(recipe),
      };
    },

    async deleteCookbookRecipe(
      recipeId: string,
    ): Promise<BackendResult<void>> {
      const owned = requireOwnedRecipe(
        recipeId,
        "remove recipes from your Cookbook",
      );
      if (!owned.ok) return owned;

      const deletedId = owned.data.recipe.id;
      store.recipes.splice(owned.data.index, 1);

      // Match Postgres ON DELETE SET NULL: preserve saved snapshots while clearing deleted upstream FK
      for (const item of store.recipes) {
        if (item.sourceRecipeId === deletedId) {
          item.sourceRecipeId = null;
        }
      }
      for (const grocery of store.groceryItems) {
        if (grocery.sourceRecipeId === deletedId) {
          grocery.sourceRecipeId = null;
        }
      }
      for (const acc of store.accountsById.values()) {
        if (acc.profile.topRecipeIds?.length) {
          acc.profile.topRecipeIds = acc.profile.topRecipeIds.filter(
            (id) => id !== deletedId,
          );
        }
      }

      return { ok: true, data: undefined };
    },

    async listPlannedMeals(
      query: MealPlanQuery,
    ): Promise<BackendResult<PlannedMeal[]>> {
      const actor = requireAuthenticatedAccount("view your Meal Planner");
      if (!actor.ok) return actor;

      const meals = store.plannedMeals
        .filter(
          (m) =>
            m.userId === actor.data.profile.id &&
            m.planDate >= query.startDate &&
            m.planDate <= query.endDate,
        )
        .sort((a, b) => a.planDate.localeCompare(b.planDate))
        .map((m) => structuredClone(m));

      return { ok: true, data: meals };
    },

    async scheduleMeal(
      input: ScheduleMealInput,
    ): Promise<BackendResult<PlannedMeal[]>> {
      const actor = requireAuthenticatedAccount("schedule Meals");
      if (!actor.ok) return actor;

      const recipe =
        store.recipes.find(
          (r) =>
            r.id === input.recipeId &&
            (r.ownerId === actor.data.profile.id || r.isPublic),
        );

      if (!recipe) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const now = new Date().toISOString();
      const created: PlannedMeal[] = input.planDates.map((date) => ({
        id: randomUUID(),
        userId: actor.data.profile.id,
        planDate: date,
        mealSlot: input.mealSlot,
        recipeId: recipe.id,
        servingsMultiplier: input.servingsMultiplier,
        recipe: structuredClone(recipe),
        createdAt: now,
        updatedAt: now,
      }));

      store.plannedMeals.push(...created);
      return { ok: true, data: created.map((m) => structuredClone(m)) };
    },

    async updatePlannedMeal(
      mealId: string,
      input: UpdatePlannedMealInput,
    ): Promise<BackendResult<PlannedMeal>> {
      const actor = requireAuthenticatedAccount("update scheduled Meals");
      if (!actor.ok) return actor;

      const meal = store.plannedMeals.find(
        (m) => m.id === mealId && m.userId === actor.data.profile.id,
      );
      if (!meal) {
        return {
          ok: false,
          error: { code: "not_found", message: "Scheduled Meal not found." },
        };
      }

      if (input.planDate !== undefined) meal.planDate = input.planDate;
      if (input.mealSlot !== undefined) meal.mealSlot = input.mealSlot;
      if (input.servingsMultiplier !== undefined) {
        meal.servingsMultiplier = input.servingsMultiplier;
      }
      meal.updatedAt = new Date().toISOString();

      return { ok: true, data: structuredClone(meal) };
    },

    async removePlannedMeal(
      mealId: string,
    ): Promise<BackendResult<void>> {
      const actor = requireAuthenticatedAccount(
        "remove scheduled Meals",
      );
      if (!actor.ok) return actor;

      const index = store.plannedMeals.findIndex(
        (m) => m.id === mealId && m.userId === actor.data.profile.id,
      );
      if (index === -1) {
        return {
          ok: false,
          error: { code: "not_found", message: "Scheduled Meal not found." },
        };
      }

      store.plannedMeals.splice(index, 1);
      return { ok: true, data: undefined };
    },

    async getNutritionGoal(): Promise<BackendResult<NutritionGoal | null>> {
      const actor = requireAuthenticatedAccount("view your Nutrition Goals");
      if (!actor.ok) return actor;

      const existing = store.nutritionGoals.get(actor.data.profile.id) ?? null;
      return { ok: true, data: existing ? structuredClone(existing) : null };
    },

    async upsertNutritionGoal(
      input: NutritionGoalInput,
    ): Promise<BackendResult<NutritionGoal>> {
      const actor = requireAuthenticatedAccount("save your Nutrition Goals");
      if (!actor.ok) return actor;

      const parsed = parseNutritionGoalInput(input);
      if (!parsed.ok) return parsed;

      const goal: NutritionGoal = {
        userId: actor.data.profile.id,
        ...parsed.data,
        updatedAt: new Date().toISOString(),
      };
      store.nutritionGoals.set(actor.data.profile.id, goal);
      return { ok: true, data: structuredClone(goal) };
    },

    async listGroceryItems(): Promise<BackendResult<GroceryItem[]>> {
      const actor = requireAuthenticatedAccount("view your Grocery List");
      if (!actor.ok) return actor;

      return {
        ok: true,
        data: getSortedUserGroceryItems(store, actor.data.profile.id),
      };
    },

    async addManualGroceryItem(
      input: AddManualGroceryItemInput,
    ): Promise<BackendResult<GroceryListBatchResult>> {
      const actor = requireAuthenticatedAccount("add Grocery List items");
      if (!actor.ok) return actor;

      const parsed = parseWithValidation(
        manualGroceryItemSchema,
        input,
        "Please enter a valid Grocery List item.",
      );
      if (!parsed.ok) return parsed;

      return applyInMemoryGroceryDrafts(
        store,
        actor.data.profile.id,
        [
          {
            name: parsed.data.name,
            amount: parsed.data.amount ?? null,
            unit: parsed.data.unit ?? "",
            sourceRecipeId: null,
            sourceDateRange: null,
          },
        ],
      );
    },

    async addRecipeToGroceryList(
      input: AddRecipeToGroceryListInput,
    ): Promise<BackendResult<GroceryListBatchResult>> {
      const actor = requireAuthenticatedAccount(
        "add Recipe ingredients to your Grocery List",
      );
      if (!actor.ok) return actor;

      const parsed = parseWithValidation(
        addRecipeToGroceryListSchema,
        input,
        "Please select a valid Recipe.",
      );
      if (!parsed.ok) return parsed;

      const recipe = store.recipes.find(
        (r) =>
          r.id === parsed.data.recipeId &&
          (r.ownerId === actor.data.profile.id || r.isPublic),
      );
      if (!recipe) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const drafts = aggregateRecipeIngredients(
        recipe,
        parsed.data.targetServings,
      );
      return applyInMemoryGroceryDrafts(store, actor.data.profile.id, drafts);
    },

    async addMealPlanToGroceryList(
      input: AddMealPlanToGroceryListInput,
    ): Promise<BackendResult<GroceryListBatchResult>> {
      const actor = requireAuthenticatedAccount(
        "generate a Grocery List from your Meal Planner",
      );
      if (!actor.ok) return actor;

      const parsed = parseWithValidation(
        addMealPlanToGroceryListSchema,
        input,
        "Please select a valid date range.",
      );
      if (!parsed.ok) return parsed;

      const meals = store.plannedMeals.filter(
        (m) =>
          m.userId === actor.data.profile.id &&
          m.planDate >= parsed.data.startDate &&
          m.planDate <= parsed.data.endDate,
      );

      if (meals.length === 0) {
        return {
          ok: true,
          data: {
            items: getSortedUserGroceryItems(store, actor.data.profile.id),
            addedCount: 0,
            updatedCount: 0,
            mealCount: 0,
          },
        };
      }

      const dateRangeLabel = formatGroceryDateRange(
        parsed.data.startDate,
        parsed.data.endDate,
      );
      const drafts = aggregateMealPlanIngredients(meals, dateRangeLabel);
      return applyInMemoryGroceryDrafts(
        store,
        actor.data.profile.id,
        drafts,
        meals.length,
      );
    },

    async setGroceryItemChecked(
      itemId: string,
      checked: boolean,
    ): Promise<BackendResult<GroceryItem>> {
      const actor = requireAuthenticatedAccount("update your Grocery List");
      if (!actor.ok) return actor;

      const item = store.groceryItems.find(
        (g) => g.id === itemId && g.userId === actor.data.profile.id,
      );
      if (!item) {
        return {
          ok: false,
          error: { code: "not_found", message: "Grocery List item not found." },
        };
      }

      item.checked = Boolean(checked);
      item.updatedAt = new Date().toISOString();
      return { ok: true, data: structuredClone(item) };
    },

    async deleteGroceryItem(itemId: string): Promise<BackendResult<void>> {
      const actor = requireAuthenticatedAccount("delete Grocery List items");
      if (!actor.ok) return actor;

      const idx = store.groceryItems.findIndex(
        (g) => g.id === itemId && g.userId === actor.data.profile.id,
      );
      if (idx === -1) {
        return {
          ok: false,
          error: { code: "not_found", message: "Grocery List item not found." },
        };
      }

      store.groceryItems.splice(idx, 1);
      return { ok: true, data: undefined };
    },

    async clearCheckedGroceryItems(): Promise<
      BackendResult<{ deletedCount: number }>
    > {
      const actor = requireAuthenticatedAccount(
        "clear checked Grocery List items",
      );
      if (!actor.ok) return actor;

      let deletedCount = 0;
      store.groceryItems = store.groceryItems.filter((item) => {
        if (item.userId === actor.data.profile.id && item.checked) {
          deletedCount += 1;
          return false;
        }
        return true;
      });

      return { ok: true, data: { deletedCount } };
    },

    async getRecipeNote(
      recipeId: string,
    ): Promise<BackendResult<RecipeNote | null>> {
      const actor = requireAuthenticatedAccount("view Private Notes");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      const key = `${actor.data.profile.id}:${recipeId}`;
      const existing = store.recipeNotes.get(key) ?? null;
      return { ok: true, data: existing ? structuredClone(existing) : null };
    },

    async upsertRecipeNote(
      recipeId: string,
      input: UpsertRecipeNoteInput,
    ): Promise<BackendResult<RecipeNote>> {
      const actor = requireAuthenticatedAccount("save Private Notes");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        upsertRecipeNoteSchema,
        input,
        "Invalid Private Note payload.",
      );
      if (!parsed.ok) return parsed;

      const key = `${actor.data.profile.id}:${recipeId}`;
      const existing = store.recipeNotes.get(key);
      const now = new Date().toISOString();
      const record: RecipeNote = {
        userId: actor.data.profile.id,
        recipeId,
        note: parsed.data.note,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      store.recipeNotes.set(key, record);
      return { ok: true, data: structuredClone(record) };
    },

    async deleteRecipeNote(recipeId: string): Promise<BackendResult<void>> {
      const actor = requireAuthenticatedAccount("delete Private Notes");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      store.recipeNotes.delete(`${actor.data.profile.id}:${recipeId}`);
      return { ok: true, data: undefined };
    },

    async listCookLogs(recipeId: string): Promise<BackendResult<CookLog[]>> {
      const actor = requireAuthenticatedAccount("view Cook Logs");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      const logs = store.cookLogs
        .filter(
          (log) =>
            log.userId === actor.data.profile.id && log.recipeId === recipeId,
        )
        .sort((a, b) => {
          const timeDiff = Date.parse(b.cookedAt) - Date.parse(a.cookedAt);
          if (timeDiff !== 0) return timeDiff;
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        });

      return { ok: true, data: structuredClone(logs) };
    },

    async createCookLog(
      recipeId: string,
      input: CreateCookLogInput = {},
    ): Promise<BackendResult<CookLog>> {
      const actor = requireAuthenticatedAccount("log cooking");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        createCookLogSchema,
        input,
        "Invalid Cook Log payload.",
      );
      if (!parsed.ok) return parsed;

      const now = new Date().toISOString();
      const cookedAt = parsed.data.cookedAt
        ? new Date(parsed.data.cookedAt).toISOString()
        : now;
      const log: CookLog = {
        id: randomUUID(),
        userId: actor.data.profile.id,
        recipeId,
        cookedAt,
        note: parsed.data.note ?? "",
        createdAt: now,
        updatedAt: now,
      };
      store.cookLogs.push(log);
      return { ok: true, data: structuredClone(log) };
    },

    async updateCookLog(
      recipeId: string,
      logId: string,
      input: UpdateCookLogInput,
    ): Promise<BackendResult<CookLog>> {
      const actor = requireAuthenticatedAccount("update Cook Logs");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        updateCookLogSchema,
        input,
        "Invalid Cook Log update payload.",
      );
      if (!parsed.ok) return parsed;

      const existing = store.cookLogs.find(
        (log) =>
          log.id === logId &&
          log.recipeId === recipeId &&
          log.userId === actor.data.profile.id,
      );
      if (!existing) {
        return {
          ok: false,
          error: { code: "not_found", message: "Cook Log entry not found." },
        };
      }

      if (parsed.data.cookedAt !== undefined) {
        existing.cookedAt = new Date(parsed.data.cookedAt).toISOString();
      }
      if (parsed.data.note !== undefined) {
        existing.note = parsed.data.note;
      }
      existing.updatedAt = new Date().toISOString();
      return { ok: true, data: structuredClone(existing) };
    },

    async deleteCookLog(
      recipeId: string,
      logId: string,
    ): Promise<BackendResult<void>> {
      const actor = requireAuthenticatedAccount("delete Cook Logs");
      if (!actor.ok) return actor;

      const visible = requireVisibleRecipeInMemory(
        store,
        recipeId,
        actor.data.profile.id,
      );
      if (!visible.ok) return visible;

      const idx = store.cookLogs.findIndex(
        (log) =>
          log.id === logId &&
          log.recipeId === recipeId &&
          log.userId === actor.data.profile.id,
      );
      if (idx === -1) {
        return {
          ok: false,
          error: { code: "not_found", message: "Cook Log entry not found." },
        };
      }

      store.cookLogs.splice(idx, 1);
      return { ok: true, data: undefined };
    },

    async queryFeedRecipes(
      query: FeedQuery = {},
    ): Promise<BackendResult<FeedPageResult>> {
      const currentUserId = resolveAuthenticatedAccount()?.profile.id ?? null;
      const sort = query.sort === "most_liked" ? "most_liked" : "newest";
      const page =
        Number.isFinite(query.page) && (query.page ?? 0) >= 1
          ? Math.floor(query.page!)
          : 1;
      const pageSize = Number.isFinite(query.pageSize)
        ? Math.min(MAX_FEED_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize!)))
        : DEFAULT_FEED_PAGE_SIZE;

      const feedCandidates = store.recipes.filter(
        (recipe) =>
          recipe.isPublic &&
          recipe.ownerId !== null &&
          recipe.source !== "curated",
      );

      const items: FeedRecipeItem[] = feedCandidates.map((recipe) => {
        const ownerAccount = recipe.ownerId
          ? store.accountsById.get(recipe.ownerId)
          : undefined;
        const recipeLikes = store.recipeLikes.filter(
          (like) => like.recipeId === recipe.id,
        );
        const commentCount = store.recipeComments.filter(
          (comment) => comment.recipeId === recipe.id,
        ).length;

        return {
          recipe: redactPublicCatalogRecipe(recipe),
          creator: {
            username: ownerAccount?.profile.username ?? null,
            displayName:
              ownerAccount?.profile.displayName ??
              recipe.authorName ??
              "Community Chef",
            avatarUrl: ownerAccount?.profile.avatarUrl ?? null,
          },
          likeCount: recipeLikes.length,
          likedByMe: currentUserId
            ? recipeLikes.some((like) => like.userId === currentUserId)
            : false,
          commentCount,
        };
      });

      items.sort((a, b) => {
        if (sort === "most_liked" && b.likeCount !== a.likeCount) {
          return b.likeCount - a.likeCount;
        }
        return (
          b.recipe.createdAt.localeCompare(a.recipe.createdAt) ||
          b.recipe.id.localeCompare(a.recipe.id)
        );
      });

      const totalCount = items.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;

      return {
        ok: true,
        data: {
          items: items.slice(start, start + pageSize),
          totalCount,
          page: safePage,
          pageSize,
          totalPages,
          sort,
        },
      };
    },

    async getRecipeLikes(
      recipeId: string,
    ): Promise<BackendResult<RecipeLikesSummary>> {
      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const currentUserId = resolveAuthenticatedAccount()?.profile.id ?? null;
      return {
        ok: true,
        data: buildInMemoryLikesSummary(
          store,
          recipeId,
          currentUserId,
        ),
      };
    },

    async likeRecipe(
      recipeId: string,
    ): Promise<BackendResult<RecipeLikesSummary>> {
      const actor = requireAuthenticatedAccount("like recipes");
      if (!actor.ok) return actor;

      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const userId = actor.data.profile.id;
      const alreadyLiked = store.recipeLikes.some(
        (like) => like.recipeId === recipeId && like.userId === userId,
      );
      if (!alreadyLiked) {
        store.recipeLikes.push({
          userId,
          recipeId,
          createdAt: new Date().toISOString(),
        });
      }

      return {
        ok: true,
        data: buildInMemoryLikesSummary(store, recipeId, userId),
      };
    },

    async unlikeRecipe(
      recipeId: string,
    ): Promise<BackendResult<RecipeLikesSummary>> {
      const actor = requireAuthenticatedAccount("unlike recipes");
      if (!actor.ok) return actor;

      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const userId = actor.data.profile.id;
      store.recipeLikes = store.recipeLikes.filter(
        (like) => !(like.recipeId === recipeId && like.userId === userId),
      );

      return {
        ok: true,
        data: buildInMemoryLikesSummary(store, recipeId, userId),
      };
    },

    async listRecipeComments(
      recipeId: string,
    ): Promise<BackendResult<RecipeComment[]>> {
      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const comments = store.recipeComments
        .filter((comment) => comment.recipeId === recipeId)
        .sort(
          (a, b) =>
            a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
        )
        .map((comment) => {
          const account = store.accountsById.get(comment.userId);
          return {
            ...structuredClone(comment),
            username: account?.profile.username ?? comment.username,
            displayName: account?.profile.displayName ?? comment.displayName,
            avatarUrl: account?.profile.avatarUrl ?? comment.avatarUrl,
          };
        });

      return { ok: true, data: comments };
    },

    async createRecipeComment(
      recipeId: string,
      input: CreateRecipeCommentInput,
    ): Promise<BackendResult<RecipeComment>> {
      const actor = requireAuthenticatedAccount("post comments");
      if (!actor.ok) return actor;

      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const username = actor.data.profile.username;
      if (!username) {
        return {
          ok: false,
          error: {
            code: "forbidden",
            message: "Set a @username in your profile before commenting.",
          },
        };
      }

      const parsed = parseWithValidation(
        recipeCommentBodySchema,
        input,
        "Please enter a comment between 1 and 500 characters.",
      );
      if (!parsed.ok) return parsed;

      const now = new Date().toISOString();
      const comment: RecipeComment = {
        id: randomUUID(),
        recipeId,
        userId: actor.data.profile.id,
        username,
        displayName: actor.data.profile.displayName,
        avatarUrl: actor.data.profile.avatarUrl,
        body: parsed.data.body,
        createdAt: now,
        updatedAt: now,
      };
      store.recipeComments.push(comment);
      return { ok: true, data: structuredClone(comment) };
    },

    async updateRecipeComment(
      recipeId: string,
      commentId: string,
      input: UpdateRecipeCommentInput,
    ): Promise<BackendResult<RecipeComment>> {
      const actor = requireAuthenticatedAccount("edit comments");
      if (!actor.ok) return actor;

      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const comment = store.recipeComments.find(
        (item) => item.id === commentId && item.recipeId === recipeId,
      );
      if (!comment) {
        return {
          ok: false,
          error: { code: "not_found", message: "Comment not found." },
        };
      }

      if (comment.userId !== actor.data.profile.id) {
        return {
          ok: false,
          error: {
            code: "forbidden",
            message: "You can only edit your own comments.",
          },
        };
      }

      const parsed = parseWithValidation(
        recipeCommentBodySchema,
        input,
        "Please enter a comment between 1 and 500 characters.",
      );
      if (!parsed.ok) return parsed;

      comment.body = parsed.data.body;
      comment.updatedAt = new Date().toISOString();
      return { ok: true, data: structuredClone(comment) };
    },

    async deleteRecipeComment(
      recipeId: string,
      commentId: string,
    ): Promise<BackendResult<void>> {
      const actor = requireAuthenticatedAccount("delete comments");
      if (!actor.ok) return actor;

      const publicRecipe = requirePublicRecipeInMemory(store, recipeId);
      if (!publicRecipe.ok) return publicRecipe;

      const idx = store.recipeComments.findIndex(
        (item) => item.id === commentId && item.recipeId === recipeId,
      );
      if (idx === -1) {
        return {
          ok: false,
          error: { code: "not_found", message: "Comment not found." },
        };
      }

      const target = store.recipeComments[idx];
      const isAuthor = target.userId === actor.data.profile.id;
      const isRecipeOwner =
        publicRecipe.data.ownerId === actor.data.profile.id;

      if (!isAuthor && !isRecipeOwner) {
        return {
          ok: false,
          error: {
            code: "forbidden",
            message: "You do not have permission to delete this comment.",
          },
        };
      }

      store.recipeComments.splice(idx, 1);
      return { ok: true, data: undefined };
    },
  };
}

function requirePublicRecipeInMemory(
  store: InMemoryStore,
  recipeId: string,
): BackendResult<Recipe> {
  const recipe = store.recipes.find(
    (item) => item.id === recipeId && item.isPublic,
  );
  if (!recipe) {
    return {
      ok: false,
      error: { code: "not_found", message: "Public recipe not found." },
    };
  }
  return { ok: true, data: recipe };
}

function buildInMemoryLikesSummary(
  store: InMemoryStore,
  recipeId: string,
  currentUserId: string | null,
): RecipeLikesSummary {
  const matching = store.recipeLikes
    .filter((like) => like.recipeId === recipeId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const likedBy: RecipeLiker[] = matching.map((like) => {
    const account = store.accountsById.get(like.userId);
    return {
      userId: like.userId,
      username: account?.profile.username ?? null,
      displayName: account?.profile.displayName ?? "Chef",
      avatarUrl: account?.profile.avatarUrl ?? null,
      createdAt: like.createdAt,
    };
  });

  return {
    recipeId,
    likeCount: matching.length,
    likedByMe: currentUserId
      ? matching.some((like) => like.userId === currentUserId)
      : false,
    likedBy,
  };
}

function requireVisibleRecipeInMemory(
  store: InMemoryStore,
  recipeId: string,
  userId: string,
): BackendResult<Recipe> {
  const recipe = store.recipes.find(
    (item) =>
      item.id === recipeId && (item.isPublic || item.ownerId === userId),
  );
  if (!recipe) {
    return {
      ok: false,
      error: { code: "not_found", message: "Recipe not found." },
    };
  }
  return { ok: true, data: recipe };
}

function applyInMemoryGroceryDrafts(
  store: InMemoryStore,
  userId: string,
  drafts: readonly AggregatedIngredientDraft[],
  mealCount?: number,
): BackendResult<GroceryListBatchResult> {
  const existing = store.groceryItems.filter((item) => item.userId === userId);
  const plan = mergeGroceryItemDrafts(existing, drafts);
  const now = new Date().toISOString();

  for (const upd of plan.updates) {
    const target = store.groceryItems.find(
      (item) => item.id === upd.id && item.userId === userId,
    );
    if (target) {
      target.amount = upd.amount;
      target.sourceRecipeId = upd.sourceRecipeId;
      target.sourceDateRange = upd.sourceDateRange;
      target.updatedAt = now;
    }
  }

  for (const ins of plan.inserts) {
    store.groceryItems.push({
      id: randomUUID(),
      userId,
      name: ins.name,
      amount: ins.amount,
      unit: ins.unit,
      checked: false,
      sourceRecipeId: ins.sourceRecipeId,
      sourceDateRange: ins.sourceDateRange,
      createdAt: now,
      updatedAt: now,
    });
  }

  const items = getSortedUserGroceryItems(store, userId);

  return {
    ok: true,
    data: {
      items,
      addedCount: plan.inserts.length,
      updatedCount: plan.updates.length,
      ...(mealCount !== undefined ? { mealCount } : {}),
    },
  };
}

function getSortedUserGroceryItems(
  store: InMemoryStore,
  userId: string,
): GroceryItem[] {
  return store.groceryItems
    .filter((item) => item.userId === userId)
    .sort(
      (a, b) =>
        Number(a.checked) - Number(b.checked) ||
        a.createdAt.localeCompare(b.createdAt),
    )
    .map((item) => structuredClone(item));
}
