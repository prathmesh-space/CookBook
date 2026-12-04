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

export interface BackendHealthStatus {
  status: "ready" | "degraded";
  adapter: "in-memory" | "supabase";
  catalogCount: number;
}

/**
 * High-level persistence and session boundary for CookBook.
 * UI modules depend on this port rather than concrete database or auth SDKs.
 */
export interface AppBackend {
  checkHealth(): Promise<BackendHealthStatus>;
  getSession(): Promise<UserSession | null>;
  signUpWithEmail(input: SignUpInput): Promise<BackendResult<SignUpResult>>;
  signInWithEmail(input: SignInInput): Promise<BackendResult<UserSession>>;
  startGoogleOAuth(options: {
    redirectTo: string;
  }): Promise<BackendResult<{ url: string }>>;
  exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>>;
  signOut(): Promise<BackendResult<void>>;
  getProfile(profileId?: string): Promise<BackendResult<UserProfile>>;
  updateProfile(
    input: ProfileUpdateInput & { profileId?: string },
  ): Promise<BackendResult<UserProfile>>;
  getPublicProfileByUsername(
    username: string,
  ): Promise<BackendResult<PublicProfile>>;
  pinTopRecipe(recipeId: string): Promise<BackendResult<UserProfile>>;
  unpinTopRecipe(recipeId: string): Promise<BackendResult<UserProfile>>;
  listCatalogRecipes(): Promise<Recipe[]>;
  queryCatalogRecipes(
    query?: CatalogQuery,
  ): Promise<BackendResult<CatalogPageResult>>;
  getCatalogRecipeById(recipeId: string): Promise<BackendResult<Recipe>>;
  queryCookbookRecipes(
    query?: CookbookQuery,
  ): Promise<BackendResult<CookbookResult>>;
  getCookbookRecipeById(recipeId: string): Promise<BackendResult<Recipe>>;
  getVariationDraft(sourceRecipeId: string): Promise<BackendResult<Recipe>>;
  saveRecipeToCookbook(sourceRecipeId: string): Promise<BackendResult<Recipe>>;
  createCustomRecipe(input: RecipeAuthorInput): Promise<BackendResult<Recipe>>;
  createAiRecipe(input: RecipeAuthorInput): Promise<BackendResult<Recipe>>;
  createImportedRecipe(input: RecipeAuthorInput): Promise<BackendResult<Recipe>>;
  updateCookbookRecipe(
    recipeId: string,
    input: RecipeAuthorInput,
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
  listPlannedMeals(
    query: MealPlanQuery,
  ): Promise<BackendResult<PlannedMeal[]>>;
  scheduleMeal(
    input: ScheduleMealInput,
  ): Promise<BackendResult<PlannedMeal[]>>;
  updatePlannedMeal(
    mealId: string,
    input: UpdatePlannedMealInput,
  ): Promise<BackendResult<PlannedMeal>>;
  removePlannedMeal(mealId: string): Promise<BackendResult<void>>;
  getNutritionGoal(): Promise<BackendResult<NutritionGoal | null>>;
  upsertNutritionGoal(
    input: NutritionGoalInput,
  ): Promise<BackendResult<NutritionGoal>>;
  listGroceryItems(): Promise<BackendResult<GroceryItem[]>>;
  addManualGroceryItem(
    input: AddManualGroceryItemInput,
  ): Promise<BackendResult<GroceryListBatchResult>>;
  addRecipeToGroceryList(
    input: AddRecipeToGroceryListInput,
  ): Promise<BackendResult<GroceryListBatchResult>>;
  addMealPlanToGroceryList(
    input: AddMealPlanToGroceryListInput,
  ): Promise<BackendResult<GroceryListBatchResult>>;
  setGroceryItemChecked(
    itemId: string,
    checked: boolean,
  ): Promise<BackendResult<GroceryItem>>;
  deleteGroceryItem(itemId: string): Promise<BackendResult<void>>;
  clearCheckedGroceryItems(): Promise<BackendResult<{ deletedCount: number }>>;
  getRecipeNote(recipeId: string): Promise<BackendResult<RecipeNote | null>>;
  upsertRecipeNote(
    recipeId: string,
    input: UpsertRecipeNoteInput,
  ): Promise<BackendResult<RecipeNote>>;
  deleteRecipeNote(recipeId: string): Promise<BackendResult<void>>;
  listCookLogs(recipeId: string): Promise<BackendResult<CookLog[]>>;
  createCookLog(
    recipeId: string,
    input?: CreateCookLogInput,
  ): Promise<BackendResult<CookLog>>;
  updateCookLog(
    recipeId: string,
    logId: string,
    input: UpdateCookLogInput,
  ): Promise<BackendResult<CookLog>>;
  deleteCookLog(
    recipeId: string,
    logId: string,
  ): Promise<BackendResult<void>>;
  queryFeedRecipes(query?: FeedQuery): Promise<BackendResult<FeedPageResult>>;
  getRecipeLikes(recipeId: string): Promise<BackendResult<RecipeLikesSummary>>;
  likeRecipe(recipeId: string): Promise<BackendResult<RecipeLikesSummary>>;
  unlikeRecipe(recipeId: string): Promise<BackendResult<RecipeLikesSummary>>;
  listRecipeComments(
    recipeId: string,
  ): Promise<BackendResult<RecipeComment[]>>;
  createRecipeComment(
    recipeId: string,
    input: CreateRecipeCommentInput,
  ): Promise<BackendResult<RecipeComment>>;
  updateRecipeComment(
    recipeId: string,
    commentId: string,
    input: UpdateRecipeCommentInput,
  ): Promise<BackendResult<RecipeComment>>;
  deleteRecipeComment(
    recipeId: string,
    commentId: string,
  ): Promise<BackendResult<void>>;
}
