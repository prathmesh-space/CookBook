import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { normalizeEmail } from "@/lib/auth/validation";
import type {
  BackendHealthStatus,
  CreatePlannedMealRecord,
  CreateRecipeRecordInput,
  PersistencePort,
  ProfileUpdatePatch,
  StoreRecipeImageInput,
  UpdateRecipeRecordInput,
} from "@/lib/backend/persistence-port";
import type { UsdaFoodProfile } from "@/lib/nutrition/providers";
import type {
  BackendResult,
  CatalogPageResult,
  CatalogQuery,
  CookbookQuery,
  CookbookResult,
  CookLog,
  FeedPageResult,
  FeedQuery,
  GroceryItem,
  GroceryListBatchResult,
  MealPlanQuery,
  NutritionGoal,
  NutritionGoalInput,
  PlannedMeal,
  PublicProfile,
  Recipe,
  RecipeComment,
  RecipeLiker,
  RecipeLikesSummary,
  RecipeNote,
  SignInInput,
  SignUpInput,
  SignUpResult,
  UpdateCookLogInput,
  UpdatePlannedMealInput,
  UserProfile,
  UserSession,
} from "@/lib/domain/types";
import {
  type AggregatedIngredientDraft,
  mergeGroceryItemDrafts,
} from "@/lib/grocery/aggregator";
import { queryCatalogRecipes as filterAndPaginateCatalog } from "@/lib/recipes/catalog";
import { queryCookbookRecipes as filterAndCountCookbook } from "@/lib/recipes/cookbook";
import {
  DEFAULT_FEED_PAGE_SIZE,
  MAX_FEED_PAGE_SIZE,
} from "@/lib/recipes/social";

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

export class InMemoryPersistenceAdapter implements PersistencePort {
  private readonly store: InMemoryStore;
  private readonly readToken: () => string | null;
  private readonly writeToken: (token: string | null) => void;
  private localToken: string | null = null;

  constructor(seed: InMemoryBackendSeed = {}) {
    this.store =
      seed.store ??
      createInMemoryStore({
        recipes: seed.recipes,
        oauthConfig: seed.oauthConfig,
      });

    this.readToken = seed.getSessionToken ?? (() => this.localToken);
    this.writeToken =
      seed.setSessionToken ??
      ((token: string | null) => {
        this.localToken = token;
      });

    if (seed.session) {
      const profile = structuredClone(seed.session.user);
      const emailKey = normalizeEmail(profile.email);
      profile.email = emailKey;
      if (!this.store.accountsById.has(profile.id)) {
        this.store.accountsById.set(profile.id, { profile, passwordHash: null });
        this.store.userIdByEmail.set(emailKey, profile.id);
        if (profile.username) {
          this.store.userIdByUsername.set(
            profile.username.toLowerCase(),
            profile.id,
          );
        }
      }
      const token = randomUUID();
      this.store.sessions.set(token, profile.id);
      this.writeToken(token);
    }
  }

  private resolveAuthenticatedProfile(): UserProfile | null {
    const token = this.readToken();
    if (!token) return null;
    const userId = this.store.sessions.get(token);
    if (!userId) return null;
    return this.store.accountsById.get(userId)?.profile ?? null;
  }

  private createSessionForUser(userId: string): UserSession {
    const account = this.store.accountsById.get(userId);
    if (!account) {
      throw new Error(`Missing account for user ${userId}`);
    }
    const token = randomUUID();
    this.store.sessions.set(token, userId);
    this.writeToken(token);
    return { user: structuredClone(account.profile) };
  }

  private resolveOAuthAccount(seedUser: InMemoryOAuthUserSeed): string {
    const emailKey = normalizeEmail(seedUser.email);
    const existingId = this.store.userIdByEmail.get(emailKey);
    if (existingId && this.store.accountsById.has(existingId)) {
      const account = this.store.accountsById.get(existingId)!;
      if (seedUser.avatarUrl && !account.profile.avatarUrl) {
        account.profile.avatarUrl = seedUser.avatarUrl;
      }
      return existingId;
    }

    const userId = seedUser.id || randomUUID();
    const profile: UserProfile = {
      id: userId,
      email: emailKey,
      displayName: seedUser.displayName,
      username: null,
      bio: null,
      socialLinks: {},
      topRecipeIds: [],
      avatarUrl: seedUser.avatarUrl ?? null,
      dietaryPreferences: [],
    };
    this.store.accountsById.set(userId, { profile, passwordHash: null });
    this.store.userIdByEmail.set(emailKey, userId);
    return userId;
  }

