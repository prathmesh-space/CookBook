import type { AuthError, SupabaseClient, User } from "@supabase/supabase-js";
import {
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
  CatalogFacets,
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
  MealSlot,
  NutritionGoal,
  NutritionGoalInput,
  NutritionPerServing,
  PlannedMeal,
  ProfileUpdateInput,
  PublicProfile,
  Recipe,
  RecipeAuthorInput,
  RecipeComment,
  RecipeIngredient,
  RecipeInstruction,
  RecipeLiker,
  RecipeLikesSummary,
  RecipeNote,
  RecipeSource,
  ScheduleMealInput,
  SignInInput,
  SignUpInput,
  SignUpResult,
  SocialLinks,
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
import {
  DEFAULT_FEED_PAGE_SIZE,
  MAX_FEED_PAGE_SIZE,
  recipeCommentBodySchema,
} from "@/lib/recipes/social";
import {
  buildVariationDraftRecipe,
  parseRecipeAuthorInput,
  validateRecipeImageUpload,
  type ValidatedRecipeAuthorInput,
} from "@/lib/recipes/authoring";
import {
  CANONICAL_DIET_TAGS,
  CANONICAL_INTOLERANCES,
  isMealSlot,
  MEAL_SLOTS,
  normalizeCatalogQuery,
  normalizeCatalogTag,
  RANDOM_PICKS_COUNT,
  redactPublicCatalogRecipe,
  resolveCatalogMode,
  sampleRandomCatalogItems,
  tokenizeSearchQuery,
} from "@/lib/recipes/catalog";
import {
  getPublishForbiddenError,
  queryCookbookRecipes as filterAndCountCookbook,
} from "@/lib/recipes/cookbook";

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

interface RecipeFacetRow {
  cuisines: string[] | null;
  meal_slots: string[] | null;
  diet_tags: string[] | null;
  intolerances: string[] | null;
}

const RECIPE_SELECT_COLUMNS =
  "id, owner_id, source, is_public, source_recipe_id, author_name, title, summary, cuisines, meal_slots, diet_tags, intolerances, servings, prep_minutes, cook_minutes, image_url, source_url, ingredients, instructions, nutrition_per_serving, is_favorite, created_at, updated_at";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapePostgresLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function formatPostgresArrayLiteral(values: readonly string[]): string {
  const escaped = values.map((v) => `"${v.replace(/["\\]/g, "")}"`);
  return `{${escaped.join(",")}}`;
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

const PLANNED_MEAL_SELECT =
  "id, user_id, plan_date, meal_slot, recipe_id, recipe_snapshot, servings_multiplier, created_at, updated_at";

const NUTRITION_GOAL_SELECT =
  "user_id, calories, protein_g, carbs_g, fat_g, sugar_g, updated_at";

const GROCERY_ITEM_SELECT =
  "id, user_id, name, amount, unit, checked, source_recipe_id, source_date_range, created_at, updated_at";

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

function parseUuidOrNotFound(
  id: string,
  notFoundMessage: string,
): BackendResult<string> {
  const trimmed = id.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    return { ok: false, error: { code: "not_found", message: notFoundMessage } };
  }
  return { ok: true, data: trimmed };
}

function mapPlannedMealRow(row: PlannedMealRow): PlannedMeal {
  return {
    id: row.id,
    userId: row.user_id,
    planDate: row.plan_date,
    mealSlot: row.meal_slot as MealSlot,
    recipeId: row.recipe_id ?? row.recipe_snapshot.id,
    servingsMultiplier: Number(row.servings_multiplier),
    recipe: structuredClone(row.recipe_snapshot),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function extractFacetsFromRows(rows: readonly RecipeFacetRow[]): CatalogFacets {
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

function readMetadataString(
  metadata: Record<string, unknown> | undefined,
  keys: string[],
): string | null {
  if (!metadata) return null;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function resolveDisplayNameFromUser(user: User, preferred?: string): string {
  if (preferred && preferred.trim().length > 0) {
    return preferred.trim();
  }
  const fromMeta = readMetadataString(
    user.user_metadata as Record<string, unknown> | undefined,
    ["display_name", "full_name", "name"],
  );
  if (fromMeta) return fromMeta;

  const emailLocal = user.email?.split("@")[0]?.trim();
  return emailLocal || "Chef";
}

function mapProfileRow(
  row: ProfileRow,
  email: string,
  topRecipeIds?: string[],
): UserProfile {
  const profile: UserProfile = {
    id: row.id,
    email,
    displayName: row.display_name?.trim() || "Chef",
    avatarUrl: row.avatar_url ?? null,
    dietaryPreferences: Array.isArray(row.dietary_preferences)
      ? [...row.dietary_preferences]
      : [],
  };
  if (row.username !== undefined) {
    profile.username = row.username ?? null;
  }
  if (row.bio !== undefined) {
    profile.bio = row.bio ?? null;
  }
  if (row.social_links !== undefined) {
    profile.socialLinks = row.social_links ?? {};
  }
  if (topRecipeIds !== undefined) {
    profile.topRecipeIds = topRecipeIds;
  }
  return profile;
}

function isUsernameTakenError(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "23505" ||
    /profiles_username_lower_unique_idx|duplicate key.*username/i.test(
      error.message ?? "",
    )
  );
}

function mapTopRecipeRpcError(
  error: { code?: string; message?: string },
  fallbackMessage: string,
): BackendResult<never> {
  const message = error.message || fallbackMessage;
  if (
    error.code === "22023" ||
    error.code === "22P02" ||
    /public recipes|at most 3|recipe id is required/i.test(message)
  ) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message:
          error.code === "22P02"
            ? "Top 3 favorites can only include valid public recipes."
            : message,
        fieldErrors: {
          topRecipeIds: [
            error.code === "22P02"
              ? "Top 3 favorites can only include valid public recipes."
              : message,
          ],
        },
      },
    };
  }

  return {
    ok: false,
    error: {
      code: "backend_error",
      message,
    },
  };
}

function isEmailTakenError(error: AuthError): boolean {
  const code = (error as { code?: string }).code;
  if (code === "user_already_exists" || code === "email_exists") {
    return true;
  }
  return /already registered|already exists/i.test(error.message);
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
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: selectError.message || "Unable to load user profile.",
      },
    };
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
          return {
            ok: false,
            error: {
              code: "username_taken",
              message: "That username is already taken.",
              fieldErrors: { username: ["That username is already taken."] },
            },
          };
        }
        return {
          ok: false,
          error: {
            code: "backend_error",
            message:
              updateError?.message || "Unable to synchronize profile.",
          },
        };
      }

      return { ok: true, data: mapProfileRow(updated, email) };
    }
    return { ok: true, data: mapProfileRow(existing, email) };
  }

  const avatarUrl = readMetadataString(
    user.user_metadata as Record<string, unknown> | undefined,
    ["avatar_url", "picture"],
  );
  const displayName = resolveDisplayNameFromUser(user, preferredDisplayName);

  const upsertPayload: {
    id: string;
    display_name: string;
    avatar_url: string | null;
    username?: string;
  } = {
    id: user.id,
    display_name: displayName,
    avatar_url: avatarUrl,
  };
  if (preferredUsername) {
    upsertPayload.username = preferredUsername.trim().toLowerCase();
  }

  const { data: inserted, error: upsertError } = await supabase
    .from("profiles")
    .upsert(upsertPayload, { onConflict: "id" })
    .select(PROFILE_SELECT_COLUMNS)
    .single<ProfileRow>();

  if (upsertError || !inserted) {
    if (upsertError && isUsernameTakenError(upsertError)) {
      return {
        ok: false,
        error: {
          code: "username_taken",
          message: "That username is already taken.",
          fieldErrors: { username: ["That username is already taken."] },
        },
      };
    }
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: upsertError?.message || "Unable to initialize user profile.",
      },
    };
  }

  return { ok: true, data: mapProfileRow(inserted, email) };
}

