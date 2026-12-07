import {
  parseWithValidation,
  profilePatchRequestSchema,
  signInSchema,
  signUpSchema,
  usernameSchema,
} from "@/lib/auth/validation";
import type {
  PersistencePort,
  ProfileUpdatePatch,
} from "@/lib/backend/persistence-port";
import type { BackendHealthStatus } from "@/lib/backend/port";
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
  PlannedMeal,
  PublicProfile,
  Recipe,
  RecipeComment,
  RecipeLikesSummary,
  RecipeNote,
  SignUpResult,
  UploadRecipeImageInput,
  UserProfile,
  UserSession,
} from "@/lib/domain/types";
import {
  aggregateMealPlanIngredients,
  aggregateRecipeIngredients,
  formatGroceryDateRange,
  postGroceryListSchema,
} from "@/lib/grocery/aggregator";
import { nutritionGoalInputSchema } from "@/lib/health/nutrition-goals";
import {
  scheduleMealInputSchema,
  updatePlannedMealSchema,
} from "@/lib/planner/meal-plan";
import {
  buildVariationDraftRecipe,
  parseRecipeAuthorInput,
  validateRecipeImageUpload,
} from "@/lib/recipes/authoring";
import {
  redactPublicCatalogPage,
  redactPublicCatalogRecipe,
} from "@/lib/recipes/catalog";
import { getPublishForbiddenError } from "@/lib/recipes/cookbook";
import {
  createCookLogSchema,
  updateCookLogSchema,
  upsertRecipeNoteSchema,
} from "@/lib/recipes/kitchen-log";
import { recipeCommentBodySchema } from "@/lib/recipes/social";

export type CreateRecipeSource = "custom" | "ai" | "imported";

export interface CatalogRecipeDetail {
  recipe: Recipe;
  isOwner: boolean;
  savedRecipeId: string | null;
  privateNote: RecipeNote | null;
  cookLogs: CookLog[];
  likesSummary: RecipeLikesSummary | null;
  comments: RecipeComment[];
  viewer: {
    userId: string;
    username: string | null;
  } | null;
}

export interface CookBookApp {
  // Health & Auth
  checkHealth(): Promise<BackendHealthStatus>;
  getSession(): Promise<UserSession | null>;
  signUpWithEmail(input: unknown): Promise<BackendResult<SignUpResult>>;
  signInWithEmail(input: unknown): Promise<BackendResult<UserSession>>;
  startGoogleOAuth(options: {
    redirectTo: string;
  }): Promise<BackendResult<{ url: string }>>;
  exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>>;
  signOut(): Promise<BackendResult<void>>;

  // Profile & Top 3
  getProfile(profileId?: string): Promise<BackendResult<UserProfile>>;
  updateProfile(input: unknown): Promise<BackendResult<UserProfile>>;
  getPublicProfileByUsername(
    username: string,
  ): Promise<BackendResult<PublicProfile>>;
  setTopRecipePinned(
    recipeId: string,
    pinned: boolean,
  ): Promise<BackendResult<UserProfile>>;

  // Catalog, Cookbook & Recipes
  queryCatalogRecipes(
    query?: CatalogQuery,
  ): Promise<BackendResult<CatalogPageResult>>;
  getCatalogRecipeDetail(
    recipeId: string,
  ): Promise<BackendResult<CatalogRecipeDetail>>;
  queryCookbookRecipes(
    query?: CookbookQuery,
  ): Promise<BackendResult<CookbookResult>>;
  getCookbookRecipeById(recipeId: string): Promise<BackendResult<Recipe>>;
  getVariationDraft(sourceRecipeId: string): Promise<BackendResult<Recipe>>;
  saveRecipeToCookbook(sourceRecipeId: string): Promise<BackendResult<Recipe>>;
  createRecipe(
    source: CreateRecipeSource,
    input: unknown,
  ): Promise<BackendResult<Recipe>>;
  updateCookbookRecipe(
    recipeId: string,
    input: unknown,
  ): Promise<BackendResult<Recipe>>;
  uploadRecipeImage(
    input: UploadRecipeImageInput,
  ): Promise<BackendResult<{ imageUrl: string }>>;
  setRecipeFavorite(
    recipeId: string,
    isFavorite: boolean,
  ): Promise<BackendResult<Recipe>>;
  setRecipePublished(
    recipeId: string,
    isPublic: boolean,
  ): Promise<BackendResult<Recipe>>;
  deleteCookbookRecipe(recipeId: string): Promise<BackendResult<void>>;

  // Meal Planner & Nutrition Goals
  listPlannedMeals(query: MealPlanQuery): Promise<BackendResult<PlannedMeal[]>>;
  scheduleMeal(input: unknown): Promise<BackendResult<PlannedMeal[]>>;
  updatePlannedMeal(
    mealId: string,
    input: unknown,
  ): Promise<BackendResult<PlannedMeal>>;
  removePlannedMeal(mealId: string): Promise<BackendResult<void>>;
  getNutritionGoal(): Promise<BackendResult<NutritionGoal | null>>;
  upsertNutritionGoal(input: unknown): Promise<BackendResult<NutritionGoal>>;

