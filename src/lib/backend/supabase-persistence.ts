import type { AuthError, SupabaseClient, User } from "@supabase/supabase-js";
import type {
  BackendHealthStatus,
  CreatePlannedMealRecord,
  CreateRecipeRecordInput,
  PersistencePort,
  ProfileUpdatePatch,
  StoreRecipeImageInput,
  UpdateRecipeRecordInput,
} from "@/lib/backend/persistence-port";
import type {
  BackendErrorCode,
  BackendResult,
  CatalogFacets,
  CatalogPageResult,
  CatalogQuery,
  CookbookQuery,
  CookbookResult,
  CookLog,
  FeedPageResult,
  FeedQuery,
  FeedRecipeItem,
  GroceryItem,
  GroceryListBatchResult,
  MealPlanQuery,
  MealSlot,
  NutritionGoal,
  NutritionGoalInput,
  NutritionPerServing,
  PlannedMeal,
  PublicProfile,
  Recipe,
  RecipeComment,
  RecipeIngredient,
  RecipeInstruction,
  RecipeLiker,
  RecipeLikesSummary,
  RecipeNote,
  RecipeSource,
  SignInInput,
  SignUpInput,
  SignUpResult,
  SocialLinks,
  UpdateCookLogInput,
  UpdatePlannedMealInput,
  UserProfile,
  UserSession,
} from "@/lib/domain/types";
import {
  type AggregatedIngredientDraft,
  mergeGroceryItemDrafts,
} from "@/lib/grocery/aggregator";
import type { ValidatedRecipeAuthorInput } from "@/lib/recipes/authoring";
import {
  CANONICAL_DIET_TAGS,
  CANONICAL_INTOLERANCES,
  isMealSlot,
  MEAL_SLOTS,
  normalizeCatalogQuery,
  normalizeCatalogTag,
  RANDOM_PICKS_COUNT,
  resolveCatalogMode,
  sampleRandomCatalogItems,
  tokenizeSearchQuery,
} from "@/lib/recipes/catalog";
import { queryCookbookRecipes as filterAndCountCookbook } from "@/lib/recipes/cookbook";
import {
  DEFAULT_FEED_PAGE_SIZE,
  MAX_FEED_PAGE_SIZE,
} from "@/lib/recipes/social";

interface ProfileRow {
  id: string;
  display_name: string | null;
  username?: string | null;
  bio?: string | null;
  social_links?: SocialLinks | null;
  avatar_url: string | null;
  dietary_preferences: string[] | null;
}

const PROFILE_SELECT_COLUMNS =
  "id, display_name, username, bio, social_links, avatar_url, dietary_preferences";

interface RecipeRow {
  id: string;
  owner_id: string | null;
  source: RecipeSource;
  is_public: boolean;
  source_recipe_id: string | null;
  author_name: string | null;
  title: string;
  summary: string | null;
  cuisines: string[] | null;
  meal_slots: string[] | null;
  diet_tags: string[] | null;
  intolerances: string[] | null;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  image_url: string | null;
  source_url: string | null;
  ingredients: RecipeIngredient[] | null;
  instructions: RecipeInstruction[] | null;
  nutrition_per_serving: NutritionPerServing | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

const RECIPE_SELECT_COLUMNS =
  "id, owner_id, source, is_public, source_recipe_id, author_name, title, summary, cuisines, meal_slots, diet_tags, intolerances, servings, prep_minutes, cook_minutes, image_url, source_url, ingredients, instructions, nutrition_per_serving, is_favorite, created_at, updated_at";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseUuidOrNotFound(
  id: string,
  notFoundMessage: string,
): BackendResult<string> {
  const trimmed = id.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    return backendFailure("not_found", notFoundMessage);
  }
  return { ok: true, data: trimmed };
}

function escapePostgresLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function formatPostgresArrayLiteral(values: readonly string[]): string {
  const escaped = values.map((v) => `"${v.replace(/["\\]/g, "")}"`);
  return `{${escaped.join(",")}}`;
}

interface RecipeFacetRow {
  cuisines: string[] | null;
  meal_slots: string[] | null;
  diet_tags: string[] | null;
  intolerances: string[] | null;
}

function extractFacetsFromRows(rows: RecipeFacetRow[]): CatalogFacets {
  const diets = new Set<string>(CANONICAL_DIET_TAGS);
  const intolerances = new Set<string>(CANONICAL_INTOLERANCES);
  const cuisines = new Set<string>();

  for (const row of rows) {
    for (const diet of row.diet_tags ?? []) {
      const normalized = normalizeCatalogTag(diet);
      if (normalized) diets.add(normalized);
    }
    for (const intolerance of row.intolerances ?? []) {
      const normalized = normalizeCatalogTag(intolerance);
      if (normalized) intolerances.add(normalized);
    }
    for (const cuisine of row.cuisines ?? []) {
      const trimmed = cuisine.trim();
      if (trimmed) cuisines.add(trimmed);
    }
  }

  return {
    diets: Array.from(diets).sort((a, b) => a.localeCompare(b)),
    intolerances: Array.from(intolerances).sort((a, b) => a.localeCompare(b)),
    cuisines: Array.from(cuisines).sort((a, b) => a.localeCompare(b)),
    mealSlots: [...MEAL_SLOTS],
  };
}

const PLANNED_MEAL_SELECT =
  "id, user_id, plan_date, meal_slot, recipe_id, recipe_snapshot, servings_multiplier, created_at, updated_at";
const NUTRITION_GOAL_SELECT =
  "user_id, calories, protein_g, carbs_g, fat_g, sugar_g, updated_at";
const GROCERY_ITEM_SELECT =
  "id, user_id, name, amount, unit, checked, source_recipe_id, source_date_range, created_at, updated_at";

interface PlannedMealRow {
  id: string;
  user_id: string;
  plan_date: string;
  meal_slot: string;
  recipe_id: string | null;
  recipe_snapshot: Recipe;
  servings_multiplier: number;
  created_at: string;
  updated_at: string;
}

interface NutritionGoalRow {
  user_id: string;
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  sugar_g: number | string;
  updated_at: string;
}

interface GroceryItemRow {
  id: string;
  user_id: string;
  name: string;
  amount: number | string | null;
  unit: string | null;
  checked: boolean;
  source_recipe_id: string | null;
  source_date_range: string | null;
  created_at: string;
  updated_at: string;
}