export function createSupabaseAppBackend(supabase: SupabaseClient): AppBackend {
  async function getAuthenticatedUser(): Promise<User | null> {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return null;
    }
    return data.user;
  }

  async function requireAuthenticatedUser(
    actionDescription: string,
  ): Promise<BackendResult<User>> {
    const user = await getAuthenticatedUser();
    if (!user) {
      return {
        ok: false,
        error: {
          code: "unauthorized",
          message: `Sign in to ${actionDescription}.`,
        },
      };
    }
    return { ok: true, data: user };
  }

  async function requireOwnedProfile(
    targetProfileId: string | undefined,
    actionDescription: string,
  ): Promise<BackendResult<{ user: User; profile: UserProfile }>> {
    const auth = await requireAuthenticatedUser(actionDescription);
    if (!auth.ok) return auth;

    if (targetProfileId && targetProfileId !== auth.data.id) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: `You can only ${actionDescription.replace("your ", "your own ")}.`,
        },
      };
    }

    const profileResult = await ensureProfileForUser(supabase, auth.data);
    if (!profileResult.ok) return profileResult;

    return { ok: true, data: { user: auth.data, profile: profileResult.data } };
  }

  async function requireOwnedRecipeRow(
    recipeId: string,
    actionDescription: string,
  ): Promise<
    BackendResult<{
      user: User;
      recipeId: string;
      source: RecipeSource;
    }>
  > {
    const auth = await requireAuthenticatedUser(actionDescription);
    if (!auth.ok) return auth;

    const trimmedId = recipeId.trim();
    if (!UUID_PATTERN.test(trimmedId)) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    const { data: existing, error } = await supabase
      .from("recipes")
      .select("id, owner_id, source")
      .eq("id", trimmedId)
      .maybeSingle<{
        id: string;
        owner_id: string | null;
        source: RecipeSource;
      }>();

    if (error) {
      return {
        ok: false,
        error: {
          code: "backend_error",
          message: error.message || "Unable to verify recipe ownership.",
        },
      };
    }

    if (!existing) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    if (existing.owner_id !== auth.data.id) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: "You can only modify recipes in your own Cookbook.",
        },
      };
    }

    return {
      ok: true,
      data: {
        user: auth.data,
        recipeId: trimmedId,
        source: existing.source,
      },
    };
  }

  async function attachAdaptedFrom(recipe: Recipe): Promise<Recipe> {
    if (recipe.source !== "custom" || !recipe.sourceRecipeId) {
      return recipe;
    }

    const { data, error } = await supabase
      .from("recipes")
      .select("id, title")
      .eq("id", recipe.sourceRecipeId)
      .eq("is_public", true)
      .maybeSingle<{ id: string; title: string }>();

    if (error || !data) {
      return { ...recipe, adaptedFrom: null };
    }

    return {
      ...recipe,
      adaptedFrom: { id: data.id, title: data.title },
    };
  }

  async function createOwnedRecipe(
    input: RecipeAuthorInput,
    source: "custom" | "ai" | "imported",
  ): Promise<BackendResult<Recipe>> {
    const auth = await requireAuthenticatedUser(
      source === "ai"
        ? "save AI recipes"
        : source === "imported"
          ? "import recipes"
          : "create custom recipes",
    );
    if (!auth.ok) return auth;

    const parsed = parseRecipeAuthorInput(input);
    if (!parsed.ok) return parsed;

    let resolvedSourceRecipeId: string | null = null;
    if (source === "custom" && parsed.data.sourceRecipeId) {
      if (!UUID_PATTERN.test(parsed.data.sourceRecipeId)) {
        return {
          ok: false,
          error: { code: "not_found", message: "Source recipe not found." },
        };
      }

      const { data: sourceRow, error: sourceError } = await supabase
        .from("recipes")
        .select("id, is_public, owner_id")
        .eq("id", parsed.data.sourceRecipeId)
        .maybeSingle<{ id: string; is_public: boolean; owner_id: string | null }>();

      if (sourceError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: sourceError.message || "Unable to verify source recipe.",
          },
        };
      }

      if (
        !sourceRow ||
        (!sourceRow.is_public && sourceRow.owner_id !== auth.data.id)
      ) {
        return {
          ok: false,
          error: { code: "not_found", message: "Source recipe not found." },
        };
      }

      resolvedSourceRecipeId = sourceRow.id;
    }

    const profileResult = await ensureProfileForUser(supabase, auth.data);
    const authorName = profileResult.ok
      ? profileResult.data.displayName
      : resolveDisplayNameFromUser(auth.data);

    const { data: inserted, error } = await supabase
      .from("recipes")
      .insert({
        owner_id: auth.data.id,
        source,
        is_public: false,
        source_recipe_id: resolvedSourceRecipeId,
        author_name: authorName,
        is_favorite: false,
        ...mapAuthorInputToRowColumns(parsed.data),
      })
      .select(RECIPE_SELECT_COLUMNS)
      .single<RecipeRow>();

    if (error || !inserted) {
      return {
        ok: false,
        error: {
          code: "backend_error",
          message:
            error?.message ||
            (source === "ai"
              ? "Unable to save AI recipe."
              : "Unable to create custom recipe."),
        },
      };
    }

    return { ok: true, data: await attachAdaptedFrom(mapRecipeRow(inserted)) };
  }

  return {
    async checkHealth(): Promise<BackendHealthStatus> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          Promise.all([
            supabase
              .from("profiles")
              .select("id", { head: true, count: "exact" }),
            supabase
              .from("recipes")
              .select("id", { head: true, count: "exact" })
              .eq("is_public", true),
          ]).then(([profilesRes, recipesRes]) => ({
            error: profilesRes.error || recipesRes.error,
            catalogCount: recipesRes.count ?? 0,
          })),
          new Promise<{ error: { message: string }; catalogCount: number }>(
            (resolve) => {
              timer = setTimeout(
                () =>
                  resolve({
                    error: { message: "Health check timed out" },
                    catalogCount: 0,
                  }),
                2500,
              );
            },
          ),
        ]);

        return {
          status: result.error ? "degraded" : "ready",
          adapter: "supabase",
          catalogCount: result.catalogCount,
        };
      } catch {
        return {
          status: "degraded",
          adapter: "supabase",
          catalogCount: 0,
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },

    async getSession(): Promise<UserSession | null> {
      const user = await getAuthenticatedUser();
      if (!user) return null;
      const profileResult = await ensureProfileForUser(supabase, user);
      if (!profileResult.ok) return null;
      return { user: profileResult.data };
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
      const { data, error } = await supabase.auth.signUp({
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
          return {
            ok: false,
            error: {
              code: "email_taken",
              message: "An account with this email already exists.",
            },
          };
        }
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to create your account right now.",
          },
        };
      }

      if (!data.user) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: "Account creation did not return a user record.",
          },
        };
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
        supabase,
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
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.user) {
        return {
          ok: false,
          error: {
            code: "invalid_credentials",
            message: "Invalid email or password.",
          },
        };
      }

      const profileResult = await ensureProfileForUser(supabase, data.user);
      if (!profileResult.ok) return profileResult;

      return {
        ok: true,
        data: { user: profileResult.data },
      };
    },

    async startGoogleOAuth({
      redirectTo,
    }): Promise<BackendResult<{ url: string }>> {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });

      if (error || !data?.url) {
        console.error(
          "[oauth_failed]",
          error?.message || "Missing OAuth redirect URL.",
        );
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message: "Unable to start Google sign-in right now.",
          },
        };
      }

      return {
        ok: true,
        data: { url: data.url },
      };
    },

    async exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>> {
      const trimmed = code.trim();
      if (!trimmed) {
        console.error("[oauth_failed]", "Missing OAuth authorization code.");
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message: "Unable to start Google sign-in right now.",
          },
        };
      }

      const { data, error } = await supabase.auth.exchangeCodeForSession(trimmed);
      if (error || !data.user) {
        console.error(
          "[oauth_failed]",
          error?.message || "Missing OAuth user in session exchange.",
        );
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message: "Unable to start Google sign-in right now.",
          },
        };
      }

      const profileResult = await ensureProfileForUser(supabase, data.user);
      if (!profileResult.ok) return profileResult;

      return {
        ok: true,
        data: { user: profileResult.data },
      };
    },

    async signOut(): Promise<BackendResult<void>> {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to sign out right now.",
          },
        };
      }
      return { ok: true, data: undefined };
    },

    async getProfile(profileId?: string): Promise<BackendResult<UserProfile>> {
      const owned = await requireOwnedProfile(profileId, "view your profile");
      if (!owned.ok) return owned;

      const { data: topRows } = await supabase
        .from("profile_top_recipes")
        .select("recipe_id, position, recipes!inner(id, is_public)")
        .eq("profile_id", owned.data.user.id)
        .eq("recipes.is_public", true)
        .order("position", { ascending: true });

      const topRecipeIds = Array.isArray(topRows)
        ? topRows
            .map((row: { recipe_id?: string }) => row.recipe_id)
            .filter((id): id is string => typeof id === "string")
        : [];

      return {
        ok: true,
        data: {
          ...owned.data.profile,
          topRecipeIds,
        },
      };
    },

    async updateProfile(
      input: ProfileUpdateInput & { profileId?: string },
    ): Promise<BackendResult<UserProfile>> {
      const owned = await requireOwnedProfile(
        input.profileId,
        "update your profile",
      );
      if (!owned.ok) return owned;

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

      let resolvedTopRecipeIds: string[] | undefined;
      if (parsed.data.topRecipeIds !== undefined) {
        const { data: nextTopIds, error: topRpcError } = await supabase.rpc(
          "set_profile_top_recipes",
          { p_recipe_ids: parsed.data.topRecipeIds },
        );
        if (topRpcError) {
          return mapTopRecipeRpcError(
            topRpcError,
            "Unable to update Top 3 recipes.",
          );
        }
        resolvedTopRecipeIds = Array.isArray(nextTopIds)
          ? (nextTopIds as string[])
          : parsed.data.topRecipeIds;
      }

      const patch: Partial<ProfileRow> = {};
      if (parsed.data.displayName !== undefined) {
        patch.display_name = parsed.data.displayName;
      }
      if (parsed.data.username !== undefined) {
        patch.username = parsed.data.username;
      }
      if (parsed.data.bio !== undefined) {
        patch.bio = parsed.data.bio;
      }
      if (parsed.data.socialLinks !== undefined) {
        patch.social_links = {
          ...(owned.data.profile.socialLinks ?? {}),
          ...parsed.data.socialLinks,
        };
      }
      if (parsed.data.avatarUrl !== undefined) {
        patch.avatar_url = parsed.data.avatarUrl;
      }
      if (parsed.data.dietaryPreferences !== undefined) {
        patch.dietary_preferences = parsed.data.dietaryPreferences;
      }

      if (Object.keys(patch).length === 0) {
        return {
          ok: true,
          data:
            resolvedTopRecipeIds !== undefined
              ? { ...owned.data.profile, topRecipeIds: resolvedTopRecipeIds }
              : owned.data.profile,
        };
      }

      const { data: updated, error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", owned.data.user.id)
        .select(PROFILE_SELECT_COLUMNS)
        .single<ProfileRow>();

      if (error || !updated) {
        if (error && isUsernameTakenError(error)) {
          return {
            ok: false,
            error: {
              code: "username_taken",
              message: "That username is already taken.",
              fieldErrors: { username: ["That username is already taken."] },
            },
          };
        }
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to update your profile.",
          },
        };
      }

      return {
        ok: true,
        data: mapProfileRow(
          updated,
          owned.data.user.email ?? "",
          resolvedTopRecipeIds,
        ),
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

      const { data: profileData, error: rpcError } = await supabase
        .rpc("get_public_profile", { p_username: parsed.data })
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
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: rpcError.message || "Unable to load public profile.",
          },
        };
      }

      if (!profileData) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Public profile not found.",
          },
        };
      }

      const [{ data: publishedRows }, { data: topRows }] = await Promise.all([
        supabase
          .from("recipes")
          .select(RECIPE_SELECT_COLUMNS)
          .eq("owner_id", profileData.id)
          .eq("is_public", true)
          .order("updated_at", { ascending: false }),
        supabase
          .from("profile_top_recipes")
          .select(`position, recipes!inner(${RECIPE_SELECT_COLUMNS})`)
          .eq("profile_id", profileData.id)
          .eq("recipes.is_public", true)
          .order("position", { ascending: true })
          .limit(3),
      ]);

      const publishedRecipes = ((publishedRows ?? []) as RecipeRow[])
        .map(mapRecipeRow)
        .map(redactPublicCatalogRecipe);

      const topRecipes = (
        (topRows ?? []) as unknown as Array<{ recipes: RecipeRow | null }>
      )
        .map((row) => row.recipes)
        .filter((r): r is RecipeRow => Boolean(r && r.is_public))
        .map(mapRecipeRow)
        .map(redactPublicCatalogRecipe);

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

      const owned = await requireOwnedProfile(undefined, "pin a favorite recipe");
      if (!owned.ok) return owned;

      const { data: nextTopIds, error: rpcError } = await supabase.rpc(
        "pin_profile_top_recipe",
        { p_recipe_id: trimmedId },
      );
      if (rpcError) {
        return mapTopRecipeRpcError(
          rpcError,
          "Unable to pin favorite recipe.",
        );
      }

      return {
        ok: true,
        data: {
          ...owned.data.profile,
          topRecipeIds: Array.isArray(nextTopIds)
            ? (nextTopIds as string[])
            : [],
        },
      };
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

      const owned = await requireOwnedProfile(
        undefined,
        "unpin a favorite recipe",
      );
      if (!owned.ok) return owned;

      const { data: nextTopIds, error: rpcError } = await supabase.rpc(
        "unpin_profile_top_recipe",
        { p_recipe_id: trimmedId },
      );
      if (rpcError) {
        return mapTopRecipeRpcError(
          rpcError,
          "Unable to unpin favorite recipe.",
        );
      }

      return {
        ok: true,
        data: {
          ...owned.data.profile,
          topRecipeIds: Array.isArray(nextTopIds)
            ? (nextTopIds as string[])
            : [],
        },
      };
    },

    async listCatalogRecipes(): Promise<Recipe[]> {
      const { data, error } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("is_public", true)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });

      if (error || !data) {
        return [];
      }

      return (data as RecipeRow[]).map(mapRecipeRow);
    },

    async queryCatalogRecipes(
      query?: CatalogQuery,
    ): Promise<BackendResult<CatalogPageResult>> {
      const normalized = normalizeCatalogQuery(query);
      const mode = resolveCatalogMode(normalized);

      let facets: CatalogFacets | null = null;
      const rpcClient = supabase as unknown as {
        rpc?: (fn: string) => Promise<{
          data: {
            cuisines?: string[];
            diet_tags?: string[];
            intolerances?: string[];
          } | null;
          error: { message: string } | null;
        }>;
      };

      if (typeof rpcClient.rpc === "function") {
        const rpcRes = await rpcClient.rpc("get_public_catalog_facets");
        if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
          facets = extractFacetsFromRows([
            {
              cuisines: rpcRes.data.cuisines ?? [],
              meal_slots: [],
              diet_tags: rpcRes.data.diet_tags ?? [],
              intolerances: rpcRes.data.intolerances ?? [],
            },
          ]);
        }
      }

      if (!facets) {
        const { data: facetData, error: facetError } = await supabase
          .from("recipes")
          .select("cuisines, meal_slots, diet_tags, intolerances")
          .eq("is_public", true);

        if (facetError) {
          return {
            ok: false,
            error: {
              code: "backend_error",
              message: facetError.message || "Unable to load Catalog facets.",
            },
          };
        }

        facets = extractFacetsFromRows((facetData ?? []) as RecipeFacetRow[]);
      }

      if (mode === "random_picks") {
        const { data: idRows, error: idError } = await supabase
          .from("recipes")
          .select("id")
          .eq("is_public", true);

        if (idError) {
          return {
            ok: false,
            error: {
              code: "backend_error",
              message: idError.message || "Unable to query Catalog recipes.",
            },
          };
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
        const { data: pickedRows, error: pickedError } = await supabase
          .from("recipes")
          .select(RECIPE_SELECT_COLUMNS)
          .eq("is_public", true)
          .in("id", pickedIds);

        if (pickedError) {
          return {
            ok: false,
            error: {
              code: "backend_error",
              message:
                pickedError.message || "Unable to query Catalog recipes.",
            },
          };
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
        let q = supabase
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
        return {
          ok: false,
          error: {
            code: "backend_error",
            message:
              initialResult.error.message || "Unable to query Catalog recipes.",
          },
        };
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
          return {
            ok: false,
            error: {
              code: "backend_error",
              message:
                clampedResult.error.message ||
                "Unable to query Catalog recipes.",
            },
          };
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
    },

    async getCatalogRecipeById(
      recipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const trimmedId = recipeId.trim();
      if (!UUID_PATTERN.test(trimmedId)) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Recipe not found.",
          },
        };
      }

      const { data, error } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("id", trimmedId)
        .eq("is_public", true)
        .maybeSingle<RecipeRow>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load recipe details.",
          },
        };
      }

      if (!data) {
        return {
          ok: false,
          error: {
            code: "not_found",
            message: "Recipe not found.",
          },
        };
      }

      let authorUsername: string | null = null;
      let authorAvatarUrl: string | null = null;
      if (data.owner_id) {
        const summaries = await fetchPublicProfileSummaries(supabase, [
          data.owner_id,
        ]);
        const summary = summaries.get(data.owner_id);
        authorUsername = summary?.username ?? null;
        authorAvatarUrl = summary?.avatar_url ?? null;
      }

      const mapped = await attachAdaptedFrom(mapRecipeRow(data));
      return {
        ok: true,
        data: { ...mapped, authorUsername, authorAvatarUrl },
      };
    },

    async queryCookbookRecipes(
      query?: CookbookQuery,
    ): Promise<BackendResult<CookbookResult>> {
      const auth = await requireAuthenticatedUser("view your Cookbook");
      if (!auth.ok) return auth;

      const { data, error } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("owner_id", auth.data.id)
        .neq("source", "curated")
        .order("updated_at", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load your Cookbook.",
          },
        };
      }

      const mapped = ((data ?? []) as RecipeRow[]).map(mapRecipeRow);
      return {
        ok: true,
        data: filterAndCountCookbook(mapped, query),
      };
    },

    async getCookbookRecipeById(
      recipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const auth = await requireAuthenticatedUser("view Cookbook recipes");
      if (!auth.ok) return auth;

      const trimmedId = recipeId.trim();
      if (!UUID_PATTERN.test(trimmedId)) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const { data, error } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("id", trimmedId)
        .eq("owner_id", auth.data.id)
        .neq("source", "curated")
        .maybeSingle<RecipeRow>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load Cookbook recipe.",
          },
        };
      }

      if (!data) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      let authorUsername: string | null = null;
      let authorAvatarUrl: string | null = null;
      let authorOwnerId: string | null =
        data.source === "saved_copy" ? null : data.owner_id;

      if (data.source === "saved_copy" && data.source_recipe_id) {
        const { data: sourceRow } = await supabase
          .from("recipes")
          .select("owner_id, is_public")
          .eq("id", data.source_recipe_id)
          .maybeSingle<{ owner_id: string | null; is_public: boolean }>();
        if (sourceRow?.is_public && sourceRow.owner_id) {
          authorOwnerId = sourceRow.owner_id;
        }
      }

      if (authorOwnerId) {
        const summaries = await fetchPublicProfileSummaries(supabase, [
          authorOwnerId,
        ]);
        const summary = summaries.get(authorOwnerId);
        authorUsername = summary?.username ?? null;
        authorAvatarUrl = summary?.avatar_url ?? null;
      }

      const mapped = await attachAdaptedFrom(mapRecipeRow(data));
      return {
        ok: true,
        data: { ...mapped, authorUsername, authorAvatarUrl },
      };
    },

    async getVariationDraft(
      sourceRecipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const auth = await requireAuthenticatedUser("create a recipe variation");
      if (!auth.ok) return auth;

      const trimmedId = sourceRecipeId.trim();
      if (!UUID_PATTERN.test(trimmedId)) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const { data, error } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("id", trimmedId)
        .maybeSingle<RecipeRow>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load source recipe.",
          },
        };
      }

      if (!data || (!data.is_public && data.owner_id !== auth.data.id)) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const authorName = resolveDisplayNameFromUser(auth.data);
      return {
        ok: true,
        data: buildVariationDraftRecipe(
          mapRecipeRow(data),
          auth.data.id,
          authorName,
        ),
      };
    },

    async saveRecipeToCookbook(
      sourceRecipeId: string,
    ): Promise<BackendResult<Recipe>> {
      const auth = await requireAuthenticatedUser(
        "save recipes to your Cookbook",
      );
      if (!auth.ok) return auth;

      const trimmedId = sourceRecipeId.trim();
      if (!UUID_PATTERN.test(trimmedId)) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const { data: sourceRow, error: sourceError } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("id", trimmedId)
        .eq("is_public", true)
        .maybeSingle<RecipeRow>();

      if (sourceError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: sourceError.message || "Unable to load Catalog recipe.",
          },
        };
      }

      if (!sourceRow) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const { data: existing, error: existingError } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("owner_id", auth.data.id)
        .eq("source", "saved_copy")
        .eq("source_recipe_id", sourceRow.id)
        .maybeSingle<RecipeRow>();

      if (existingError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: existingError.message || "Unable to check Cookbook.",
          },
        };
      }

      if (existing) {
        return { ok: true, data: mapRecipeRow(existing) };
      }

      const { data: inserted, error: insertError } = await supabase
        .from("recipes")
        .insert({
          owner_id: auth.data.id,
          source: "saved_copy",
          is_public: false,
          source_recipe_id: sourceRow.id,
          author_name: sourceRow.author_name,
          title: sourceRow.title,
          summary: sourceRow.summary ?? "",
          cuisines: Array.isArray(sourceRow.cuisines) ? [...sourceRow.cuisines] : [],
          meal_slots: Array.isArray(sourceRow.meal_slots)
            ? [...sourceRow.meal_slots]
            : [],
          diet_tags: Array.isArray(sourceRow.diet_tags)
            ? [...sourceRow.diet_tags]
            : [],
          intolerances: Array.isArray(sourceRow.intolerances)
            ? [...sourceRow.intolerances]
            : [],
          servings: sourceRow.servings,
          prep_minutes: sourceRow.prep_minutes,
          cook_minutes: sourceRow.cook_minutes,
          image_url: sourceRow.image_url,
          ingredients: Array.isArray(sourceRow.ingredients)
            ? sourceRow.ingredients.map((item) => ({ ...item }))
            : [],
          instructions: Array.isArray(sourceRow.instructions)
            ? sourceRow.instructions.map((step) => ({ ...step }))
            : [],
          nutrition_per_serving: sourceRow.nutrition_per_serving
            ? { ...sourceRow.nutrition_per_serving }
            : null,
          is_favorite: false,
        })
        .select(RECIPE_SELECT_COLUMNS)
        .single<RecipeRow>();

      if (insertError || !inserted) {
        if (insertError?.code === "23505") {
          const { data: racedExisting } = await supabase
            .from("recipes")
            .select(RECIPE_SELECT_COLUMNS)
            .eq("owner_id", auth.data.id)
            .eq("source", "saved_copy")
            .eq("source_recipe_id", sourceRow.id)
            .maybeSingle<RecipeRow>();
          if (racedExisting) {
            return { ok: true, data: mapRecipeRow(racedExisting) };
          }
        }
        return {
          ok: false,
          error: {
            code: "backend_error",
            message:
              insertError?.message || "Unable to save recipe to Cookbook.",
          },
        };
      }

      return { ok: true, data: mapRecipeRow(inserted) };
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
      const owned = await requireOwnedRecipeRow(
        recipeId,
        "update Cookbook recipes",
      );
      if (!owned.ok) return owned;

      const parsed = parseRecipeAuthorInput(input);
      if (!parsed.ok) return parsed;

      const { data: updated, error } = await supabase
        .from("recipes")
        .update(mapAuthorInputToRowColumns(parsed.data))
        .eq("id", owned.data.recipeId)
        .eq("owner_id", owned.data.user.id)
        .select(RECIPE_SELECT_COLUMNS)
        .single<RecipeRow>();

      if (error || !updated) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to update recipe.",
          },
        };
      }

      return { ok: true, data: mapRecipeRow(updated) };
    },

    async uploadRecipeImage(
      input: UploadRecipeImageInput,
    ): Promise<BackendResult<{ imageUrl: string }>> {
      const auth = await requireAuthenticatedUser(
        "upload recipe cover images",
      );
      if (!auth.ok) return auth;

      const validated = validateRecipeImageUpload(input);
      if (!validated.ok) return validated;

      const objectPath = `${auth.data.id}/${crypto.randomUUID()}.${validated.data.extension}`;
      const bucket = supabase.storage.from("recipe-images");
      const { error } = await bucket.upload(objectPath, validated.data.bytes, {
        contentType: validated.data.contentType,
        upsert: true,
      });

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to upload recipe cover image.",
          },
        };
      }

      const { data: urlData } = bucket.getPublicUrl(objectPath);
      return {
        ok: true,
        data: { imageUrl: urlData.publicUrl },
      };
    },

    async setRecipeFavorite(
      recipeId: string,
      isFavorite: boolean,
    ): Promise<BackendResult<Recipe>> {
      const owned = await requireOwnedRecipeRow(
        recipeId,
        "update favorite recipes",
      );
      if (!owned.ok) return owned;

      const { data: updated, error } = await supabase
        .from("recipes")
        .update({ is_favorite: Boolean(isFavorite) })
        .eq("id", owned.data.recipeId)
        .eq("owner_id", owned.data.user.id)
        .select(RECIPE_SELECT_COLUMNS)
        .single<RecipeRow>();

      if (error || !updated) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to update favorite status.",
          },
        };
      }

      return { ok: true, data: mapRecipeRow(updated) };
    },

    async setRecipePublished(
      recipeId: string,
      isPublic: boolean,
    ): Promise<BackendResult<Recipe>> {
      const owned = await requireOwnedRecipeRow(
        recipeId,
        "publish recipes to the Catalog",
      );
      if (!owned.ok) return owned;

      const forbiddenError = getPublishForbiddenError(owned.data.source);
      if (forbiddenError) {
        return { ok: false, error: forbiddenError };
      }

      const nextPublic = Boolean(isPublic);
      const patch: { is_public: boolean; author_name?: string } = {
        is_public: nextPublic,
      };
      if (nextPublic) {
        const profileResult = await ensureProfileForUser(
          supabase,
          owned.data.user,
        );
        if (profileResult.ok && profileResult.data.username === null) {
          return {
            ok: false,
            error: {
              code: "validation_error",
              message:
                "Choose a @username in your Profile before publishing recipes.",
              fieldErrors: {
                username: [
                  "Choose a @username in your Profile before publishing.",
                ],
              },
            },
          };
        }
        patch.author_name = profileResult.ok
          ? profileResult.data.displayName
          : resolveDisplayNameFromUser(owned.data.user);
      }

      const { data: updated, error } = await supabase
        .from("recipes")
        .update(patch)
        .eq("id", owned.data.recipeId)
        .eq("owner_id", owned.data.user.id)
        .select(RECIPE_SELECT_COLUMNS)
        .single<RecipeRow>();

      if (error || !updated) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message:
              error?.message || "Unable to update recipe publish visibility.",
          },
        };
      }

      return { ok: true, data: mapRecipeRow(updated) };
    },

    async deleteCookbookRecipe(
      recipeId: string,
    ): Promise<BackendResult<void>> {
      const owned = await requireOwnedRecipeRow(
        recipeId,
        "remove recipes from your Cookbook",
      );
      if (!owned.ok) return owned;

      const { error } = await supabase
        .from("recipes")
        .delete()
        .eq("id", owned.data.recipeId)
        .eq("owner_id", owned.data.user.id);

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to remove recipe from Cookbook.",
          },
        };
      }

      return { ok: true, data: undefined };
    },

    async listPlannedMeals(
      query: MealPlanQuery,
    ): Promise<BackendResult<PlannedMeal[]>> {
      const auth = await requireAuthenticatedUser("view your Meal Planner");
      if (!auth.ok) return auth;

      const { data, error } = await supabase
        .from("planned_meals")
        .select(PLANNED_MEAL_SELECT)
        .eq("user_id", auth.data.id)
        .gte("plan_date", query.startDate)
        .lte("plan_date", query.endDate)
        .order("plan_date", { ascending: true })
        .order("created_at", { ascending: true })
        .returns<PlannedMealRow[]>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load Meal Plan.",
          },
        };
      }

      return { ok: true, data: (data ?? []).map(mapPlannedMealRow) };
    },

    async scheduleMeal(
      input: ScheduleMealInput,
    ): Promise<BackendResult<PlannedMeal[]>> {
      const auth = await requireAuthenticatedUser("schedule Meals");
      if (!auth.ok) return auth;

      const parsedRecipeId = parseUuidOrNotFound(
        input.recipeId,
        "Recipe not found.",
      );
      if (!parsedRecipeId.ok) return parsedRecipeId;

      const { data: recipeRow, error: recipeError } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("id", parsedRecipeId.data)
        .maybeSingle<RecipeRow>();

      if (recipeError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: recipeError.message || "Unable to verify Recipe.",
          },
        };
      }

      if (
        !recipeRow ||
        (!recipeRow.is_public && recipeRow.owner_id !== auth.data.id)
      ) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const snapshot = mapRecipeRow(recipeRow);
      const rows = input.planDates.map((date) => ({
        user_id: auth.data.id,
        plan_date: date,
        meal_slot: input.mealSlot,
        recipe_id: parsedRecipeId.data,
        recipe_snapshot: snapshot,
        servings_multiplier: input.servingsMultiplier,
      }));

      const { data, error } = await supabase
        .from("planned_meals")
        .insert(rows)
        .select(PLANNED_MEAL_SELECT)
        .returns<PlannedMealRow[]>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to schedule Meals.",
          },
        };
      }

      return { ok: true, data: (data ?? []).map(mapPlannedMealRow) };
    },

    async updatePlannedMeal(
      mealId: string,
      input: UpdatePlannedMealInput,
    ): Promise<BackendResult<PlannedMeal>> {
      const auth = await requireAuthenticatedUser("update scheduled Meals");
      if (!auth.ok) return auth;

      const parsedMealId = parseUuidOrNotFound(
        mealId,
        "Scheduled Meal not found.",
      );
      if (!parsedMealId.ok) return parsedMealId;

      const updates: Record<string, unknown> = {};
      if (input.planDate !== undefined) updates.plan_date = input.planDate;
      if (input.mealSlot !== undefined) updates.meal_slot = input.mealSlot;
      if (input.servingsMultiplier !== undefined) {
        updates.servings_multiplier = input.servingsMultiplier;
      }

      const { data, error } = await supabase
        .from("planned_meals")
        .update(updates)
        .eq("id", parsedMealId.data)
        .eq("user_id", auth.data.id)
        .select(PLANNED_MEAL_SELECT)
        .maybeSingle<PlannedMealRow>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: error ? "backend_error" : "not_found",
            message: error?.message || "Scheduled Meal not found.",
          },
        };
      }

      return { ok: true, data: mapPlannedMealRow(data) };
    },

    async removePlannedMeal(
      mealId: string,
    ): Promise<BackendResult<void>> {
      const auth = await requireAuthenticatedUser("remove scheduled Meals");
      if (!auth.ok) return auth;

      const parsedMealId = parseUuidOrNotFound(
        mealId,
        "Scheduled Meal not found.",
      );
      if (!parsedMealId.ok) return parsedMealId;

      const { data, error } = await supabase
        .from("planned_meals")
        .delete()
        .eq("id", parsedMealId.data)
        .eq("user_id", auth.data.id)
        .select("id")
        .maybeSingle<{ id: string }>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to remove scheduled Meal.",
          },
        };
      }

      if (!data) {
        return {
          ok: false,
          error: { code: "not_found", message: "Scheduled Meal not found." },
        };
      }

      return { ok: true, data: undefined };
    },

    async getNutritionGoal(): Promise<BackendResult<NutritionGoal | null>> {
      const auth = await requireAuthenticatedUser("view your Nutrition Goals");
      if (!auth.ok) return auth;

      const { data, error } = await supabase
        .from("nutrition_goals")
        .select(NUTRITION_GOAL_SELECT)
        .eq("user_id", auth.data.id)
        .maybeSingle<NutritionGoalRow>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load Nutrition Goals.",
          },
        };
      }

      return { ok: true, data: data ? mapNutritionGoalRow(data) : null };
    },

    async upsertNutritionGoal(
      input: NutritionGoalInput,
    ): Promise<BackendResult<NutritionGoal>> {
      const auth = await requireAuthenticatedUser("save your Nutrition Goals");
      if (!auth.ok) return auth;

      const parsed = parseNutritionGoalInput(input);
      if (!parsed.ok) return parsed;

      const { data, error } = await supabase
        .from("nutrition_goals")
        .upsert(
          {
            user_id: auth.data.id,
            calories: parsed.data.calories,
            protein_g: parsed.data.proteinG,
            carbs_g: parsed.data.carbsG,
            fat_g: parsed.data.fatG,
            sugar_g: parsed.data.sugarG,
          },
          { onConflict: "user_id" },
        )
        .select(NUTRITION_GOAL_SELECT)
        .single<NutritionGoalRow>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to save Nutrition Goals.",
          },
        };
      }

      return { ok: true, data: mapNutritionGoalRow(data) };
    },

    async listGroceryItems(): Promise<BackendResult<GroceryItem[]>> {
      const auth = await requireAuthenticatedUser("view your Grocery List");
      if (!auth.ok) return auth;

      return fetchUserGroceryItems(supabase, auth.data.id);
    },

    async addManualGroceryItem(
      input: AddManualGroceryItemInput,
    ): Promise<BackendResult<GroceryListBatchResult>> {
      const auth = await requireAuthenticatedUser("add Grocery List items");
      if (!auth.ok) return auth;

      const parsed = parseWithValidation(
        manualGroceryItemSchema,
        input,
        "Please enter a valid Grocery List item.",
      );
      if (!parsed.ok) return parsed;

      return applySupabaseGroceryDrafts(supabase, auth.data.id, [
        {
          name: parsed.data.name,
          amount: parsed.data.amount ?? null,
          unit: parsed.data.unit ?? "",
          sourceRecipeId: null,
          sourceDateRange: null,
        },
      ]);
    },

    async addRecipeToGroceryList(
      input: AddRecipeToGroceryListInput,
    ): Promise<BackendResult<GroceryListBatchResult>> {
      const auth = await requireAuthenticatedUser(
        "add Recipe ingredients to your Grocery List",
      );
      if (!auth.ok) return auth;

      const parsed = parseWithValidation(
        addRecipeToGroceryListSchema,
        input,
        "Please select a valid Recipe.",
      );
      if (!parsed.ok) return parsed;

      const parsedRecipeId = parseUuidOrNotFound(
        parsed.data.recipeId,
        "Recipe not found.",
      );
      if (!parsedRecipeId.ok) return parsedRecipeId;

      const { data: recipeRow, error: recipeError } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("id", parsedRecipeId.data)
        .maybeSingle<RecipeRow>();

      if (recipeError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: recipeError.message || "Unable to load Recipe.",
          },
        };
      }

      if (
        !recipeRow ||
        (!recipeRow.is_public && recipeRow.owner_id !== auth.data.id)
      ) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const drafts = aggregateRecipeIngredients(
        mapRecipeRow(recipeRow),
        parsed.data.targetServings,
      );
      return applySupabaseGroceryDrafts(supabase, auth.data.id, drafts);
    },

    async addMealPlanToGroceryList(
      input: AddMealPlanToGroceryListInput,
    ): Promise<BackendResult<GroceryListBatchResult>> {
      const auth = await requireAuthenticatedUser(
        "generate a Grocery List from your Meal Planner",
      );
      if (!auth.ok) return auth;

      const parsed = parseWithValidation(
        addMealPlanToGroceryListSchema,
        input,
        "Please select a valid date range.",
      );
      if (!parsed.ok) return parsed;

      const { data: mealRows, error: mealError } = await supabase
        .from("planned_meals")
        .select(PLANNED_MEAL_SELECT)
        .eq("user_id", auth.data.id)
        .gte("plan_date", parsed.data.startDate)
        .lte("plan_date", parsed.data.endDate)
        .order("plan_date", { ascending: true })
        .order("created_at", { ascending: true })
        .returns<PlannedMealRow[]>();

      if (mealError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: mealError.message || "Unable to load scheduled Meals.",
          },
        };
      }

      const rows = mealRows ?? [];
      if (rows.length === 0) {
        const current = await fetchUserGroceryItems(supabase, auth.data.id);
        if (!current.ok) return current;
        return {
          ok: true,
          data: {
            items: current.data,
            addedCount: 0,
            updatedCount: 0,
            mealCount: 0,
          },
        };
      }

      const meals = rows.map((row) => ({
        ...mapPlannedMealRow(row),
        recipeId: row.recipe_id,
      }));
      const dateRangeLabel = formatGroceryDateRange(
        parsed.data.startDate,
        parsed.data.endDate,
      );
      const drafts = aggregateMealPlanIngredients(meals, dateRangeLabel);
      return applySupabaseGroceryDrafts(
        supabase,
        auth.data.id,
        drafts,
        rows.length,
      );
    },

    async setGroceryItemChecked(
      itemId: string,
      checked: boolean,
    ): Promise<BackendResult<GroceryItem>> {
      const auth = await requireAuthenticatedUser("update your Grocery List");
      if (!auth.ok) return auth;

      const parsedId = parseUuidOrNotFound(
        itemId,
        "Grocery List item not found.",
      );
      if (!parsedId.ok) return parsedId;

      const { data, error } = await supabase
        .from("grocery_items")
        .update({ checked: Boolean(checked) })
        .eq("id", parsedId.data)
        .eq("user_id", auth.data.id)
        .select(GROCERY_ITEM_SELECT)
        .maybeSingle<GroceryItemRow>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: error ? "backend_error" : "not_found",
            message: error?.message || "Grocery List item not found.",
          },
        };
      }

      return { ok: true, data: mapGroceryItemRow(data) };
    },

    async deleteGroceryItem(itemId: string): Promise<BackendResult<void>> {
      const auth = await requireAuthenticatedUser("delete Grocery List items");
      if (!auth.ok) return auth;

      const parsedId = parseUuidOrNotFound(
        itemId,
        "Grocery List item not found.",
      );
      if (!parsedId.ok) return parsedId;

      const { data, error } = await supabase
        .from("grocery_items")
        .delete()
        .eq("id", parsedId.data)
        .eq("user_id", auth.data.id)
        .select("id")
        .maybeSingle<{ id: string }>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to delete Grocery List item.",
          },
        };
      }

      if (!data) {
        return {
          ok: false,
          error: { code: "not_found", message: "Grocery List item not found." },
        };
      }

      return { ok: true, data: undefined };
    },

    async clearCheckedGroceryItems(): Promise<
      BackendResult<{ deletedCount: number }>
    > {
      const auth = await requireAuthenticatedUser(
        "clear checked Grocery List items",
      );
      if (!auth.ok) return auth;

      const { data, error } = await supabase
        .from("grocery_items")
        .delete()
        .eq("user_id", auth.data.id)
        .eq("checked", true)
        .select("id")
        .returns<Array<{ id: string }>>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to clear checked items.",
          },
        };
      }

      return { ok: true, data: { deletedCount: (data ?? []).length } };
    },

    async getRecipeNote(
      recipeId: string,
    ): Promise<BackendResult<RecipeNote | null>> {
      const auth = await requireAuthenticatedUser("view Private Notes");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const { data, error } = await supabase
        .from("recipe_notes")
        .select("user_id, recipe_id, note, created_at, updated_at")
        .eq("user_id", auth.data.id)
        .eq("recipe_id", recipeId)
        .maybeSingle<SupabaseRecipeNoteRow>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load Private Note.",
          },
        };
      }

      return { ok: true, data: data ? mapRecipeNoteRow(data) : null };
    },

    async upsertRecipeNote(
      recipeId: string,
      input: UpsertRecipeNoteInput,
    ): Promise<BackendResult<RecipeNote>> {
      const auth = await requireAuthenticatedUser("save Private Notes");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        upsertRecipeNoteSchema,
        input,
        "Invalid Private Note payload.",
      );
      if (!parsed.ok) return parsed;

      const { data, error } = await supabase
        .from("recipe_notes")
        .upsert(
          {
            user_id: auth.data.id,
            recipe_id: recipeId,
            note: parsed.data.note,
          },
          { onConflict: "user_id,recipe_id" },
        )
        .select("user_id, recipe_id, note, created_at, updated_at")
        .single<SupabaseRecipeNoteRow>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to save Private Note.",
          },
        };
      }

      return { ok: true, data: mapRecipeNoteRow(data) };
    },

    async deleteRecipeNote(recipeId: string): Promise<BackendResult<void>> {
      const auth = await requireAuthenticatedUser("delete Private Notes");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const { error } = await supabase
        .from("recipe_notes")
        .delete()
        .eq("user_id", auth.data.id)
        .eq("recipe_id", recipeId);

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to delete Private Note.",
          },
        };
      }

      return { ok: true, data: undefined };
    },

    async listCookLogs(recipeId: string): Promise<BackendResult<CookLog[]>> {
      const auth = await requireAuthenticatedUser("view Cook Logs");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const { data, error } = await supabase
        .from("cook_logs")
        .select("id, user_id, recipe_id, cooked_at, note, created_at, updated_at")
        .eq("user_id", auth.data.id)
        .eq("recipe_id", recipeId)
        .order("cooked_at", { ascending: false })
        .order("created_at", { ascending: false })
        .returns<SupabaseCookLogRow[]>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load Cook Logs.",
          },
        };
      }

      return { ok: true, data: (data ?? []).map(mapCookLogRow) };
    },

    async createCookLog(
      recipeId: string,
      input: CreateCookLogInput = {},
    ): Promise<BackendResult<CookLog>> {
      const auth = await requireAuthenticatedUser("log cooking");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        createCookLogSchema,
        input,
        "Invalid Cook Log payload.",
      );
      if (!parsed.ok) return parsed;

      const cookedAt = parsed.data.cookedAt
        ? new Date(parsed.data.cookedAt).toISOString()
        : new Date().toISOString();

      const { data, error } = await supabase
        .from("cook_logs")
        .insert({
          user_id: auth.data.id,
          recipe_id: recipeId,
          cooked_at: cookedAt,
          note: parsed.data.note ?? "",
        })
        .select("id, user_id, recipe_id, cooked_at, note, created_at, updated_at")
        .single<SupabaseCookLogRow>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to save Cook Log.",
          },
        };
      }

      return { ok: true, data: mapCookLogRow(data) };
    },

    async updateCookLog(
      recipeId: string,
      logId: string,
      input: UpdateCookLogInput,
    ): Promise<BackendResult<CookLog>> {
      const auth = await requireAuthenticatedUser("update Cook Logs");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        updateCookLogSchema,
        input,
        "Invalid Cook Log update payload.",
      );
      if (!parsed.ok) return parsed;

      const patch: Record<string, string> = {};
      if (parsed.data.cookedAt !== undefined) {
        patch.cooked_at = new Date(parsed.data.cookedAt).toISOString();
      }
      if (parsed.data.note !== undefined) {
        patch.note = parsed.data.note;
      }

      const { data, error } = await supabase
        .from("cook_logs")
        .update(patch)
        .eq("id", logId)
        .eq("recipe_id", recipeId)
        .eq("user_id", auth.data.id)
        .select("id, user_id, recipe_id, cooked_at, note, created_at, updated_at")
        .maybeSingle<SupabaseCookLogRow>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to update Cook Log.",
          },
        };
      }

      if (!data) {
        return {
          ok: false,
          error: { code: "not_found", message: "Cook Log entry not found." },
        };
      }

      return { ok: true, data: mapCookLogRow(data) };
    },

    async deleteCookLog(
      recipeId: string,
      logId: string,
    ): Promise<BackendResult<void>> {
      const auth = await requireAuthenticatedUser("delete Cook Logs");
      if (!auth.ok) return auth;

      const visible = await requireVisibleRecipeSupabase(
        supabase,
        recipeId,
        auth.data.id,
      );
      if (!visible.ok) return visible;

      const { data, error } = await supabase
        .from("cook_logs")
        .delete()
        .eq("id", logId)
        .eq("recipe_id", recipeId)
        .eq("user_id", auth.data.id)
        .select("id")
        .maybeSingle<{ id: string }>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to delete Cook Log.",
          },
        };
      }

      if (!data) {
        return {
          ok: false,
          error: { code: "not_found", message: "Cook Log entry not found." },
        };
      }

      return { ok: true, data: undefined };
    },

    async queryFeedRecipes(
      query: FeedQuery = {},
    ): Promise<BackendResult<FeedPageResult>> {
      const sort = query.sort === "most_liked" ? "most_liked" : "newest";
      const page =
        Number.isFinite(query.page) && (query.page ?? 0) >= 1
          ? Math.floor(query.page!)
          : 1;
      const pageSize = Number.isFinite(query.pageSize)
        ? Math.min(MAX_FEED_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize!)))
        : DEFAULT_FEED_PAGE_SIZE;

      const {
        data: { user },
      } = await supabase.auth.getUser();
      const currentUserId = user?.id ?? null;

      const { data: rows, error } = await supabase
        .from("recipes")
        .select(RECIPE_SELECT_COLUMNS)
        .eq("is_public", true)
        .not("owner_id", "is", null)
        .neq("source", "curated")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .returns<RecipeRow[]>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load Feed.",
          },
        };
      }

      const feedRows = rows ?? [];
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
          ? supabase
              .from("recipe_likes")
              .select("recipe_id, user_id")
              .in("recipe_id", recipeIds)
              .returns<Array<{ recipe_id: string; user_id: string }>>()
          : Promise.resolve({ data: [], error: null }),
        recipeIds.length > 0
          ? supabase
              .from("recipe_comments")
              .select("recipe_id")
              .in("recipe_id", recipeIds)
              .returns<Array<{ recipe_id: string }>>()
          : Promise.resolve({ data: [], error: null }),
        fetchPublicProfileSummaries(supabase, ownerIds),
      ]);
      const likeStats = new Map<
        string,
        { count: number; likedByMe: boolean }
      >();
      for (const like of likesRes.data ?? []) {
        const entry = likeStats.get(like.recipe_id) ?? {
          count: 0,
          likedByMe: false,
        };
        entry.count += 1;
        if (currentUserId && like.user_id === currentUserId) {
          entry.likedByMe = true;
        }
        likeStats.set(like.recipe_id, entry);
      }

      const commentCounts = new Map<string, number>();
      for (const comment of commentsRes.data ?? []) {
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
          recipe: redactPublicCatalogRecipe(mapped),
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
    },

    async getRecipeLikes(
      recipeId: string,
    ): Promise<BackendResult<RecipeLikesSummary>> {
      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const {
        data: { user },
      } = await supabase.auth.getUser();
      return fetchSupabaseLikesSummary(supabase, recipeId, user?.id ?? null);
    },

    async likeRecipe(
      recipeId: string,
    ): Promise<BackendResult<RecipeLikesSummary>> {
      const auth = await requireAuthenticatedUser("like recipes");
      if (!auth.ok) return auth;

      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const { error } = await supabase
        .from("recipe_likes")
        .upsert(
          { user_id: auth.data.id, recipe_id: recipeId },
          { onConflict: "user_id,recipe_id", ignoreDuplicates: true },
        );

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to like recipe.",
          },
        };
      }

      return fetchSupabaseLikesSummary(supabase, recipeId, auth.data.id);
    },

    async unlikeRecipe(
      recipeId: string,
    ): Promise<BackendResult<RecipeLikesSummary>> {
      const auth = await requireAuthenticatedUser("unlike recipes");
      if (!auth.ok) return auth;

      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const { error } = await supabase
        .from("recipe_likes")
        .delete()
        .eq("user_id", auth.data.id)
        .eq("recipe_id", recipeId);

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to unlike recipe.",
          },
        };
      }

      return fetchSupabaseLikesSummary(supabase, recipeId, auth.data.id);
    },

    async listRecipeComments(
      recipeId: string,
    ): Promise<BackendResult<RecipeComment[]>> {
      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const { data, error } = await supabase
        .from("recipe_comments")
        .select(
          "id, recipe_id, user_id, body, created_at, updated_at, profiles(username, display_name, avatar_url)",
        )
        .eq("recipe_id", recipeId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .returns<SupabaseRecipeCommentRow[]>();

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to load comments.",
          },
        };
      }

      const rows = data ?? [];
      const missingUserIds = rows
        .filter((row) => {
          const joined = Array.isArray(row.profiles)
            ? row.profiles[0]
            : row.profiles;
          return !joined;
        })
        .map((row) => row.user_id);
      const fallbackProfiles = await fetchPublicProfileSummaries(
        supabase,
        missingUserIds,
      );

      return {
        ok: true,
        data: rows.map((row) => mapSupabaseCommentRow(row, fallbackProfiles)),
      };
    },

    async createRecipeComment(
      recipeId: string,
      input: CreateRecipeCommentInput,
    ): Promise<BackendResult<RecipeComment>> {
      const auth = await requireAuthenticatedUser("post comments");
      if (!auth.ok) return auth;

      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("username, display_name, avatar_url")
        .eq("id", auth.data.id)
        .maybeSingle<{
          username: string | null;
          display_name: string | null;
          avatar_url: string | null;
        }>();

      if (!profileRow?.username) {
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

      const { data, error } = await supabase
        .from("recipe_comments")
        .insert({
          recipe_id: recipeId,
          user_id: auth.data.id,
          body: parsed.data.body,
        })
        .select("id, recipe_id, user_id, body, created_at, updated_at")
        .single<{
          id: string;
          recipe_id: string;
          user_id: string;
          body: string;
          created_at: string;
          updated_at: string;
        }>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to post comment.",
          },
        };
      }

      return {
        ok: true,
        data: {
          id: data.id,
          recipeId: data.recipe_id,
          userId: data.user_id,
          username: profileRow.username,
          displayName: profileRow.display_name?.trim() || "Chef",
          avatarUrl: profileRow.avatar_url ?? null,
          body: data.body,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        },
      };
    },

    async updateRecipeComment(
      recipeId: string,
      commentId: string,
      input: UpdateRecipeCommentInput,
    ): Promise<BackendResult<RecipeComment>> {
      const auth = await requireAuthenticatedUser("edit comments");
      if (!auth.ok) return auth;

      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const { data: existing, error: fetchError } = await supabase
        .from("recipe_comments")
        .select("id, user_id")
        .eq("id", commentId)
        .eq("recipe_id", recipeId)
        .maybeSingle<{ id: string; user_id: string }>();

      if (fetchError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: fetchError.message || "Unable to load comment.",
          },
        };
      }

      if (!existing) {
        return {
          ok: false,
          error: { code: "not_found", message: "Comment not found." },
        };
      }

      if (existing.user_id !== auth.data.id) {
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

      const { data, error } = await supabase
        .from("recipe_comments")
        .update({ body: parsed.data.body })
        .eq("id", commentId)
        .eq("recipe_id", recipeId)
        .eq("user_id", auth.data.id)
        .select(
          "id, recipe_id, user_id, body, created_at, updated_at, profiles(username, display_name, avatar_url)",
        )
        .single<SupabaseRecipeCommentRow>();

      if (error || !data) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to update comment.",
          },
        };
      }

      return { ok: true, data: mapSupabaseCommentRow(data) };
    },

    async deleteRecipeComment(
      recipeId: string,
      commentId: string,
    ): Promise<BackendResult<void>> {
      const auth = await requireAuthenticatedUser("delete comments");
      if (!auth.ok) return auth;

      const publicCheck = await requirePublicRecipeSupabase(supabase, recipeId);
      if (!publicCheck.ok) return publicCheck;

      const { data: existing, error: fetchError } = await supabase
        .from("recipe_comments")
        .select("id, user_id")
        .eq("id", commentId)
        .eq("recipe_id", recipeId)
        .maybeSingle<{ id: string; user_id: string }>();

      if (fetchError) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: fetchError.message || "Unable to load comment.",
          },
        };
      }

      if (!existing) {
        return {
          ok: false,
          error: { code: "not_found", message: "Comment not found." },
        };
      }

      const isAuthor = existing.user_id === auth.data.id;
      const isRecipeOwner = publicCheck.data.owner_id === auth.data.id;
      if (!isAuthor && !isRecipeOwner) {
        return {
          ok: false,
          error: {
            code: "forbidden",
            message: "You do not have permission to delete this comment.",
          },
        };
      }

      const { error } = await supabase
        .from("recipe_comments")
        .delete()
        .eq("id", commentId)
        .eq("recipe_id", recipeId);

      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to delete comment.",
          },
        };
      }

      return { ok: true, data: undefined };
    },
  };
}

