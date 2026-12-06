export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export type RecipeSource = "curated" | "custom" | "ai" | "saved_copy" | "imported";

export interface RecipeIngredient {
  name: string;
  amount: number;
  unit: string;
  usdaFdcId?: number;
}

export interface RecipeInstruction {
  stepNumber: number;
  text: string;
}

export interface RecipeAuthorInput {
  title: string;
  summary?: string;
  cuisines?: string[];
  mealSlots?: MealSlot[];
  dietTags?: string[];
  intolerances?: string[];
  servings: number;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  imageUrl?: string | null;
  sourceRecipeId?: string | null;
  sourceUrl?: string | null;
  ingredients: RecipeIngredient[];
  instructions: Array<{ stepNumber?: number; text: string }>;
  nutritionPerServing?: NutritionPerServing | null;
}

export interface UploadRecipeImageInput {
  fileName: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface NutritionPerServing {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
  source: "usda" | "manual" | "estimated";
}

export interface UsdaNutrientsPer100g {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
}

export interface UsdaFoodProfile {
  fdcId: number;
  description: string;
  dataType?: string;
  nutrientsPer100g: UsdaNutrientsPer100g;
}

export interface ResolvedNutritionIngredient {
  index: number;
  fdcId: number;
  description: string;
}

export interface ComputeNutritionResult {
  nutritionPerServing: NutritionPerServing | null;
  resolvedIngredients: ResolvedNutritionIngredient[];
  unresolvedIngredients: string[];
}

export interface Recipe {
  id: string;
  ownerId: string | null;
  source: RecipeSource;
  isPublic: boolean;
  sourceRecipeId?: string | null;
  adaptedFrom?: { id: string; title: string } | null;
  authorName?: string | null;
  authorUsername?: string | null;
  authorAvatarUrl?: string | null;
  title: string;
  summary: string;
  cuisines: string[];
  mealSlots: MealSlot[];
  dietTags: string[];
  intolerances?: string[];
  servings: number;
  prepMinutes: number | null;
  cookMinutes?: number | null;
  imageUrl: string | null;
  sourceUrl?: string | null;
  ingredients: RecipeIngredient[];
  instructions: RecipeInstruction[];
  nutritionPerServing: NutritionPerServing | null;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CatalogResultMode = "random_picks" | "search";

export interface CatalogQuery {
  query?: string;
  diets?: string[];
  intolerances?: string[];
  cuisines?: string[];
  mealSlots?: MealSlot[];
  page?: number;
  pageSize?: number;
  mode?: CatalogResultMode;
}

export interface CatalogFacets {
  diets: string[];
  intolerances: string[];
  cuisines: string[];
  mealSlots: MealSlot[];
}

export interface CatalogPageResult {
  mode: CatalogResultMode;
  items: Recipe[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: CatalogFacets;
}

export type CookbookSourceFilter = "all" | "saved_copy" | "custom" | "ai" | "imported";

export interface CookbookQuery {
  query?: string;
  source?: CookbookSourceFilter;
  favoritesOnly?: boolean;
}

export interface CookbookCounts {
  all: number;
  savedCopy: number;
  custom: number;
  ai: number;
  imported: number;
  favorites: number;
}

export interface CookbookResult {
  items: Recipe[];
  counts: CookbookCounts;
}

export interface PlannedMeal {
  id: string;
  userId: string;
  planDate: string;
  mealSlot: MealSlot;
  recipeId: string;
  servingsMultiplier: number;
  recipe: Recipe;
  createdAt: string;
  updatedAt: string;
}

export interface MealPlanQuery {
  startDate: string;
  endDate: string;
}

export interface ScheduleMealInput {
  planDates: string[];
  mealSlot: MealSlot;
  recipeId: string;
  servingsMultiplier: number;
}

export interface UpdatePlannedMealInput {
  planDate?: string;
  mealSlot?: MealSlot;
  servingsMultiplier?: number;
}

export type MacroTotals = Omit<NutritionPerServing, "source">;

export type NutritionGoalInput = MacroTotals;

export interface NutritionGoal extends MacroTotals {
  userId: string;
  updatedAt: string;
}

export interface GroceryItem {
  id: string;
  userId: string;
  name: string;
  amount: number | null;
  unit: string;
  checked: boolean;
  sourceRecipeId: string | null;
  sourceDateRange: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AddManualGroceryItemInput {
  name: string;
  amount?: number | null;
  unit?: string;
}

export interface AddRecipeToGroceryListInput {
  recipeId: string;
  targetServings?: number;
}

export interface AddMealPlanToGroceryListInput {
  startDate: string;
  endDate: string;
}

export interface GroceryListBatchResult {
  items: GroceryItem[];
  addedCount: number;
  updatedCount: number;
  mealCount?: number;
}

export interface SocialLinks {
  website?: string | null;
  instagram?: string | null;
  youtube?: string | null;
  tiktok?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  username?: string | null;
  bio?: string | null;
  socialLinks?: SocialLinks;
  topRecipeIds?: string[];
  avatarUrl: string | null;
  dietaryPreferences: string[];
}

export interface PublicProfileStats {
  publishedRecipesCount: number;
  likesReceivedCount: number;
}

export interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  socialLinks: SocialLinks;
  stats: PublicProfileStats;
  topRecipes: Recipe[];
  publishedRecipes: Recipe[];
}

export interface UserSession {
  user: UserProfile;
}

export type OAuthProvider = "google";

export interface SignUpInput {
  email: string;
  password: string;
  displayName: string;
  username: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface ProfileUpdateInput {
  displayName?: string;
  username?: string;
  bio?: string | null;
  socialLinks?: SocialLinks;
  topRecipeIds?: string[];
  avatarUrl?: string | null;
  dietaryPreferences?: string[];
}

export interface RecipeNote {
  userId: string;
  recipeId: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertRecipeNoteInput {
  note: string;
}

export interface CookLog {
  id: string;
  userId: string;
  recipeId: string;
  cookedAt: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCookLogInput {
  cookedAt?: string;
  note?: string;
}

export interface UpdateCookLogInput {
  cookedAt?: string;
  note?: string;
}

export type FeedSort = "newest" | "most_liked";

export interface FeedQuery {
  sort?: FeedSort;
  page?: number;
  pageSize?: number;
}

export interface FeedCreatorSummary {
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface FeedRecipeItem {
  recipe: Recipe;
  creator: FeedCreatorSummary;
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
}

export interface FeedPageResult {
  items: FeedRecipeItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: FeedSort;
}

export interface RecipeLiker {
  userId: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface RecipeLikesSummary {
  recipeId: string;
  likeCount: number;
  likedByMe: boolean;
  likedBy: RecipeLiker[];
}

export interface RecipeComment {
  id: string;
  recipeId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRecipeCommentInput {
  body: string;
}

export interface UpdateRecipeCommentInput {
  body: string;
}

export interface SignUpResult {
  session: UserSession | null;
  requiresEmailConfirmation: boolean;
}

export type BackendErrorCode =
  | "validation_error"
  | "invalid_credentials"
  | "email_taken"
  | "username_taken"
  | "oauth_unavailable"
  | "oauth_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "backend_error";

export interface BackendError {
  code: BackendErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
}

export type BackendResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: BackendError };
