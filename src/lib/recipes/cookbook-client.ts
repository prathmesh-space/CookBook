import type {
  AiChefRecommendResponse,
  AiChefRequestInput,
} from "@/lib/recipes/ai-chef";
import type {
  ComputeNutritionResult,
  CookbookResult,
  Recipe,
  RecipeAuthorInput,
  RecipeIngredient,
  UsdaFoodProfile,
} from "@/lib/domain/types";

export type RecipeApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      unauthorized: boolean;
      message: string;
      fieldErrors?: Record<string, string[]>;
      aborted?: boolean;
    };

export interface RecipeFeedback {
  kind: "success" | "auth" | "error";
  message: string;
  actionHref?: string;
  actionLabel?: string;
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
      error?: { message?: string; fieldErrors?: Record<string, string[]> };
    };

    if (!response.ok) {
      return {
        ok: false,
        unauthorized: response.status === 401,
        message: body.error?.message || fallbackError,
        fieldErrors: body.error?.fieldErrors,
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

function patchCookbookRecipeRequest(
  recipeId: string,
  payload: Record<string, unknown>,
  fallbackError: string,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    `/api/cookbook/${encodeURIComponent(recipeId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fallbackError,
  );
}

export function setCookbookFavoriteRequest(
  recipeId: string,
  isFavorite: boolean,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return patchCookbookRecipeRequest(
    recipeId,
    { isFavorite },
    "Unable to update favorite status right now.",
  );
}

export function setCookbookPublishedRequest(
  recipeId: string,
  isPublic: boolean,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return patchCookbookRecipeRequest(
    recipeId,
    { isPublic },
    "Unable to update recipe publishing status right now.",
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

export function createCustomRecipeRequest(
  input: RecipeAuthorInput,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    "/api/cookbook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to create custom Recipe right now.",
  );
}

export function updateCookbookRecipeRequest(
  recipeId: string,
  input: RecipeAuthorInput,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    `/api/cookbook/${encodeURIComponent(recipeId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to save Recipe changes right now.",
  );
}

export function uploadRecipeImageRequest(
  file: File,
): Promise<RecipeApiResult<{ imageUrl: string }>> {
  const formData = new FormData();
  formData.append("file", file);
  return readRecipeApiJson<{ imageUrl: string }>(
    "/api/cookbook/image",
    {
      method: "POST",
      body: formData,
    },
    "Unable to upload cover photo right now.",
  );
}

export function searchUsdaIngredientsRequest(
  query: string,
  signal?: AbortSignal,
): Promise<RecipeApiResult<{ foods: UsdaFoodProfile[] }>> {
  const params = new URLSearchParams({ q: query, limit: "6" });
  return readRecipeApiJson<{ foods: UsdaFoodProfile[] }>(
    `/api/nutrition/search?${params.toString()}`,
    { signal },
    "Unable to search USDA ingredients right now.",
  );
}

export function computeUsdaNutritionRequest(input: {
  ingredients: RecipeIngredient[];
  servings: number;
}): Promise<RecipeApiResult<ComputeNutritionResult>> {
  return readRecipeApiJson<ComputeNutritionResult>(
    "/api/nutrition/compute",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to calculate USDA nutrition right now.",
  );
}


export function requestAiChefRecommendation(
  input: AiChefRequestInput,
): Promise<RecipeApiResult<AiChefRecommendResponse>> {
  return readRecipeApiJson<AiChefRecommendResponse>(
    "/api/ai/recommend",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    "Unable to generate an AI Recipe right now.",
  );
}

export const COOKBOOK_IMPORT_DRAFT_STORAGE_KEY = "cookbook_import_draft";

export type ImportRecipeInput =
  | { mode: "url"; url: string }
  | { mode: "text"; text: string; sourceUrl?: string | null };

export interface ImportRecipeResponsePayload {
  draft: RecipeAuthorInput & { sourceUrl?: string | null };
  extractionMethod: "json_ld" | "llm";
  nutritionMeta: {
    resolvedIngredients: Array<{ index: number; fdcId: number; description: string }>;
    unresolvedIngredients: string[];
  };
}

export type ImportRecipeApiResult =
  | { ok: true; data: ImportRecipeResponsePayload }
  | {
      ok: false;
      unauthorized: boolean;
      code?: string;
      message: string;
    };

export async function importRecipeRequest(
  input: ImportRecipeInput,
): Promise<ImportRecipeApiResult> {
  try {
    const response = await fetch("/api/cookbook/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = (await response.json()) as ImportRecipeResponsePayload & {
      error?: { code?: string; message?: string };
    };

    if (!response.ok) {
      return {
        ok: false,
        unauthorized: response.status === 401,
        code: body.error?.code,
        message: body.error?.message || "Unable to import recipe right now.",
      };
    }

    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Unable to import recipe right now.",
    };
  }
}

export function saveImportedRecipeRequest(
  input: RecipeAuthorInput,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    "/api/cookbook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, source: "imported" }),
    },
    "Unable to save Imported Recipe to your Cookbook right now.",
  );
}

export function saveAiRecipeRequest(
  input: RecipeAuthorInput,
): Promise<RecipeApiResult<{ recipe: Recipe }>> {
  return readRecipeApiJson<{ recipe: Recipe }>(
    "/api/cookbook",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, source: "ai" }),
    },
    "Unable to save AI Recipe to your Cookbook right now.",
  );
}
