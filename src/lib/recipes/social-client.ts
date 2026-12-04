import type {
  FeedPageResult,
  FeedSort,
  RecipeComment,
  RecipeLikesSummary,
} from "@/lib/domain/types";
import type { RecipeApiResult } from "@/lib/recipes/cookbook-client";

async function parseJsonResponse<T>(
  response: Response,
  fallbackError: string,
): Promise<RecipeApiResult<T>> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      (payload as { error?: { message?: string } } | null)?.error?.message ||
      fallbackError;
    return {
      ok: false,
      unauthorized: response.status === 401,
      message,
    };
  }

  return { ok: true, data: payload as T };
}

export async function fetchFeedRequest(
  sort: FeedSort,
  page = 1,
): Promise<RecipeApiResult<FeedPageResult>> {
  try {
    const params = new URLSearchParams({ sort, page: String(page) });
    const response = await fetch(`/api/feed?${params.toString()}`, {
      cache: "no-store",
    });
    return parseJsonResponse<FeedPageResult>(
      response,
      "Unable to load the social Feed.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while loading the Feed.",
    };
  }
}

export async function fetchRecipeLikesRequest(
  recipeId: string,
): Promise<RecipeApiResult<RecipeLikesSummary>> {
  try {
    const response = await fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/likes`,
      { cache: "no-store" },
    );
    return parseJsonResponse<RecipeLikesSummary>(
      response,
      "Unable to load recipe likes.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while loading likes.",
    };
  }
}

export async function toggleRecipeLikeRequest(
  recipeId: string,
  currentlyLiked: boolean,
): Promise<RecipeApiResult<RecipeLikesSummary>> {
  try {
    const response = await fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/likes`,
      {
        method: currentlyLiked ? "DELETE" : "POST",
      },
    );
    return parseJsonResponse<RecipeLikesSummary>(
      response,
      "Unable to update like.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while updating like.",
    };
  }
}

export async function fetchRecipeCommentsRequest(
  recipeId: string,
): Promise<RecipeApiResult<{ comments: RecipeComment[] }>> {
  try {
    const response = await fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/comments`,
      { cache: "no-store" },
    );
    return parseJsonResponse<{ comments: RecipeComment[] }>(
      response,
      "Unable to load comments.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while loading comments.",
    };
  }
}

export async function createRecipeCommentRequest(
  recipeId: string,
  body: string,
): Promise<RecipeApiResult<{ comment: RecipeComment }>> {
  try {
    const response = await fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/comments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      },
    );
    return parseJsonResponse<{ comment: RecipeComment }>(
      response,
      "Unable to post comment.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while posting comment.",
    };
  }
}

export async function updateRecipeCommentRequest(
  recipeId: string,
  commentId: string,
  body: string,
): Promise<RecipeApiResult<{ comment: RecipeComment }>> {
  try {
    const response = await fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      },
    );
    return parseJsonResponse<{ comment: RecipeComment }>(
      response,
      "Unable to update comment.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while updating comment.",
    };
  }
}

export async function deleteRecipeCommentRequest(
  recipeId: string,
  commentId: string,
): Promise<RecipeApiResult<{ deleted: boolean }>> {
  try {
    const response = await fetch(
      `/api/recipes/${encodeURIComponent(recipeId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: "DELETE",
      },
    );
    return parseJsonResponse<{ deleted: boolean }>(
      response,
      "Unable to delete comment.",
    );
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: "Network error while deleting comment.",
    };
  }
}