interface SupabaseRecipeCommentRow {
  id: string;
  recipe_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
  profiles?:
    | {
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
      }
    | Array<{
        username: string | null;
        display_name: string | null;
        avatar_url: string | null;
      }>
    | null;
}

function mapSupabaseCommentRow(
  row: SupabaseRecipeCommentRow,
  fallbackProfiles?: Map<string, PublicProfileSummaryRow>,
): RecipeComment {
  const joined = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  const profile = joined ?? fallbackProfiles?.get(row.user_id);
  return {
    id: row.id,
    recipeId: row.recipe_id,
    userId: row.user_id,
    username: profile?.username ?? "chef",
    displayName: profile?.display_name?.trim() || "Chef",
    avatarUrl: profile?.avatar_url ?? null,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface PublicProfileSummaryRow {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

async function fetchPublicProfileSummaries(
  supabase: SupabaseClient,
  userIds: readonly string[],
): Promise<Map<string, PublicProfileSummaryRow>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const map = new Map<string, PublicProfileSummaryRow>();
  if (uniqueIds.length === 0) return map;

  const rpcClient = supabase as unknown as {
    rpc?: (
      fn: string,
      params?: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message?: string } | null }>;
  };

  if (typeof rpcClient.rpc === "function") {
    const rpcRes = await rpcClient.rpc("get_public_profile_summaries", {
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
    ) => {
      returns?: <T>() => Promise<{ data: T | null }>;
    };
    eq?: (
      col: string,
      val: string,
    ) => {
      maybeSingle: <T>() => Promise<{ data: T | null }>;
    };
  };

  if (typeof baseSelect.in === "function") {
    const inQuery = baseSelect.in("id", uniqueIds);
    const res =
      typeof inQuery.returns === "function"
        ? await inQuery.returns<PublicProfileSummaryRow[]>()
        : await (inQuery as unknown as Promise<{
            data: PublicProfileSummaryRow[] | null;
          }>);
    for (const row of res?.data ?? []) {
      if (row && typeof row.id === "string") {
        map.set(row.id, row);
      }
    }
    return map;
  }

  if (typeof baseSelect.eq === "function") {
    const results = await Promise.all(
      uniqueIds.map((id) =>
        baseSelect.eq!("id", id).maybeSingle<PublicProfileSummaryRow>(),
      ),
    );
    for (const res of results) {
      if (res?.data && typeof res.data.id === "string") {
        map.set(res.data.id, res.data);
      }
    }
  }
  return map;
}

async function requirePublicRecipeSupabase(
  supabase: SupabaseClient,
  recipeId: string,
): Promise<BackendResult<{ id: string; owner_id: string | null }>> {
  const { data, error } = await supabase
    .from("recipes")
    .select("id, owner_id, is_public")
    .eq("id", recipeId)
    .maybeSingle<{ id: string; owner_id: string | null; is_public: boolean }>();

  if (error) {
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: error.message || "Unable to verify Recipe.",
      },
    };
  }

  if (!data || !data.is_public) {
    return {
      ok: false,
      error: { code: "not_found", message: "Public recipe not found." },
    };
  }

  return { ok: true, data: { id: data.id, owner_id: data.owner_id } };
}