function mapPlannedMealRow(row: PlannedMealRow): PlannedMeal {
  return {
    id: row.id,
    userId: row.user_id,
    planDate: row.plan_date,
    mealSlot: isMealSlot(row.meal_slot) ? row.meal_slot : "dinner",
    recipeId: row.recipe_id ?? row.recipe_snapshot.id,
    servingsMultiplier: Number(row.servings_multiplier),
    recipe: row.recipe_snapshot,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNutritionGoalRow(row: NutritionGoalRow): NutritionGoal {
  return {
    userId: row.user_id,
    calories: Number(row.calories),
    proteinG: Number(row.protein_g),
    carbsG: Number(row.carbs_g),
    fatG: Number(row.fat_g),
    sugarG: Number(row.sugar_g),
    updatedAt: row.updated_at,
  };
}

function mapGroceryItemRow(row: GroceryItemRow): GroceryItem {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    amount: row.amount === null ? null : Number(row.amount),
    unit: row.unit ?? "",
    checked: Boolean(row.checked),
    sourceRecipeId: row.source_recipe_id,
    sourceDateRange: row.source_date_range,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAuthorInputToRowColumns(data: ValidatedRecipeAuthorInput) {
  return {
    title: data.title,
    summary: data.summary,
    cuisines: [...data.cuisines],
    meal_slots: [...data.mealSlots],
    diet_tags: [...data.dietTags],
    intolerances: [...data.intolerances],
    servings: data.servings,
    prep_minutes: data.prepMinutes,
    cook_minutes: data.cookMinutes,
    image_url: data.imageUrl,
    source_url: data.sourceUrl,
    ingredients: data.ingredients.map((item) => ({ ...item })),
    instructions: data.instructions.map((step) => ({ ...step })),
    nutrition_per_serving: data.nutritionPerServing
      ? { ...data.nutritionPerServing }
      : null,
  };
}

function mapRecipeRow(row: RecipeRow): Recipe {
  const mealSlots = (row.meal_slots ?? []).filter((slot): slot is MealSlot =>
    isMealSlot(slot),
  );

  return {
    id: row.id,
    ownerId: row.owner_id,
    source: row.source,
    isPublic: Boolean(row.is_public),
    sourceRecipeId: row.source_recipe_id,
    authorName: row.author_name,
    title: row.title,
    summary: row.summary ?? "",
    cuisines: Array.isArray(row.cuisines) ? [...row.cuisines] : [],
    mealSlots,
    dietTags: Array.isArray(row.diet_tags) ? [...row.diet_tags] : [],
    intolerances: Array.isArray(row.intolerances)
      ? [...row.intolerances]
      : [],
    servings: row.servings,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes ?? null,
    imageUrl: row.image_url,
    sourceUrl: row.source_url ?? null,
    ingredients: Array.isArray(row.ingredients)
      ? row.ingredients.map((item) => ({ ...item }))
      : [],
    instructions: Array.isArray(row.instructions)
      ? row.instructions.map((step) => ({ ...step }))
      : [],
    nutritionPerServing: row.nutrition_per_serving
      ? { ...row.nutrition_per_serving }
      : null,
    isFavorite: Boolean(row.is_favorite),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTopRecipeRpcError(
  error: { code?: string; message?: string },
  fallbackMessage: string,
  operation = "setTopRecipes",
): BackendResult<never> {
  if (error.code === "42501") {
    return backendFailure("unauthorized", "Sign in to update Top 3 recipes.");
  }
  if (
    error.code === "22023" ||
    error.code === "22P02" ||
    /public recipes|at most 3|recipe id is required/i.test(error.message ?? "")
  ) {
    const safeMsg =
      error.code === "22P02"
        ? "Top 3 favorites can only include valid public recipes."
        : /at most 3/i.test(error.message ?? "")
          ? "You can pin at most 3 favorite recipes."
          : /only public recipes/i.test(error.message ?? "")
            ? "Only public recipes can be pinned to Top 3."
            : "Top 3 favorites can only include public recipes.";
    return backendFailure("validation_error", safeMsg, {
      topRecipeIds: [safeMsg],
    });
  }
  return logAndFail(operation, error, fallbackMessage);
}

function backendFailure(
  code: BackendErrorCode,
  message: string,
  fieldErrors?: Record<string, string[]>,
): BackendResult<never> {
  return {
    ok: false,
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
  };
}

function logAndFail(
  context: string,
  rawError: unknown,
  message: string,
  code: BackendErrorCode = "backend_error",
): BackendResult<never> {
  console.error(`[persistence:${context}]`, rawError);
  return backendFailure(code, message);
}

function isEmailTakenError(error: AuthError): boolean {
  const code = (error as { code?: string }).code;
  if (code === "user_already_exists" || code === "email_exists") {
    return true;
  }
  return /already registered|already exists/i.test(error.message);
}

function isUsernameTakenError(error: {
  code?: string;
  message?: string;
}): boolean {
  return (
    error.code === "23505" ||
    /profiles_username_lower_unique_idx|duplicate key.*username/i.test(
      error.message ?? "",
    )
  );
}

function mapProfileRow(
  row: ProfileRow,
  email: string,
  topRecipeIds?: string[],
): UserProfile {
  return {
    id: row.id,
    email,
    displayName: row.display_name?.trim() || "CookBook Chef",
    username: row.username ?? null,
    bio: row.bio ?? null,
    socialLinks: row.social_links ?? {},
    topRecipeIds: topRecipeIds ?? [],
    avatarUrl: row.avatar_url ?? null,
    dietaryPreferences: Array.isArray(row.dietary_preferences)
      ? [...row.dietary_preferences]
      : [],
  };
}

async function ensureProfileForUser(
  supabase: SupabaseClient,
  user: User,
  preferredDisplayName?: string,
  preferredUsername?: string,
): Promise<BackendResult<UserProfile>> {
  const email = user.email ?? "";
  const { data: existing, error: selectError } = await supabase
    .from("profiles")
    .select(PROFILE_SELECT_COLUMNS)
    .eq("id", user.id)
    .maybeSingle<ProfileRow>();

  if (selectError) {
    return logAndFail(
      "ensureProfile.select",
      selectError,
      "Unable to load user profile.",
    );
  }

  if (existing) {
    const patch: Partial<ProfileRow> = {};
    if (
      preferredDisplayName &&
      preferredDisplayName.trim().length > 0 &&
      existing.display_name !== preferredDisplayName.trim()
    ) {
      patch.display_name = preferredDisplayName.trim();
    }
    if (preferredUsername && !existing.username) {
      patch.username = preferredUsername.trim().toLowerCase();
    }

    if (Object.keys(patch).length > 0) {
      const { data: updated, error: updateError } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", user.id)
        .select(PROFILE_SELECT_COLUMNS)
        .single<ProfileRow>();

      if (updateError || !updated) {
        if (updateError && isUsernameTakenError(updateError)) {
          return backendFailure("username_taken", "That username is already taken.", {
            username: ["That username is already taken."],
          });
        }
        return logAndFail(
          "ensureProfile.update",
          updateError,
          "Unable to synchronize profile.",
        );
      }

      return { ok: true, data: mapProfileRow(updated, email) };
    }

    return { ok: true, data: mapProfileRow(existing, email) };
  }

  const fallbackName =
    preferredDisplayName?.trim() ||
    (typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : "") ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "") ||
    email.split("@")[0] ||
    "CookBook Chef";

  const candidateUsername =
    preferredUsername?.trim().toLowerCase() ||
    (typeof user.user_metadata?.username === "string"
      ? user.user_metadata.username.trim().toLowerCase()
      : null);

  const { data: inserted, error: insertError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      display_name: fallbackName,
      username: candidateUsername || null,
      avatar_url:
        typeof user.user_metadata?.avatar_url === "string"
          ? user.user_metadata.avatar_url
          : null,
      dietary_preferences: [],
    })
    .select(PROFILE_SELECT_COLUMNS)
    .single<ProfileRow>();

  if (insertError || !inserted) {
    if (insertError && isUsernameTakenError(insertError)) {
      return backendFailure("username_taken", "That username is already taken.", {
        username: ["That username is already taken."],
      });
    }
    return logAndFail(
      "ensureProfile.insert",
      insertError,
      "Unable to initialize user profile.",
    );
  }

  return { ok: true, data: mapProfileRow(inserted, email) };
}

interface RecipeNoteRow {
  user_id: string;
  recipe_id: string;
  note: string;
  created_at: string;
  updated_at: string;
}

interface CookLogRow {
  id: string;
  user_id: string;
  recipe_id: string;
  cooked_at: string;
  note: string;
  created_at: string;
  updated_at: string;
}

interface RecipeCommentRow {
  id: string;
  recipe_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

interface PublicProfileSummaryRow {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

function mapRecipeNoteRow(row: RecipeNoteRow): RecipeNote {
  return {
    userId: row.user_id,
    recipeId: row.recipe_id,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCookLogRow(row: CookLogRow): CookLog {
  return {
    id: row.id,
    userId: row.user_id,
    recipeId: row.recipe_id,
    cookedAt: row.cooked_at,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchPublicProfileSummaries(
  supabase: SupabaseClient,
  userIds: readonly string[],
): Promise<Map<string, PublicProfileSummaryRow>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const map = new Map<string, PublicProfileSummaryRow>();
  if (uniqueIds.length === 0) return map;

  if (typeof supabase.rpc === "function") {
    const rpcRes = await supabase.rpc("get_public_profile_summaries", {
      p_user_ids: uniqueIds,
    });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      for (const row of rpcRes.data as PublicProfileSummaryRow[]) {
        if (row && typeof row.id === "string") {
          map.set(row.id, row);
        }
      }
      if (map.size > 0) return map;
    }
  }

  const baseSelect = supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url") as unknown as {
    in?: (
      col: string,
      vals: readonly string[],
    ) => Promise<{ data: PublicProfileSummaryRow[] | null }>;
  };

  if (typeof baseSelect.in === "function") {
    const res = await baseSelect.in("id", uniqueIds);
    for (const row of res?.data ?? []) {
      if (row && typeof row.id === "string") {
        map.set(row.id, row);
      }
    }
  }

  return map;
}

export interface SupabasePersistenceAdapterOptions {
  accessToken?: string;
}

export class SupabasePersistenceAdapter implements PersistencePort {
  private readonly accessToken?: string;

  constructor(
    private readonly supabase: SupabaseClient,
    options: SupabasePersistenceAdapterOptions = {},
  ) {
    this.accessToken = options.accessToken;
  }

  private getAuthUser() {
    return this.accessToken
      ? this.supabase.auth.getUser(this.accessToken)
      : this.supabase.auth.getUser();
  }

  async checkHealth(): Promise<BackendHealthStatus> {
    const { count, error } = await this.supabase
      .from("recipes")
      .select("id", { count: "exact", head: true })
      .eq("is_public", true);

    if (error) {
      return {
        status: "degraded",
        adapter: "supabase",
        catalogCount: 0,
      };
    }

    return {
      status: "ready",
      adapter: "supabase",
      catalogCount: count ?? 0,
    };
  }

  async getSession(): Promise<UserSession | null> {
    const {
      data: { user },
      error,
    } = await this.getAuthUser();
    if (error || !user) return null;
    const profileResult = await ensureProfileForUser(this.supabase, user);
    if (!profileResult.ok) return null;
    return { user: profileResult.data };
  }

  async signUpWithEmail(
    input: SignUpInput,
  ): Promise<BackendResult<SignUpResult>> {
    const { displayName, username, email, password } = input;
    const { data, error } = await this.supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName,
          username,
        },
      },
    });

    if (error) {
      if (isEmailTakenError(error)) {
        return backendFailure(
          "email_taken",
          "An account with this email already exists.",
        );
      }
      return logAndFail(
        "signUpWithEmail",
        error,
        "Unable to create your account right now.",
      );
    }

    if (!data.user) {
      return backendFailure(
        "backend_error",
        "Account creation did not return a user record.",
      );
    }

    if (!data.session) {
      return {
        ok: true,
        data: {
          session: null,
          requiresEmailConfirmation: true,
        },
      };
    }

    const profileResult = await ensureProfileForUser(
      this.supabase,
      data.user,
      displayName,
      username,
    );
    if (!profileResult.ok) return profileResult;

    return {
      ok: true,
      data: {
        session: { user: profileResult.data },
        requiresEmailConfirmation: false,
      },
    };
  }

  async signInWithEmail(
    input: SignInInput,
  ): Promise<BackendResult<UserSession>> {
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.user) {
      return backendFailure(
        "invalid_credentials",
        "Invalid email or password.",
      );
    }

    const profileResult = await ensureProfileForUser(this.supabase, data.user);
    if (!profileResult.ok) return profileResult;

    return {
      ok: true,
      data: { user: profileResult.data },
    };
  }

  async startGoogleOAuth({
    redirectTo,
  }: {
    redirectTo: string;
  }): Promise<BackendResult<{ url: string }>> {
    const { data, error } = await this.supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });

    if (error || !data?.url) {
      console.error(
        "[oauth_failed]",
        error?.message || "Missing OAuth redirect URL.",
      );
      return backendFailure(
        "oauth_failed",
        "Unable to start Google sign-in right now.",
      );
    }

    return { ok: true, data: { url: data.url } };
  }

  async exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>> {
    const trimmed = code.trim();
    if (!trimmed) {
      console.error("[oauth_failed]", "Missing OAuth authorization code.");
      return backendFailure(
        "oauth_failed",
        "Unable to start Google sign-in right now.",
      );
    }

    const { data, error } =
      await this.supabase.auth.exchangeCodeForSession(trimmed);
    if (error || !data.user) {
      console.error(
        "[oauth_failed]",
        error?.message || "Missing OAuth user in session exchange.",
      );
      return backendFailure(
        "oauth_failed",
        "Unable to start Google sign-in right now.",
      );
    }

    const profileResult = await ensureProfileForUser(this.supabase, data.user);
    if (!profileResult.ok) return profileResult;

    return { ok: true, data: { user: profileResult.data } };
  }

  async signOut(): Promise<BackendResult<void>> {
    const { error } = await this.supabase.auth.signOut();
    if (error) {
      return logAndFail("signOut", error, "Unable to sign out right now.");
    }
    return { ok: true, data: undefined };
  }

  async getProfile(userId: string): Promise<BackendResult<UserProfile>> {
    const { data: profileRow, error } = await this.supabase
      .from("profiles")
      .select(PROFILE_SELECT_COLUMNS)
      .eq("id", userId)
      .maybeSingle<ProfileRow>();

    if (error) {
      return logAndFail("getProfile", error, "Unable to load profile.");
    }
    if (!profileRow) {
      return backendFailure("not_found", "Profile not found.");
    }

    const { data: topRows } = await this.supabase
      .from("profile_top_recipes")
      .select("recipe_id, position, recipes!inner(id, is_public)")
      .eq("profile_id", userId)
      .eq("recipes.is_public", true)
      .order("position", { ascending: true });

    const topRecipeIds = Array.isArray(topRows)
      ? topRows
          .map((row: { recipe_id?: string }) => row.recipe_id)
          .filter((id): id is string => typeof id === "string")
      : [];

    const {
      data: { user },
    } = await this.getAuthUser();

    return {
      ok: true,
      data: mapProfileRow(profileRow, user?.email ?? "", topRecipeIds),
    };
  }

  async updateProfile(
    userId: string,
    patch: ProfileUpdatePatch,
  ): Promise<BackendResult<UserProfile>> {
    const dbPatch: Partial<ProfileRow> = {};
    if (patch.displayName !== undefined) {
      dbPatch.display_name = patch.displayName;
    }
    if (patch.username !== undefined) {
      dbPatch.username = patch.username;
    }
    if (patch.bio !== undefined) {
      dbPatch.bio = patch.bio;
    }
    if (patch.socialLinks !== undefined) {
      dbPatch.social_links = patch.socialLinks;
    }
    if (patch.avatarUrl !== undefined) {
      dbPatch.avatar_url = patch.avatarUrl;
    }
    if (patch.dietaryPreferences !== undefined) {
      dbPatch.dietary_preferences = patch.dietaryPreferences;
    }

    if (Object.keys(dbPatch).length === 0) {
      return this.getProfile(userId);
    }

    const { data: updated, error } = await this.supabase
      .from("profiles")
      .update(dbPatch)
      .eq("id", userId)
      .select(PROFILE_SELECT_COLUMNS)
      .single<ProfileRow>();

    if (error || !updated) {
      if (error && isUsernameTakenError(error)) {
        return backendFailure("username_taken", "That username is already taken.", {
          username: ["That username is already taken."],
        });
      }
      return logAndFail(
        "updateProfile",
        error,
        "Unable to update your profile.",
      );
    }

    const {
      data: { user },
    } = await this.getAuthUser();

    return {
      ok: true,
      data: mapProfileRow(updated, user?.email ?? ""),
    };
  }

  async setTopRecipes(
    _userId: string,
    recipeIds: string[],
  ): Promise<BackendResult<string[]>> {
    const { data, error } = await this.supabase.rpc(
      "set_profile_top_recipes",
      { p_recipe_ids: recipeIds },
    );

    if (error) {
      return mapTopRecipeRpcError(error, "Unable to update Top 3 recipes.");
    }

    return {
      ok: true,
      data: Array.isArray(data) ? (data as string[]) : [...recipeIds],
    };
  }

  async pinTopRecipe(
    _userId: string,
    recipeId: string,
  ): Promise<BackendResult<string[]>> {
    const { data, error } = await this.supabase.rpc(
      "pin_profile_top_recipe",
      { p_recipe_id: recipeId },
    );

    if (error) {
      return mapTopRecipeRpcError(
        error,
        "Unable to pin recipe to Top 3.",
        "pinTopRecipe",
      );
    }

    return {
      ok: true,
      data: Array.isArray(data) ? (data as string[]) : [],
    };
  }

  async unpinTopRecipe(
    _userId: string,
    recipeId: string,
  ): Promise<BackendResult<string[]>> {
    const { data, error } = await this.supabase.rpc(
      "unpin_profile_top_recipe",
      { p_recipe_id: recipeId },
    );

    if (error) {
      return mapTopRecipeRpcError(
        error,
        "Unable to unpin recipe from Top 3.",
        "unpinTopRecipe",
      );
    }

    return {
      ok: true,
      data: Array.isArray(data) ? (data as string[]) : [],
    };
  }

  async getPublicProfileRecord(
    username: string,
  ): Promise<BackendResult<PublicProfile>> {
    const normalized = username.trim().toLowerCase();
    if (!normalized) {
      return backendFailure("not_found", "Public profile not found.");
    }

    const { data: profileData, error: rpcError } = await this.supabase
      .rpc("get_public_profile", { p_username: normalized })
      .maybeSingle<{
        id: string;
        username: string;
        display_name: string | null;
        avatar_url: string | null;
        bio: string | null;
        social_links: SocialLinks | null;
        total_likes_received?: number | null;
      }>();

    if (rpcError) {
      return logAndFail(
        "getPublicProfileRecord",
        rpcError,
        "Unable to load public profile.",
      );
    }

    if (!profileData) {
      return backendFailure("not_found", "Public profile not found.");
    }

    const [{ data: publishedRows }, { data: topRows }] = await Promise.all([
      this.supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("owner_id", profileData.id)
        .eq("is_public", true)
        .order("updated_at", { ascending: false }),
      this.supabase
        .from("profile_top_recipes")
        .select(`position, recipes!inner(${RECIPE_SELECT_COLUMNS})`)
        .eq("profile_id", profileData.id)
        .eq("recipes.is_public", true)
        .order("position", { ascending: true })
        .limit(3),
    ]);

    const publishedRecipes = ((publishedRows ?? []) as RecipeRow[]).map(
      mapRecipeRow,
    );

    const topRecipes = (
      (topRows ?? []) as unknown as Array<{ recipes: RecipeRow | null }>
    )
      .map((row) => row.recipes)
      .filter((r): r is RecipeRow => Boolean(r && r.is_public))
      .map(mapRecipeRow);

    return {
      ok: true,
      data: {
        id: profileData.id,
        username: profileData.username,
        displayName: profileData.display_name?.trim() || "Chef",
        avatarUrl: profileData.avatar_url ?? null,
        bio: profileData.bio ?? null,
        socialLinks: profileData.social_links ?? {},
        stats: {
          publishedRecipesCount: publishedRecipes.length,
          likesReceivedCount: Number(profileData.total_likes_received ?? 0),
        },
        topRecipes,
        publishedRecipes,
      },
    };
  }
  async queryCatalogWithFacets(
    query?: CatalogQuery,
  ): Promise<BackendResult<CatalogPageResult>> {
    const normalized = normalizeCatalogQuery(query);
    const mode = resolveCatalogMode(normalized);

    let facets: CatalogFacets | null = null;
    if (typeof this.supabase.rpc === "function") {
      const rpcRes = await this.supabase.rpc("get_public_catalog_facets");
      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const d = rpcRes.data as {
          cuisines?: string[];
          diet_tags?: string[];
          intolerances?: string[];
        };
        facets = extractFacetsFromRows([
          {
            cuisines: d.cuisines ?? [],
            meal_slots: [],
            diet_tags: d.diet_tags ?? [],
            intolerances: d.intolerances ?? [],
          },
        ]);
      }
    }

    if (!facets) {
      const { data: facetData, error: facetError } = await this.supabase
        .from("recipes")
        .select("cuisines, meal_slots, diet_tags, intolerances")
        .eq("is_public", true);

      if (facetError) {
        return logAndFail(
          "queryCatalogWithFacets.facets",
          facetError,
          "Unable to load Catalog facets.",
        );
      }

      facets = extractFacetsFromRows((facetData ?? []) as RecipeFacetRow[]);
    }

    if (mode === "random_picks") {
      const { data: idRows, error: idError } = await this.supabase
        .from("recipes")
        .select("id")
        .eq("is_public", true);

      if (idError) {
        return logAndFail(
          "queryCatalogWithFacets.randomIds",
          idError,
          "Unable to query Catalog recipes.",
        );
      }

      const allIds = ((idRows ?? []) as Array<{ id: string }>).map(
        (row) => row.id,
      );
      const totalCount = allIds.length;
      if (totalCount === 0) {
        return {
          ok: true,
          data: {
            mode: "random_picks",
            items: [],
            totalCount: 0,
            page: 1,
            pageSize: RANDOM_PICKS_COUNT,
            totalPages: 0,
            facets,
          },
        };
      }

      const pickedIds = sampleRandomCatalogItems(allIds, RANDOM_PICKS_COUNT);
      const { data: pickedRows, error: pickedError } = await this.supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("is_public", true)
        .in("id", pickedIds);

      if (pickedError) {
        return logAndFail(
          "queryCatalogWithFacets.picked",
          pickedError,
          "Unable to query Catalog recipes.",
        );
      }

      const rowById = new Map(
        ((pickedRows ?? []) as RecipeRow[]).map((row) => [row.id, row]),
      );
      const orderedItems = pickedIds
        .map((id) => rowById.get(id))
        .filter((row): row is RecipeRow => Boolean(row))
        .map(mapRecipeRow);

      return {
        ok: true,
        data: {
          mode: "random_picks",
          items: orderedItems,
          totalCount,
          page: 1,
          pageSize: RANDOM_PICKS_COUNT,
          totalPages: 1,
          facets,
        },
      };
    }

    const cuisineByLower = new Map(
      facets.cuisines.map((item) => [item.toLowerCase(), item]),
    );
    const resolvedCuisines = normalized.cuisines
      .map((c) => cuisineByLower.get(c.toLowerCase()))
      .filter((c): c is string => Boolean(c));

    if (normalized.cuisines.length > 0 && resolvedCuisines.length === 0) {
      return {
        ok: true,
        data: {
          mode: "search",
          items: [],
          totalCount: 0,
          page: 1,
          pageSize: normalized.pageSize,
          totalPages: 0,
          facets,
        },
      };
    }

    const buildFilteredPageQuery = (pageNumber: number) => {
      let q = this.supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS, { count: "exact" })
        .eq("is_public", true);

      for (const token of tokenizeSearchQuery(normalized.query)) {
        q = q.ilike("search_text", `%${escapePostgresLike(token)}%`);
      }
      if (normalized.diets.length > 0) {
        q = q.contains("diet_tags", normalized.diets);
      }
      if (normalized.intolerances.length > 0) {
        q = q.not(
          "intolerances",
          "ov",
          formatPostgresArrayLiteral(normalized.intolerances),
        );
      }
      if (resolvedCuisines.length > 0) {
        q = q.overlaps("cuisines", resolvedCuisines);
      }
      if (normalized.mealSlots.length > 0) {
        q = q.overlaps("meal_slots", normalized.mealSlots);
      }

      const start = (pageNumber - 1) * normalized.pageSize;
      const end = start + normalized.pageSize - 1;

      return q
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(start, end);
    };

    const initialResult = await buildFilteredPageQuery(normalized.page);
    if (initialResult.error) {
      return logAndFail(
        "queryCatalogWithFacets.search",
        initialResult.error,
        "Unable to query Catalog recipes.",
      );
    }

    const totalCount = initialResult.count ?? 0;
    const totalPages =
      totalCount === 0 ? 0 : Math.ceil(totalCount / normalized.pageSize);
    const effectivePage =
      totalPages === 0 ? 1 : Math.min(totalPages, normalized.page);

    let rows = (initialResult.data ?? []) as RecipeRow[];
    if (totalPages > 0 && effectivePage !== normalized.page) {
      const clampedResult = await buildFilteredPageQuery(effectivePage);
      if (clampedResult.error) {
        return logAndFail(
          "queryCatalogWithFacets.clamped",
          clampedResult.error,
          "Unable to query Catalog recipes.",
        );
      }
      rows = (clampedResult.data ?? []) as RecipeRow[];
    }

    return {
      ok: true,
      data: {
        mode: "search",
        items: rows.map(mapRecipeRow),
        totalCount,
        page: effectivePage,
        pageSize: normalized.pageSize,
        totalPages,
        facets,
      },
    };
  }

  async getRecipeById(recipeId: string): Promise<BackendResult<Recipe>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipes")
      .select(RECIPE_SELECT_COLUMNS)
      .eq("id", idRes.data)
      .maybeSingle<RecipeRow>();

    if (error) {
      return logAndFail("getRecipeById", error, "Unable to load recipe.");
    }
    if (!data) {
      return backendFailure("not_found", "Recipe not found.");
    }
    return { ok: true, data: mapRecipeRow(data) };
  }

  async findSavedCopyBySource(
    userId: string,
    sourceRecipeId: string,
  ): Promise<BackendResult<Recipe | null>> {
    const idRes = parseUuidOrNotFound(sourceRecipeId, "Recipe not found.");
    if (!idRes.ok) return { ok: true, data: null };

    const { data, error } = await this.supabase
      .from("recipes")
      .select(RECIPE_SELECT_COLUMNS)
      .eq("owner_id", userId)
      .eq("source", "saved_copy")
      .eq("source_recipe_id", idRes.data)
      .maybeSingle<RecipeRow>();

    if (error) {
      return logAndFail(
        "findSavedCopyBySource",
        error,
        "Unable to check saved recipe.",
      );
    }
    return { ok: true, data: data ? mapRecipeRow(data) : null };
  }

  async queryCookbookRecipes(
    userId: string,
    query?: CookbookQuery,
  ): Promise<BackendResult<CookbookResult>> {
    const { data, error } = await this.supabase
      .from("recipes")
      .select(RECIPE_SELECT_COLUMNS)
      .eq("owner_id", userId)
      .neq("source", "curated")
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true });

    if (error) {
      return logAndFail(
        "queryCookbookRecipes",
        error,
        "Unable to load Cookbook recipes.",
      );
    }

    const recipes = ((data ?? []) as RecipeRow[]).map(mapRecipeRow);
    return { ok: true, data: filterAndCountCookbook(recipes, query) };
  }

  async createRecipe(
    userId: string,
    input: CreateRecipeRecordInput,
  ): Promise<BackendResult<Recipe>> {
    const { data, error } = await this.supabase
      .from("recipes")
      .insert({
        owner_id: userId,
        source: input.source,
        is_public: input.isPublic,
        source_recipe_id: input.data.sourceRecipeId ?? null,
        author_name: input.authorName,
        is_favorite: false,
        ...mapAuthorInputToRowColumns(input.data),
      })
      .select(RECIPE_SELECT_COLUMNS)
      .single<RecipeRow>();

    if (error || !data) {
      if (
        error?.code === "23505" &&
        input.source === "saved_copy" &&
        input.data.sourceRecipeId
      ) {
        const existing = await this.findSavedCopyBySource(
          userId,
          input.data.sourceRecipeId,
        );
        if (existing.ok && existing.data) {
          return { ok: true, data: existing.data };
        }
      }
      return logAndFail("createRecipe", error, "Unable to save recipe.");
    }
    return { ok: true, data: mapRecipeRow(data) };
  }

  async updateRecipe(
    userId: string,
    recipeId: string,
    input: UpdateRecipeRecordInput,
  ): Promise<BackendResult<Recipe>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipes")
      .update(mapAuthorInputToRowColumns(input))
      .eq("id", idRes.data)
      .eq("owner_id", userId)
      .select(RECIPE_SELECT_COLUMNS)
      .maybeSingle<RecipeRow>();

    if (error) {
      return logAndFail("updateRecipe", error, "Unable to update recipe.");
    }
    if (!data) {
      return backendFailure("not_found", "Recipe not found.");
    }
    return { ok: true, data: mapRecipeRow(data) };
  }

  async setRecipeFavorite(
    userId: string,
    recipeId: string,
    isFavorite: boolean,
  ): Promise<BackendResult<Recipe>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipes")
      .update({ is_favorite: isFavorite })
      .eq("id", idRes.data)
      .eq("owner_id", userId)
      .select(RECIPE_SELECT_COLUMNS)
      .maybeSingle<RecipeRow>();

    if (error) {
      return logAndFail(
        "setRecipeFavorite",
        error,
        "Unable to update favorite status.",
      );
    }
    if (!data) {
      return backendFailure("not_found", "Recipe not found.");
    }
    return { ok: true, data: mapRecipeRow(data) };
  }

  async setRecipePublished(
    userId: string,
    recipeId: string,
    isPublic: boolean,
  ): Promise<BackendResult<Recipe>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipes")
      .update({ is_public: isPublic })
      .eq("id", idRes.data)
      .eq("owner_id", userId)
      .select(RECIPE_SELECT_COLUMNS)
      .maybeSingle<RecipeRow>();

    if (error) {
      return logAndFail(
        "setRecipePublished",
        error,
        "Unable to update publish status.",
      );
    }
    if (!data) {
      return backendFailure("not_found", "Recipe not found.");
    }
    return { ok: true, data: mapRecipeRow(data) };
  }

  async deleteRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<void>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { error } = await this.supabase
      .from("recipes")
      .delete()
      .eq("id", idRes.data)
      .eq("owner_id", userId);

    if (error) {
      return logAndFail("deleteRecipe", error, "Unable to delete recipe.");
    }
    return { ok: true, data: undefined };
  }

  async storeRecipeImage(
    userId: string,
    input: StoreRecipeImageInput,
  ): Promise<BackendResult<{ imageUrl: string }>> {
    const objectPath = `${userId}/${crypto.randomUUID()}.${input.extension}`;
    const bucket = this.supabase.storage.from("recipe-images");
    const { error } = await bucket.upload(objectPath, input.bytes, {
      contentType: input.contentType,
      upsert: true,
    });

    if (error) {
      return logAndFail(
        "storeRecipeImage",
        error,
        "Unable to upload recipe cover image.",
      );
    }

    const { data: urlData } = bucket.getPublicUrl(objectPath);
    return {
      ok: true,
      data: { imageUrl: urlData.publicUrl },
    };
  }
  async listPlannedMeals(
    userId: string,
    query: MealPlanQuery,
  ): Promise<BackendResult<PlannedMeal[]>> {
    const { data, error } = await this.supabase
      .from("planned_meals")
      .select(PLANNED_MEAL_SELECT)
      .eq("user_id", userId)
      .gte("plan_date", query.startDate)
      .lte("plan_date", query.endDate)
      .order("plan_date", { ascending: true })
      .order("meal_slot", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      return logAndFail(
        "listPlannedMeals",
        error,
        "Unable to load meal plan.",
      );
    }

    return {
      ok: true,
      data: ((data ?? []) as PlannedMealRow[]).map(mapPlannedMealRow),
    };
  }

  async createPlannedMeals(
    userId: string,
    records: CreatePlannedMealRecord[],
  ): Promise<BackendResult<PlannedMeal[]>> {
    const rows = records.map((rec) => ({
      user_id: userId,
      plan_date: rec.planDate,
      meal_slot: rec.mealSlot,
      recipe_id: rec.recipeId,
      recipe_snapshot: rec.recipeSnapshot,
      servings_multiplier: rec.servingsMultiplier,
    }));

    const { data, error } = await this.supabase
      .from("planned_meals")
      .insert(rows)
      .select(PLANNED_MEAL_SELECT);

    if (error) {
      return logAndFail(
        "createPlannedMeals",
        error,
        "Unable to schedule meals.",
      );
    }

    return {
      ok: true,
      data: ((data ?? []) as PlannedMealRow[]).map(mapPlannedMealRow),
    };
  }

  async updatePlannedMeal(
    userId: string,
    mealId: string,
    patch: UpdatePlannedMealInput,
  ): Promise<BackendResult<PlannedMeal>> {
    const idRes = parseUuidOrNotFound(mealId, "Planned meal not found.");
    if (!idRes.ok) return idRes;

    const dbPatch: Record<string, unknown> = {};
    if (patch.planDate !== undefined) dbPatch.plan_date = patch.planDate;
    if (patch.mealSlot !== undefined) dbPatch.meal_slot = patch.mealSlot;
    if (patch.servingsMultiplier !== undefined) {
      dbPatch.servings_multiplier = patch.servingsMultiplier;
    }

    const { data, error } = await this.supabase
      .from("planned_meals")
      .update(dbPatch)
      .eq("id", idRes.data)
      .eq("user_id", userId)
      .select(PLANNED_MEAL_SELECT)
      .maybeSingle<PlannedMealRow>();

    if (error) {
      return logAndFail(
        "updatePlannedMeal",
        error,
        "Unable to update planned meal.",
      );
    }
    if (!data) {
      return backendFailure("not_found", "Planned meal not found.");
    }
    return { ok: true, data: mapPlannedMealRow(data) };
  }

  async deletePlannedMeal(
    userId: string,
    mealId: string,
  ): Promise<BackendResult<void>> {
    const idRes = parseUuidOrNotFound(mealId, "Planned meal not found.");
    if (!idRes.ok) return idRes;

    const { error } = await this.supabase
      .from("planned_meals")
      .delete()
      .eq("id", idRes.data)
      .eq("user_id", userId);

    if (error) {
      return logAndFail(
        "deletePlannedMeal",
        error,
        "Unable to remove planned meal.",
      );
    }
    return { ok: true, data: undefined };
  }

  async getNutritionGoal(
    userId: string,
  ): Promise<BackendResult<NutritionGoal | null>> {
    const { data, error } = await this.supabase
      .from("nutrition_goals")
      .select(NUTRITION_GOAL_SELECT)
      .eq("user_id", userId)
      .maybeSingle<NutritionGoalRow>();

    if (error) {
      return logAndFail(
        "getNutritionGoal",
        error,
        "Unable to load nutrition goal.",
      );
    }
    return { ok: true, data: data ? mapNutritionGoalRow(data) : null };
  }

  async upsertNutritionGoal(
    userId: string,
    input: NutritionGoalInput,
  ): Promise<BackendResult<NutritionGoal>> {
    const { data, error } = await this.supabase
      .from("nutrition_goals")
      .upsert(
        {
          user_id: userId,
          calories: input.calories,
          protein_g: input.proteinG,
          carbs_g: input.carbsG,
          fat_g: input.fatG,
          sugar_g: input.sugarG,
        },
        { onConflict: "user_id" },
      )
      .select(NUTRITION_GOAL_SELECT)
      .single<NutritionGoalRow>();

    if (error || !data) {
      return logAndFail(
        "upsertNutritionGoal",
        error,
        "Unable to save nutrition goal.",
      );
    }
    return { ok: true, data: mapNutritionGoalRow(data) };
  }

  async listGroceryItems(
    userId: string,
  ): Promise<BackendResult<GroceryItem[]>> {
    const { data, error } = await this.supabase
      .from("grocery_items")
      .select(GROCERY_ITEM_SELECT)
      .eq("user_id", userId)
      .order("checked", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      return logAndFail(
        "listGroceryItems",
        error,
        "Unable to load Grocery List.",
      );
    }

    return {
      ok: true,
      data: ((data ?? []) as GroceryItemRow[]).map(mapGroceryItemRow),
    };
  }

  async mergeGroceryDrafts(
    userId: string,
    drafts: readonly AggregatedIngredientDraft[],
    mealCount?: number,
  ): Promise<BackendResult<GroceryListBatchResult>> {
    if (typeof this.supabase.rpc === "function") {
      const { data: rpcData, error: rpcError } = await this.supabase.rpc(
        "merge_grocery_item_drafts",
        { p_drafts: drafts },
      );

      if (rpcError) {
        return logAndFail(
          "mergeGroceryDrafts.rpc",
          rpcError,
          "Unable to update Grocery List.",
        );
      }

      const refreshed = await this.listGroceryItems(userId);
      if (!refreshed.ok) return refreshed;

      const counts = (rpcData ?? {}) as {
        addedCount?: unknown;
        updatedCount?: unknown;
      };
      return {
        ok: true,
        data: {
          items: refreshed.data,
          addedCount:
            typeof counts.addedCount === "number" ? counts.addedCount : 0,
          updatedCount:
            typeof counts.updatedCount === "number" ? counts.updatedCount : 0,
          ...(mealCount !== undefined ? { mealCount } : {}),
        },
      };
    }

    const currentRes = await this.listGroceryItems(userId);
    if (!currentRes.ok) return currentRes;

    const plan = mergeGroceryItemDrafts(currentRes.data, drafts);
    for (const upd of plan.updates) {
      const { error } = await this.supabase
        .from("grocery_items")
        .update({
          amount: upd.amount,
          source_recipe_id: upd.sourceRecipeId,
          source_date_range: upd.sourceDateRange,
        })
        .eq("id", upd.id)
        .eq("user_id", userId)
        .eq("checked", false);

      if (error) {
        return logAndFail(
          "mergeGroceryDrafts.update",
          error,
          "Unable to update Grocery List item.",
        );
      }
    }

    if (plan.inserts.length > 0) {
      const rows = plan.inserts.map((ins) => ({
        user_id: userId,
        name: ins.name,
        amount: ins.amount,
        unit: ins.unit,
        checked: false,
        source_recipe_id: ins.sourceRecipeId,
        source_date_range: ins.sourceDateRange,
      }));
      const { error } = await this.supabase.from("grocery_items").insert(rows);
      if (error) {
        return logAndFail(
          "mergeGroceryDrafts.insert",
          error,
          "Unable to add Grocery List items.",
        );
      }
    }

    const refreshed = await this.listGroceryItems(userId);
    if (!refreshed.ok) return refreshed;

    return {
      ok: true,
      data: {
        items: refreshed.data,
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
    const idRes = parseUuidOrNotFound(itemId, "Grocery item not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("grocery_items")
      .update({ checked })
      .eq("id", idRes.data)
      .eq("user_id", userId)
      .select(GROCERY_ITEM_SELECT)
      .maybeSingle<GroceryItemRow>();

    if (error) {
      return logAndFail(
        "setGroceryItemChecked",
        error,
        "Unable to update Grocery List item.",
      );
    }
    if (!data) {
      return backendFailure("not_found", "Grocery item not found.");
    }
    return { ok: true, data: mapGroceryItemRow(data) };
  }

  async deleteGroceryItem(
    userId: string,
    itemId: string,
  ): Promise<BackendResult<void>> {
    const idRes = parseUuidOrNotFound(itemId, "Grocery item not found.");
    if (!idRes.ok) return idRes;

    const { error } = await this.supabase
      .from("grocery_items")
      .delete()
      .eq("id", idRes.data)
      .eq("user_id", userId);

    if (error) {
      return logAndFail(
        "deleteGroceryItem",
        error,
        "Unable to delete Grocery List item.",
      );
    }
    return { ok: true, data: undefined };
  }

  async clearCheckedGroceryItems(
    userId: string,
  ): Promise<BackendResult<{ deletedCount: number }>> {
    const { data, error } = await this.supabase
      .from("grocery_items")
      .delete()
      .eq("user_id", userId)
      .eq("checked", true)
      .select("id");

    if (error) {
      return logAndFail(
        "clearCheckedGroceryItems",
        error,
        "Unable to clear checked items.",
      );
    }
    return { ok: true, data: { deletedCount: (data ?? []).length } };
  }
  async getRecipeNote(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeNote | null>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipe_notes")
      .select("user_id, recipe_id, note, created_at, updated_at")
      .eq("user_id", userId)
      .eq("recipe_id", idRes.data)
      .maybeSingle<RecipeNoteRow>();

    if (error) {
      return logAndFail("getRecipeNote", error, "Unable to load recipe note.");
    }
    return { ok: true, data: data ? mapRecipeNoteRow(data) : null };
  }

  async upsertRecipeNote(
    userId: string,
    recipeId: string,
    note: string,
  ): Promise<BackendResult<RecipeNote>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipe_notes")
      .upsert(
        {
          user_id: userId,
          recipe_id: idRes.data,
          note,
        },
        { onConflict: "user_id,recipe_id" },
      )
      .select("user_id, recipe_id, note, created_at, updated_at")
      .single<RecipeNoteRow>();

    if (error || !data) {
      return logAndFail(
        "upsertRecipeNote",
        error,
        "Unable to save recipe note.",
      );
    }
    return { ok: true, data: mapRecipeNoteRow(data) };
  }

  async deleteRecipeNote(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<void>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { error } = await this.supabase
      .from("recipe_notes")
      .delete()
      .eq("user_id", userId)
      .eq("recipe_id", idRes.data);

    if (error) {
      return logAndFail(
        "deleteRecipeNote",
        error,
        "Unable to delete recipe note.",
      );
    }
    return { ok: true, data: undefined };
  }

  async listCookLogs(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<CookLog[]>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("cook_logs")
      .select("id, user_id, recipe_id, cooked_at, note, created_at, updated_at")
      .eq("user_id", userId)
      .eq("recipe_id", idRes.data)
      .order("cooked_at", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      return logAndFail("listCookLogs", error, "Unable to load cook logs.");
    }
    return { ok: true, data: ((data ?? []) as CookLogRow[]).map(mapCookLogRow) };
  }

  async createCookLog(
    userId: string,
    recipeId: string,
    input: { cookedAt: string; note: string },
  ): Promise<BackendResult<CookLog>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("cook_logs")
      .insert({
        user_id: userId,
        recipe_id: idRes.data,
        cooked_at: input.cookedAt,
        note: input.note,
      })
      .select("id, user_id, recipe_id, cooked_at, note, created_at, updated_at")
      .single<CookLogRow>();

    if (error || !data) {
      return logAndFail("createCookLog", error, "Unable to create cook log.");
    }
    return { ok: true, data: mapCookLogRow(data) };
  }

  async updateCookLog(
    userId: string,
    recipeId: string,
    logId: string,
    patch: UpdateCookLogInput,
  ): Promise<BackendResult<CookLog>> {
    const recipeIdRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!recipeIdRes.ok) return recipeIdRes;
    const logIdRes = parseUuidOrNotFound(logId, "Cook log entry not found.");
    if (!logIdRes.ok) return logIdRes;

    const dbPatch: Record<string, unknown> = {};
    if (patch.cookedAt !== undefined) dbPatch.cooked_at = patch.cookedAt;
    if (patch.note !== undefined) dbPatch.note = patch.note;

    const { data, error } = await this.supabase
      .from("cook_logs")
      .update(dbPatch)
      .eq("id", logIdRes.data)
      .eq("recipe_id", recipeIdRes.data)
      .eq("user_id", userId)
      .select("id, user_id, recipe_id, cooked_at, note, created_at, updated_at")
      .maybeSingle<CookLogRow>();

    if (error) {
      return logAndFail("updateCookLog", error, "Unable to update cook log.");
    }
    if (!data) {
      return backendFailure("not_found", "Cook log entry not found.");
    }
    return { ok: true, data: mapCookLogRow(data) };
  }

  async deleteCookLog(
    userId: string,
    recipeId: string,
    logId: string,
  ): Promise<BackendResult<void>> {
    const recipeIdRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!recipeIdRes.ok) return recipeIdRes;
    const logIdRes = parseUuidOrNotFound(logId, "Cook log entry not found.");
    if (!logIdRes.ok) return logIdRes;

    const { error } = await this.supabase
      .from("cook_logs")
      .delete()
      .eq("id", logIdRes.data)
      .eq("recipe_id", recipeIdRes.data)
      .eq("user_id", userId);

    if (error) {
      return logAndFail("deleteCookLog", error, "Unable to delete cook log.");
    }
    return { ok: true, data: undefined };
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

    const { data: rows, error } = await this.supabase
      .from("recipes")
      .select(RECIPE_SELECT_COLUMNS)
      .eq("is_public", true)
      .not("owner_id", "is", null)
      .neq("source", "curated")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (error) {
      return logAndFail("queryFeedRecipes", error, "Unable to load Feed.");
    }

    const feedRows = (rows ?? []) as RecipeRow[];
    const recipeIds = feedRows.map((row) => row.id);
    const ownerIds = Array.from(
      new Set(
        feedRows
          .map((row) => row.owner_id)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const [likesRes, commentsRes, profileById] = await Promise.all([
      recipeIds.length > 0
        ? this.supabase
            .from("recipe_likes")
            .select("recipe_id, user_id")
            .in("recipe_id", recipeIds)
        : Promise.resolve({ data: [], error: null }),
      recipeIds.length > 0
        ? this.supabase
            .from("recipe_comments")
            .select("recipe_id")
            .in("recipe_id", recipeIds)
        : Promise.resolve({ data: [], error: null }),
      fetchPublicProfileSummaries(this.supabase, ownerIds),
    ]);

    const likeStats = new Map<string, { count: number; likedByMe: boolean }>();
    for (const like of (likesRes.data ?? []) as Array<{
      recipe_id: string;
      user_id: string;
    }>) {
      const entry = likeStats.get(like.recipe_id) ?? {
        count: 0,
        likedByMe: false,
      };
      entry.count += 1;
      if (viewerUserId && like.user_id === viewerUserId) {
        entry.likedByMe = true;
      }
      likeStats.set(like.recipe_id, entry);
    }

    const commentCounts = new Map<string, number>();
    for (const comment of (commentsRes.data ?? []) as Array<{
      recipe_id: string;
    }>) {
      commentCounts.set(
        comment.recipe_id,
        (commentCounts.get(comment.recipe_id) ?? 0) + 1,
      );
    }

    const items: FeedRecipeItem[] = feedRows.map((row) => {
      const mapped = mapRecipeRow(row);
      const ownerProfile = row.owner_id
        ? profileById.get(row.owner_id)
        : undefined;
      const likes = likeStats.get(row.id) ?? { count: 0, likedByMe: false };
      return {
        recipe: mapped,
        creator: {
          username: ownerProfile?.username ?? null,
          displayName:
            ownerProfile?.display_name?.trim() ||
            mapped.authorName ||
            "Community Chef",
          avatarUrl: ownerProfile?.avatar_url ?? null,
        },
        likeCount: likes.count,
        likedByMe: likes.likedByMe,
        commentCount: commentCounts.get(row.id) ?? 0,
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
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data: rows, error } = await this.supabase
      .from("recipe_likes")
      .select("user_id, created_at")
      .eq("recipe_id", idRes.data)
      .order("created_at", { ascending: false });

    if (error) {
      return logAndFail("getRecipeLikes", error, "Unable to load likes.");
    }

    const likeRows = (rows ?? []) as Array<{
      user_id: string;
      created_at: string;
    }>;
    const profileById = await fetchPublicProfileSummaries(
      this.supabase,
      likeRows.map((row) => row.user_id),
    );

    const likedBy: RecipeLiker[] = likeRows.map((row) => {
      const profile = profileById.get(row.user_id);
      return {
        userId: row.user_id,
        username: profile?.username ?? null,
        displayName: profile?.display_name?.trim() || "Community Chef",
        avatarUrl: profile?.avatar_url ?? null,
        createdAt: row.created_at,
      };
    });

    return {
      ok: true,
      data: {
        recipeId: idRes.data,
        likeCount: likeRows.length,
        likedByMe: Boolean(
          viewerUserId && likeRows.some((r) => r.user_id === viewerUserId),
        ),
        likedBy,
      },
    };
  }

  async likeRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeLikesSummary>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { error } = await this.supabase
      .from("recipe_likes")
      .upsert(
        { recipe_id: idRes.data, user_id: userId },
        { onConflict: "recipe_id,user_id" },
      );

    if (error) {
      return logAndFail("likeRecipe", error, "Unable to like recipe.");
    }

    return this.getRecipeLikes(idRes.data, userId);
  }

  async unlikeRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeLikesSummary>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { error } = await this.supabase
      .from("recipe_likes")
      .delete()
      .eq("recipe_id", idRes.data)
      .eq("user_id", userId);

    if (error) {
      return logAndFail("unlikeRecipe", error, "Unable to unlike recipe.");
    }

    return this.getRecipeLikes(idRes.data, userId);
  }

  async listRecipeComments(
    recipeId: string,
  ): Promise<BackendResult<RecipeComment[]>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipe_comments")
      .select("id, recipe_id, user_id, body, created_at, updated_at")
      .eq("recipe_id", idRes.data)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      return logAndFail(
        "listRecipeComments",
        error,
        "Unable to load comments.",
      );
    }

    const commentRows = (data ?? []) as RecipeCommentRow[];
    const profileById = await fetchPublicProfileSummaries(
      this.supabase,
      commentRows.map((row) => row.user_id),
    );

    return {
      ok: true,
      data: commentRows.map((row) => {
        const profile = profileById.get(row.user_id);
        return {
          id: row.id,
          recipeId: row.recipe_id,
          userId: row.user_id,
          username: profile?.username ?? "chef",
          displayName: profile?.display_name?.trim() || "Community Chef",
          avatarUrl: profile?.avatar_url ?? null,
          body: row.body,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      }),
    };
  }

  async createRecipeComment(
    userId: string,
    recipeId: string,
    body: string,
  ): Promise<BackendResult<RecipeComment>> {
    const idRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!idRes.ok) return idRes;

    const { data, error } = await this.supabase
      .from("recipe_comments")
      .insert({
        recipe_id: idRes.data,
        user_id: userId,
        body,
      })
      .select("id, recipe_id, user_id, body, created_at, updated_at")
      .single<RecipeCommentRow>();

    if (error || !data) {
      return logAndFail(
        "createRecipeComment",
        error,
        "Unable to post comment.",
      );
    }

    const profileById = await fetchPublicProfileSummaries(this.supabase, [
      userId,
    ]);
    const profile = profileById.get(userId);
    return {
      ok: true,
      data: {
        id: data.id,
        recipeId: data.recipe_id,
        userId: data.user_id,
        username: profile?.username ?? "chef",
        displayName: profile?.display_name?.trim() || "Community Chef",
        avatarUrl: profile?.avatar_url ?? null,
        body: data.body,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    };
  }

  async updateRecipeComment(
    userId: string,
    recipeId: string,
    commentId: string,
    body: string,
  ): Promise<BackendResult<RecipeComment>> {
    const recipeIdRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!recipeIdRes.ok) return recipeIdRes;
    const commentIdRes = parseUuidOrNotFound(commentId, "Comment not found.");
    if (!commentIdRes.ok) return commentIdRes;

    const { data, error } = await this.supabase
      .from("recipe_comments")
      .update({ body })
      .eq("id", commentIdRes.data)
      .eq("recipe_id", recipeIdRes.data)
      .eq("user_id", userId)
      .select("id, recipe_id, user_id, body, created_at, updated_at")
      .maybeSingle<RecipeCommentRow>();

    if (error) {
      return logAndFail(
        "updateRecipeComment",
        error,
        "Unable to update comment.",
      );
    }
    if (!data) {
      return backendFailure("not_found", "Comment not found.");
    }

    const profileById = await fetchPublicProfileSummaries(this.supabase, [
      userId,
    ]);
    const profile = profileById.get(userId);
    return {
      ok: true,
      data: {
        id: data.id,
        recipeId: data.recipe_id,
        userId: data.user_id,
        username: profile?.username ?? "chef",
        displayName: profile?.display_name?.trim() || "Community Chef",
        avatarUrl: profile?.avatar_url ?? null,
        body: data.body,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    };
  }

  async deleteRecipeComment(
    _userId: string,
    recipeId: string,
    commentId: string,
  ): Promise<BackendResult<void>> {
    const recipeIdRes = parseUuidOrNotFound(recipeId, "Recipe not found.");
    if (!recipeIdRes.ok) return recipeIdRes;
    const commentIdRes = parseUuidOrNotFound(commentId, "Comment not found.");
    if (!commentIdRes.ok) return commentIdRes;

    const { error } = await this.supabase
      .from("recipe_comments")
      .delete()
      .eq("id", commentIdRes.data)
      .eq("recipe_id", recipeIdRes.data);

    if (error) {
      return logAndFail(
        "deleteRecipeComment",
        error,
        "Unable to delete comment.",
      );
    }
    return { ok: true, data: undefined };
  }
}

export function createSupabasePersistenceAdapter(
  supabase: SupabaseClient,
  options?: SupabasePersistenceAdapterOptions,
): SupabasePersistenceAdapter {
  return new SupabasePersistenceAdapter(supabase, options);
}