  async checkHealth(): Promise<BackendHealthStatus> {
    return {
      status: "ready",
      adapter: "in-memory",
      catalogCount: this.store.recipes.filter((recipe) => recipe.isPublic)
        .length,
    };
  }

  async getSession(): Promise<UserSession | null> {
    const profile = this.resolveAuthenticatedProfile();
    if (!profile) return null;
    return { user: structuredClone(profile) };
  }

  async signUpWithEmail(
    input: SignUpInput,
  ): Promise<BackendResult<SignUpResult>> {
    const emailKey = normalizeEmail(input.email);
    if (this.store.userIdByEmail.has(emailKey)) {
      return {
        ok: false,
        error: {
          code: "email_taken",
          message: "An account with this email already exists.",
        },
      };
    }

    const normalizedUsername = input.username.trim().toLowerCase();
    if (this.store.userIdByUsername.has(normalizedUsername)) {
      return {
        ok: false,
        error: {
          code: "username_taken",
          message: "That username is already taken.",
          fieldErrors: {
            username: ["That username is already taken."],
          },
        },
      };
    }

    const userId = randomUUID();
    const profile: UserProfile = {
      id: userId,
      email: emailKey,
      displayName: input.displayName.trim(),
      username: normalizedUsername,
      bio: null,
      socialLinks: {},
      topRecipeIds: [],
      avatarUrl: null,
      dietaryPreferences: [],
    };

    this.store.accountsById.set(userId, {
      profile,
      passwordHash: hashPassword(input.password),
    });
    this.store.userIdByEmail.set(emailKey, userId);
    this.store.userIdByUsername.set(normalizedUsername, userId);

    const session = this.createSessionForUser(userId);
    return {
      ok: true,
      data: {
        session,
        requiresEmailConfirmation: false,
      },
    };
  }

  async signInWithEmail(
    input: SignInInput,
  ): Promise<BackendResult<UserSession>> {
    const emailKey = normalizeEmail(input.email);
    const userId = this.store.userIdByEmail.get(emailKey);
    const account = userId ? this.store.accountsById.get(userId) : undefined;

    if (!account || !verifyPassword(input.password, account.passwordHash)) {
      return {
        ok: false,
        error: {
          code: "invalid_credentials",
          message: "Invalid email or password.",
        },
      };
    }

    return { ok: true, data: this.createSessionForUser(account.profile.id) };
  }

  async startGoogleOAuth({
    redirectTo,
  }: {
    redirectTo: string;
  }): Promise<BackendResult<{ url: string }>> {
    if (!this.store.googleAuthUrl) {
      return {
        ok: false,
        error: {
          code: "oauth_unavailable",
          message: "Google sign-in is not configured in this environment.",
        },
      };
    }

    const url = new URL(this.store.googleAuthUrl);
    url.searchParams.set("redirect_to", redirectTo);
    return { ok: true, data: { url: url.toString() } };
  }

  async exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>> {
    const trimmed = code.trim();
    const seedUser = trimmed ? this.store.oauthCodes.get(trimmed) : undefined;
    if (!seedUser) {
      return {
        ok: false,
        error: {
          code: "oauth_failed",
          message: "Unable to complete Google sign-in right now.",
        },
      };
    }

    const userId = this.resolveOAuthAccount(seedUser);
    return { ok: true, data: this.createSessionForUser(userId) };
  }

  async signOut(): Promise<BackendResult<void>> {
    const token = this.readToken();
    if (token) {
      this.store.sessions.delete(token);
    }
    this.writeToken(null);
    return { ok: true, data: undefined };
  }

  async getProfile(userId: string): Promise<BackendResult<UserProfile>> {
    const account = this.store.accountsById.get(userId);
    if (!account) {
      return {
        ok: false,
        error: { code: "not_found", message: "Profile not found." },
      };
    }

    const publicIds = new Set(
      this.store.recipes.filter((r) => r.isPublic).map((r) => r.id),
    );
    const validTop = (account.profile.topRecipeIds ?? []).filter((id) =>
      publicIds.has(id),
    );
    if (validTop.length !== (account.profile.topRecipeIds ?? []).length) {
      account.profile.topRecipeIds = validTop;
    }

    return { ok: true, data: structuredClone(account.profile) };
  }

