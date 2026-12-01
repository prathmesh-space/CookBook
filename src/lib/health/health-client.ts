import type { NutritionGoal, NutritionGoalInput } from "@/lib/domain/types";
import {
  readRecipeApiJson,
  type RecipeApiResult,
} from "@/lib/recipes/cookbook-client";

export function fetchNutritionGoalRequest(
  signal?: AbortSignal,
): Promise<RecipeApiResult<{ goal: NutritionGoal | null }>> {
  return readRecipeApiJson<{ goal: NutritionGoal | null }>(
    "/api/nutrition-goals",
    { signal },
    "Unable to load your Nutrition Goals right now.",
  );
}

export function saveNutritionGoalRequest(
  input: NutritionGoalInput,
): Promise<RecipeApiResult<{ goal: NutritionGoal }>> {
  return readRecipeApiJson<{ goal: NutritionGoal }>(
    "/api/nutrition-goals",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to save your Nutrition Goals right now.",
  );
}
