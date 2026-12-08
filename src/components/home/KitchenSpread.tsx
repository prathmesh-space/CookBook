"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { HomeDishImage } from "@/components/home/HomeDishImage";
import { buttonVariants } from "@/components/ui/button";
import { MealSlotPixelIcon } from "@/components/ui/MealSlotPixelIcon";
import type { MealSlot, Recipe } from "@/lib/domain/types";
import {
  formatCatalogTagLabel,
  MEAL_SLOTS,
  MEAL_SLOT_LABELS,
} from "@/lib/recipes/catalog";
import {
  clampServings,
  formatCulinaryAmount,
  MAX_SERVINGS,
  MIN_SERVINGS,
  scaleIngredients,
} from "@/lib/recipes/scaling";
import { computeTotalMinutes } from "@/lib/recipes/timing";
import { cn } from "@/lib/utils";

export interface KitchenSpreadProps {
  recipes: Recipe[];
  isAuthenticated: boolean;
}

type SlotFilter = "all" | MealSlot;

const SLOT_FILTERS: readonly { id: SlotFilter; label: string }[] = [
  { id: "all", label: "All" },
  ...MEAL_SLOTS.map((slot) => ({
    id: slot,
    label: MEAL_SLOT_LABELS[slot],
  })),
];

const MAX_PREVIEW_INGREDIENTS = 6;

