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
  MealSlot,
  NutritionGoal,
  NutritionGoalInput,
  PlannedMeal,
  PublicProfile,
  Recipe,
  RecipeComment,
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
import type { AggregatedIngredientDraft } from "@/lib/grocery/aggregator";
import type { ValidatedRecipeAuthorInput } from "@/lib/recipes/authoring";

export interface BackendHealthStatus {
  status: "ready" | "degraded";
  adapter: "in-memory" | "supabase";
  catalogCount: number;
}

export interface ProfileUpdatePatch {
  displayName?: string;
  username?: string;
  bio?: string | null;
  socialLinks?: SocialLinks;
  avatarUrl?: string | null;
  dietaryPreferences?: string[];
}

export interface StoreRecipeImageInput {
  contentType: string;
  extension: string;
  bytes: Uint8Array;
}

export interface CreateRecipeRecordInput {
  source: Exclude<RecipeSource, "curated">;
  isPublic: boolean;
  authorName: string | null;
  data: ValidatedRecipeAuthorInput;
}

export type UpdateRecipeRecordInput = ValidatedRecipeAuthorInput;

export interface CreatePlannedMealRecord {
  planDate: string;
  mealSlot: MealSlot;
  recipeId: string;
  recipeSnapshot: Recipe;
  servingsMultiplier: number;
}

/**
 * Narrow storage and authentication seam consumed by CookBookApp.
 * Contains zero Zod validation, zero public redaction, and zero business rule calculations.
 */
export interface PersistencePort {
  // Health & Auth
  checkHealth(): Promise<BackendHealthStatus>;
  getSession(): Promise<UserSession | null>;
  signUpWithEmail(input: SignUpInput): Promise<BackendResult<SignUpResult>>;
  signInWithEmail(input: SignInInput): Promise<BackendResult<UserSession>>;
  startGoogleOAuth(options: {
    redirectTo: string;
  }): Promise<BackendResult<{ url: string }>>;
  exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>>;
  signOut(): Promise<BackendResult<void>>;

  // Profile & Top 3
  getProfile(userId: string): Promise<BackendResult<UserProfile>>;
  updateProfile(
    userId: string,
    patch: ProfileUpdatePatch,
  ): Promise<BackendResult<UserProfile>>;
  setTopRecipes(
    userId: string,
    recipeIds: string[],
  ): Promise<BackendResult<string[]>>;
  pinTopRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<string[]>>;
  unpinTopRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<string[]>>;
  getPublicProfileRecord(
    username: string,
  ): Promise<BackendResult<PublicProfile>>;

  // Catalog, Cookbook & Recipes
  queryCatalogWithFacets(
    query?: CatalogQuery,
  ): Promise<BackendResult<CatalogPageResult>>;
  getRecipeById(recipeId: string): Promise<BackendResult<Recipe>>;
  findSavedCopyBySource(
    userId: string,
    sourceRecipeId: string,
  ): Promise<BackendResult<Recipe | null>>;
  queryCookbookRecipes(
    userId: string,
    query?: CookbookQuery,
  ): Promise<BackendResult<CookbookResult>>;
  createRecipe(
    userId: string,
    input: CreateRecipeRecordInput,
  ): Promise<BackendResult<Recipe>>;
  updateRecipe(
    userId: string,
    recipeId: string,
    input: UpdateRecipeRecordInput,
  ): Promise<BackendResult<Recipe>>;
  setRecipeFavorite(
    userId: string,
    recipeId: string,
    isFavorite: boolean,
  ): Promise<BackendResult<Recipe>>;
  setRecipePublished(
    userId: string,
    recipeId: string,
    isPublic: boolean,
  ): Promise<BackendResult<Recipe>>;
  deleteRecipe(userId: string, recipeId: string): Promise<BackendResult<void>>;
  storeRecipeImage(
    userId: string,
    input: StoreRecipeImageInput,
  ): Promise<BackendResult<{ imageUrl: string }>>;

  // Meal Planner & Nutrition Goals
  listPlannedMeals(
    userId: string,
    query: MealPlanQuery,
  ): Promise<BackendResult<PlannedMeal[]>>;
  createPlannedMeals(
    userId: string,
    records: CreatePlannedMealRecord[],
  ): Promise<BackendResult<PlannedMeal[]>>;
  updatePlannedMeal(
    userId: string,
    mealId: string,
    patch: UpdatePlannedMealInput,
  ): Promise<BackendResult<PlannedMeal>>;
  deletePlannedMeal(
    userId: string,
    mealId: string,
  ): Promise<BackendResult<void>>;
  getNutritionGoal(userId: string): Promise<BackendResult<NutritionGoal | null>>;
  upsertNutritionGoal(
    userId: string,
    input: NutritionGoalInput,
  ): Promise<BackendResult<NutritionGoal>>;

  // Grocery List
  listGroceryItems(userId: string): Promise<BackendResult<GroceryItem[]>>;
  mergeGroceryDrafts(
    userId: string,
    drafts: readonly AggregatedIngredientDraft[],
    mealCount?: number,
  ): Promise<BackendResult<GroceryListBatchResult>>;
  setGroceryItemChecked(
    userId: string,
    itemId: string,
    checked: boolean,
  ): Promise<BackendResult<GroceryItem>>;
  deleteGroceryItem(
    userId: string,
    itemId: string,
  ): Promise<BackendResult<void>>;
  clearCheckedGroceryItems(
    userId: string,
  ): Promise<BackendResult<{ deletedCount: number }>>;

  // Notes & Cook Logs
  getRecipeNote(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeNote | null>>;
  upsertRecipeNote(
    userId: string,
    recipeId: string,
    note: string,
  ): Promise<BackendResult<RecipeNote>>;
  deleteRecipeNote(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<void>>;
  listCookLogs(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<CookLog[]>>;
  createCookLog(
    userId: string,
    recipeId: string,
    input: { cookedAt: string; note: string },
  ): Promise<BackendResult<CookLog>>;
  updateCookLog(
    userId: string,
    recipeId: string,
    logId: string,
    patch: UpdateCookLogInput,
  ): Promise<BackendResult<CookLog>>;
  deleteCookLog(
    userId: string,
    recipeId: string,
    logId: string,
  ): Promise<BackendResult<void>>;

  // Feed, Likes & Comments
  queryFeedRecipes(
    query?: FeedQuery,
    viewerUserId?: string | null,
  ): Promise<BackendResult<FeedPageResult>>;
  getRecipeLikes(
    recipeId: string,
    viewerUserId?: string | null,
  ): Promise<BackendResult<RecipeLikesSummary>>;
  likeRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeLikesSummary>>;
  unlikeRecipe(
    userId: string,
    recipeId: string,
  ): Promise<BackendResult<RecipeLikesSummary>>;
  listRecipeComments(recipeId: string): Promise<BackendResult<RecipeComment[]>>;
  createRecipeComment(
    userId: string,
    recipeId: string,
    body: string,
  ): Promise<BackendResult<RecipeComment>>;
  updateRecipeComment(
    userId: string,
    recipeId: string,
    commentId: string,
    body: string,
  ): Promise<BackendResult<RecipeComment>>;
  deleteRecipeComment(
    userId: string,
    recipeId: string,
    commentId: string,
  ): Promise<BackendResult<void>>;
}