  // Grocery List
  listGroceryItems(): Promise<BackendResult<GroceryItem[]>>;
  addToGroceryList(input: unknown): Promise<BackendResult<GroceryListBatchResult>>;
  setGroceryItemChecked(
    itemId: string,
    checked: boolean,
  ): Promise<BackendResult<GroceryItem>>;
  deleteGroceryItem(itemId: string): Promise<BackendResult<void>>;
  clearCheckedGroceryItems(): Promise<BackendResult<{ deletedCount: number }>>;

  // Notes & Cook Logs
  getRecipeNote(recipeId: string): Promise<BackendResult<RecipeNote | null>>;
  upsertRecipeNote(
    recipeId: string,
    input: unknown,
  ): Promise<BackendResult<RecipeNote>>;
  deleteRecipeNote(recipeId: string): Promise<BackendResult<void>>;
  listCookLogs(recipeId: string): Promise<BackendResult<CookLog[]>>;
  createCookLog(
    recipeId: string,
    input?: unknown,
  ): Promise<BackendResult<CookLog>>;
  updateCookLog(
    recipeId: string,
    logId: string,
    input: unknown,
  ): Promise<BackendResult<CookLog>>;
  deleteCookLog(
    recipeId: string,
    logId: string,
  ): Promise<BackendResult<void>>;

  // Feed, Likes & Comments
  queryFeedRecipes(query?: FeedQuery): Promise<BackendResult<FeedPageResult>>;
  getRecipeLikes(recipeId: string): Promise<BackendResult<RecipeLikesSummary>>;
  setRecipeLiked(
    recipeId: string,
    liked: boolean,
  ): Promise<BackendResult<RecipeLikesSummary>>;
  listRecipeComments(
    recipeId: string,
  ): Promise<BackendResult<RecipeComment[]>>;
  createRecipeComment(
    recipeId: string,
    input: unknown,
  ): Promise<BackendResult<RecipeComment>>;
  updateRecipeComment(
    recipeId: string,
    commentId: string,
    input: unknown,
  ): Promise<BackendResult<RecipeComment>>;
  deleteRecipeComment(
    recipeId: string,
    commentId: string,
  ): Promise<BackendResult<void>>;
}

function unauthorized<T>(actionDescription: string): BackendResult<T> {
  return {
    ok: false,
    error: {
      code: "unauthorized",
      message: `Sign in to ${actionDescription}.`,
    },
  };
}

function forbidden<T>(message: string): BackendResult<T> {
  return {
    ok: false,
    error: {
      code: "forbidden",
      message,
    },
  };
}

/**
 * Creates the unified deep CookBookApp module sitting above PersistencePort.
 */