export function KitchenSpread({
  recipes,
  isAuthenticated,
}: KitchenSpreadProps) {
  const [activeSlot, setActiveSlot] = React.useState<SlotFilter>("all");
  const [slotOffset, setSlotOffset] = React.useState(0);
  const [servingsByRecipeId, setServingsByRecipeId] = React.useState<
    Record<string, number>
  >({});

  const filteredRecipes = React.useMemo(() => {
    if (activeSlot === "all") return recipes;
    const matches = recipes.filter((r) => r.mealSlots.includes(activeSlot));
    return matches.length > 0 ? matches : recipes;
  }, [activeSlot, recipes]);

  const activeIndex =
    filteredRecipes.length > 0 ? slotOffset % filteredRecipes.length : 0;
  const activeRecipe: Recipe | null =
    filteredRecipes.length > 0 ? filteredRecipes[activeIndex] ?? null : null;

  const baseServings = activeRecipe ? clampServings(activeRecipe.servings) : 1;
  const targetServings = activeRecipe
    ? (servingsByRecipeId[activeRecipe.id] ?? baseServings)
    : 1;
  const isScaled = activeRecipe !== null && targetServings !== baseServings;

  const scaledIngredients = React.useMemo(() => {
    if (!activeRecipe) return [];
    return scaleIngredients(
      activeRecipe.ingredients,
      activeRecipe.servings,
      targetServings,
    );
  }, [activeRecipe, targetServings]);

  const visibleIngredients = scaledIngredients.slice(0, MAX_PREVIEW_INGREDIENTS);
  const remainingCount = Math.max(
    0,
    scaledIngredients.length - visibleIngredients.length,
  );

  function handleSelectSlot(slot: SlotFilter) {
    setActiveSlot(slot);
    setSlotOffset(0);
  }

  function handlePrevDish() {
    if (filteredRecipes.length <= 1) return;
    setSlotOffset(
      (prev) => (prev - 1 + filteredRecipes.length) % filteredRecipes.length,
    );
  }

  function handleNextDish() {
    if (filteredRecipes.length <= 1) return;
    setSlotOffset((prev) => (prev + 1) % filteredRecipes.length);
  }

  function updateRecipeServings(nextValue: number) {
    if (!activeRecipe) return;
    const clamped = clampServings(nextValue);
    setServingsByRecipeId((prev) => ({
      ...prev,
      [activeRecipe.id]: clamped,
    }));
  }

  const totalMinutes = activeRecipe
    ? computeTotalMinutes(activeRecipe.prepMinutes, activeRecipe.cookMinutes)
    : null;

  return (
    <section aria-label="Open Catalog Recipe Book">
      {/* Pixel Folder Tab Strip & Page Stepper */}
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div
          role="tablist"
          aria-label="Filter spotlight dish by Meal Slot"
          className="relative z-10 -mb-[2px] flex min-w-0 max-w-full flex-1 flex-nowrap items-end gap-1 overflow-x-auto"
        >
          {SLOT_FILTERS.map((slot) => {
            const isActive = activeSlot === slot.id;
            return (
              <button
                key={slot.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectSlot(slot.id)}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-sm border-2 border-bark px-2.5 py-2 font-display text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-0 sm:px-3.5 sm:py-1.5 sm:text-sm",
                  isActive
                    ? "border-b-parchment-hi bg-parchment-hi text-ink"
                    : "bg-sand-slot/75 text-ink-muted hover:bg-honey hover:text-ink",
                )}
              >
                <MealSlotPixelIcon slot={slot.id} className="h-3.5 w-3.5" />
                <span>{slot.label}</span>
              </button>
            );
          })}
        </div>

        {filteredRecipes.length > 1 && (
          <div className="mb-1.5 flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous dish"
              onClick={handlePrevDish}
              className="pixel-keycap inline-flex h-11 w-11 items-center justify-center rounded-sm bg-amber text-ink hover:bg-amber/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-7 sm:w-7"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-11 text-center font-pixel text-[11px] font-bold text-ink">
              {activeIndex + 1}/{filteredRecipes.length}
            </span>
            <button
              type="button"
              aria-label="Next dish"
              onClick={handleNextDish}
              className="pixel-keycap inline-flex h-11 w-11 items-center justify-center rounded-sm bg-amber text-ink hover:bg-amber/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-7 sm:w-7"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Open Two-Page Recipe Book */}
      <div className="rounded-sm rounded-tl-none border-2 border-bark bg-parchment-hi shadow-[0_4px_0_0_rgba(74,31,10,0.22)]">
        <div className="p-4 sm:p-6 lg:p-7">
          {activeRecipe ? (
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              {/* Left Page: Dish Photography & Walnut Per-Serving Plaque */}
              <div className="min-w-0 space-y-3 lg:col-span-5">
                <div className="recessed-slot rounded-sm p-1.5">
                  <HomeDishImage
                    src={activeRecipe.imageUrl}
                    alt={activeRecipe.title}
                    className="aspect-[16/10] rounded-sm"
                  />
                </div>

                <div className="walnut-plaque rounded-sm px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span>
                      {totalMinutes !== null ? `${totalMinutes} min` : "Quick prep"}
                    </span>
                    <span className="text-gold">
                      Base yield: {activeRecipe.servings}{" "}
                      {activeRecipe.servings === 1 ? "serving" : "servings"}
                    </span>
                  </div>

                  {activeRecipe.nutritionPerServing && (
                    <div className="mt-2 border-t border-parchment/15 pt-2">
                      <span className="block text-[11px] font-medium text-parchment/80">
                        Per serving
                      </span>
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4 sm:gap-2">
                        <div>
                          <dt className="text-[10px] text-parchment/75">
                            Calories
                          </dt>
                          <dd className="font-pixel text-[11px] font-bold text-gold">
                            {activeRecipe.nutritionPerServing.calories}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-parchment/75">
                            Protein
                          </dt>
                          <dd className="font-semibold text-parchment-hi">
                            {activeRecipe.nutritionPerServing.proteinG}g
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-parchment/75">
                            Carbs
                          </dt>
                          <dd className="font-semibold text-parchment-hi">
                            {activeRecipe.nutritionPerServing.carbsG}g
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-parchment/75">Fat</dt>
                          <dd className="font-semibold text-parchment-hi">
                            {activeRecipe.nutritionPerServing.fatG}g
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Page: Recipe Story, Tags & Live Scaled Ingredients */}
              <div className="min-w-0 space-y-4 lg:col-span-7">
                <div className="space-y-2">
                  <h2 className="font-display text-2xl font-bold leading-tight text-ink sm:text-3xl">
                    <Link
                      href={`/catalog/${activeRecipe.id}`}
                      className="hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                    >
                      {activeRecipe.title}
                    </Link>
                  </h2>

                  <p className="max-w-[65ch] text-sm leading-relaxed text-ink-muted">
                    {activeRecipe.summary}
                  </p>

                  {(activeRecipe.cuisines.length > 0 ||
                    activeRecipe.dietTags.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {activeRecipe.cuisines.slice(0, 1).map((cuisine) => (
                        <span
                          key={cuisine}
                          className="rounded-sm border border-bark bg-blueberry px-2 py-0.5 text-xs font-semibold text-parchment-hi"
                        >
                          {cuisine}
                        </span>
                      ))}
                      {activeRecipe.dietTags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-sm border border-bark/35 bg-honey/75 px-2 py-0.5 text-xs font-medium text-ink"
                        >
                          {formatCatalogTagLabel(tag)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Servings Scaling & Ingredient Sheet */}
                {activeRecipe.ingredients.length > 0 && (
                  <div className="space-y-3 border-t border-bark/15 pt-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <h3 className="font-display text-base font-bold text-ink">
                          Ingredients
                        </h3>
                        <span className="text-xs text-ink-muted">
                          {activeRecipe.ingredients.length} items
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-ink-muted">
                          Scale servings
                        </span>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Decrease servings"
                            disabled={targetServings <= MIN_SERVINGS}
                            onClick={() =>
                              updateRecipeServings(targetServings - 1)
                            }
                            className="pixel-keycap inline-flex h-11 w-11 items-center justify-center rounded-sm bg-parchment text-ink hover:bg-honey disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-7 sm:w-7"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span
                            aria-live="polite"
                            aria-label={`Scaled for ${targetServings} ${targetServings === 1 ? "serving" : "servings"}`}
                            className="min-w-8 text-center font-pixel text-xs font-bold text-ink"
                          >
                            {targetServings}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase servings"
                            disabled={targetServings >= MAX_SERVINGS}
                            onClick={() =>
                              updateRecipeServings(targetServings + 1)
                            }
                            className="pixel-keycap inline-flex h-11 w-11 items-center justify-center rounded-sm bg-parchment text-ink hover:bg-honey disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-7 sm:w-7"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        {isScaled && (
                          <button
                            type="button"
                            onClick={() => updateRecipeServings(baseServings)}
                            className="text-xs font-semibold text-primary hover:text-ink hover:underline"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm text-ink sm:grid-cols-2">
                      {visibleIngredients.map((item, idx) => {
                        const qty =
                          item.baseAmount > 0
                            ? formatCulinaryAmount(item.scaledAmount, item.unit)
                            : "";
                        const unit = item.unit.trim();
                        const name = item.name.trim();
                        return (
                          <li
                            key={`${activeRecipe.id}:${idx}:${item.name}`}
                            className="flex items-baseline gap-2"
                          >
                            <span
                              aria-hidden="true"
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-bark/60"
                            />
                            <span className="min-w-0 leading-snug">
                              {qty && (
                                <span className="font-semibold text-ink">
                                  {qty}
                                  {unit ? ` ${unit}` : ""}{" "}
                                </span>
                              )}
                              {!qty && unit && (
                                <span className="font-semibold text-ink">
                                  {unit}{" "}
                                </span>
                              )}
                              <span className="text-ink-muted">{name}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    {remainingCount > 0 && (
                      <p className="text-xs text-ink-muted">
                        <Link
                          href={`/catalog/${activeRecipe.id}`}
                          className="font-semibold text-primary hover:text-ink hover:underline"
                        >
                          +{remainingCount} more ingredient
                          {remainingCount === 1 ? "" : "s"} in full Recipe
                        </Link>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="recessed-slot rounded-sm p-6 text-sm text-ink">
              No Catalog Recipes are loaded yet. Visit the Catalog or create a
              Recipe in your Cookbook.
            </div>
          )}
        </div>

        {activeRecipe && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bark/15 bg-parchment/50 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={`/catalog/${activeRecipe.id}`}
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                Open Recipe
              </Link>
              <Link
                href={
                  activeSlot === "all"
                    ? "/catalog"
                    : `/catalog?slot=${activeSlot}`
                }
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Browse{" "}
                {activeSlot === "all"
                  ? "Catalog"
                  : MEAL_SLOT_LABELS[activeSlot]}
              </Link>
            </div>

            {isAuthenticated ? (
              <div className="flex items-center gap-4 text-xs font-semibold text-primary">
                <Link href="/cookbook" className="hover:text-ink hover:underline">
                  Open Cookbook
                </Link>
                <Link href="/ai-chef" className="hover:text-ink hover:underline">
                  Generate with AI Chef
                </Link>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Save snapshots, schedule Meals, and build Grocery Lists —{" "}
                <Link
                  href="/login"
                  className="font-semibold text-primary hover:text-ink hover:underline"
                >
                  Sign in to start
                </Link>
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