  async updateProfile(
    userId: string,
    patch: ProfileUpdatePatch,
  ): Promise<BackendResult<UserProfile>> {
    const account = this.store.accountsById.get(userId);
    if (!account) {
      return {
        ok: false,
        error: { code: "not_found", message: "Profile not found." },
      };
    }

    if (patch.username !== undefined) {
      const normalized = patch.username.trim().toLowerCase();
      const existingOwner = this.store.userIdByUsername.get(normalized);
      if (existingOwner && existingOwner !== userId) {
        return {
          ok: false,
          error: {
            code: "username_taken",
            message: "That username is already taken.",
            fieldErrors: { username: ["That username is already taken."] },
          },
        };
      }
      if (account.profile.username) {
        this.store.userIdByUsername.delete(
          account.profile.username.toLowerCase(),
        );
      }
      this.store.userIdByUsername.set(normalized, userId);
      account.profile.username = normalized;
    }

    if (patch.displayName !== undefined) {
      account.profile.displayName = patch.displayName.trim();
    }
    if (patch.bio !== undefined) {
      account.profile.bio = patch.bio;
    }
    if (patch.socialLinks !== undefined) {
      account.profile.socialLinks = {
        ...(account.profile.socialLinks ?? {}),
        ...patch.socialLinks,
      };
    }
    if (patch.avatarUrl !== undefined) {
      account.profile.avatarUrl = patch.avatarUrl;
    }
    if (patch.dietaryPreferences !== undefined) {
      account.profile.dietaryPreferences = [...patch.dietaryPreferences];
    }

    return { ok: true, data: structuredClone(account.profile) };
  }