async function fetchSupabaseLikesSummary(
  supabase: SupabaseClient,
  recipeId: string,
  currentUserId: string | null,
): Promise<BackendResult<RecipeLikesSummary>> {
  const { data, error } = await supabase
    .from("recipe_likes")
    .select(
      "user_id, created_at, profiles(username, display_name, avatar_url)",
    )
    .eq("recipe_id", recipeId)
    .order("created_at", { ascending: false })
    .returns<
      Array<{
        user_id: string;
        created_at: string;
        profiles?:
          | {
              username: string | null;
              display_name: string | null;
              avatar_url: string | null;
            }
          | Array<{
              username: string | null;
              display_name: string | null;
              avatar_url: string | null;
            }>
          | null;
      }>
    >();

  if (error) {
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: error.message || "Unable to load likes.",
      },
    };
  }

  const rows = data ?? [];
  const missingUserIds = rows
    .filter((row) => {
      const joined = Array.isArray(row.profiles)
        ? row.profiles[0]
        : row.profiles;
      return !joined;
    })
    .map((row) => row.user_id);
  const fallbackProfiles = await fetchPublicProfileSummaries(
    supabase,
    missingUserIds,
  );

  const likedBy: RecipeLiker[] = rows.map((row) => {
    const joined = Array.isArray(row.profiles)
      ? row.profiles[0]
      : row.profiles;
    const profile = joined ?? fallbackProfiles.get(row.user_id);
    return {
      userId: row.user_id,
      username: profile?.username ?? null,
      displayName: profile?.display_name?.trim() || "Chef",
      avatarUrl: profile?.avatar_url ?? null,
      createdAt: row.created_at,
    };
  });

  return {
    ok: true,
    data: {
      recipeId,
      likeCount: rows.length,
      likedByMe: currentUserId
        ? rows.some((row) => row.user_id === currentUserId)
        : false,
      likedBy,
    },
  };
}

