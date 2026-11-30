import type {
  BackendResult,
  CatalogPageResult,
  CatalogQuery,
  CookbookQuery,
  CookbookResult,
  ProfileUpdateInput,
  Recipe,
  RecipeAuthorInput,
  SignInInput,
  SignUpInput,
  SignUpResult,
  UploadRecipeImageInput,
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
  listCatalogRecipes(): Promise<Recipe[]>;
  queryCatalogRecipes(
    query?: CatalogQuery,
  ): Promise<BackendResult<CatalogPageResult>>;
  getCatalogRecipeById(recipeId: string): Promise<BackendResult<Recipe>>;
  queryCookbookRecipes(
    query?: CookbookQuery,
  ): Promise<BackendResult<CookbookResult>>;
  getCookbookRecipeById(recipeId: string): Promise<BackendResult<Recipe>>;
  saveRecipeToCookbook(sourceRecipeId: string): Promise<BackendResult<Recipe>>;
  createCustomRecipe(input: RecipeAuthorInput): Promise<BackendResult<Recipe>>;
  createAiRecipe(input: RecipeAuthorInput): Promise<BackendResult<Recipe>>;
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
}
