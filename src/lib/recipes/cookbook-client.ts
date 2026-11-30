import type { CookbookResult, Recipe } from "@/lib/domain/types";

export type RecipeApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; unauthorized: boolean; message: string; aborted?: boolean };

export interface RecipeFeedback {
  kind: "success" | "auth" | "error";
  message: string;
}

export function feedbackFromFailure(result: {
  unauthorized: boolean;
  message: string;
}): RecipeFeedback {
  return {
    kind: result.unauthorized ? "auth" : "error",
    message: result.message,
  };
}

export async function readRecipeApiJson<T>(
  input: string,
  init: RequestInit,
  fallbackError: string,
): Promise<RecipeApiResult<T>> {
  try {
    const response = await fetch(input, init);
    const body = (await response.json()) as T & {
      error?: { message?: string };
    };

    if (!response.ok) {
      return {
        ok: false,
        unauthorized: response.status === 401,
        message: body.error?.message || fallbackError,
      };
    }

    return { ok: true, data: body };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, unauthorized: false, message: "", aborted: true };
    }
    return {
      ok: false,
      unauthorized: false,
      message: fallbackError,
    };
  }
}

export function fetchCookbookRequest(
  apiUrl: string,
  signal?: AbortSignal,
): Promise<RecipeApiResult<CookbookResult>> {
  return readRecipeApiJson<CookbookResult>(
    apiUrl,
    { signal },
    "Unable to load your Cookbook right now.",
  );
}

export async function toggleCatalogSaveRequest(
  recipe: Pick<Recipe, "id" | "title">,
  existingSavedId: string | undefined | null,
): Promise<
  | { ok: true; nextSavedId: string | null; feedback: RecipeFeedback }
  | { ok: false; feedback: RecipeFeedback }
> {
  if (existingSavedId) {
    const removed = await removeCookbookRecipeRequest(existingSavedId);
    if (!removed.ok) {
      return { ok: false, feedback: feedbackFromFailure(removed) };
    }
    return {
      ok: true,
      nextSavedId: null,
      feedback: {
        kind: "success",
        message: `Removed "${recipe.title}" from your Cookbook.`,
      },
    };
  }

  const saved = await saveCatalogRecipeRequest(recipe.id);
  if (!saved.ok) {
    return { ok: false, feedback: feedbackFromFailure(saved) };
  }
  return {
    ok: true,
    nextSavedId: saved.data.recipe.id,
    feedback: {
      kind: "success",
      message: `Saved "${recipe.title}" to your Cookbook.`,
    },
  };
}

export function saveCatalogRecipeRequest(
  sourceRecipeId: string,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    "/api/cookbook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceRecipeId }),
    },
    "Unable to save Recipe to your Cookbook right now.",
  );
}

export function setCookbookFavoriteRequest(
  recipeId: string,
  isFavorite: boolean,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    `/api/cookbook/${encodeURIComponent(recipeId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite }),
    },
    "Unable to update favorite status right now.",
  );
}

export function removeCookbookRecipeRequest(
  recipeId: string,
): Promise<RecipeApiResult<{ deletedId: string }>> {
  return readRecipeApiJson<{ deletedId: string }>(
    `/api/cookbook/${encodeURIComponent(recipeId)}`,
    { method: "DELETE" },
    "Unable to remove Recipe from your Cookbook right now.",
  );
}
