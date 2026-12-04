import { z } from "zod";
import type { FeedQuery, FeedSort, Recipe } from "@/lib/domain/types";

export const MAX_COMMENT_LENGTH = 500;
export const DEFAULT_FEED_PAGE_SIZE = 12;
export const MAX_FEED_PAGE_SIZE = 48;

export const recipeCommentBodySchema = z.object({
  body: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length >= 1, {
      message: "Comment cannot be empty.",
    })
    .refine((value) => value.length <= MAX_COMMENT_LENGTH, {
      message: `Comment must be at most ${MAX_COMMENT_LENGTH} characters.`,
    }),
});

export function parseFeedSearchParams(searchParams: URLSearchParams): FeedQuery {
  const rawSort = searchParams.get("sort");
  const sort: FeedSort = rawSort === "most_liked" ? "most_liked" : "newest";

  const rawPage = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  const rawPageSize = Number.parseInt(
    searchParams.get("pageSize") ?? String(DEFAULT_FEED_PAGE_SIZE),
    10,
  );
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(MAX_FEED_PAGE_SIZE, Math.max(1, rawPageSize))
    : DEFAULT_FEED_PAGE_SIZE;

  return { sort, page, pageSize };
}

export function formatRecipeShareText(
  recipe: Pick<
    Recipe,
    "id" | "title" | "summary" | "servings" | "ingredients" | "instructions" | "source" | "sourceRecipeId"
  >,
  origin?: string,
): string {
  const lines: string[] = [recipe.title];
  if (recipe.summary) {
    lines.push(recipe.summary);
  }
  lines.push(`Servings: ${recipe.servings}`);

  if (recipe.ingredients.length > 0) {
    lines.push("", "Ingredients:");
    for (const ingredient of recipe.ingredients) {
      const amountPart =
        ingredient.amount > 0 ? `${ingredient.amount} ` : "";
      const unitPart = ingredient.unit ? `${ingredient.unit} ` : "";
      lines.push(`- ${amountPart}${unitPart}${ingredient.name}`.trim());
    }
  }

  if (recipe.instructions.length > 0) {
    lines.push("", "Instructions:");
    const sorted = [...recipe.instructions].sort(
      (a, b) => a.stepNumber - b.stepNumber,
    );
    for (const step of sorted) {
      lines.push(`${step.stepNumber}. ${step.text}`);
    }
  }

  if (recipe.source === "saved_copy" && recipe.sourceRecipeId) {
    const base = origin ? origin.replace(/\/+$/, "") : "";
    lines.push("", `Original recipe: ${base}/catalog/${recipe.sourceRecipeId}`);
  }

  return lines.join("\n");
}