interface SupabaseRecipeNoteRow {
  user_id: string;
  recipe_id: string;
  note: string;
  created_at: string;
  updated_at: string;
}

interface SupabaseCookLogRow {
  id: string;
  user_id: string;
  recipe_id: string;
  cooked_at: string;
  note: string;
  created_at: string;
  updated_at: string;
}

function mapRecipeNoteRow(row: SupabaseRecipeNoteRow): RecipeNote {
  return {
    userId: row.user_id,
    recipeId: row.recipe_id,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCookLogRow(row: SupabaseCookLogRow): CookLog {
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

async function requireVisibleRecipeSupabase(
  supabase: SupabaseClient,
  recipeId: string,
  userId: string,
): Promise<BackendResult<{ id: string }>> {
  const { data, error } = await supabase
    .from("recipes")
    .select("id, owner_id, is_public")
    .eq("id", recipeId)
    .maybeSingle<{ id: string; owner_id: string | null; is_public: boolean }>();

  if (error) {
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: error.message || "Unable to verify Recipe.",
      },
    };
  }

  if (!data || (!data.is_public && data.owner_id !== userId)) {
    return {
      ok: false,
      error: { code: "not_found", message: "Recipe not found." },
    };
  }

  return { ok: true, data: { id: data.id } };
}

async function fetchUserGroceryItems(
  supabase: SupabaseClient,
  userId: string,
): Promise<BackendResult<GroceryItem[]>> {
  const { data, error } = await supabase
    .from("grocery_items")
    .select(GROCERY_ITEM_SELECT)
    .eq("user_id", userId)
    .order("checked", { ascending: true })
    .order("created_at", { ascending: true })
    .returns<GroceryItemRow[]>();

  if (error) {
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: error.message || "Unable to load Grocery List.",
      },
    };
  }

  return { ok: true, data: (data ?? []).map(mapGroceryItemRow) };
}

