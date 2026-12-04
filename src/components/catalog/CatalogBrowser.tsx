"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  Loader2,
  Search,
  Shuffle,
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
  CatalogPageResult,
  MealSlot,
  Recipe,
} from "@/lib/domain/types";
import {
  buildCatalogSearchParams,
  DEFAULT_CATALOG_PAGE_SIZE,
  formatCatalogTagLabel,
  MEAL_SLOT_LABELS,
  type NormalizedCatalogQuery,
} from "@/lib/recipes/catalog";
import {
  getCatalogAttributionLabel,
  getRecipeSourceLabel,
} from "@/lib/recipes/cookbook";
import {
  type RecipeFeedback,
  toggleCatalogSaveRequest,
} from "@/lib/recipes/cookbook-client";
import { cn } from "@/lib/utils";

export interface CatalogBrowserProps {
  initialResult: CatalogPageResult;
  initialQuery: NormalizedCatalogQuery;
  isAuthenticated?: boolean;
  initialSavedMap?: Record<string, string>;
}

interface CheckboxChipGroupProps<T extends string> {
  legend: string;
  options: readonly T[];
  selected: readonly T[];
  formatLabel: (value: T) => string;
  onToggle: (value: T) => void;
}

function CheckboxChipGroup<T extends string>({
  legend,
  options,
  selected,
  formatLabel,
  onToggle,
}: CheckboxChipGroupProps<T>) {
  const selectedSet = new Set<string>(selected);

  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const checked = selectedSet.has(option);
          return (
            <label
              key={option}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1",
                checked
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-accent",
              )}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(option)}
                className="h-3.5 w-3.5 rounded border-border accent-primary"
              />
              <span>{formatLabel(option)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function toggleArrayValue<T extends string>(items: readonly T[], value: T): T[] {
  return items.includes(value)
    ? items.filter((item) => item !== value)
    : [...items, value];
}

export function CatalogBrowser({
  initialResult,
  initialQuery,
  isAuthenticated = false,
  initialSavedMap = {},
}: CatalogBrowserProps) {
  const [result, setResult] = React.useState<CatalogPageResult>(initialResult);
  const [query, setQuery] = React.useState<NormalizedCatalogQuery>(initialQuery);
  const [searchInput, setSearchInput] = React.useState(initialQuery.query);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [savedMap, setSavedMap] =
    React.useState<Record<string, string>>(initialSavedMap);
  const [savingIds, setSavingIds] = React.useState<Record<string, boolean>>({});
  const [saveFeedback, setSaveFeedback] = React.useState<RecipeFeedback | null>(
    null,
  );

  const abortRef = React.useRef<AbortController | null>(null);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSubmittedSearchRef = React.useRef(initialQuery.query);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const fetchCatalog = React.useCallback(
    async (nextQuery: NormalizedCatalogQuery) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setQuery(nextQuery);
      setIsLoading(true);
      setErrorMessage(null);

      const params = buildCatalogSearchParams(nextQuery);
      const queryString = params.toString();
      const apiUrl = queryString ? `/api/catalog?${queryString}` : "/api/catalog";
      const pageUrl = queryString ? `/catalog?${queryString}` : "/catalog";

      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", pageUrl);
      }

      try {
        const response = await fetch(apiUrl, {
          cache: "no-store",
          signal: controller.signal,
        });

        const payload = (await response.json()) as CatalogPageResult & {
          error?: { message?: string };
        };

        if (!response.ok) {
          setErrorMessage(
            payload.error?.message || "Unable to load Catalog recipes right now.",
          );
          return;
        }

        setResult(payload);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setErrorMessage("Unable to reach the Catalog service. Please try again.");
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  React.useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === lastSubmittedSearchRef.current) {
      return;
    }

    debounceRef.current = setTimeout(() => {
      lastSubmittedSearchRef.current = trimmed;
      void fetchCatalog({
        ...query,
        query: trimmed,
        page: 1,
      });
    }, 250);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [searchInput, query, fetchCatalog]);

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    lastSubmittedSearchRef.current = trimmed;
    void fetchCatalog({
      ...query,
      query: trimmed,
      page: 1,
    });
  }

  function handleToggleDiet(diet: string) {
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      diets: toggleArrayValue(query.diets, diet),
      page: 1,
    });
  }

  function handleToggleIntolerance(intolerance: string) {
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      intolerances: toggleArrayValue(query.intolerances, intolerance),
      page: 1,
    });
  }

  function handleToggleMealSlot(slot: MealSlot) {
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      mealSlots: toggleArrayValue(query.mealSlots, slot),
      page: 1,
    });
  }

  function handleCuisineChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const selected = event.target.value;
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      cuisines: selected ? [selected] : [],
      page: 1,
    });
  }

  function handlePageChange(nextPage: number) {
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      page: nextPage,
    });
  }

  function handleResetFilters() {
    lastSubmittedSearchRef.current = "";
    setSearchInput("");
    void fetchCatalog({
      query: "",
      diets: [],
      intolerances: [],
      cuisines: [],
      mealSlots: [],
      page: 1,
      pageSize: query.pageSize || DEFAULT_CATALOG_PAGE_SIZE,
    });
  }

  function handleShufflePicks() {
    void fetchCatalog({
      query: "",
      diets: [],
      intolerances: [],
      cuisines: [],
      mealSlots: [],
      page: 1,
      pageSize: query.pageSize || DEFAULT_CATALOG_PAGE_SIZE,
    });
  }

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    query.diets.length > 0 ||
    query.intolerances.length > 0 ||
    query.cuisines.length > 0 ||
    query.mealSlots.length > 0;

  const startItem =
    result.totalCount === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const endItem = Math.min(result.totalCount, result.page * result.pageSize);
  const selectedCuisine = query.cuisines[0] ?? "";
  const currentCatalogQueryString = buildCatalogSearchParams(query).toString();
  const currentCatalogPath = currentCatalogQueryString
    ? `/catalog?${currentCatalogQueryString}`
    : "/catalog";
  const signInHref = buildLoginRedirectUrl(currentCatalogPath);

  async function handleToggleSave(recipe: Recipe) {
    if (!isAuthenticated) {
      setSaveFeedback({
        kind: "auth",
        message: "Sign in to save recipes to your Cookbook.",
      });
      return;
    }

    setSavingIds((prev) => ({ ...prev, [recipe.id]: true }));
    setSaveFeedback(null);

    const outcome = await toggleCatalogSaveRequest(recipe, savedMap[recipe.id]);
    setSavingIds((prev) => ({ ...prev, [recipe.id]: false }));
    setSaveFeedback(outcome.feedback);

    if (outcome.ok) {
      setSavedMap((prev) => {
        const next = { ...prev };
        if (outcome.nextSavedId) {
          next[recipe.id] = outcome.nextSavedId;
        } else {
          delete next[recipe.id];
        }
        return next;
      });
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">Catalog</h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          Explore curated and community Published Recipes by keyword, diet,
          intolerance exclusions, cuisine, and Meal Slot.
        </p>
      </header>

      <section
        aria-label="Search and filter Catalog"
        className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
      >
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Label htmlFor="catalog-search" className="sr-only">
              Search Catalog
            </Label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="catalog-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search recipes, ingredients, or cuisines..."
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

        <div className="grid gap-4 border-t border-border pt-4 md:grid-cols-2">
          <CheckboxChipGroup
            legend="Meal Slot"
            options={result.facets.mealSlots}
            selected={query.mealSlots}
            formatLabel={(slot) => MEAL_SLOT_LABELS[slot]}
            onToggle={handleToggleMealSlot}
          />

          <div className="space-y-2">
            <Label
              htmlFor="catalog-cuisine"
              className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Cuisine
            </Label>
            <select
              id="catalog-cuisine"
              value={selectedCuisine}
              onChange={handleCuisineChange}
              className="flex h-9 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-xs"
            >
              <option value="">All cuisines</option>
              {result.facets.cuisines.map((cuisine) => (
                <option key={cuisine} value={cuisine}>
                  {cuisine}
                </option>
              ))}
            </select>
          </div>

          <CheckboxChipGroup
            legend="Diets"
            options={result.facets.diets}
            selected={query.diets}
            formatLabel={formatCatalogTagLabel}
            onToggle={handleToggleDiet}
          />

          <CheckboxChipGroup
            legend="Exclude intolerances"
            options={result.facets.intolerances}
            selected={query.intolerances}
            formatLabel={formatCatalogTagLabel}
            onToggle={handleToggleIntolerance}
          />
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>
          {result.totalCount === 0
            ? "Showing 0 Recipes"
            : result.mode === "random_picks"
              ? `Showing ${result.items.length} random picks of ${result.totalCount} Recipes`
              : `Showing ${startItem}\u2013${endItem} of ${result.totalCount} Recipes`}
        </p>

        <div className="flex items-center gap-3">
          {result.mode === "random_picks" && result.totalCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading}
              onClick={handleShufflePicks}
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              Shuffle Picks
            </Button>
          )}

          {isLoading && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 font-medium text-foreground"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading Catalog recipes...</span>
            </div>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <span>{errorMessage}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchCatalog(query)}
          >
            Retry
          </Button>
        </div>
      )}

      {!isLoading && saveFeedback && saveFeedback.kind !== "success" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/60 px-4 py-3 text-sm text-foreground"
        >
          <span>{saveFeedback.message}</span>
          {saveFeedback.kind === "auth" && (
            <Link href={signInHref} className={buttonVariants({ size: "sm" })}>
              Sign in
            </Link>
          )}
        </div>
      )}

      {!isLoading && saveFeedback && saveFeedback.kind === "success" && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span>{saveFeedback.message}</span>
          <Link
            href="/cookbook"
            className="font-medium underline underline-offset-4"
          >
            View Cookbook
          </Link>
        </div>
      )}

      <div aria-busy={isLoading}>
        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Card key={index} className="overflow-hidden">
                <div className="aspect-[16/10] animate-pulse bg-muted" />
                <CardHeader className="space-y-2">
                  <div className="h-4 w-24 animate-pulse rounded bg-muted" />
                  <div className="h-5 w-3/4 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-full animate-pulse rounded bg-muted" />
                </CardHeader>
              </Card>
            ))}
          </div>
        ) : result.items.length === 0 ? (
          <Card className="p-8 text-center">
            <div className="mx-auto max-w-md space-y-3">
              <h2 className="text-lg font-semibold">
                No Catalog Recipes match your current filters
              </h2>
              <p className="text-sm text-muted-foreground">
                Try clearing some dietary filters, removing intolerance
                exclusions, or searching for a broader ingredient.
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
              const detailHref = `/catalog/${recipe.id}`;
              const isSaved = Boolean(savedMap[recipe.id]);
              const isSaving = Boolean(savingIds[recipe.id]);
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
                      {recipe.source !== "curated" && (
                        <Badge variant="outline">
                          {getRecipeSourceLabel(recipe)}
                        </Badge>
                      )}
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
                        href={detailHref}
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
                    <div className="flex flex-wrap gap-1.5">
                      {recipe.cuisines.map((cuisine) => (
                        <Badge key={cuisine} variant="outline">
                          {cuisine}
                        </Badge>
                      ))}
                      {recipe.dietTags.slice(0, 2).map((diet) => (
                        <Badge key={diet} variant="secondary">
                          {formatCatalogTagLabel(diet)}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        {getCatalogAttributionLabel(recipe)}
                      </span>
                      {recipe.nutritionPerServing && (
                        <span>
                          {recipe.nutritionPerServing.calories} kcal / serving
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                      <div className="relative z-10 flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={isSaved ? "secondary" : "outline"}
                          aria-label={`${isSaved ? "Saved" : "Save"} ${recipe.title}`}
                          aria-pressed={isSaved}
                          disabled={isSaving}
                          className="h-7 px-2.5 text-xs"
                          onClick={() => void handleToggleSave(recipe)}
                        >
                          {isSaved ? (
                            <BookmarkCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <Bookmark
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {isSaving ? "Saving..." : isSaved ? "Saved" : "Save"}
                          </span>
                        </Button>
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          View
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {result.mode === "search" && result.totalPages > 1 && (
        <nav
          aria-label="Catalog pagination"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={result.page <= 1 || isLoading}
            onClick={() => handlePageChange(result.page - 1)}
          >
            Previous
          </Button>

          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from({ length: result.totalPages }).map((_, idx) => {
              const pageNumber = idx + 1;
              const isCurrent = pageNumber === result.page;
              return (
                <Button
                  key={pageNumber}
                  type="button"
                  variant={isCurrent ? "default" : "outline"}
                  size="sm"
                  aria-current={isCurrent ? "page" : undefined}
                  aria-label={`Page ${pageNumber}`}
                  disabled={isLoading}
                  onClick={() => handlePageChange(pageNumber)}
                >
                  {pageNumber}
                </Button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={result.page >= result.totalPages || isLoading}
            onClick={() => handlePageChange(result.page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
