"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  Clock,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import { MealSlotPixelIcon } from "@/components/ui/MealSlotPixelIcon";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardDescription,
} from "@/components/ui/card";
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
  getPaginationItems,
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
  showIcons?: boolean;
}

function CheckboxChipGroup<T extends string>({
  legend,
  options,
  selected,
  formatLabel,
  onToggle,
  showIcons = false,
}: CheckboxChipGroupProps<T>) {
  const selectedSet = new Set<string>(selected);

  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">{legend}</legend>
      {!showIcons && (
        <span
          aria-hidden="true"
          className="mr-0.5 text-xs font-semibold text-ink-muted"
        >
          {legend}:
        </span>
      )}
      {options.map((option) => {
        const checked = selectedSet.has(option);
        return (
          <label
            key={option}
            className={cn(
              "relative inline-flex cursor-pointer items-center gap-1.5 rounded-sm transition-colors focus-within:ring-2 focus-within:ring-amber",
              showIcons
                ? "pixel-keycap min-h-11 px-3 py-2 font-display text-sm font-semibold sm:min-h-0 sm:py-1.5"
                : "min-h-11 border px-3 py-2 text-xs font-medium sm:min-h-0 sm:px-2 sm:py-0.5",
              checked
                ? showIcons
                  ? "bg-amber text-ink"
                  : "border-bark bg-blueberry text-parchment-hi"
                : showIcons
                  ? "bg-parchment-hi text-ink-muted hover:bg-parchment hover:text-ink"
                  : "border-bark/30 bg-parchment/60 text-ink-muted hover:border-bark/60 hover:bg-parchment-hi hover:text-ink",
            )}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggle(option)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            {showIcons && <MealSlotPixelIcon slot={option as MealSlot} />}
            <span>{formatLabel(option)}</span>
          </label>
        );
      })}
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
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [savedMap, setSavedMap] =
    React.useState<Record<string, string>>(initialSavedMap);
  const [savingIds, setSavingIds] = React.useState<Record<string, boolean>>({});
  const [saveFeedback, setSaveFeedback] = React.useState<RecipeFeedback | null>(
    null,
  );
  const [isDietaryOpen, setIsDietaryOpen] = React.useState(false);

  const abortRef = React.useRef<AbortController | null>(null);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSubmittedSearchRef = React.useRef(initialQuery.query);
  const dietaryDropdownRef = React.useRef<HTMLDivElement | null>(null);
  const dietaryButtonRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (!isDietaryOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        dietaryDropdownRef.current &&
        !dietaryDropdownRef.current.contains(event.target as Node)
      ) {
        setIsDietaryOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsDietaryOpen(false);
        dietaryButtonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDietaryOpen]);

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

  function handleClearMealSlots() {
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      mealSlots: [],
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

  function handleClearDiets() {
    void fetchCatalog({
      ...query,
      query: searchInput.trim(),
      diets: [],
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
  const dietarySummaryLabel =
    query.diets.length === 0
      ? "Dietary: All"
      : query.diets.length === 1
        ? `Dietary: ${formatCatalogTagLabel(query.diets[0])}`
        : `Dietary: ${query.diets.length} selected`;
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
      {/* Page Header */}
      <header className="border-b-2 border-bark pb-4">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          Catalog
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted sm:text-base">
          Browse kitchen-tested and community recipes, filter by what you eat,
          or shuffle for tonight&apos;s dinner.
        </p>
      </header>

      {/* Search & Filter Panel */}
      <section
        aria-label="Search and filter Catalog"
        className="space-y-3.5 rounded-sm border-2 border-bark bg-honey p-4 shadow-[3px_3px_0_var(--mahogany)]"
      >
        {/* Top Row: Meal Slot Pixel Chips + Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-bark/25 pb-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleClearMealSlots}
              className={cn(
                "pixel-keycap inline-flex min-h-11 items-center gap-2 rounded-sm px-3 py-2 font-display text-sm font-bold transition-colors sm:min-h-0 sm:py-1.5",
                query.mealSlots.length === 0
                  ? "bg-amber text-ink"
                  : "bg-parchment-hi text-ink-muted hover:bg-parchment hover:text-ink",
              )}
            >
              <MealSlotPixelIcon slot="all" />
              <span>All Picks</span>
            </button>

            <CheckboxChipGroup
              legend="Meal Slot"
              options={result.facets.mealSlots}
              selected={query.mealSlots}
              formatLabel={(slot) => MEAL_SLOT_LABELS[slot]}
              onToggle={handleToggleMealSlot}
              showIcons
            />
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <Button
                type="button"
                variant="parchment"
                size="sm"
                onClick={handleResetFilters}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </Button>
            )}
          </div>
        </div>

        {/* Middle Row: Recessed Search Input + Cuisine + Dietary + Search Button */}
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-col items-stretch gap-2.5 lg:flex-row lg:items-center"
        >
          <div className="recessed-slot flex min-h-11 flex-1 items-center gap-2.5 rounded-sm px-3 focus-within:ring-2 focus-within:ring-amber sm:min-h-10">
            <Label htmlFor="catalog-search" className="sr-only">
              Search Catalog
            </Label>
            <Search
              className="h-4 w-4 shrink-0 text-ink"
              aria-hidden="true"
            />
            <input
              id="catalog-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search recipes, ingredients, or cuisines..."
              className="w-full bg-transparent text-base text-ink placeholder:text-ink-muted/80 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
            <div className="flex items-center">
              <Label htmlFor="catalog-cuisine" className="sr-only">
                Cuisine
              </Label>
              <select
                id="catalog-cuisine"
                value={selectedCuisine}
                onChange={handleCuisineChange}
                className="min-h-11 w-full rounded-sm border-2 border-bark bg-parchment-hi pl-3 pr-8 font-display text-base font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-10 sm:min-h-10 sm:w-auto sm:text-sm"
              >
                <option value="">Cuisine: All</option>
                {result.facets.cuisines.map((cuisine) => (
                  <option key={cuisine} value={cuisine}>
                    {cuisine}
                  </option>
                ))}
              </select>
            </div>

            <div ref={dietaryDropdownRef} className="relative flex items-center">
              <button
                ref={dietaryButtonRef}
                id="catalog-dietary-select"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isDietaryOpen}
                aria-label="Dietary Tags"
                onClick={() => setIsDietaryOpen((open) => !open)}
                className="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-sm border-2 border-bark bg-parchment-hi px-3 font-display text-base font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-10 sm:min-h-10 sm:w-auto sm:justify-start sm:text-sm"
              >
                <span className="truncate">{dietarySummaryLabel}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 transition-transform",
                    isDietaryOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>

              {isDietaryOpen && (
                <div
                  role="group"
                  aria-label="Dietary options"
                  className="absolute left-0 right-0 top-full z-30 mt-1 max-w-[calc(100vw-2rem)] rounded-sm border-2 border-bark bg-parchment-hi py-1 shadow-[3px_3px_0_var(--mahogany)] sm:right-auto sm:w-48"
                >
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm font-semibold text-ink hover:bg-parchment sm:min-h-0 sm:py-1.5">
                    <input
                      type="checkbox"
                      checked={query.diets.length === 0}
                      onChange={handleClearDiets}
                      className="h-4 w-4 rounded-xs border-bark accent-amber"
                    />
                    <span>Dietary: All</span>
                  </label>
                  {result.facets.diets.map((diet) => {
                    const checked = query.diets.includes(diet);
                    return (
                      <label
                        key={diet}
                        className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium text-ink hover:bg-parchment sm:min-h-0 sm:py-1.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleDiet(diet)}
                          className="h-4 w-4 rounded-xs border-bark accent-amber"
                        />
                        <span>{formatCatalogTagLabel(diet)}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <Button type="submit" variant="amber" className="w-full sm:w-auto">
              Search
            </Button>
          </div>
        </form>

        {/* Bottom Row: Compact Intolerances */}
        <div className="flex flex-col gap-2 border-t border-bark/20 pt-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
          <CheckboxChipGroup
            legend="Exclude intolerances"
            options={result.facets.intolerances}
            selected={query.intolerances}
            formatLabel={formatCatalogTagLabel}
            onToggle={handleToggleIntolerance}
          />
        </div>
      </section>

      {/* Results & View Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
        {result.totalCount === 0 ? (
          <p className="font-medium">Showing 0 Recipes</p>
        ) : result.mode !== "random_picks" ? (
          <p className="font-medium">
            {`Showing ${startItem}\u2013${endItem} of ${result.totalCount} Recipes`}
          </p>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          {isLoading && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 font-medium text-ink"
            >
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading Catalog recipes...</span>
            </div>
          )}

          {result.mode === "random_picks" && result.totalCount > 0 && (
            <Button
              type="button"
              variant="parchment"
              size="sm"
              disabled={isLoading}
              onClick={handleShufflePicks}
              className="font-pixel text-[11px] uppercase"
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              Shuffle Picks
            </Button>
          )}

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="icon"
              variant={viewMode === "grid" ? "amber" : "parchment"}
              aria-label="Grid view"
              aria-pressed={viewMode === "grid"}
              className="h-11 w-11 sm:h-8 sm:w-8"
              onClick={() => setViewMode("grid")}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={viewMode === "list" ? "amber" : "parchment"}
              aria-label="List view"
              aria-pressed={viewMode === "list"}
              className="h-11 w-11 sm:h-8 sm:w-8"
              onClick={() => setViewMode("list")}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark bg-crimson px-4 py-3 text-sm font-medium text-parchment-hi"
        >
          <span>{errorMessage}</span>
          <Button
            type="button"
            variant="parchment"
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark bg-honey px-4 py-3 text-sm text-ink"
        >
          <span>{saveFeedback.message}</span>
          {saveFeedback.kind === "auth" && (
            <Link
              href={signInHref}
              className={buttonVariants({ variant: "amber", size: "sm" })}
            >
              Sign in
            </Link>
          )}
        </div>
      )}

      {!isLoading && saveFeedback && saveFeedback.kind === "success" && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark bg-sage-tint px-4 py-3 text-sm text-ink"
        >
          <span>{saveFeedback.message}</span>
          <Link
            href="/cookbook"
            className="font-semibold text-secondary underline underline-offset-4"
          >
            View Cookbook
          </Link>
        </div>
      )}

      {/* Recipe Grid / List */}
      <div aria-busy={isLoading}>
        {isLoading ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Card key={index} className="overflow-hidden p-3.5">
                <div className="aspect-[16/10] animate-pulse rounded-sm border-2 border-bark/40 bg-sand-slot" />
                <div className="mt-3 space-y-2">
                  <div className="h-4 w-24 animate-pulse rounded-sm bg-honey" />
                  <div className="h-5 w-3/4 animate-pulse rounded-sm bg-honey" />
                  <div className="h-4 w-full animate-pulse rounded-sm bg-honey" />
                </div>
              </Card>
            ))}
          </div>
        ) : result.items.length === 0 ? (
          <Card surface="honey" className="p-8 text-center">
            <div className="mx-auto max-w-md space-y-3">
              <h2 className="font-display text-xl font-bold text-ink">
                No Catalog Recipes match your current filters
              </h2>
              <p className="text-sm text-ink-muted">
                Try clearing some dietary filters, removing intolerance
                exclusions, or searching for a broader ingredient.
              </p>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="amber"
                  onClick={handleResetFilters}
                >
                  Reset filters
                </Button>
              )}
            </div>
          </Card>
        ) : (
          <div
            className={cn(
              "grid gap-5",
              viewMode === "grid"
                ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
                : "grid-cols-1",
            )}
          >
            {result.items.map((recipe) => {
              const detailHref = `/catalog/${recipe.id}`;
              const isSaved = Boolean(savedMap[recipe.id]);
              const isSaving = Boolean(savingIds[recipe.id]);
              const inlineTags = [
                ...recipe.cuisines.slice(0, 1),
                ...recipe.dietTags.slice(0, 2).map(formatCatalogTagLabel),
              ];

              return (
                <Card
                  key={recipe.id}
                  className={cn(
                    "group relative flex justify-between gap-3 overflow-hidden p-3.5 shadow-[3px_3px_0_var(--mahogany)]",
                    viewMode === "grid"
                      ? "flex-col"
                      : "flex-col sm:flex-row sm:gap-5",
                  )}
                >
                  <div
                    className={cn(
                      "flex flex-1 flex-col gap-3",
                      viewMode === "list" && "sm:flex-row sm:gap-5",
                    )}
                  >
                    <div
                      className={cn(
                        "recessed-slot aspect-[16/10] w-full shrink-0 overflow-hidden rounded-sm",
                        viewMode === "list" && "sm:w-64",
                      )}
                    >
                      <RecipeCoverImage
                        src={recipe.imageUrl}
                        alt={recipe.title}
                        className="transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-2.5">
                      <div>
                        {(recipe.source !== "curated" ||
                          recipe.prepMinutes !== null) && (
                          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                            {recipe.source !== "curated" && (
                              <Badge variant="published" className="text-[10px]">
                                {getRecipeSourceLabel(recipe)}
                              </Badge>
                            )}
                            {recipe.prepMinutes !== null && (
                              <span className="ml-auto inline-flex items-center gap-1 text-xs tabular-nums text-ink-muted">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {recipe.prepMinutes} min
                              </span>
                            )}
                          </div>
                        )}

                        <h2 className="font-display text-base font-semibold leading-snug text-ink">
                          <Link
                            href={detailHref}
                            className="after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                          >
                            {recipe.title}
                          </Link>
                        </h2>

                        <CardDescription className="mt-1 line-clamp-2">
                          {recipe.summary}
                        </CardDescription>
                      </div>

                      {inlineTags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-pixel text-[11px] font-bold">
                          {inlineTags.map((tag, idx) => (
                            <span
                              key={tag}
                              className={cn(
                                "inline-flex items-center gap-2",
                                idx === 0 ? "text-ink" : "text-ink-muted",
                              )}
                            >
                              {idx > 0 && (
                                <span
                                  className="text-bark/30"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                              )}
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bark/15 pt-3 text-xs">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 break-words text-ink-muted">
                        {getCatalogAttributionLabel(recipe)}
                      </span>
                      {recipe.nutritionPerServing && (
                        <span className="whitespace-nowrap font-medium tabular-nums text-ink">
                          {recipe.nutritionPerServing.calories} kcal / serving
                        </span>
                      )}
                    </div>
                    <div className="relative z-10 flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`${isSaved ? "Saved" : "Save"} ${recipe.title}`}
                        aria-pressed={isSaved}
                        disabled={isSaving}
                        onClick={() => void handleToggleSave(recipe)}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm p-2 transition-transform active:scale-90 disabled:opacity-50 sm:min-h-8 sm:min-w-8 sm:p-1"
                      >
                        <svg
                          aria-hidden="true"
                          className="h-4 w-5"
                          shapeRendering="crispEdges"
                          viewBox="0 0 11 10"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path
                            d="M2 1h2v1h1v1h1v-1h1v-1h2v1h1v3h-1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-3h1z"
                            fill={isSaved ? "#A82419" : "none"}
                          />
                          <path
                            d="M2 0h2v1h-2z M7 0h2v1h-2z M1 1h1v1h-1z M4 1h1v1h-1z M6 1h1v1h-1z M9 1h1v1h-1z M0 2h1v3h-1z M5 2h1v1h-1z M10 2h1v3h-1z M1 5h1v1h-1z M9 5h1v1h-1z M2 6h1v1h-1z M8 6h1v1h-1z M3 7h1v1h-1z M7 7h1v1h-1z M4 8h1v1h-1z M6 8h1v1h-1z M5 9h1v1h-1z"
                            fill="#4A1F0A"
                          />
                        </svg>
                      </button>
                      <Link
                        href={detailHref}
                        className="inline-flex min-h-11 items-center whitespace-nowrap rounded-sm px-2.5 font-semibold text-primary hover:text-ink sm:min-h-8 sm:px-1.5"
                      >
                        View
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination */}
      {result.mode === "search" && result.totalPages > 1 && (
        <nav
          aria-label="Catalog pagination"
          className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-bark pt-4"
        >
          <Button
            type="button"
            variant="parchment"
            size="sm"
            disabled={result.page <= 1 || isLoading}
            onClick={() => handlePageChange(result.page - 1)}
          >
            Previous
          </Button>

          <div className="flex flex-wrap items-center gap-1.5">
            {getPaginationItems(result.page, result.totalPages).map(
              (item, idx) => {
                if (item === "ellipsis") {
                  return (
                    <span
                      key={`ellipsis-${idx}`}
                      aria-hidden="true"
                      className="select-none px-2 font-pixel text-xs text-ink-muted"
                    >
                      &hellip;
                    </span>
                  );
                }
                const isCurrent = item === result.page;
                return (
                  <Button
                    key={item}
                    type="button"
                    variant={isCurrent ? "amber" : "parchment"}
                    size="sm"
                    aria-current={isCurrent ? "page" : undefined}
                    aria-label={`Page ${item}`}
                    disabled={isLoading}
                    className="min-w-11 sm:min-w-9"
                    onClick={() => handlePageChange(item)}
                  >
                    {item}
                  </Button>
                );
              },
            )}
          </div>

          <Button
            type="button"
            variant="parchment"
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