export function createCookBookApp(persistence: PersistencePort): CookBookApp {
  async function requireSession(
    actionDescription: string,
  ): Promise<BackendResult<UserSession>> {
    const session = await persistence.getSession();
    if (!session) {
      return unauthorized(actionDescription);
    }
    return { ok: true, data: session };
  }

  async function requireTargetProfileOwnership(
    targetProfileId: string | undefined,
    actionDescription: string,
  ): Promise<BackendResult<UserSession>> {
    const sessionRes = await requireSession(actionDescription);
    if (!sessionRes.ok) return sessionRes;

    if (targetProfileId && targetProfileId !== sessionRes.data.user.id) {
      return forbidden(
        `You can only ${actionDescription.replace("your ", "your own ")}.`,
      );
    }
    return sessionRes;
  }

  async function requireOwnedRecipe(
    recipeId: string,
    actionDescription: string,
  ): Promise<BackendResult<{ session: UserSession; recipe: Recipe }>> {
    const sessionRes = await requireSession(actionDescription);
    if (!sessionRes.ok) return sessionRes;

    const trimmedId = recipeId.trim();
    const recipeRes = trimmedId
      ? await persistence.getRecipeById(trimmedId)
      : null;

    if (
      !recipeRes ||
      !recipeRes.ok ||
      (!recipeRes.data.isPublic &&
        recipeRes.data.ownerId !== sessionRes.data.user.id)
    ) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    if (recipeRes.data.ownerId !== sessionRes.data.user.id) {
      return forbidden("You can only modify recipes in your own Cookbook.");
    }

    return {
      ok: true,
      data: { session: sessionRes.data, recipe: recipeRes.data },
    };
  }

  async function requireVisibleRecipe(
    recipeId: string,
    userId: string,
  ): Promise<BackendResult<Recipe>> {
    const trimmedId = recipeId.trim();
    const recipeRes = trimmedId
      ? await persistence.getRecipeById(trimmedId)
      : null;

    if (
      !recipeRes ||
      !recipeRes.ok ||
      (!recipeRes.data.isPublic && recipeRes.data.ownerId !== userId)
    ) {
      return {
        ok: false,
        error: { code: "not_found", message: "Recipe not found." },
      };
    }

    return { ok: true, data: recipeRes.data };
  }

  async function requirePublicRecipe(
    recipeId: string,
  ): Promise<BackendResult<Recipe>> {
    const trimmedId = recipeId.trim();
    const recipeRes = trimmedId
      ? await persistence.getRecipeById(trimmedId)
      : null;

    if (!recipeRes || !recipeRes.ok || !recipeRes.data.isPublic) {
      return {
        ok: false,
        error: { code: "not_found", message: "Public recipe not found." },
      };
    }

    return { ok: true, data: recipeRes.data };
  }

  async function attachAdaptedFrom(recipe: Recipe): Promise<Recipe> {
    if (recipe.source !== "custom" || !recipe.sourceRecipeId) {
      return recipe;
    }
    const originalRes = await persistence.getRecipeById(recipe.sourceRecipeId);
    return {
      ...recipe,
      adaptedFrom:
        originalRes.ok && originalRes.data.isPublic
          ? { id: originalRes.data.id, title: originalRes.data.title }
          : null,
    };
  }

  async function hydrateAuthorMeta(
    recipe: Recipe,
    viewerProfile?: UserProfile | null,
  ): Promise<Recipe> {
    if (recipe.source === "saved_copy" && recipe.sourceRecipeId) {
      const sourceRes = await persistence.getRecipeById(recipe.sourceRecipeId);
      const sourceOwnerId =
        sourceRes.ok && sourceRes.data.isPublic
          ? sourceRes.data.ownerId
          : null;
      const ownerProfile = sourceOwnerId
        ? await persistence.getProfile(sourceOwnerId)
        : null;
      return {
        ...recipe,
        authorUsername:
          ownerProfile && ownerProfile.ok
            ? (ownerProfile.data.username ?? null)
            : null,
        authorAvatarUrl:
          ownerProfile && ownerProfile.ok
            ? (ownerProfile.data.avatarUrl ?? null)
            : null,
      };
    }

    if (recipe.ownerId) {
      if (viewerProfile && viewerProfile.id === recipe.ownerId) {
        return {
          ...recipe,
          authorUsername:
            viewerProfile.username ?? recipe.authorUsername ?? null,
          authorAvatarUrl:
            viewerProfile.avatarUrl ?? recipe.authorAvatarUrl ?? null,
        };
      }
      const ownerProfile = await persistence.getProfile(recipe.ownerId);
      if (ownerProfile.ok) {
        return {
          ...recipe,
          authorUsername:
            ownerProfile.data.username ?? recipe.authorUsername ?? null,
          authorAvatarUrl:
            ownerProfile.data.avatarUrl ?? recipe.authorAvatarUrl ?? null,
        };
      }
    }

    return recipe;
  }

  return {
    async checkHealth() {
      return persistence.checkHealth();
    },

    async getSession() {
      return persistence.getSession();
    },

    async signUpWithEmail(input: unknown) {
      const parsed = parseWithValidation(
        signUpSchema,
        input,
        "Please check the highlighted sign-up fields.",
      );
      if (!parsed.ok) return parsed;
      return persistence.signUpWithEmail(parsed.data);
    },

    async signInWithEmail(input: unknown) {
      const parsed = parseWithValidation(
        signInSchema,
        input,
        "Please enter a valid email and password.",
      );
      if (!parsed.ok) return parsed;
      return persistence.signInWithEmail(parsed.data);
    },

    async startGoogleOAuth(options) {
      return persistence.startGoogleOAuth(options);
    },

    async exchangeOAuthCode(code) {
      return persistence.exchangeOAuthCode(code);
    },

    async signOut() {
      return persistence.signOut();
    },

    async getProfile(profileId?: string) {
      const ownership = await requireTargetProfileOwnership(
        profileId,
        "view your profile",
      );
      if (!ownership.ok) return ownership;
      return persistence.getProfile(ownership.data.user.id);
    },

    async updateProfile(input: unknown) {
      const sessionRes = await requireSession("update your profile");
      if (!sessionRes.ok) return sessionRes;

      const parsed = parseWithValidation(
        profilePatchRequestSchema,
        input,
        "Please check your profile details.",
      );
      if (!parsed.ok) return parsed;

      const { profileId, topRecipeIds, ...rest } = parsed.data;
      if (profileId && profileId !== sessionRes.data.user.id) {
        return forbidden("You can only update your own profile.");
      }

      if (topRecipeIds !== undefined) {
        for (const recipeId of topRecipeIds) {
          const found = await persistence.getRecipeById(recipeId);
          if (!found.ok || !found.data.isPublic) {
            return {
              ok: false,
              error: {
                code: "validation_error",
                message: "Top 3 favorites can only include public recipes.",
                fieldErrors: {
                  topRecipeIds: [
                    "Only public recipes can be pinned to Top 3.",
                  ],
                },
              },
            };
          }
        }
      }

      const patch: ProfileUpdatePatch = {};
      if (rest.displayName !== undefined) patch.displayName = rest.displayName;
      if (rest.username !== undefined) patch.username = rest.username;
      if (rest.bio !== undefined) patch.bio = rest.bio;
      if (rest.socialLinks !== undefined) patch.socialLinks = rest.socialLinks;
      if (rest.avatarUrl !== undefined) patch.avatarUrl = rest.avatarUrl;
      if (rest.dietaryPreferences !== undefined) {
        patch.dietaryPreferences = rest.dietaryPreferences;
      }

      if (Object.keys(patch).length > 0) {
        const updated = await persistence.updateProfile(
          sessionRes.data.user.id,
          patch,
        );
        if (!updated.ok) return updated;
      }

      if (topRecipeIds !== undefined) {
        const topRes = await persistence.setTopRecipes(
          sessionRes.data.user.id,
          topRecipeIds,
        );
        if (!topRes.ok) return topRes;
      }

      return persistence.getProfile(sessionRes.data.user.id);
    },

    async getPublicProfileByUsername(rawUsername: string) {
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

      const recordRes = await persistence.getPublicProfileRecord(parsed.data);
      if (!recordRes.ok) return recordRes;

      return {
        ok: true,
        data: {
          ...recordRes.data,
          topRecipes: recordRes.data.topRecipes
            .slice(0, 3)
            .map(redactPublicCatalogRecipe),
          publishedRecipes: recordRes.data.publishedRecipes.map(
            redactPublicCatalogRecipe,
          ),
        },
      };
    },

    async setTopRecipePinned(recipeId: string, pinned: boolean) {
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

      const sessionRes = await requireSession(
        pinned ? "pin a favorite recipe" : "unpin a favorite recipe",
      );
      if (!sessionRes.ok) return sessionRes;

      const userId = sessionRes.data.user.id;
      const profileRes = await persistence.getProfile(userId);
      if (!profileRes.ok) return profileRes;

      const current = profileRes.data.topRecipeIds ?? [];

      if (pinned) {
        const recipeRes = await persistence.getRecipeById(trimmedId);
        if (!recipeRes.ok || !recipeRes.data.isPublic) {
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

        if (current.includes(trimmedId)) {
          return { ok: true, data: profileRes.data };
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

        const setRes = await persistence.setTopRecipes(userId, [
          ...current,
          trimmedId,
        ]);
        if (!setRes.ok) return setRes;

        return {
          ok: true,
          data: {
            ...profileRes.data,
            topRecipeIds: setRes.data,
          },
        };
      }

      const nextIds = current.filter((id) => id !== trimmedId);
      const setRes = await persistence.setTopRecipes(userId, nextIds);
      if (!setRes.ok) return setRes;

      return {
        ok: true,
        data: {
          ...profileRes.data,
          topRecipeIds: setRes.data,
        },
      };
    },

    async queryCatalogRecipes(query?: CatalogQuery) {
      const res = await persistence.queryCatalogWithFacets(query);
      if (!res.ok) return res;
      return {
        ok: true,
        data: redactPublicCatalogPage(res.data),
      };
    },

    async getCatalogRecipeDetail(recipeId: string) {
      const trimmedId = recipeId.trim();
      if (!trimmedId) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const [session, recipeRes] = await Promise.all([
        persistence.getSession(),
        persistence.getRecipeById(trimmedId),
      ]);

      if (!recipeRes.ok || !recipeRes.data.isPublic) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const rawRecipe = recipeRes.data;
      const isOwner = Boolean(
        session && rawRecipe.ownerId && rawRecipe.ownerId === session.user.id,
      );

      const [
        hydratedMeta,
        savedCopyRes,
        noteRes,
        logsRes,
        likesRes,
        commentsRes,
      ] = await Promise.all([
        hydrateAuthorMeta(rawRecipe, session?.user ?? null).then(
          attachAdaptedFrom,
        ),
        session
          ? persistence.findSavedCopyBySource(session.user.id, rawRecipe.id)
          : Promise.resolve({ ok: true as const, data: null }),
        session
          ? persistence.getRecipeNote(session.user.id, rawRecipe.id)
          : Promise.resolve({ ok: true as const, data: null }),
        session
          ? persistence.listCookLogs(session.user.id, rawRecipe.id)
          : Promise.resolve({ ok: true as const, data: [] }),
        persistence.getRecipeLikes(rawRecipe.id, session?.user.id ?? null),
        persistence.listRecipeComments(rawRecipe.id),
      ]);

      return {
        ok: true,
        data: {
          recipe: redactPublicCatalogRecipe(hydratedMeta),
          isOwner,
          savedRecipeId: savedCopyRes.ok
            ? (savedCopyRes.data?.id ?? null)
            : null,
          privateNote: noteRes.ok ? noteRes.data : null,
          cookLogs: logsRes.ok ? logsRes.data : [],
          likesSummary: likesRes.ok ? likesRes.data : null,
          comments: commentsRes.ok ? commentsRes.data : [],
          viewer: session
            ? {
                userId: session.user.id,
                username: session.user.username ?? null,
              }
            : null,
        },
      };
    },

    async queryCookbookRecipes(query?: CookbookQuery) {
      const sessionRes = await requireSession("view your Cookbook");
      if (!sessionRes.ok) return sessionRes;
      return persistence.queryCookbookRecipes(sessionRes.data.user.id, query);
    },

    async getCookbookRecipeById(recipeId: string) {
      const sessionRes = await requireSession("view Cookbook recipes");
      if (!sessionRes.ok) return sessionRes;

      const trimmedId = recipeId.trim();
      const recipeRes = trimmedId
        ? await persistence.getRecipeById(trimmedId)
        : null;

      if (
        !recipeRes ||
        !recipeRes.ok ||
        recipeRes.data.ownerId !== sessionRes.data.user.id ||
        recipeRes.data.source === "curated"
      ) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const hydrated = await attachAdaptedFrom(
        await hydrateAuthorMeta(recipeRes.data, sessionRes.data.user),
      );
      return { ok: true, data: hydrated };
    },

    async getVariationDraft(sourceRecipeId: string) {
      const sessionRes = await requireSession("create a recipe variation");
      if (!sessionRes.ok) return sessionRes;

      const trimmedId = sourceRecipeId.trim();
      const sourceRes = trimmedId
        ? await persistence.getRecipeById(trimmedId)
        : null;

      if (
        !sourceRes ||
        !sourceRes.ok ||
        (!sourceRes.data.isPublic &&
          sourceRes.data.ownerId !== sessionRes.data.user.id)
      ) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      return {
        ok: true,
        data: buildVariationDraftRecipe(
          sourceRes.data,
          sessionRes.data.user.id,
          sessionRes.data.user.displayName,
        ),
      };
    },

    async saveRecipeToCookbook(sourceRecipeId: string) {
      const sessionRes = await requireSession(
        "save recipes to your Cookbook",
      );
      if (!sessionRes.ok) return sessionRes;

      const trimmedId = sourceRecipeId.trim();
      const sourceRes = trimmedId
        ? await persistence.getRecipeById(trimmedId)
        : null;

      if (!sourceRes || !sourceRes.ok || !sourceRes.data.isPublic) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const existingRes = await persistence.findSavedCopyBySource(
        sessionRes.data.user.id,
        sourceRes.data.id,
      );
      if (!existingRes.ok) return existingRes;
      if (existingRes.data) {
        return { ok: true, data: existingRes.data };
      }

      const source = sourceRes.data;
      return persistence.createRecipe(sessionRes.data.user.id, {
        source: "saved_copy",
        isPublic: false,
        authorName: source.authorName ?? null,
        data: {
          title: source.title,
          summary: source.summary,
          cuisines: source.cuisines,
          mealSlots: source.mealSlots,
          dietTags: source.dietTags,
          intolerances: source.intolerances ?? [],
          servings: source.servings,
          prepMinutes: source.prepMinutes,
          cookMinutes: source.cookMinutes ?? null,
          imageUrl: source.imageUrl,
          sourceRecipeId: source.id,
          sourceUrl: source.sourceUrl ?? null,
          ingredients: source.ingredients,
          instructions: source.instructions,
          nutritionPerServing: source.nutritionPerServing,
        },
      });
    },

    async createRecipe(source: CreateRecipeSource, input: unknown) {
      const actionDescription =
        source === "ai"
          ? "save AI recipes"
          : source === "imported"
            ? "import recipes"
            : "create custom recipes";
      const sessionRes = await requireSession(actionDescription);
      if (!sessionRes.ok) return sessionRes;

      const parsed = parseRecipeAuthorInput(input);
      if (!parsed.ok) return parsed;

      const { sourceRecipeId: rawSourceRecipeId, ...recipeFields } =
        parsed.data;
      let resolvedSourceRecipeId: string | null = null;

      if (source === "custom" && rawSourceRecipeId) {
        const sourceRes = await persistence.getRecipeById(rawSourceRecipeId);
        if (
          !sourceRes.ok ||
          (!sourceRes.data.isPublic &&
            sourceRes.data.ownerId !== sessionRes.data.user.id)
        ) {
          return {
            ok: false,
            error: {
              code: "not_found",
              message: "Source recipe not found.",
            },
          };
        }
        resolvedSourceRecipeId = sourceRes.data.id;
      }

      const createdRes = await persistence.createRecipe(
        sessionRes.data.user.id,
        {
          source,
          isPublic: false,
          authorName: sessionRes.data.user.displayName,
          data: {
            ...recipeFields,
            sourceRecipeId: resolvedSourceRecipeId,
          },
        },
      );
      if (!createdRes.ok) return createdRes;

      return {
        ok: true,
        data: await attachAdaptedFrom(createdRes.data),
      };
    },

    async updateCookbookRecipe(recipeId: string, input: unknown) {
      const owned = await requireOwnedRecipe(
        recipeId,
        "update Cookbook recipes",
      );
      if (!owned.ok) return owned;

      const parsed = parseRecipeAuthorInput(input);
      if (!parsed.ok) return parsed;

      const updatableFields = { ...parsed.data };
      delete updatableFields.sourceRecipeId;

      const updatedRes = await persistence.updateRecipe(
        owned.data.session.user.id,
        owned.data.recipe.id,
        updatableFields,
      );
      if (!updatedRes.ok) return updatedRes;

      return {
        ok: true,
        data: await attachAdaptedFrom(updatedRes.data),
      };
    },

    async uploadRecipeImage(input: UploadRecipeImageInput) {
      const sessionRes = await requireSession("upload recipe cover images");
      if (!sessionRes.ok) return sessionRes;

      const validated = validateRecipeImageUpload(input);
      if (!validated.ok) return validated;

      return persistence.storeRecipeImage(
        sessionRes.data.user.id,
        validated.data,
      );
    },

    async setRecipeFavorite(recipeId: string, isFavorite: boolean) {
      const owned = await requireOwnedRecipe(
        recipeId,
        "update favorite recipes",
      );
      if (!owned.ok) return owned;

      return persistence.setRecipeFavorite(
        owned.data.session.user.id,
        owned.data.recipe.id,
        Boolean(isFavorite),
      );
    },

    async setRecipePublished(recipeId: string, isPublic: boolean) {
      const owned = await requireOwnedRecipe(
        recipeId,
        "publish recipes to the Catalog",
      );
      if (!owned.ok) return owned;

      const { session, recipe } = owned.data;
      const forbiddenError = getPublishForbiddenError(recipe.source);
      if (forbiddenError) {
        return { ok: false, error: forbiddenError };
      }

      const nextPublic = Boolean(isPublic);
      if (nextPublic) {
        const profileRes = await persistence.getProfile(session.user.id);
        const username = profileRes.ok
          ? profileRes.data.username
          : session.user.username;
        if (!username) {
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
      }

      return persistence.setRecipePublished(
        session.user.id,
        recipe.id,
        nextPublic,
      );
    },

    async deleteCookbookRecipe(recipeId: string) {
      const owned = await requireOwnedRecipe(
        recipeId,
        "remove recipes from your Cookbook",
      );
      if (!owned.ok) return owned;

      return persistence.deleteRecipe(
        owned.data.session.user.id,
        owned.data.recipe.id,
      );
    },

    async listPlannedMeals(query: MealPlanQuery) {
      const sessionRes = await requireSession("view your Meal Planner");
      if (!sessionRes.ok) return sessionRes;
      return persistence.listPlannedMeals(sessionRes.data.user.id, query);
    },

    async scheduleMeal(input: unknown) {
      const sessionRes = await requireSession("schedule Meals");
      if (!sessionRes.ok) return sessionRes;

      const parsed = parseWithValidation(
        scheduleMealInputSchema,
        input,
        "Please check your Meal Planner input.",
      );
      if (!parsed.ok) return parsed;

      const recipeRes = await persistence.getRecipeById(parsed.data.recipeId);
      if (
        !recipeRes.ok ||
        (!recipeRes.data.isPublic &&
          recipeRes.data.ownerId !== sessionRes.data.user.id)
      ) {
        return {
          ok: false,
          error: { code: "not_found", message: "Recipe not found." },
        };
      }

      const records = parsed.data.planDates.map((planDate) => ({
        planDate,
        mealSlot: parsed.data.mealSlot,
        recipeId: recipeRes.data.id,
        recipeSnapshot: recipeRes.data,
        servingsMultiplier: parsed.data.servingsMultiplier,
      }));

      return persistence.createPlannedMeals(sessionRes.data.user.id, records);
    },

    async updatePlannedMeal(mealId: string, input: unknown) {
      const sessionRes = await requireSession("update scheduled Meals");
      if (!sessionRes.ok) return sessionRes;

      const parsed = parseWithValidation(
        updatePlannedMealSchema,
        input,
        "Please check your Meal update input.",
      );
      if (!parsed.ok) return parsed;

      return persistence.updatePlannedMeal(
        sessionRes.data.user.id,
        mealId,
        parsed.data,
      );
    },

    async removePlannedMeal(mealId: string) {
      const sessionRes = await requireSession("remove scheduled Meals");
      if (!sessionRes.ok) return sessionRes;
      return persistence.deletePlannedMeal(sessionRes.data.user.id, mealId);
    },

    async getNutritionGoal() {
      const sessionRes = await requireSession("view your Nutrition Goals");
      if (!sessionRes.ok) return sessionRes;
      return persistence.getNutritionGoal(sessionRes.data.user.id);
    },

    async upsertNutritionGoal(input: unknown) {
      const sessionRes = await requireSession("save your Nutrition Goals");
      if (!sessionRes.ok) return sessionRes;

      const parsed = parseWithValidation(
        nutritionGoalInputSchema,
        input,
        "Please enter valid non-negative Nutrition Goal targets.",
      );
      if (!parsed.ok) return parsed;

      return persistence.upsertNutritionGoal(
        sessionRes.data.user.id,
        parsed.data,
      );
    },

    async listGroceryItems() {
      const sessionRes = await requireSession("view your Grocery List");
      if (!sessionRes.ok) return sessionRes;
      return persistence.listGroceryItems(sessionRes.data.user.id);
    },

    async addToGroceryList(input: unknown) {
      const sessionRes = await requireSession("update your Grocery List");
      if (!sessionRes.ok) return sessionRes;

      const parsed = parseWithValidation(
        postGroceryListSchema,
        input,
        "Invalid Grocery List payload.",
      );
      if (!parsed.ok) return parsed;

      const userId = sessionRes.data.user.id;
      const payload = parsed.data;

      if (payload.mode === "manual") {
        return persistence.mergeGroceryDrafts(userId, [
          {
            name: payload.name,
            amount: payload.amount ?? null,
            unit: payload.unit ?? "",
            sourceRecipeId: null,
            sourceDateRange: null,
          },
        ]);
      }

      if (payload.mode === "recipe") {
        const recipeRes = await persistence.getRecipeById(payload.recipeId);
        if (
          !recipeRes.ok ||
          (!recipeRes.data.isPublic && recipeRes.data.ownerId !== userId)
        ) {
          return {
            ok: false,
            error: { code: "not_found", message: "Recipe not found." },
          };
        }

        const drafts = aggregateRecipeIngredients(
          recipeRes.data,
          payload.targetServings,
        );
        return persistence.mergeGroceryDrafts(userId, drafts);
      }

      const mealsRes = await persistence.listPlannedMeals(userId, {
        startDate: payload.startDate,
        endDate: payload.endDate,
      });
      if (!mealsRes.ok) return mealsRes;

      if (mealsRes.data.length === 0) {
        const itemsRes = await persistence.listGroceryItems(userId);
        if (!itemsRes.ok) return itemsRes;
        return {
          ok: true,
          data: {
            items: itemsRes.data,
            addedCount: 0,
            updatedCount: 0,
            mealCount: 0,
          },
        };
      }

      const dateRangeLabel = formatGroceryDateRange(
        payload.startDate,
        payload.endDate,
      );
      const drafts = aggregateMealPlanIngredients(
        mealsRes.data,
        dateRangeLabel,
      );
      return persistence.mergeGroceryDrafts(
        userId,
        drafts,
        mealsRes.data.length,
      );
    },

    async setGroceryItemChecked(itemId: string, checked: boolean) {
      const sessionRes = await requireSession("update your Grocery List");
      if (!sessionRes.ok) return sessionRes;
      return persistence.setGroceryItemChecked(
        sessionRes.data.user.id,
        itemId,
        Boolean(checked),
      );
    },

    async deleteGroceryItem(itemId: string) {
      const sessionRes = await requireSession("delete Grocery List items");
      if (!sessionRes.ok) return sessionRes;
      return persistence.deleteGroceryItem(sessionRes.data.user.id, itemId);
    },

    async clearCheckedGroceryItems() {
      const sessionRes = await requireSession(
        "clear checked Grocery List items",
      );
      if (!sessionRes.ok) return sessionRes;
      return persistence.clearCheckedGroceryItems(sessionRes.data.user.id);
    },

    async getRecipeNote(recipeId: string) {
      const sessionRes = await requireSession("view Private Notes");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
      );
      if (!visible.ok) return visible;

      return persistence.getRecipeNote(
        sessionRes.data.user.id,
        visible.data.id,
      );
    },

    async upsertRecipeNote(recipeId: string, input: unknown) {
      const sessionRes = await requireSession("save Private Notes");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        upsertRecipeNoteSchema,
        input,
        "Invalid Private Note payload.",
      );
      if (!parsed.ok) return parsed;

      return persistence.upsertRecipeNote(
        sessionRes.data.user.id,
        visible.data.id,
        parsed.data.note,
      );
    },

    async deleteRecipeNote(recipeId: string) {
      const sessionRes = await requireSession("delete Private Notes");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
      );
      if (!visible.ok) return visible;

      return persistence.deleteRecipeNote(
        sessionRes.data.user.id,
        visible.data.id,
      );
    },

    async listCookLogs(recipeId: string) {
      const sessionRes = await requireSession("view Cook Logs");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
      );
      if (!visible.ok) return visible;

      return persistence.listCookLogs(
        sessionRes.data.user.id,
        visible.data.id,
      );
    },

    async createCookLog(recipeId: string, input: unknown = {}) {
      const sessionRes = await requireSession("log cooking");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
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

      return persistence.createCookLog(
        sessionRes.data.user.id,
        visible.data.id,
        {
          cookedAt,
          note: parsed.data.note ?? "",
        },
      );
    },

    async updateCookLog(recipeId: string, logId: string, input: unknown) {
      const sessionRes = await requireSession("update Cook Logs");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
      );
      if (!visible.ok) return visible;

      const parsed = parseWithValidation(
        updateCookLogSchema,
        input,
        "Invalid Cook Log update payload.",
      );
      if (!parsed.ok) return parsed;

      return persistence.updateCookLog(
        sessionRes.data.user.id,
        visible.data.id,
        logId,
        {
          ...(parsed.data.cookedAt !== undefined
            ? { cookedAt: new Date(parsed.data.cookedAt).toISOString() }
            : {}),
          ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
        },
      );
    },

    async deleteCookLog(recipeId: string, logId: string) {
      const sessionRes = await requireSession("delete Cook Logs");
      if (!sessionRes.ok) return sessionRes;

      const visible = await requireVisibleRecipe(
        recipeId,
        sessionRes.data.user.id,
      );
      if (!visible.ok) return visible;

      return persistence.deleteCookLog(
        sessionRes.data.user.id,
        visible.data.id,
        logId,
      );
    },

    async queryFeedRecipes(query?: FeedQuery) {
      const session = await persistence.getSession();
      const res = await persistence.queryFeedRecipes(
        query,
        session?.user.id ?? null,
      );
      if (!res.ok) return res;

      return {
        ok: true,
        data: {
          ...res.data,
          items: res.data.items.map((item) => ({
            ...item,
            recipe: redactPublicCatalogRecipe(item.recipe),
          })),
        },
      };
    },

    async getRecipeLikes(recipeId: string) {
      const pubRes = await requirePublicRecipe(recipeId);
      if (!pubRes.ok) return pubRes;

      const session = await persistence.getSession();
      return persistence.getRecipeLikes(
        pubRes.data.id,
        session?.user.id ?? null,
      );
    },

    async setRecipeLiked(recipeId: string, liked: boolean) {
      const sessionRes = await requireSession(
        liked ? "like recipes" : "unlike recipes",
      );
      if (!sessionRes.ok) return sessionRes;

      const pubRes = await requirePublicRecipe(recipeId);
      if (!pubRes.ok) return pubRes;

      return liked
        ? persistence.likeRecipe(sessionRes.data.user.id, pubRes.data.id)
        : persistence.unlikeRecipe(sessionRes.data.user.id, pubRes.data.id);
    },

    async listRecipeComments(recipeId: string) {
      const pubRes = await requirePublicRecipe(recipeId);
      if (!pubRes.ok) return pubRes;
      return persistence.listRecipeComments(pubRes.data.id);
    },

    async createRecipeComment(recipeId: string, input: unknown) {
      const sessionRes = await requireSession("post comments");
      if (!sessionRes.ok) return sessionRes;

      const pubRes = await requirePublicRecipe(recipeId);
      if (!pubRes.ok) return pubRes;

      const profileRes = await persistence.getProfile(sessionRes.data.user.id);
      const username = profileRes.ok
        ? profileRes.data.username
        : sessionRes.data.user.username;
      if (!username) {
        return forbidden("Set a @username in your profile before commenting.");
      }

      const parsed = parseWithValidation(
        recipeCommentBodySchema,
        input,
        "Please enter a comment between 1 and 500 characters.",
      );
      if (!parsed.ok) return parsed;

      return persistence.createRecipeComment(
        sessionRes.data.user.id,
        pubRes.data.id,
        parsed.data.body,
      );
    },

    async updateRecipeComment(
      recipeId: string,
      commentId: string,
      input: unknown,
    ) {
      const sessionRes = await requireSession("edit comments");
      if (!sessionRes.ok) return sessionRes;

      const pubRes = await requirePublicRecipe(recipeId);
      if (!pubRes.ok) return pubRes;

      const parsed = parseWithValidation(
        recipeCommentBodySchema,
        input,
        "Please enter a comment between 1 and 500 characters.",
      );
      if (!parsed.ok) return parsed;

      return persistence.updateRecipeComment(
        sessionRes.data.user.id,
        pubRes.data.id,
        commentId,
        parsed.data.body,
      );
    },

    async deleteRecipeComment(recipeId: string, commentId: string) {
      const sessionRes = await requireSession("delete comments");
      if (!sessionRes.ok) return sessionRes;

      const pubRes = await requirePublicRecipe(recipeId);
      if (!pubRes.ok) return pubRes;

      return persistence.deleteRecipeComment(
        sessionRes.data.user.id,
        pubRes.data.id,
        commentId,
      );
    },
  };
}
