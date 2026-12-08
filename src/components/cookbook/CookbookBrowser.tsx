"use client";

import * as React from "react";
import Link from "next/link";
import {
  Clock,
  Globe,
  Heart,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildLoginRedirectUrl } from "@/lib/auth/routes";
import type {
  CookbookQuery,
  CookbookResult,
  CookbookSourceFilter,
  Recipe,
} from "@/lib/domain/types";
import {
  buildCookbookSearchParams,
  canPublishRecipeSource,
  COOKBOOK_SOURCE_FILTER_LABELS,
  COOKBOOK_SOURCE_FILTERS,
  formatPublishStatusMessage,
  getRecipeSourceLabel,
} from "@/lib/recipes/cookbook";
import {
  feedbackFromFailure,
  fetchCookbookRequest,
  type RecipeApiResult,
  type RecipeFeedback,
  removeCookbookRecipeRequest,
  setCookbookFavoriteRequest,
  setCookbookPublishedRequest,
} from "@/lib/recipes/cookbook-client";
import { computeTotalMinutes } from "@/lib/recipes/timing";
import { cn } from "@/lib/utils";

export interface CookbookBrowserProps {
  initialResult: CookbookResult;
  initialQuery: Required<CookbookQuery>;
}

function getSourceCount(
  counts: CookbookResult["counts"],
  source: CookbookSourceFilter,
): number {
  switch (source) {
    case "all":
      return counts.all;
    case "saved_copy":
      return counts.savedCopy;
    case "custom":
      return counts.custom;
    case "ai":
      return counts.ai;
    case "imported":
      return counts.imported;
  }
}

