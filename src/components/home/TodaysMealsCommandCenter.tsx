"use client";

import * as React from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { LedgerDigits } from "@/components/ui/LedgerDigits";
import { MealSlotPixelIcon } from "@/components/ui/MealSlotPixelIcon";
import { SectionPixelIcon } from "@/components/ui/SectionPixelIcon";
import type {
  MealSlot,
  NutritionGoal,
  PlannedMeal,
} from "@/lib/domain/types";
import {
  computeMealMacros,
  summarizeDailyMacros,
  toLocalDateString,
} from "@/lib/planner/meal-plan";
import { fetchPlannedMealsRequest } from "@/lib/planner/planner-client";
import { MEAL_SLOTS, MEAL_SLOT_LABELS } from "@/lib/recipes/catalog";
import { cn } from "@/lib/utils";

export interface TodaysMealsCommandCenterProps {
  initialMeals: PlannedMeal[];
  initialServerDate: string;
  nutritionGoal: NutritionGoal | null;
}

function formatMultiplier(multiplier: number): string {
  const rounded = Math.round(multiplier * 100) / 100;
  return `${rounded}x`;
}

function getMealRecipeHref(meal: PlannedMeal): string {
  return meal.recipe.ownerId === meal.userId
    ? `/cookbook/${meal.recipe.id}`
    : `/catalog/${meal.recipe.id}`;
}

function formatShortLocalDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return dateStr;
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function TodaysMealsCommandCenter({
  initialMeals,
  initialServerDate,
  nutritionGoal,
}: TodaysMealsCommandCenterProps) {
  const [meals, setMeals] = React.useState<PlannedMeal[]>(initialMeals);
  const [activeDate, setActiveDate] = React.useState<string>(initialServerDate);

  React.useEffect(() => {
    const clientLocalDate = toLocalDateString(new Date());
    if (clientLocalDate === initialServerDate) {
      return;
    }

    const controller = new AbortController();

    fetchPlannedMealsRequest(
      { startDate: clientLocalDate, endDate: clientLocalDate },
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) {
        setMeals(result.data.meals);
        setActiveDate(clientLocalDate);
      }
    });

    return () => controller.abort();
  }, [initialServerDate]);

  const totals = React.useMemo(() => summarizeDailyMacros(meals), [meals]);
  const plannedCalories = Math.round(totals.calories);
  const calorieTarget = nutritionGoal?.calories ?? null;
  const isOverCalories =
    calorieTarget !== null && plannedCalories > calorieTarget;
  const calorieProgressPct =
    calorieTarget !== null && calorieTarget > 0
      ? Math.min(100, Math.round((plannedCalories / calorieTarget) * 100))
      : calorieTarget === 0 && plannedCalories === 0
        ? 100
        : 0;

  return (
    <section
      aria-label="Today's Meals and Nutrition Goal"
      className="rounded-sm border-2 border-bark bg-honey/85 shadow-[0_4px_0_0_rgba(74,31,10,0.2)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bark/20 px-4 py-3.5 sm:px-6">
        <div className="space-y-0.5">
          <h2 className="font-display text-2xl font-bold leading-none text-ink">
            Today&apos;s Meals
          </h2>
          <p className="text-xs text-ink-muted">
            {formatShortLocalDate(activeDate)} across your Meal Slots
          </p>
        </div>

        <LedgerDigits value={plannedCalories} unit="kcal" />
      </div>

      <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-12">
        {/* Scheduled Meals across the 4 Meal Slots */}
        <ul className="divide-y divide-bark/15 rounded-sm border-2 border-bark bg-parchment-hi lg:col-span-7">
          {MEAL_SLOTS.map((slot: MealSlot) => {
            const slotMeals = meals.filter((meal) => meal.mealSlot === slot);

            return (
              <li
                key={slot}
                className="flex items-start gap-3 px-3.5 py-2.5 text-sm"
              >
                <span className="recessed-slot mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm">
                  <MealSlotPixelIcon slot={slot} />
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  <span className="block text-xs font-semibold text-ink-muted">
                    {MEAL_SLOT_LABELS[slot]}
                  </span>

                  {slotMeals.length > 0 ? (
                    <ul className="space-y-1">
                      {slotMeals.map((meal) => {
                        const mealMacros = computeMealMacros(meal);
                        return (
                          <li
                            key={meal.id}
                            className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2"
                          >
                            <Link
                              href={getMealRecipeHref(meal)}
                              className="min-w-0 break-words font-semibold text-ink hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                            >
                              {meal.recipe.title}
                            </Link>
                            <span className="shrink-0 text-xs text-ink-muted">
                              {formatMultiplier(meal.servingsMultiplier)}
                              {meal.recipe.nutritionPerServing && (
                                <span className="ml-2 font-pixel text-[11px] font-bold text-crimson">
                                  {Math.round(mealMacros.calories)} kcal
                                </span>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <Link
                      href={`/planner?slot=${slot}`}
                      className="inline-block text-xs font-medium text-primary hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                    >
                      Schedule {MEAL_SLOT_LABELS[slot]} in Meal Planner
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {/* Nutrition Goal & Daily Macro Summary */}
        <div className="flex flex-col justify-between gap-4 rounded-sm border border-bark/25 bg-parchment/75 p-4 lg:col-span-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-ink">
                Nutrition Goal
              </h3>
              <Link
                href="/health"
                className="text-xs font-semibold text-primary hover:text-ink hover:underline"
              >
                {nutritionGoal ? "View in Health" : "Set targets"}
              </Link>
            </div>

            {nutritionGoal ? (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-medium text-ink-muted">
                    Daily calories
                  </span>
                  <span
                    className={cn(
                      "font-pixel text-[11px] font-bold",
                      isOverCalories ? "text-crimson" : "text-ink",
                    )}
                  >
                    {plannedCalories} / {nutritionGoal.calories} kcal
                  </span>
                </div>
                <div className="recessed-slot relative h-3.5 w-full overflow-hidden rounded-sm">
                  <div
                    className={cn(
                      "h-full transition-all",
                      isOverCalories ? "bg-crimson" : "bg-sage",
                    )}
                    style={{ width: `${calorieProgressPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-ink-muted">
                No daily Nutrition Goal saved yet. Set targets in Health to
                track calories and macros against your plan.
              </p>
            )}

            <dl className="grid grid-cols-3 gap-2.5 border-t border-bark/15 pt-3 text-xs">
              <div className="min-w-0">
                <dt className="text-ink-muted">Protein</dt>
                <dd className="mt-0.5 font-semibold text-ink">
                  {Math.round(totals.proteinG)}g
                  {nutritionGoal ? (
                    <span className="block font-normal text-ink-muted sm:inline">
                      {" "}
                      / {nutritionGoal.proteinG}g
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-ink-muted">Carbs</dt>
                <dd className="mt-0.5 font-semibold text-ink">
                  {Math.round(totals.carbsG)}g
                  {nutritionGoal ? (
                    <span className="block font-normal text-ink-muted sm:inline">
                      {" "}
                      / {nutritionGoal.carbsG}g
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-ink-muted">Fat</dt>
                <dd className="mt-0.5 font-semibold text-ink">
                  {Math.round(totals.fatG)}g
                  {nutritionGoal ? (
                    <span className="block font-normal text-ink-muted sm:inline">
                      {" "}
                      / {nutritionGoal.fatG}g
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-bark/15 pt-3">
            <Link
              href="/planner"
              className={cn(
                buttonVariants({ variant: "sage", size: "sm" }),
                "gap-1.5",
              )}
            >
              <SectionPixelIcon section="planner" className="h-3.5 w-3.5" />
              Meal Planner
            </Link>
            <Link
              href="/grocery-list"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "gap-1.5",
              )}
            >
              <SectionPixelIcon section="grocery-list" className="h-3.5 w-3.5" />
              Grocery List
            </Link>
            <Link
              href="/ai-chef"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "gap-1.5",
              )}
            >
              <SectionPixelIcon section="ai-chef" className="h-3.5 w-3.5" />
              AI Chef
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
