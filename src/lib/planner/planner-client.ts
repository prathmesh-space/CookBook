import type {
  MealPlanQuery,
  PlannedMeal,
  ScheduleMealInput,
  UpdatePlannedMealInput,
} from "@/lib/domain/types";
import {
  readRecipeApiJson,
  type RecipeApiResult,
} from "@/lib/recipes/cookbook-client";

export function fetchPlannedMealsRequest(
  query: MealPlanQuery,
  signal?: AbortSignal,
): Promise<RecipeApiResult<{ meals: PlannedMeal[] }>> {
  const params = new URLSearchParams({
    startDate: query.startDate,
    endDate: query.endDate,
  });
  return readRecipeApiJson<{ meals: PlannedMeal[] }>(
    `/api/planner?${params.toString()}`,
    { signal },
    "Unable to load your Meal Plan right now.",
  );
}

export function scheduleMealRequest(
  input: ScheduleMealInput,
): Promise<RecipeApiResult<{ meals: PlannedMeal[] }>> {
  return readRecipeApiJson<{ meals: PlannedMeal[] }>(
    "/api/planner",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to schedule Meal right now.",
  );
}

export function updatePlannedMealRequest(
  mealId: string,
  input: UpdatePlannedMealInput,
): Promise<RecipeApiResult<{ meal: PlannedMeal }>> {
  return readRecipeApiJson<{ meal: PlannedMeal }>(
    `/api/planner/${encodeURIComponent(mealId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to update scheduled Meal right now.",
  );
}

export function removePlannedMealRequest(
  mealId: string,
): Promise<RecipeApiResult<{ ok: boolean }>> {
  return readRecipeApiJson<{ ok: boolean }>(
    `/api/planner/${encodeURIComponent(mealId)}`,
    {
      method: "DELETE",
    },
    "Unable to remove scheduled Meal right now.",
  );
}
