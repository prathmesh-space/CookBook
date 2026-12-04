"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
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
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildLoginRedirectUrl } from "@/lib/auth/routes";
import type {
  CookbookQuery,
  CookbookResult,
  CookbookSourceFilter,
  Recipe,
} from "@/lib/domain/types";
import { MEAL_SLOT_LABELS } from "@/lib/recipes/catalog";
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
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-bold tracking-tight">Cookbook</h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Your unified private library of saved snapshot copies, custom
            Recipes, and AI Chef creations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/cookbook/new"
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Recipe
          </Link>
          <Link
            href="/cookbook/import"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Import Recipe
          </Link>
          <Link
            href="/catalog"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Browse Catalog
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <section
        aria-label="Search and filter Cookbook"
        className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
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
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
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

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent">
            <input
              type="checkbox"
              checked={query.favoritesOnly}
              onChange={handleFavoritesFilterToggle}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            <span>Favorites only ({result.counts.favorites})</span>
          </label>
        </div>
      </section>

      {!isLoading && feedback && feedback.kind !== "success" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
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
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {feedback.message}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>
          Showing {result.items.length} of {result.counts.all} Cookbook{" "}
          {result.counts.all === 1 ? "Recipe" : "Recipes"}
        </p>

        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2 font-medium text-foreground"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Updating Cookbook...</span>
          </div>
        )}
      </div>

      {result.counts.all === 0 ? (
        <Card className="p-8 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <h2 className="text-lg font-semibold">Your Cookbook is empty</h2>
            <p className="text-sm text-muted-foreground">
              Save any curated or Published Recipe from the Catalog to build your
              personal snapshot library.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/cookbook/new"
                className={buttonVariants({ variant: "default" })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Recipe
              </Link>
              <Link
                href="/catalog"
                className={buttonVariants({ variant: "outline" })}
              >
                Browse Catalog
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Card>
      ) : result.items.length === 0 ? (
        <Card className="p-8 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <h2 className="text-lg font-semibold">
              No Cookbook Recipes match your current filters
            </h2>
            <p className="text-sm text-muted-foreground">
              Try switching source tabs, clearing the favorites toggle, or
              broadening your search keywords.
            </p>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                onClick={handleResetFilters}
              >
                Reset filters
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((recipe) => {
            const busy = Boolean(pendingIds[recipe.id]);
            return (
              <Card
                key={recipe.id}
                className="group relative flex flex-col overflow-hidden transition-shadow hover:shadow-sm"
              >
                <div className="aspect-[16/10] overflow-hidden bg-muted">
                  <RecipeCoverImage
                    src={recipe.imageUrl}
                    alt={recipe.title}
                    className="transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                </div>

                <CardHeader className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">
                      {getRecipeSourceLabel(recipe)}
                    </Badge>
                    {recipe.mealSlots.map((slot) => (
                      <Badge key={slot} variant="secondary">
                        {MEAL_SLOT_LABELS[slot]}
                      </Badge>
                    ))}
                    {recipe.prepMinutes !== null && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {recipe.prepMinutes} min
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-semibold leading-tight tracking-tight">
                    <Link
                      href={`/cookbook/${recipe.id}`}
                      className="after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {recipe.title}
                    </Link>
                  </h2>

                  <CardDescription className="line-clamp-2">
                    {recipe.summary}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">
                      {recipe.authorName
                        ? `By ${recipe.authorName}`
                        : "Personal Recipe"}
                    </span>
                    {recipe.nutritionPerServing && (
                      <span>{recipe.nutritionPerServing.calories} kcal</span>
                    )}
                  </div>

                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={recipe.isFavorite ? "secondary" : "outline"}
                        aria-label={`${recipe.isFavorite ? "Favorited" : "Favorite"} ${recipe.title}`}
                        aria-pressed={Boolean(recipe.isFavorite)}
                        disabled={busy}
                        onClick={() => void handleToggleFavorite(recipe)}
                      >
                        <Heart
                          className={
                            recipe.isFavorite
                              ? "h-3.5 w-3.5 fill-current"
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
                          onClick={() => void handleTogglePublished(recipe)}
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
                      onClick={() => void handleRemoveRecipe(recipe)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
