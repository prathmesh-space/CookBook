export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export type RecipeSource = "curated" | "custom" | "ai" | "saved_copy";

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

export interface NutritionPerServing {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
  source: "usda" | "manual" | "estimated";
}

export interface Recipe {
  id: string;
  ownerId: string | null;
  source: RecipeSource;
  isPublic: boolean;
  sourceRecipeId?: string | null;
  authorName?: string | null;
  title: string;
  summary: string;
  cuisines: string[];
  dishTypes: MealSlot[];
  dietTags: string[];
  servings: number;
  prepMinutes: number | null;
  imageUrl: string | null;
  ingredients: RecipeIngredient[];
  instructions: RecipeInstruction[];
  nutritionPerServing: NutritionPerServing | null;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  dietaryPreferences: string[];
}

export interface UserSession {
  user: UserProfile;
}

export interface BackendHealthStatus {
  status: "ready";
  adapter: "in-memory" | "supabase";
  catalogCount: number;
}
