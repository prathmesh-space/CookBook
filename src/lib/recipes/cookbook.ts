import type { AppBackend } from "@/lib/backend/port";
import type {
  BackendError,
  CookbookCounts,
  CookbookQuery,
  CookbookResult,
  CookbookSourceFilter,
  Recipe,
  RecipeSource,
} from "@/lib/domain/types";
import {
  readSingleSearchParam,
  recipeMatchesSearchTokens,
  type SearchParamsInput,
  tokenizeSearchQuery,
} from "@/lib/recipes/catalog";

export function canPublishRecipeSource(source: RecipeSource): boolean {
  return source === "custom" || source === "ai";
}

export function getPublishForbiddenError(
  source: RecipeSource,
): BackendError | null {
  if (canPublishRecipeSource(source)) return null;
  return {
    code: "forbidden",
    message: "Only custom or AI Chef recipes can be published to the Catalog.",
  };
}

export function getCatalogAttributionLabel(
  recipe: Pick<Recipe, "source" | "authorName">,
): string {
  const trimmedAuthor = recipe.authorName?.trim();
  if (trimmedAuthor) {
    return `By ${trimmedAuthor}`;
  }
  return recipe.source === "curated" ? "Curated Recipe" : "By Community Chef";
}

export function formatPublishStatusMessage(
  title: string,
  isPublic: boolean,
): string {
  return isPublic
    ? `Published "${title}" to the public Catalog.`
    : `Unpublished "${title}" from the public Catalog.`;
}

export function getRecipeSourceLabel(recipe: Recipe): string {
  switch (recipe.source) {
    case "curated":
      return "Curated Recipe";
    case "saved_copy":
      return "Saved Copy";
    case "custom":
      return recipe.isPublic ? "Published Recipe" : "Custom Recipe";
    case "ai":
      return recipe.isPublic ? "Published Recipe" : "AI Chef Recipe";
    case "imported":
      return "Imported Recipe";
  }
}

export async function loadSavedCatalogMap(
  backend: Pick<AppBackend, "queryCookbookRecipes">,
): Promise<Record<string, string>> {
  const savedResult = await backend.queryCookbookRecipes({
    source: "saved_copy",
  });
  const savedMap: Record<string, string> = {};
  if (!savedResult.ok) return savedMap;

  for (const item of savedResult.data.items) {
    if (item.sourceRecipeId) {
      savedMap[item.sourceRecipeId] = item.id;
    }
  }
  return savedMap;
}

export const COOKBOOK_SOURCE_FILTERS: readonly CookbookSourceFilter[] = [
  "all",
  "saved_copy",
  "custom",
  "ai",
  "imported",
] as const;

export const COOKBOOK_SOURCE_FILTER_LABELS: Record<CookbookSourceFilter, string> = {
  all: "All Recipes",
  saved_copy: "Saved",
  custom: "Custom",
  ai: "AI Chef",
  imported: "Imported",
};

export function isCookbookSourceFilter(
  value: string,
): value is CookbookSourceFilter {
  return (COOKBOOK_SOURCE_FILTERS as readonly string[]).includes(value);
}

export function normalizeCookbookQuery(
  query: CookbookQuery = {},
): Required<CookbookQuery> {
  const rawSource = query.source ?? "all";
  const source: CookbookSourceFilter = isCookbookSourceFilter(rawSource)
    ? rawSource
    : "all";

  return {
    query: query.query?.trim() ?? "",
    source,
    favoritesOnly: Boolean(query.favoritesOnly),
  };
}

function isCookbookRecipe(recipe: Recipe): boolean {
  return recipe.source !== "curated";
}

function compareCookbookRecipes(a: Recipe, b: Recipe): number {
  const updatedDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  if (Number.isFinite(updatedDiff) && updatedDiff !== 0) {
    return updatedDiff;
  }
  const createdDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  if (Number.isFinite(createdDiff) && createdDiff !== 0) {
    return createdDiff;
  }
  return a.id.localeCompare(b.id);
}

export function computeCookbookCounts(
  recipes: readonly Recipe[],
): CookbookCounts {
  let all = 0;
  let savedCopy = 0;
  let custom = 0;
  let ai = 0;
  let imported = 0;
  let favorites = 0;

  for (const recipe of recipes) {
    if (!isCookbookRecipe(recipe)) continue;
    all += 1;
    if (recipe.source === "saved_copy") savedCopy += 1;
    else if (recipe.source === "custom") custom += 1;
    else if (recipe.source === "ai") ai += 1;
    else if (recipe.source === "imported") imported += 1;
    if (recipe.isFavorite) favorites += 1;
  }

  return { all, savedCopy, custom, ai, imported, favorites };
}

export function queryCookbookRecipes(
  recipes: readonly Recipe[],
  query: CookbookQuery = {},
): CookbookResult {
  const normalized = normalizeCookbookQuery(query);
  const tokens = tokenizeSearchQuery(normalized.query);
  const counts = computeCookbookCounts(recipes);

  const items = recipes
    .filter((recipe) => {
      if (!isCookbookRecipe(recipe)) return false;
      if (normalized.source !== "all" && recipe.source !== normalized.source) {
        return false;
      }
      if (normalized.favoritesOnly && !recipe.isFavorite) {
        return false;
      }
      return recipeMatchesSearchTokens(recipe, tokens);
    })
    .sort(compareCookbookRecipes);

  return { items, counts };
}

export function parseCookbookSearchParams(
  input: SearchParamsInput,
): Required<CookbookQuery> {
  const rawQuery = readSingleSearchParam(input, "q");
  const rawSource = readSingleSearchParam(input, "source")?.trim() ?? "all";
  const rawFavorites = readSingleSearchParam(input, "favorites")?.trim();

  return normalizeCookbookQuery({
    query: rawQuery,
    source: isCookbookSourceFilter(rawSource) ? rawSource : "all",
    favoritesOnly: rawFavorites === "1" || rawFavorites === "true",
  });
}

export function buildCookbookSearchParams(
  query: CookbookQuery,
): URLSearchParams {
  const normalized = normalizeCookbookQuery(query);
  const params = new URLSearchParams();

  if (normalized.query) {
    params.set("q", normalized.query);
  }
  if (normalized.source !== "all") {
    params.set("source", normalized.source);
  }
  if (normalized.favoritesOnly) {
    params.set("favorites", "1");
  }

  return params;
}