function CookbookRecipeCard({
  recipe,
  busy,
  onToggleFavorite,
  onTogglePublished,
  onRemove,
}: {
  recipe: Recipe;
  busy: boolean;
  onToggleFavorite: (recipe: Recipe) => void;
  onTogglePublished: (recipe: Recipe) => void;
  onRemove: (recipe: Recipe) => void;
}) {
  const totalMinutes = computeTotalMinutes(
    recipe.prepMinutes,
    recipe.cookMinutes,
  );

  return (
    <Card surface="default" className="group relative flex flex-col justify-between">
      <div className="relative space-y-3.5 p-4 pb-4">
        <div className="aspect-[16/10] overflow-hidden rounded-sm border-2 border-bark bg-sand-slot">
          <RecipeCoverImage
            src={recipe.imageUrl}
            alt={recipe.title}
            className="transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="truncate font-medium">
            {recipe.authorName ? `By ${recipe.authorName}` : "Personal Recipe"}
          </span>
          <span
            className={cn(
              "rounded-sm border px-2 py-0.5 font-medium",
              recipe.isPublic
                ? "border-sage-deep/40 bg-sage-tint text-sage-deep"
                : "border-bark/25 bg-parchment/80 text-ink-muted",
            )}
          >
            {getRecipeSourceLabel(recipe)}
          </span>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-bold leading-snug text-ink">
            <Link
              href={`/cookbook/${recipe.id}`}
              className="after:absolute after:inset-0 hover:text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {recipe.title}
            </Link>
          </h2>
          {recipe.summary && (
            <p className="line-clamp-2 max-w-[65ch] text-sm leading-relaxed text-ink-muted">
              {recipe.summary}
            </p>
          )}
        </div>

        {(totalMinutes !== null || recipe.nutritionPerServing) && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {totalMinutes !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {totalMinutes} {totalMinutes === 1 ? "minute" : "minutes"}
              </span>
            )}
            {recipe.nutritionPerServing && (
              <span className="inline-flex items-center rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
                {recipe.nutritionPerServing.calories} kcal
              </span>
            )}
          </div>
        )}
      </div>

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t-2 border-bark/20 bg-honey/55 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={recipe.isFavorite ? "secondary" : "outline"}
            aria-label={`${recipe.isFavorite ? "Favorited" : "Favorite"} ${recipe.title}`}
            aria-pressed={Boolean(recipe.isFavorite)}
            disabled={busy}
            onClick={() => void onToggleFavorite(recipe)}
          >
            <Heart
              className={
                recipe.isFavorite
                  ? "h-3.5 w-3.5 fill-crimson text-crimson"
                  : "h-3.5 w-3.5"
              }
              aria-hidden="true"
            />
            <span>{recipe.isFavorite ? "Favorited" : "Favorite"}</span>
          </Button>

          {canPublishRecipeSource(recipe.source) && (
            <Button
              type="button"
              size="sm"
              variant={recipe.isPublic ? "secondary" : "outline"}
              aria-label={`${recipe.isPublic ? "Unpublish" : "Publish"} ${recipe.title}`}
              aria-pressed={recipe.isPublic}
              disabled={busy}
              onClick={() => void onTogglePublished(recipe)}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{recipe.isPublic ? "Published" : "Publish"}</span>
            </Button>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={`Remove ${recipe.title}`}
          disabled={busy}
          onClick={() => void onRemove(recipe)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Remove</span>
        </Button>
      </div>
    </Card>
  );
}

export function CookbookBrowser({
  initialResult,
  initialQuery,
}: CookbookBrowserProps) {
  const [result, setResult] = React.useState<CookbookResult>(initialResult);
  const [query, setQuery] =
    React.useState<Required<CookbookQuery>>(initialQuery);
  const [searchInput, setSearchInput] = React.useState(initialQuery.query);
  const [isLoading, setIsLoading] = React.useState(false);
  const [pendingIds, setPendingIds] = React.useState<Record<string, boolean>>(
    {},
  );
  const [feedback, setFeedback] = React.useState<RecipeFeedback | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSubmittedSearchRef = React.useRef(initialQuery.query);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const fetchCookbook = React.useCallback(
    async (
      nextQuery: Required<CookbookQuery>,
      options: { preserveStatus?: boolean } = {},
    ) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      lastSubmittedSearchRef.current = nextQuery.query;
      setQuery(nextQuery);
      setIsLoading(true);
      if (!options.preserveStatus) {
        setFeedback(null);
      }

      const params = buildCookbookSearchParams(nextQuery);
      const queryString = params.toString();
      const apiUrl = queryString
        ? `/api/cookbook?${queryString}`
        : "/api/cookbook";
      const pageUrl = queryString ? `/cookbook?${queryString}` : "/cookbook";

      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", pageUrl);
      }

      const res = await fetchCookbookRequest(apiUrl, controller.signal);
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
      if (!res.ok) {
        if (!res.aborted) {
          setFeedback(feedbackFromFailure(res));
        }
        return;
      }

      setResult(res.data);
    },
    [],
  );

  React.useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === lastSubmittedSearchRef.current) {
      return;
    }

    debounceRef.current = setTimeout(() => {
      void fetchCookbook({ ...query, query: trimmed });
    }, 250);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [searchInput, query, fetchCookbook]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fetchCookbook({ ...query, query: searchInput.trim() });
  }

  function handleSourceChange(source: CookbookSourceFilter) {
    void fetchCookbook({
      ...query,
      query: searchInput.trim(),
      source,
    });
  }

  function handleFavoritesFilterToggle() {
    void fetchCookbook({
      ...query,
      query: searchInput.trim(),
      favoritesOnly: !query.favoritesOnly,
    });
  }

  function handleResetFilters() {
    lastSubmittedSearchRef.current = "";
    setSearchInput("");
    void fetchCookbook({
      query: "",
      source: "all",
      favoritesOnly: false,
    });
  }

  async function runRecipeMutation<T>(
    recipeId: string,
    mutate: () => Promise<RecipeApiResult<T>>,
    successMessage: (data: T) => string,
  ) {
    setPendingIds((prev) => ({ ...prev, [recipeId]: true }));
    setFeedback(null);

    const res = await mutate();
    setPendingIds((prev) => ({ ...prev, [recipeId]: false }));

    if (!res.ok) {
      setFeedback(feedbackFromFailure(res));
      return;
    }

    setFeedback({
      kind: "success",
      message: successMessage(res.data),
    });
    await fetchCookbook(
      { ...query, query: searchInput.trim() },
      { preserveStatus: true },
    );
  }

  function handleToggleFavorite(recipe: Recipe) {
    const nextFavorite = !recipe.isFavorite;
    return runRecipeMutation(
      recipe.id,
      () => setCookbookFavoriteRequest(recipe.id, nextFavorite),
      () =>
        nextFavorite
          ? `Favorited "${recipe.title}".`
          : `Removed "${recipe.title}" from favorites.`,
    );
  }

  function handleTogglePublished(recipe: Recipe) {
    const nextPublic = !recipe.isPublic;
    return runRecipeMutation(
      recipe.id,
      () => setCookbookPublishedRequest(recipe.id, nextPublic),
      (data) =>
        formatPublishStatusMessage(recipe.title, Boolean(data.recipe.isPublic)),
    );
  }

  function handleRemoveRecipe(recipe: Recipe) {
    return runRecipeMutation(
      recipe.id,
      () => removeCookbookRecipeRequest(recipe.id),
      () => `Removed "${recipe.title}" from your Cookbook.`,
    );
  }

  const currentCookbookParams = buildCookbookSearchParams(query).toString();
  const currentCookbookPath = currentCookbookParams
    ? `/cookbook?${currentCookbookParams}`
    : "/cookbook";
  const signInHref = buildLoginRedirectUrl(currentCookbookPath);

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    query.source !== "all" ||
    query.favoritesOnly;

  return (
    <div className="space-y-6">
      <header className="oak-bevel rounded-sm p-5 text-parchment-hi sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
              Cookbook
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
              Your personal kitchen library of saved recipes, custom dishes, and
              AI Chef creations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/cookbook/new"
              className={buttonVariants({ variant: "sage", size: "sm" })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Recipe
            </Link>
            <Link
              href="/cookbook/import"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Import Recipe
            </Link>
            <Link
              href="/catalog"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Browse Catalog
            </Link>
          </div>
        </div>
      </header>

      <section
        aria-label="Search and filter Cookbook"
        className="space-y-4 rounded-sm border-2 border-bark bg-parchment p-4 shadow-[0_3px_0_0_rgba(74,31,10,0.18)] sm:p-5"
      >
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Label htmlFor="cookbook-search" className="sr-only">
              Search Cookbook
            </Label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              id="cookbook-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search your Cookbook by title, ingredient, or author..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit">Search</Button>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                onClick={handleResetFilters}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Clear filters
              </Button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-bark/15 pt-4">
          <div
            role="group"
            aria-label="Filter Cookbook by source"
            className="flex flex-wrap items-center gap-1.5"
          >
            {COOKBOOK_SOURCE_FILTERS.map((source) => {
              const active = query.source === source;
              const count = getSourceCount(result.counts, source);
              return (
                <Button
                  key={source}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  aria-pressed={active}
                  onClick={() => handleSourceChange(source)}
                >
                  {COOKBOOK_SOURCE_FILTER_LABELS[source]} ({count})
                </Button>
              );
            })}
          </div>

          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border-2 border-bark bg-parchment-hi px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-honey sm:min-h-9">
            <input
              type="checkbox"
              checked={query.favoritesOnly}
              onChange={handleFavoritesFilterToggle}
              className="h-4 w-4 rounded border-bark accent-primary"
            />
            <span>Favorites only ({result.counts.favorites})</span>
          </label>
        </div>
      </section>

      {!isLoading && feedback && feedback.kind !== "success" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark bg-honey px-4 py-3 text-sm font-medium text-ink shadow-[0_2px_0_0_rgba(74,31,10,0.16)]"
        >
          <span>{feedback.message}</span>
          {feedback.kind === "auth" && (
            <Link href={signInHref} className={buttonVariants({ size: "sm" })}>
              Sign in
            </Link>
          )}
        </div>
      )}

      {!isLoading && feedback && feedback.kind === "success" && (
        <div
          role="status"
          className="rounded-sm border-2 border-bark bg-sage-tint px-4 py-3 text-sm font-medium text-ink shadow-[0_2px_0_0_rgba(74,31,10,0.16)]"
        >
          {feedback.message}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
        <p>
          Showing {result.items.length} of {result.counts.all} Cookbook{" "}
          {result.counts.all === 1 ? "Recipe" : "Recipes"}
        </p>

        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2 font-medium text-ink"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Updating Cookbook...</span>
          </div>
        )}
      </div>

      {result.counts.all === 0 ? (
        <Card surface="pinned" className="px-6 py-12 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <h2 className="font-display text-2xl font-bold text-ink">
              Your Cookbook is empty
            </h2>
            <p className="text-sm leading-relaxed text-ink-muted">
              Save any recipe from the Catalog or write your own to start
              building your personal library.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                href="/cookbook/new"
                className={buttonVariants({ variant: "sage" })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Recipe
              </Link>
              <Link
                href="/catalog"
                className={buttonVariants({ variant: "outline" })}
              >
                Browse Catalog
              </Link>
            </div>
          </div>
        </Card>
      ) : result.items.length === 0 ? (
        <Card surface="pinned" className="px-6 py-12 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <h2 className="font-display text-2xl font-bold text-ink">
              No Cookbook Recipes match your current filters
            </h2>
            <p className="text-sm leading-relaxed text-ink-muted">
              Try switching source tabs, clearing the favorites toggle, or
              broadening your search keywords.
            </p>
            {hasActiveFilters && (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleResetFilters}
                >
                  Reset filters
                </Button>
              </div>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {result.items.map((recipe) => (
            <CookbookRecipeCard
              key={recipe.id}
              recipe={recipe}
              busy={Boolean(pendingIds[recipe.id])}
              onToggleFavorite={handleToggleFavorite}
              onTogglePublished={handleTogglePublished}
              onRemove={handleRemoveRecipe}
            />
          ))}
        </div>
      )}
    </div>
  );
}