async function applySupabaseGroceryDrafts(
  supabase: SupabaseClient,
  userId: string,
  drafts: readonly AggregatedIngredientDraft[],
  mealCount?: number,
): Promise<BackendResult<GroceryListBatchResult>> {
  if (typeof supabase.rpc === "function") {
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "merge_grocery_item_drafts",
      { p_drafts: drafts },
    );

    if (rpcError) {
      return {
        ok: false,
        error: {
          code: "backend_error",
          message: rpcError.message || "Unable to update Grocery List.",
        },
      };
    }

    const refreshed = await fetchUserGroceryItems(supabase, userId);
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

  const currentRes = await fetchUserGroceryItems(supabase, userId);
  if (!currentRes.ok) return currentRes;

  const plan = mergeGroceryItemDrafts(currentRes.data, drafts);

  for (const upd of plan.updates) {
    const { error } = await supabase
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
      return {
        ok: false,
        error: {
          code: "backend_error",
          message: error.message || "Unable to update Grocery List item.",
        },
      };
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

    const { error } = await supabase.from("grocery_items").insert(rows);
    if (error) {
      return {
        ok: false,
        error: {
          code: "backend_error",
          message: error.message || "Unable to add Grocery List items.",
        },
      };
    }
  }

  const refreshed = await fetchUserGroceryItems(supabase, userId);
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
