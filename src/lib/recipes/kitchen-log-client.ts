import type {
  CookLog,
  CreateCookLogInput,
  RecipeNote,
  UpdateCookLogInput,
} from "@/lib/domain/types";
import {
  readRecipeApiJson,
  type RecipeApiResult,
} from "@/lib/recipes/cookbook-client";

export async function saveRecipeNoteRequest(
  recipeId: string,
  note: string,
): Promise<RecipeApiResult<{ note: RecipeNote }>> {
  return readRecipeApiJson<{ note: RecipeNote }>(
    `/api/recipes/${encodeURIComponent(recipeId)}/notes`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ note }),
    },
    "Unable to save Private Note.",
  );
}

export async function deleteRecipeNoteRequest(
  recipeId: string,
): Promise<RecipeApiResult<{ deleted: boolean }>> {
  return readRecipeApiJson<{ deleted: boolean }>(
    `/api/recipes/${encodeURIComponent(recipeId)}/notes`,
    { method: "DELETE" },
    "Unable to clear Private Note.",
  );
}

export async function createCookLogRequest(
  recipeId: string,
  input: CreateCookLogInput = {},
): Promise<RecipeApiResult<{ log: CookLog }>> {
  return readRecipeApiJson<{ log: CookLog }>(
    `/api/recipes/${encodeURIComponent(recipeId)}/cook-logs`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to log cooking.",
  );
}

export async function updateCookLogRequest(
  recipeId: string,
  logId: string,
  input: UpdateCookLogInput,
): Promise<RecipeApiResult<{ log: CookLog }>> {
  return readRecipeApiJson<{ log: CookLog }>(
    `/api/recipes/${encodeURIComponent(recipeId)}/cook-logs/${encodeURIComponent(logId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to update Cook Log entry.",
  );
}

export async function deleteCookLogRequest(
  recipeId: string,
  logId: string,
): Promise<RecipeApiResult<{ deletedId: string }>> {
  return readRecipeApiJson<{ deletedId: string }>(
    `/api/recipes/${encodeURIComponent(recipeId)}/cook-logs/${encodeURIComponent(logId)}`,
    { method: "DELETE" },
    "Unable to delete Cook Log entry.",
  );
}
