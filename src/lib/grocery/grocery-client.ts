import type {
  AddManualGroceryItemInput,
  AddMealPlanToGroceryListInput,
  AddRecipeToGroceryListInput,
  GroceryItem,
  GroceryListBatchResult,
} from "@/lib/domain/types";
import {
  readRecipeApiJson,
  type RecipeApiResult,
} from "@/lib/recipes/cookbook-client";

export function fetchGroceryListRequest(
  signal?: AbortSignal,
): Promise<RecipeApiResult<{ items: GroceryItem[] }>> {
  return readRecipeApiJson<{ items: GroceryItem[] }>(
    "/api/grocery-list",
    { signal },
    "Unable to load your Grocery List right now.",
  );
}

export function addManualGroceryItemRequest(
  input: AddManualGroceryItemInput,
): Promise<RecipeApiResult<GroceryListBatchResult>> {
  return readRecipeApiJson<GroceryListBatchResult>(
    "/api/grocery-list",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "manual", ...input }),
    },
    "Unable to add item to your Grocery List right now.",
  );
}

export function addRecipeToGroceryListRequest(
  input: AddRecipeToGroceryListInput,
): Promise<RecipeApiResult<GroceryListBatchResult>> {
  return readRecipeApiJson<GroceryListBatchResult>(
    "/api/grocery-list",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "recipe", ...input }),
    },
    "Unable to add Recipe ingredients to your Grocery List right now.",
  );
}

export function addMealPlanToGroceryListRequest(
  input: AddMealPlanToGroceryListInput,
): Promise<RecipeApiResult<GroceryListBatchResult>> {
  return readRecipeApiJson<GroceryListBatchResult>(
    "/api/grocery-list",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "meal_plan", ...input }),
    },
    "Unable to generate Grocery List from your Meal Plan right now.",
  );
}

export function toggleGroceryItemRequest(
  itemId: string,
  checked: boolean,
): Promise<RecipeApiResult<{ item: GroceryItem }>> {
  return readRecipeApiJson<{ item: GroceryItem }>(
    `/api/grocery-list/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checked }),
    },
    "Unable to update Grocery List item right now.",
  );
}

export function deleteGroceryItemRequest(
  itemId: string,
): Promise<RecipeApiResult<{ deletedId: string }>> {
  return readRecipeApiJson<{ deletedId: string }>(
    `/api/grocery-list/${encodeURIComponent(itemId)}`,
    { method: "DELETE" },
    "Unable to delete Grocery List item right now.",
  );
}

export function clearCheckedGroceryItemsRequest(): Promise<
  RecipeApiResult<{ deletedCount: number }>
> {
  return readRecipeApiJson<{ deletedCount: number }>(
    "/api/grocery-list",
    { method: "DELETE" },
    "Unable to clear checked items right now.",
  );
}