  async setTopRecipes(
    userId: string,
    recipeIds: string[],
  ): Promise<BackendResult<string[]>> {
    const account = this.store.accountsById.get(userId);
    if (!account) {
      return {
        ok: false,
        error: { code: "not_found", message: "Profile not found." },
      };
    }

    const deduped: string[] = [];
    for (const id of recipeIds) {
      if (id && !deduped.includes(id)) {
        deduped.push(id);
      }
    }

    if (deduped.length > 3) {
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

    for (const id of deduped) {
      const target = this.store.recipes.find((r) => r.id === id);
      if (!target || !target.isPublic) {
        return {
          ok: false,
          error: {
            code: "validation_error",
            message: "Top 3 favorites can only include public recipes.",
            fieldErrors: {
              topRecipeIds: ["Top 3 favorites can only include public recipes."],
            },
          },
        };
      }
    }

    account.profile.topRecipeIds = [...deduped];
    return { ok: true, data: [...deduped] };
  }

  async pinTopRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<string[]>> {
    const account = this.store.accountsById.get(userId);
    if (!account) {
      return {
        ok: false,
        error: { code: "not_found", message: "Profile not found." },
      };
    }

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

    const target = this.store.recipes.find((r) => r.id === trimmedId);
    if (!target || !target.isPublic) {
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

    const current = account.profile.topRecipeIds ?? [];
    if (current.includes(trimmedId)) {
      return { ok: true, data: [...current] };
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

    const next = [...current, trimmedId];
    account.profile.topRecipeIds = next;
    return { ok: true, data: [...next] };
  }

  async unpinTopRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<string[]>> {
    const account = this.store.accountsById.get(userId);
    if (!account) {
      return {
        ok: false,
        error: { code: "not_found", message: "Profile not found." },
      };
    }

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

    const next = (account.profile.topRecipeIds ?? []).filter(
      (id) => id !== trimmedId,
    );
    account.profile.topRecipeIds = next;
    return { ok: true, data: [...next] };
  }

  async getPublicProfileRecord(
    username: string,
  ): Promise<BackendResult<PublicProfile>> {
    const normalized = username.trim().toLowerCase();
    const userId = normalized
      ? this.store.userIdByUsername.get(normalized)
      : undefined;
    const account = userId ? this.store.accountsById.get(userId) : undefined;
    if (!account || !account.profile.username) {
      return {
        ok: false,
        error: { code: "not_found", message: "Public profile not found." },
      };
    }

    const publishedRecipes = this.store.recipes
      .filter((r) => r.ownerId === account.profile.id && r.isPublic)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => structuredClone(r));

    const topRecipes = (account.profile.topRecipeIds ?? [])
      .map((id) => this.store.recipes.find((r) => r.id === id && r.isPublic))
      .filter((r): r is Recipe => Boolean(r))
      .slice(0, 3)
      .map((r) => structuredClone(r));

    const publishedIdSet = new Set(publishedRecipes.map((r) => r.id));
    const likesReceivedCount = this.store.recipeLikes.filter((like) =>
      publishedIdSet.has(like.recipeId),
    ).length;

    return {
      ok: true,
      data: {
        id: account.profile.id,
        username: account.profile.username,
        displayName: account.profile.displayName,
        avatarUrl: account.profile.avatarUrl,
        bio: account.profile.bio ?? null,
        socialLinks: structuredClone(account.profile.socialLinks ?? {}),
        stats: {
          publishedRecipesCount: publishedRecipes.length,
          likesReceivedCount,
        },
        topRecipes,
        publishedRecipes,
      },
    };
  }
  private removeRecipeFromTopLists(recipeId: string) {
    for (const account of this.store.accountsById.values()) {
      if (account.profile.topRecipeIds?.includes(recipeId)) {
        account.profile.topRecipeIds = account.profile.topRecipeIds.filter(
          (id) => id !== recipeId,
        );
      }
    }
  }

  async queryCatalogWithFacets(
    query?: CatalogQuery,
  ): Promise<BackendResult<CatalogPageResult>> {
    return {
      ok: true,
      data: filterAndPaginateCatalog(this.store.recipes, query),
    };
  }

  async getRecipeById(recipeId: string): Promise<BackendResult<Recipe>> {
    const trimmed = recipeId.trim();
    const found = trimmed
      ? this.store.recipes.find((r) => r.id === trimmed)
      : undefined;
    if (!found) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }
    return { ok: true, data: structuredClone(found) };
  }

  async findSavedCopyBySource(
    userId: string,
    sourceRecipeId: string,
  ): Promise<BackendResult<Recipe | null>> {
    const found = this.store.recipes.find(
      (r) =>
        r.ownerId === userId &&
        r.source === "saved_copy" &&
        r.sourceRecipeId === sourceRecipeId,
    );
    return { ok: true, data: found ? structuredClone(found) : null };
  }

  async queryCookbookRecipes(
    userId: string,
    query?: CookbookQuery,
  ): Promise<BackendResult<CookbookResult>> {
    const owned = this.store.recipes.filter(
      (r) => r.ownerId === userId && r.source !== "curated",
    );
    return {
      ok: true,
      data: filterAndCountCookbook(owned, query),
    };
  }

  async createRecipe(
    userId: string,
    input: CreateRecipeRecordInput,
  ): Promise<BackendResult<Recipe>> {
    const now = new Date().toISOString();
    const created: Recipe = {
      id: randomUUID(),
      ownerId: userId,
      source: input.source,
      isPublic: input.isPublic,
      sourceRecipeId: input.data.sourceRecipeId ?? null,
      authorName: input.authorName,
      title: input.data.title,
      summary: input.data.summary,
      cuisines: [...input.data.cuisines],
      mealSlots: [...input.data.mealSlots],
      dietTags: [...input.data.dietTags],
      intolerances: [...input.data.intolerances],
      servings: input.data.servings,
      prepMinutes: input.data.prepMinutes,
      cookMinutes: input.data.cookMinutes,
      imageUrl: input.data.imageUrl,
      sourceUrl: input.data.sourceUrl,
      ingredients: input.data.ingredients.map((item) => ({ ...item })),
      instructions: input.data.instructions.map((step) => ({ ...step })),
      nutritionPerServing: input.data.nutritionPerServing
        ? { ...input.data.nutritionPerServing }
        : null,
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
    };

    this.store.recipes.unshift(created);
    return { ok: true, data: structuredClone(created) };
  }

  async updateRecipe(
    userId: string,
    recipeId: string,
    input: UpdateRecipeRecordInput,
  ): Promise<BackendResult<Recipe>> {
    const idx = this.store.recipes.findIndex(
      (r) => r.id === recipeId.trim() && r.ownerId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    const existing = this.store.recipes[idx];
    const updated: Recipe = {
      ...existing,
      title: input.title,
      summary: input.summary,
      cuisines: [...input.cuisines],
      mealSlots: [...input.mealSlots],
      dietTags: [...input.dietTags],
      intolerances: [...input.intolerances],
      servings: input.servings,
      prepMinutes: input.prepMinutes,
      cookMinutes: input.cookMinutes,
      imageUrl: input.imageUrl,
      sourceUrl: input.sourceUrl,
      ingredients: input.ingredients.map((item) => ({ ...item })),
      instructions: input.instructions.map((step) => ({ ...step })),
      nutritionPerServing: input.nutritionPerServing
        ? { ...input.nutritionPerServing }
        : null,
      updatedAt: new Date().toISOString(),
    };
    this.store.recipes[idx] = updated;
    return { ok: true, data: structuredClone(updated) };
  }

  async setRecipeFavorite(
    userId: string,
    recipeId: string,
    isFavorite: boolean,
  ): Promise<BackendResult<Recipe>> {
    const idx = this.store.recipes.findIndex(
      (r) => r.id === recipeId.trim() && r.ownerId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    const updated: Recipe = {
      ...this.store.recipes[idx],
      isFavorite,
      updatedAt: new Date().toISOString(),
    };
    this.store.recipes[idx] = updated;
    return { ok: true, data: structuredClone(updated) };
  }

  async setRecipePublished(
    userId: string,
    recipeId: string,
    isPublic: boolean,
  ): Promise<BackendResult<Recipe>> {
    const idx = this.store.recipes.findIndex(
      (r) => r.id === recipeId.trim() && r.ownerId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    const updated: Recipe = {
      ...this.store.recipes[idx],
      isPublic,
      updatedAt: new Date().toISOString(),
    };
    this.store.recipes[idx] = updated;
    if (!isPublic) {
      this.removeRecipeFromTopLists(updated.id);
    }
    return { ok: true, data: structuredClone(updated) };
  }

  async deleteRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<void>> {
    const idx = this.store.recipes.findIndex(
      (r) => r.id === recipeId.trim() && r.ownerId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    const [removed] = this.store.recipes.splice(idx, 1);
    this.removeRecipeFromTopLists(removed.id);
    return { ok: true, data: undefined };
  }

  async storeRecipeImage(
    userId: string,
    input: StoreRecipeImageInput,
  ): Promise<BackendResult<{ imageUrl: string }>> {
    const filename = `${randomUUID()}.${input.extension}`;
    const key = `${userId}/${filename}`;
    this.store.recipeImages.set(key, {
      ownerId: userId,
      contentType: input.contentType,
      bytes: new Uint8Array(input.bytes),
    });
    return {
      ok: true,
      data: { imageUrl: `/api/recipe-images/${userId}/${filename}` },
    };
  }
  async listPlannedMeals(
    userId: string,
    query: MealPlanQuery,
  ): Promise<BackendResult<PlannedMeal[]>> {
    const items = this.store.plannedMeals
      .filter(
        (meal) =>
          meal.userId === userId &&
          meal.planDate >= query.startDate &&
          meal.planDate <= query.endDate,
      )
      .sort(
        (a, b) =>
          a.planDate.localeCompare(b.planDate) ||
          a.mealSlot.localeCompare(b.mealSlot) ||
          a.createdAt.localeCompare(b.createdAt),
      )
      .map((meal) => structuredClone(meal));
    return { ok: true, data: items };
  }

  async createPlannedMeals(
    userId: string,
    records: CreatePlannedMealRecord[],
  ): Promise<BackendResult<PlannedMeal[]>> {
    const now = new Date().toISOString();
    const created: PlannedMeal[] = records.map((rec) => ({
      id: randomUUID(),
      userId,
      planDate: rec.planDate,
      mealSlot: rec.mealSlot,
      recipeId: rec.recipeId,
      servingsMultiplier: rec.servingsMultiplier,
      recipe: structuredClone(rec.recipeSnapshot),
      createdAt: now,
      updatedAt: now,
    }));
    this.store.plannedMeals.push(...created);
    return { ok: true, data: created.map((item) => structuredClone(item)) };
  }

  async updatePlannedMeal(
    userId: string,
    mealId: string,
    patch: UpdatePlannedMealInput,
  ): Promise<BackendResult<PlannedMeal>> {
    const idx = this.store.plannedMeals.findIndex(
      (meal) => meal.id === mealId.trim() && meal.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Planned meal not found." },
      };
    }

    const existing = this.store.plannedMeals[idx];
    const updated: PlannedMeal = {
      ...existing,
      planDate: patch.planDate ?? existing.planDate,
      mealSlot: patch.mealSlot ?? existing.mealSlot,
      servingsMultiplier:
        patch.servingsMultiplier ?? existing.servingsMultiplier,
      updatedAt: new Date().toISOString(),
    };
    this.store.plannedMeals[idx] = updated;
    return { ok: true, data: structuredClone(updated) };
  }

  async deletePlannedMeal(
    userId: string,
    mealId: string,
  ): Promise<BackendResult<void>> {
    const idx = this.store.plannedMeals.findIndex(
      (meal) => meal.id === mealId.trim() && meal.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Planned meal not found." },
      };
    }
    this.store.plannedMeals.splice(idx, 1);
    return { ok: true, data: undefined };
  }

  async getNutritionGoal(
    userId: string,
  ): Promise<BackendResult<NutritionGoal | null>> {
    const goal = this.store.nutritionGoals.get(userId);
    return { ok: true, data: goal ? structuredClone(goal) : null };
  }

  async upsertNutritionGoal(
    userId: string,
    input: NutritionGoalInput,
  ): Promise<BackendResult<NutritionGoal>> {
    const goal: NutritionGoal = {
      userId,
      calories: input.calories,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      sugarG: input.sugarG,
      updatedAt: new Date().toISOString(),
    };
    this.store.nutritionGoals.set(userId, goal);
    return { ok: true, data: structuredClone(goal) };
  }

  private getSortedUserGroceryItems(userId: string): GroceryItem[] {
    return this.store.groceryItems
      .filter((item) => item.userId === userId)
      .sort(
        (a, b) =>
          Number(a.checked) - Number(b.checked) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      )
      .map((item) => structuredClone(item));
  }

  async listGroceryItems(
    userId: string,
  ): Promise<BackendResult<GroceryItem[]>> {
    return { ok: true, data: this.getSortedUserGroceryItems(userId) };
  }

  async mergeGroceryDrafts(
    userId: string,
    drafts: readonly AggregatedIngredientDraft[],
    mealCount?: number,
  ): Promise<BackendResult<GroceryListBatchResult>> {
    const userItems = this.store.groceryItems.filter(
      (item) => item.userId === userId,
    );
    const plan = mergeGroceryItemDrafts(userItems, drafts);
    const now = new Date().toISOString();

    for (const upd of plan.updates) {
      const target = this.store.groceryItems.find(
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
      this.store.groceryItems.push({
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

    return {
      ok: true,
      data: {
        items: this.getSortedUserGroceryItems(userId),
        addedCount: plan.inserts.length,
        updatedCount: plan.updates.length,
        ...(mealCount !== undefined ? { mealCount } : {}),
      },
    };
  }

  async setGroceryItemChecked(
    userId: string,
    itemId: string,
    checked: boolean,
  ): Promise<BackendResult<GroceryItem>> {
    const idx = this.store.groceryItems.findIndex(
      (item) => item.id === itemId.trim() && item.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Grocery item not found." },
      };
    }

    const updated: GroceryItem = {
      ...this.store.groceryItems[idx],
      checked,
      updatedAt: new Date().toISOString(),
    };
    this.store.groceryItems[idx] = updated;
    return { ok: true, data: structuredClone(updated) };
  }

  async deleteGroceryItem(
    userId: string,
    itemId: string,
  ): Promise<BackendResult<void>> {
    const idx = this.store.groceryItems.findIndex(
      (item) => item.id === itemId.trim() && item.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Grocery item not found." },
      };
    }
    this.store.groceryItems.splice(idx, 1);
    return { ok: true, data: undefined };
  }

  async clearCheckedGroceryItems(
    userId: string,
  ): Promise<BackendResult<{ deletedCount: number }>> {
    const before = this.store.groceryItems.length;
    this.store.groceryItems = this.store.groceryItems.filter(
      (item) => !(item.userId === userId && item.checked),
    );
    return {
      ok: true,
      data: { deletedCount: before - this.store.groceryItems.length },
    };
  }
  async getRecipeNote(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeNote | null>> {
    const key = `${userId}:${recipeId.trim()}`;
    const found = this.store.recipeNotes.get(key);
    return { ok: true, data: found ? structuredClone(found) : null };
  }

  async upsertRecipeNote(
    userId: string,
    recipeId: string,
    note: string,
  ): Promise<BackendResult<RecipeNote>> {
    const key = `${userId}:${recipeId.trim()}`;
    const now = new Date().toISOString();
    const existing = this.store.recipeNotes.get(key);
    const saved: RecipeNote = {
      userId,
      recipeId: recipeId.trim(),
      note,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.store.recipeNotes.set(key, saved);
    return { ok: true, data: structuredClone(saved) };
  }

  async deleteRecipeNote(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<void>> {
    const key = `${userId}:${recipeId.trim()}`;
    this.store.recipeNotes.delete(key);
    return { ok: true, data: undefined };
  }

  async listCookLogs(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<CookLog[]>> {
    const trimmed = recipeId.trim();
    const logs = this.store.cookLogs
      .filter((log) => log.userId === userId && log.recipeId === trimmed)
      .sort(
        (a, b) =>
          b.cookedAt.localeCompare(a.cookedAt) ||
          b.createdAt.localeCompare(a.createdAt),
      )
      .map((log) => structuredClone(log));
    return { ok: true, data: logs };
  }

  async createCookLog(
    userId: string,
    recipeId: string,
    input: { cookedAt: string; note: string },
  ): Promise<BackendResult<CookLog>> {
    const now = new Date().toISOString();
    const log: CookLog = {
      id: randomUUID(),
      userId,
      recipeId: recipeId.trim(),
      cookedAt: input.cookedAt,
      note: input.note,
      createdAt: now,
      updatedAt: now,
    };
    this.store.cookLogs.push(log);
    return { ok: true, data: structuredClone(log) };
  }

  async updateCookLog(
    userId: string,
    recipeId: string,
    logId: string,
    patch: UpdateCookLogInput,
  ): Promise<BackendResult<CookLog>> {
    const idx = this.store.cookLogs.findIndex(
      (log) =>
        log.id === logId.trim() &&
        log.recipeId === recipeId.trim() &&
        log.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Cook log entry not found." },
      };
    }

    const existing = this.store.cookLogs[idx];
    const updated: CookLog = {
      ...existing,
      cookedAt: patch.cookedAt ?? existing.cookedAt,
      note: patch.note ?? existing.note,
      updatedAt: new Date().toISOString(),
    };
    this.store.cookLogs[idx] = updated;
    return { ok: true, data: structuredClone(updated) };
  }

  async deleteCookLog(
    userId: string,
    recipeId: string,
    logId: string,
  ): Promise<BackendResult<void>> {
    const idx = this.store.cookLogs.findIndex(
      (log) =>
        log.id === logId.trim() &&
        log.recipeId === recipeId.trim() &&
        log.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Cook log entry not found." },
      };
    }
    this.store.cookLogs.splice(idx, 1);
    return { ok: true, data: undefined };
  }

  private buildLikesSummary(
    recipeId: string,
    viewerUserId: string | null,
  ): RecipeLikesSummary {
    const likes = this.store.recipeLikes
      .filter((like) => like.recipeId === recipeId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const likedBy: RecipeLiker[] = likes.map((like) => {
      const account = this.store.accountsById.get(like.userId);
      return {
        userId: like.userId,
        username: account?.profile.username ?? null,
        displayName: account?.profile.displayName ?? "Community Chef",
        avatarUrl: account?.profile.avatarUrl ?? null,
        createdAt: like.createdAt,
      };
    });

    return {
      recipeId,
      likeCount: likes.length,
      likedByMe: Boolean(
        viewerUserId && likes.some((like) => like.userId === viewerUserId),
      ),
      likedBy,
    };
  }

  async queryFeedRecipes(
    query: FeedQuery = {},
    viewerUserId: string | null = null,
  ): Promise<BackendResult<FeedPageResult>> {
    const sort = query.sort === "most_liked" ? "most_liked" : "newest";
    const page =
      Number.isFinite(query.page) && (query.page ?? 0) >= 1
        ? Math.floor(query.page!)
        : 1;
    const pageSize = Number.isFinite(query.pageSize)
      ? Math.min(MAX_FEED_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize!)))
      : DEFAULT_FEED_PAGE_SIZE;

    const feedRecipes = this.store.recipes
      .filter(
        (recipe) =>
          recipe.isPublic &&
          recipe.ownerId !== null &&
          recipe.source !== "curated",
      )
      .sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
      );

    const items = feedRecipes.map((recipe) => {
      const ownerAccount = recipe.ownerId
        ? this.store.accountsById.get(recipe.ownerId)
        : undefined;
      const likes = this.buildLikesSummary(recipe.id, viewerUserId);
      const commentCount = this.store.recipeComments.filter(
        (c) => c.recipeId === recipe.id,
      ).length;
      return {
        recipe: structuredClone(recipe),
        creator: {
          username: ownerAccount?.profile.username ?? null,
          displayName:
            ownerAccount?.profile.displayName ??
            recipe.authorName ??
            "Community Chef",
          avatarUrl: ownerAccount?.profile.avatarUrl ?? null,
        },
        likeCount: likes.likeCount,
        likedByMe: likes.likedByMe,
        commentCount,
      };
    });

    if (sort === "most_liked") {
      items.sort(
        (a, b) =>
          b.likeCount - a.likeCount ||
          b.recipe.createdAt.localeCompare(a.recipe.createdAt) ||
          b.recipe.id.localeCompare(a.recipe.id),
      );
    }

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
  }

  async getRecipeLikes(
    recipeId: string,
    viewerUserId: string | null = null,
  ): Promise<BackendResult<RecipeLikesSummary>> {
    return {
      ok: true,
      data: this.buildLikesSummary(recipeId.trim(), viewerUserId),
    };
  }

  async likeRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeLikesSummary>> {
    const trimmed = recipeId.trim();
    const already = this.store.recipeLikes.some(
      (like) => like.userId === userId && like.recipeId === trimmed,
    );
    if (!already) {
      this.store.recipeLikes.push({
        userId,
        recipeId: trimmed,
        createdAt: new Date().toISOString(),
      });
    }
    return { ok: true, data: this.buildLikesSummary(trimmed, userId) };
  }

  async unlikeRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeLikesSummary>> {
    const trimmed = recipeId.trim();
    this.store.recipeLikes = this.store.recipeLikes.filter(
      (like) => !(like.userId === userId && like.recipeId === trimmed),
    );
    return { ok: true, data: this.buildLikesSummary(trimmed, userId) };
  }

  async listRecipeComments(
    recipeId: string,
  ): Promise<BackendResult<RecipeComment[]>> {
    const trimmed = recipeId.trim();
    const comments = this.store.recipeComments
      .filter((c) => c.recipeId === trimmed)
      .sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      )
      .map((c) => structuredClone(c));
    return { ok: true, data: comments };
  }

  async createRecipeComment(
    userId: string,
    recipeId: string,
    body: string,
  ): Promise<BackendResult<RecipeComment>> {
    const account = this.store.accountsById.get(userId);
    const now = new Date().toISOString();
    const comment: RecipeComment = {
      id: randomUUID(),
      recipeId: recipeId.trim(),
      userId,
      username: account?.profile.username ?? "chef",
      displayName: account?.profile.displayName ?? "Community Chef",
      avatarUrl: account?.profile.avatarUrl ?? null,
      body,
      createdAt: now,
      updatedAt: now,
    };
    this.store.recipeComments.push(comment);
    return { ok: true, data: structuredClone(comment) };
  }

  async updateRecipeComment(
    userId: string,
    recipeId: string,
    commentId: string,
    body: string,
  ): Promise<BackendResult<RecipeComment>> {
    const idx = this.store.recipeComments.findIndex(
      (c) =>
        c.id === commentId.trim() &&
        c.recipeId === recipeId.trim() &&
        c.userId === userId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Comment not found." },
      };
    }

    const updated: RecipeComment = {
      ...this.store.recipeComments[idx],
      body,
      updatedAt: new Date().toISOString(),
    };
    this.store.recipeComments[idx] = updated;
    return { ok: true, data: structuredClone(updated) };
  }

  async deleteRecipeComment(
    userId: string,
    recipeId: string,
    commentId: string,
  ): Promise<BackendResult<void>> {
    const trimmedRecipeId = recipeId.trim();
    const trimmedCommentId = commentId.trim();
    const idx = this.store.recipeComments.findIndex(
      (c) => c.id === trimmedCommentId && c.recipeId === trimmedRecipeId,
    );
    if (idx < 0) {
      return {
        ok: false,
        error: { code: "not_found", message: "Comment not found." },
      };
    }

    const comment = this.store.recipeComments[idx];
    const recipe = this.store.recipes.find((r) => r.id === trimmedRecipeId);
    const isCommentOwner = comment.userId === userId;
    const isRecipeOwner = Boolean(recipe && recipe.ownerId === userId);
    if (!isCommentOwner && !isRecipeOwner) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: "You can only delete your own comments.",
        },
      };
    }

    this.store.recipeComments.splice(idx, 1);
    return { ok: true, data: undefined };
  }
}

export function createInMemoryPersistenceAdapter(
  seed: InMemoryBackendSeed = {},
): InMemoryPersistenceAdapter {
  return new InMemoryPersistenceAdapter(seed);
}
