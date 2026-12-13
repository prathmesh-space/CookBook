"use client";

import * as React from "react";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  ShoppingBasket,
  Trash2,
} from "lucide-react";
import { NutritionGoalComparison } from "@/components/health/NutritionGoalComparison";
import { NutritionGoalForm } from "@/components/health/NutritionGoalForm";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ToastRegion, useToastQueue } from "@/components/ui/toast";
import { useMediaQuery } from "@/lib/use-media-query";
import type {
  CatalogPageResult,
  CookbookResult,
  MealSlot,
  NutritionGoal,
  PlannedMeal,
  Recipe,
} from "@/lib/domain/types";
import { addMealPlanToGroceryListRequest } from "@/lib/grocery/grocery-client";
import { fetchNutritionGoalRequest } from "@/lib/health/health-client";
import { evaluateNutritionAgainstGoal } from "@/lib/health/nutrition-goals";
import {
  addDaysToLocalDate,
  computeMealMacros,
  expandLocalDateRange,
  getMonthCalendarGrid,
  getWeekStrip,
  groupMealsByDateAndSlot,
  MAX_PLAN_RANGE_DAYS,
  MAX_SERVINGS_MULTIPLIER,
  MIN_SERVINGS_MULTIPLIER,
  normalizeDateRange,
  parseLocalDateParts,
  servingsMultiplierSchema,
  summarizeDailyMacros,
  toLocalDateString,
} from "@/lib/planner/meal-plan";
import {
  fetchPlannedMealsRequest,
  removePlannedMealRequest,
  scheduleMealRequest,
  updatePlannedMealRequest,
} from "@/lib/planner/planner-client";
import { MEAL_SLOT_LABELS, MEAL_SLOTS } from "@/lib/recipes/catalog";
import {
  fetchCookbookRequest,
  readRecipeApiJson,
} from "@/lib/recipes/cookbook-client";

type RecipePickerTab = "all" | "saved_copy" | "custom" | "ai" | "catalog";

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const PICKER_TABS: Array<{ id: RecipePickerTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "saved_copy", label: "Saved" },
  { id: "custom", label: "Custom" },
  { id: "ai", label: "AI" },
  { id: "catalog", label: "Catalog" },
];

export interface MealPlannerWorkspaceProps {
  initialDate?: string;
}

function getSourceLabel(
  recipe: Recipe,
  isCatalogList: boolean,
): string {
  if (isCatalogList || recipe.source === "curated") return "Catalog";
  if (recipe.source === "saved_copy") return "Saved";
  if (recipe.source === "ai") return "AI";
  return "Custom";
}

function summarizeDayFromSlotMap(
  slotMap: Record<MealSlot, PlannedMeal[]> | undefined,
): {
  dayMeals: PlannedMeal[];
  dayMacros: ReturnType<typeof summarizeDailyMacros> | null;
} {
  const dayMeals = slotMap ? MEAL_SLOTS.flatMap((slot) => slotMap[slot]) : [];
  const dayMacros = dayMeals.length > 0 ? summarizeDailyMacros(dayMeals) : null;
  return { dayMeals, dayMacros };
}

export function MealPlannerWorkspace({
  initialDate,
}: MealPlannerWorkspaceProps) {
  const { toasts, pushToast, dismissToast } = useToastQueue();
  const [todayDate] = React.useState(
    () => initialDate ?? toLocalDateString(new Date()),
  );
  const initialParts = parseLocalDateParts(todayDate) ?? {
    year: 2026,
    month: 12,
    day: 1,
  };

  const [viewMonth, setViewMonth] = React.useState({
    year: initialParts.year,
    month: initialParts.month,
  });
  const isDesktop = useMediaQuery("(min-width: 768px)", false);
  const [mobileCalendarMode, setMobileCalendarMode] = React.useState<
    "week" | "month"
  >("week");
  const [weekAnchorDate, setWeekAnchorDate] = React.useState(todayDate);
  const showWeekView = !isDesktop && mobileCalendarMode === "week";

  const [selectionMode, setSelectionMode] = React.useState<"single" | "range">(
    "single",
  );
  const [awaitingRangeEnd, setAwaitingRangeEnd] = React.useState(false);
  const [rangeAnchor, setRangeAnchor] = React.useState(todayDate);
  const [rangeEnd, setRangeEnd] = React.useState(todayDate);

  const [meals, setMeals] = React.useState<PlannedMeal[]>([]);
  const [loadedRangeKey, setLoadedRangeKey] = React.useState<string | null>(
    null,
  );
  const [mealsError, setMealsError] = React.useState<string | null>(null);

  const [cookbookRecipes, setCookbookRecipes] = React.useState<Recipe[]>([]);
  const [catalogRecipes, setCatalogRecipes] = React.useState<Recipe[]>([]);
  const [catalogPage, setCatalogPage] = React.useState(1);
  const [catalogTotalPages, setCatalogTotalPages] = React.useState(1);
  const [loadingMoreCatalog, setLoadingMoreCatalog] = React.useState(false);
  const [loadingRecipes, setLoadingRecipes] = React.useState(true);

  const [pickerTab, setPickerTab] = React.useState<RecipePickerTab>("all");
  const [recipeSearch, setRecipeSearch] = React.useState("");
  const [scheduleSlot, setScheduleSlot] = React.useState<MealSlot>("dinner");
  const [scheduleMultiplier, setScheduleMultiplier] = React.useState("1");
  const [busyMealId, setBusyMealId] = React.useState<string | null>(null);
  const [schedulingRecipeId, setSchedulingRecipeId] = React.useState<
    string | null
  >(null);

  const [editingMealId, setEditingMealId] = React.useState<string | null>(null);
  const [editDate, setEditDate] = React.useState("");
  const [editSlot, setEditSlot] = React.useState<MealSlot>("dinner");
  const [editMultiplier, setEditMultiplier] = React.useState("1");

  const [nutritionGoal, setNutritionGoal] = React.useState<NutritionGoal | null>(
    null,
  );
  const [loadingGoal, setLoadingGoal] = React.useState(true);
  const [showGoalEditor, setShowGoalEditor] = React.useState(false);
  const [pushingGrocery, setPushingGrocery] = React.useState(false);

  const grid = React.useMemo(
    () => getMonthCalendarGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month],
  );
  const weekStrip = React.useMemo(
    () => getWeekStrip(weekAnchorDate),
    [weekAnchorDate],
  );
  const rangeKey = `${grid.startDate}:${grid.endDate}`;
  const loadingMeals = loadedRangeKey !== rangeKey;

  const normalizedRange = React.useMemo(
    () => normalizeDateRange(rangeAnchor, rangeEnd),
    [rangeAnchor, rangeEnd],
  );
  const selectedDates = React.useMemo(
    () =>
      expandLocalDateRange(
        normalizedRange.startDate,
        normalizedRange.endDate,
      ),
    [normalizedRange],
  );
  const selectedDateSet = React.useMemo(
    () => new Set(selectedDates),
    [selectedDates],
  );

  React.useEffect(() => {
    const controller = new AbortController();

    fetchPlannedMealsRequest(
      { startDate: grid.startDate, endDate: grid.endDate },
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted) return;
      setLoadedRangeKey(rangeKey);
      if (!result.ok) {
        if (!result.aborted) setMealsError(result.message);
        return;
      }
      setMealsError(null);
      setMeals(result.data.meals);
    });

    return () => controller.abort();
  }, [grid.startDate, grid.endDate, rangeKey]);

  React.useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetchCookbookRequest("/api/cookbook", controller.signal),
      readRecipeApiJson<CatalogPageResult>(
        "/api/catalog?pageSize=24",
        { signal: controller.signal },
        "Unable to load Catalog Recipes right now.",
      ),
      fetchNutritionGoalRequest(controller.signal),
    ]).then(([cookbookRes, catalogRes, goalRes]) => {
      if (controller.signal.aborted) return;
      setLoadingRecipes(false);
      setLoadingGoal(false);
      if (cookbookRes.ok) {
        setCookbookRecipes((cookbookRes.data as CookbookResult).items);
      }
      if (catalogRes.ok) {
        setCatalogRecipes(catalogRes.data.items);
        setCatalogPage(catalogRes.data.page);
        setCatalogTotalPages(catalogRes.data.totalPages);
      }
      if (goalRes.ok) {
        setNutritionGoal(goalRes.data.goal);
      }
    });

    return () => controller.abort();
  }, []);

  React.useEffect(() => {
    const trimmed = recipeSearch.trim();
    if (!trimmed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        pageSize: "24",
        page: "1",
        q: trimmed,
      });
      readRecipeApiJson<CatalogPageResult>(
        `/api/catalog?${params.toString()}`,
        { signal: controller.signal },
        "Unable to search Catalog Recipes right now.",
      ).then((res) => {
        if (controller.signal.aborted || !res.ok) return;
        setCatalogRecipes((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          for (const item of res.data.items) {
            byId.set(item.id, item);
          }
          return Array.from(byId.values());
        });
      });
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [recipeSearch]);

  async function handleLoadMoreCatalog() {
    if (loadingMoreCatalog || catalogPage >= catalogTotalPages) return;
    setLoadingMoreCatalog(true);
    const nextPage = catalogPage + 1;
    const params = new URLSearchParams({
      pageSize: "24",
      page: String(nextPage),
    });
    const res = await readRecipeApiJson<CatalogPageResult>(
      `/api/catalog?${params.toString()}`,
      {},
      "Unable to load more Catalog Recipes right now.",
    );
    setLoadingMoreCatalog(false);
    if (!res.ok) {
      pushToast("error", res.message);
      return;
    }
    setCatalogRecipes((prev) => {
      const byId = new Map(prev.map((r) => [r.id, r]));
      for (const item of res.data.items) {
        byId.set(item.id, item);
      }
      return Array.from(byId.values());
    });
    setCatalogPage(res.data.page);
    setCatalogTotalPages(res.data.totalPages);
  }

  const mealsByDateAndSlot = React.useMemo(
    () => groupMealsByDateAndSlot(meals),
    [meals],
  );

  const selectedMeals = React.useMemo(
    () =>
      meals
        .filter((m) => selectedDateSet.has(m.planDate))
        .sort((a, b) => a.planDate.localeCompare(b.planDate)),
    [meals, selectedDateSet],
  );

  const selectedEvaluation = React.useMemo(
    () =>
      evaluateNutritionAgainstGoal({
        meals: selectedMeals,
        startDate: normalizedRange.startDate,
        endDate: normalizedRange.endDate,
        goal: nutritionGoal,
      }),
    [selectedMeals, normalizedRange.startDate, normalizedRange.endDate, nutritionGoal],
  );
  const selectedMacros = selectedEvaluation.totals;

  const pickerEntries = React.useMemo(() => {
    const needle = recipeSearch.trim().toLowerCase();
    const cookbookIds = new Set(cookbookRecipes.map((r) => r.id));

    let items: Array<{ recipe: Recipe; sourceLabel: string }> = [];
    if (pickerTab === "catalog") {
      items = catalogRecipes.map((recipe) => ({
        recipe,
        sourceLabel: "Catalog",
      }));
    } else if (pickerTab === "all") {
      items = [
        ...cookbookRecipes.map((recipe) => ({
          recipe,
          sourceLabel: getSourceLabel(recipe, false),
        })),
        ...catalogRecipes
          .filter((r) => !cookbookIds.has(r.id))
          .map((recipe) => ({
            recipe,
            sourceLabel: "Catalog",
          })),
      ];
    } else {
      items = cookbookRecipes
        .filter((r) => r.source === pickerTab)
        .map((recipe) => ({
          recipe,
          sourceLabel: getSourceLabel(recipe, false),
        }));
    }

    if (!needle) return items;
    return items.filter(
      ({ recipe }) =>
        recipe.title.toLowerCase().includes(needle) ||
        recipe.summary.toLowerCase().includes(needle) ||
        recipe.dietTags.some((t) => t.toLowerCase().includes(needle)),
    );
  }, [cookbookRecipes, catalogRecipes, pickerTab, recipeSearch]);

  function handleDaySelect(
    date: string,
    event: React.MouseEvent<HTMLButtonElement>,
  ) {
    setWeekAnchorDate(date);
    const parts = parseLocalDateParts(date);
    if (parts && (parts.year !== viewMonth.year || parts.month !== viewMonth.month)) {
      setViewMonth({ year: parts.year, month: parts.month });
    }

    if (event.shiftKey) {
      setSelectionMode("range");
      setRangeEnd(date);
      setAwaitingRangeEnd(false);
      return;
    }

    if (selectionMode === "range") {
      if (!awaitingRangeEnd) {
        setRangeAnchor(date);
        setRangeEnd(date);
        setAwaitingRangeEnd(true);
      } else {
        setRangeEnd(date);
        setAwaitingRangeEnd(false);
      }
      return;
    }

    setRangeAnchor(date);
    setRangeEnd(date);
    setAwaitingRangeEnd(false);
  }

  function stepMonth(delta: number) {
    setViewMonth((prev) => {
      const nextMonth = prev.month + delta;
      if (nextMonth < 1) return { year: prev.year - 1, month: 12 };
      if (nextMonth > 12) return { year: prev.year + 1, month: 1 };
      return { year: prev.year, month: nextMonth };
    });
  }

  function stepWeek(delta: number) {
    const nextAnchor = addDaysToLocalDate(weekAnchorDate, delta * 7);
    setWeekAnchorDate(nextAnchor);
    const parts = parseLocalDateParts(nextAnchor);
    if (parts) {
      setViewMonth({ year: parts.year, month: parts.month });
    }
  }

  function jumpToToday() {
    const parts = parseLocalDateParts(todayDate);
    if (parts) {
      setViewMonth({ year: parts.year, month: parts.month });
    }
    setWeekAnchorDate(todayDate);
    setRangeAnchor(todayDate);
    setRangeEnd(todayDate);
    setAwaitingRangeEnd(false);
  }

  function parseValidatedMultiplier(raw: string): number | null {
    const parsed = servingsMultiplierSchema.safeParse(Number(raw));
    if (!parsed.success) {
      pushToast(
        "error",
        parsed.error.issues[0]?.message ||
        `Servings multiplier must be between ${MIN_SERVINGS_MULTIPLIER} and ${MAX_SERVINGS_MULTIPLIER}.`,
      );
      return null;
    }
    return parsed.data;
  }

  async function handleScheduleRecipe(recipe: Recipe) {
    const multiplier = parseValidatedMultiplier(scheduleMultiplier);
    if (multiplier === null) return;

    if (selectedDates.length >= MAX_PLAN_RANGE_DAYS) {
      const { startDate, endDate } = normalizedRange;
      const startMs = Date.parse(`${startDate}T00:00:00Z`);
      const endMs = Date.parse(`${endDate}T00:00:00Z`);
      const spanDays = Math.round((endMs - startMs) / 86_400_000) + 1;
      if (spanDays > MAX_PLAN_RANGE_DAYS) {
        pushToast(
          "error",
          `Select ${MAX_PLAN_RANGE_DAYS} days or fewer at a time.`,
        );
        return;
      }
    }

    setSchedulingRecipeId(recipe.id);
    const result = await scheduleMealRequest({
      planDates: selectedDates,
      mealSlot: scheduleSlot,
      recipeId: recipe.id,
      servingsMultiplier: multiplier,
    });
    setSchedulingRecipeId(null);

    if (!result.ok) {
      pushToast("error", result.message);
      return;
    }

    setMeals((prev) => [...prev, ...result.data.meals]);
    pushToast(
      "success",
      `Scheduled ${recipe.title} for ${MEAL_SLOT_LABELS[scheduleSlot]} across ${selectedDates.length} day${selectedDates.length === 1 ? "" : "s"}.`,
    );
  }

  function startEditMeal(meal: PlannedMeal) {
    setEditingMealId(meal.id);
    setEditDate(meal.planDate);
    setEditSlot(meal.mealSlot);
    setEditMultiplier(String(meal.servingsMultiplier));
  }

  async function handleSaveMealEdit(meal: PlannedMeal) {
    const multiplier = parseValidatedMultiplier(editMultiplier);
    if (multiplier === null) return;

    setBusyMealId(meal.id);
    const result = await updatePlannedMealRequest(meal.id, {
      planDate: editDate,
      mealSlot: editSlot,
      servingsMultiplier: multiplier,
    });
    setBusyMealId(null);

    if (!result.ok) {
      pushToast("error", result.message);
      return;
    }

    const updated = result.data.meal;
    setMeals((prev) => {
      const withinGrid =
        updated.planDate >= grid.startDate && updated.planDate <= grid.endDate;
      if (!withinGrid) {
        return prev.filter((item) => item.id !== meal.id);
      }
      return prev.map((item) => (item.id === meal.id ? updated : item));
    });
    setEditingMealId(null);
    pushToast(
      "success",
      `Updated ${updated.recipe.title} for ${updated.planDate}.`,
    );
  }

  async function handleRemoveMeal(meal: PlannedMeal) {
    setBusyMealId(meal.id);
    const result = await removePlannedMealRequest(meal.id);
    setBusyMealId(null);

    if (!result.ok) {
      pushToast("error", result.message);
      return;
    }

    setMeals((prev) => prev.filter((item) => item.id !== meal.id));
    if (editingMealId === meal.id) setEditingMealId(null);
    pushToast(
      "success",
      `Removed ${meal.recipe.title} from ${meal.planDate}. Your Cookbook Recipe is untouched.`,
    );
  }

  async function handlePushSelectionToGroceryList() {
    setPushingGrocery(true);
    const res = await addMealPlanToGroceryListRequest({
      startDate: normalizedRange.startDate,
      endDate: normalizedRange.endDate,
    });
    setPushingGrocery(false);

    if (!res.ok) {
      pushToast("error", res.message);
      return;
    }

    const mealCount = res.data.mealCount ?? 0;
    if (mealCount === 0) {
      pushToast("error", `No Meals scheduled for ${selectionSummary}.`);
      return;
    }

    pushToast(
      "success",
      `Added ingredients from ${mealCount} scheduled Meal${mealCount === 1 ? "" : "s"} (${selectionSummary}) to your Grocery List.`,
    );
  }

  const selectionSummary =
    normalizedRange.startDate === normalizedRange.endDate
      ? normalizedRange.startDate
      : `${normalizedRange.startDate} to ${normalizedRange.endDate} (${selectedDates.length} days)`;

  return (
    <div className="space-y-6">
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Calendar Card */}
        <Card surface="parchment" className="min-w-0">
          <CardHeader className="space-y-3 border-b-2 border-bark/15 bg-honey/45 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarIcon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <CardTitle className="font-display text-lg sm:text-xl">
                  {showWeekView ? weekStrip.weekLabel : grid.monthLabel}
                </CardTitle>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={showWeekView ? "Previous week" : "Previous month"}
                  onClick={() => (showWeekView ? stepWeek(-1) : stepMonth(-1))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={jumpToToday}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={showWeekView ? "Next week" : "Next month"}
                  onClick={() => (showWeekView ? stepWeek(1) : stepMonth(1))}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {!isDesktop && (
                  <div
                    className="recessed-slot inline-flex items-center gap-1 rounded-sm p-1"
                    role="group"
                    aria-label="Calendar view mode"
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant={mobileCalendarMode === "week" ? "default" : "ghost"}
                      onClick={() => setMobileCalendarMode("week")}
                    >
                      Week view
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={mobileCalendarMode === "month" ? "default" : "ghost"}
                      onClick={() => setMobileCalendarMode("month")}
                    >
                      Month view
                    </Button>
                  </div>
                )}
                <div
                  className="recessed-slot inline-flex items-center gap-1 rounded-sm p-1"
                  role="group"
                  aria-label="Date selection mode"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={selectionMode === "single" ? "default" : "ghost"}
                    onClick={() => {
                      setSelectionMode("single");
                      setRangeEnd(rangeAnchor);
                      setAwaitingRangeEnd(false);
                    }}
                  >
                    Single day
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={selectionMode === "range" ? "default" : "ghost"}
                    onClick={() => {
                      setSelectionMode("range");
                      setAwaitingRangeEnd(false);
                    }}
                  >
                    Date range
                  </Button>
                </div>
              </div>
              <p className="text-xs font-medium text-ink-muted">
                {selectionMode === "range" && awaitingRangeEnd
                  ? "Tap an end date to complete the range"
                  : `Selected: ${selectionSummary}`}
              </p>
            </div>
          </CardHeader>

          <CardContent className="pt-4">
            {mealsError && (
              <div
                role="alert"
                className="mb-3 rounded-sm border-2 border-bark bg-honey px-3 py-2 text-sm font-medium text-crimson"
              >
                {mealsError}
              </div>
            )}

            {showWeekView ? (
              <div className="space-y-4">
                <div
                  className="flex gap-1.5 overflow-x-auto pb-1"
                  role="group"
                  aria-label="7-day week strip"
                >
                  {weekStrip.days.map((cell) => {
                    const isSelected = selectedDateSet.has(cell.date);
                    const isToday = cell.date === todayDate;
                    const { dayMeals, dayMacros } = summarizeDayFromSlotMap(
                      mealsByDateAndSlot[cell.date],
                    );

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        aria-label={`${cell.date}${dayMeals.length > 0 ? `, ${dayMeals.length} scheduled meal${dayMeals.length === 1 ? "" : "s"}${dayMacros && dayMacros.calories > 0 ? `, ${dayMacros.calories} kcal` : ""}` : ""}`}
                        aria-pressed={isSelected}
                        onClick={(e) => handleDaySelect(cell.date, e)}
                        className={[
                          "flex min-h-[76px] min-w-[54px] flex-1 flex-col items-center justify-between rounded-sm border-2 p-1.5 text-center transition-colors",
                          isSelected
                            ? "border-bark bg-amber/35 shadow-[inset_0_0_0_2px_var(--amber)]"
                            : "border-bark/25 bg-parchment-hi/85 hover:border-bark/60 hover:bg-honey/60",
                        ].join(" ")}
                      >
                        <span className="font-pixel text-[10px] font-bold uppercase text-ink-muted">
                          {cell.weekdayShort}
                        </span>
                        <span
                          className={[
                            "inline-flex h-6 min-w-6 items-center justify-center rounded-sm px-1 text-xs font-bold",
                            isToday
                              ? "border border-bark bg-crimson font-pixel text-[11px] text-parchment-hi"
                              : "text-ink",
                          ].join(" ")}
                        >
                          {cell.day}
                        </span>
                        {dayMeals.length > 0 ? (
                          <div className="w-full space-y-0.5">
                            <span className="block truncate text-[10px] font-semibold text-primary">
                              {dayMeals.length}m
                            </span>
                            {dayMacros && dayMacros.calories > 0 && (
                              <span className="block truncate text-[10px] font-medium text-ink-muted">
                                {dayMacros.calories} kcal
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-ink-muted/60">
                            0 kcal
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <section
                  aria-label="Selected day agenda"
                  className="space-y-2 border-t-2 border-bark/15 pt-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-ink">
                      Day Agenda ({selectionSummary})
                    </h4>
                    <span className="text-xs font-semibold text-ink-muted">
                      {selectedMacros.calories} kcal total
                    </span>
                  </div>
                  {loadingMeals ? (
                    <p className="text-xs text-ink-muted">
                      Loading scheduled Meals...
                    </p>
                  ) : selectedMeals.length === 0 ? (
                    <p className="rounded-sm border border-dashed border-bark/30 bg-parchment-hi/50 px-3 py-2 text-xs text-ink-muted">
                      No Meals scheduled for {selectionSummary}. Use Schedule a Meal below to add one.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedMeals.map((meal) => {
                        const macros = computeMealMacros(meal);
                        return (
                          <li
                            key={`agenda-${meal.id}`}
                            className="flex items-center justify-between gap-2 rounded-sm border border-bark/20 bg-parchment-hi px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-pixel text-[10px] uppercase text-ink-muted">
                                {MEAL_SLOT_LABELS[meal.mealSlot]}
                              </span>
                              <p className="truncate font-display text-sm font-bold text-ink">
                                {meal.recipe.title}
                              </p>
                            </div>
                            <span className="shrink-0 font-medium text-ink-muted">
                              {macros.calories} kcal
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-7 gap-1 text-center font-pixel text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  {WEEKDAY_HEADERS.map((day) => (
                    <div key={day} className="py-1">
                      {day}
                    </div>
                  ))}
                </div>

                <div className="mt-1 grid grid-cols-7 gap-1">
                  {grid.weeks.flat().map((cell) => {
                    const isSelected = selectedDateSet.has(cell.date);
                    const isToday = cell.date === todayDate;
                    const { dayMeals, dayMacros } = summarizeDayFromSlotMap(
                      mealsByDateAndSlot[cell.date],
                    );

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        aria-label={`${cell.date}${dayMeals.length > 0 ? `, ${dayMeals.length} scheduled meals` : ""}`}
                        aria-pressed={isSelected}
                        onClick={(e) => handleDaySelect(cell.date, e)}
                        className={[
                          "flex min-h-[60px] min-w-0 flex-col items-start justify-between rounded-sm border-2 p-1 text-left transition-colors sm:min-h-[80px] sm:p-1.5",
                          isSelected
                            ? "border-bark bg-amber/35 shadow-[inset_0_0_0_2px_var(--amber)]"
                            : "border-bark/25 bg-parchment-hi/85 hover:border-bark/60 hover:bg-honey/60",
                          !cell.inCurrentMonth ? "opacity-50" : "",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "inline-flex h-6 min-w-6 items-center justify-center rounded-sm px-1 text-xs font-bold",
                            isToday
                              ? "border border-bark bg-crimson font-pixel text-[11px] text-parchment-hi"
                              : "text-ink",
                          ].join(" ")}
                        >
                          {cell.day}
                        </span>

                        {dayMeals.length > 0 && (
                          <div className="w-full space-y-0.5">
                            <span className="block truncate text-[10px] font-semibold text-primary">
                              {dayMeals.length} meal{dayMeals.length === 1 ? "" : "s"}
                            </span>
                            {dayMacros && dayMacros.calories > 0 && (
                              <span className="block truncate text-[10px] text-ink-muted">
                                {dayMacros.calories} kcal
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Schedule Meal Picker */}
        <Card surface="default" className="min-w-0">
          <CardHeader className="space-y-1.5 border-b-2 border-bark/15 bg-honey/45 pb-4">
            <CardTitle className="font-display text-xl">Schedule a Meal</CardTitle>
            <CardDescription>
              Add any Cookbook or Catalog Recipe to {selectionSummary}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label>Meal Slot</Label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {MEAL_SLOTS.map((slot) => (
                  <Button
                    key={slot}
                    type="button"
                    size="sm"
                    variant={scheduleSlot === slot ? "default" : "outline"}
                    onClick={() => setScheduleSlot(slot)}
                  >
                    {MEAL_SLOT_LABELS[slot]}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="planner-servings-multiplier">
                  Servings multiplier
                </Label>
                <Input
                  id="planner-servings-multiplier"
                  type="number"
                  min={MIN_SERVINGS_MULTIPLIER}
                  max={MAX_SERVINGS_MULTIPLIER}
                  step="0.25"
                  value={scheduleMultiplier}
                  onChange={(e) => setScheduleMultiplier(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="planner-recipe-search">Find Recipe</Label>
                <Input
                  id="planner-recipe-search"
                  type="search"
                  placeholder="Search title or diet..."
                  value={recipeSearch}
                  onChange={(e) => setRecipeSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Recipe source filter">
              {PICKER_TABS.map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={pickerTab === tab.id ? "secondary" : "outline"}
                  onClick={() => setPickerTab(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            <div className="space-y-2 lg:max-h-80 lg:overflow-y-auto lg:pr-1">
              {loadingRecipes ? (
                <p className="text-sm text-muted-foreground">
                  Loading Recipes...
                </p>
              ) : pickerEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No matching Recipes found.
                </p>
              ) : (
                pickerEntries.map(({ recipe, sourceLabel }) => (
                  <div
                    key={`${sourceLabel}-${recipe.id}`}
                    className="flex items-center justify-between gap-2 rounded-sm border-2 border-bark/25 bg-parchment/70 p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold text-ink">
                        {recipe.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                        <Badge variant="secondary">{sourceLabel}</Badge>
                        {recipe.nutritionPerServing && (
                          <span>
                            {recipe.nutritionPerServing.calories} kcal / serving
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="sage"
                      className="shrink-0 scroll-my-24"
                      aria-label={`Schedule ${recipe.title}`}
                      disabled={schedulingRecipeId === recipe.id}
                      onClick={() => handleScheduleRecipe(recipe)}
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Schedule
                    </Button>
                  </div>
                ))
              )}
              {(pickerTab === "all" || pickerTab === "catalog") &&
                catalogPage < catalogTotalPages && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full"
                    disabled={loadingMoreCatalog}
                    onClick={handleLoadMoreCatalog}
                  >
                    {loadingMoreCatalog
                      ? "Loading more Catalog Recipes..."
                      : "Load more Catalog Recipes"}
                  </Button>
                )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Calendar Nutrition Summary & Goal Comparison */}
      <Card surface="parchment">
        <CardHeader className="flex flex-col gap-3 border-b-2 border-bark/15 bg-honey/45 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="font-display text-xl">
              Nutrition Summary ({selectionSummary})
            </CardTitle>
            <CardDescription>
              Compare scheduled Meals against your daily Nutrition Goals across
              the selected {selectedDates.length === 1 ? "day" : "date range"}.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowGoalEditor((prev) => !prev)}
            >
              {showGoalEditor ? "Hide Goal Settings" : "Manage Goals"}
            </Button>
            <Link
              href="/health"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Health Dashboard
            </Link>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <NutritionGoalComparison
            evaluation={selectedEvaluation}
            goal={nutritionGoal}
            compact
          />
          {showGoalEditor && (
            <div className="border-t pt-4">
              <NutritionGoalForm
                goal={nutritionGoal}
                loading={loadingGoal}
                idPrefix="planner-goal"
                compact
                onSaved={(savedGoal) => {
                  setNutritionGoal(savedGoal);
                  pushToast("success", "Nutrition Goals updated.");
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Selected Day(s) Meals & Macros */}
      <Card surface="pinned">
        <span
          aria-hidden="true"
          className="absolute right-3 top-3 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
        />
        <CardHeader className="flex flex-col gap-3 border-b-2 border-bark/15 bg-honey/45 pb-4 pr-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="font-display text-xl">
              Planned Meals ({selectionSummary})
            </CardTitle>
            <CardDescription>
              Move dates, switch Meal Slots, rescale servings, or remove Meals
              without altering saved Cookbook Recipes.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{selectedMacros.calories} kcal</Badge>
            <Badge variant="outline">{selectedMacros.proteinG}g protein</Badge>
            <Badge variant="outline">{selectedMacros.carbsG}g carbs</Badge>
            <Badge variant="outline">{selectedMacros.fatG}g fat</Badge>
            <Button
              type="button"
              size="sm"
              variant="sage"
              disabled={
                loadingMeals || selectedMeals.length === 0 || pushingGrocery
              }
              onClick={() => void handlePushSelectionToGroceryList()}
            >
              <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
              {pushingGrocery ? "Adding..." : "Add to Grocery List"}
            </Button>
            <Link
              href="/grocery-list"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Grocery List
            </Link>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {loadingMeals ? (
            <p className="text-sm text-ink-muted">
              Loading scheduled Meals...
            </p>
          ) : selectedMeals.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No Meals scheduled for {selectionSummary}. Pick a Recipe above to
              add one.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {MEAL_SLOTS.map((slot) => {
                const slotMeals = selectedMeals.filter(
                  (m) => m.mealSlot === slot,
                );
                return (
                  <div
                    key={slot}
                    className="space-y-2.5 rounded-sm border-2 border-bark/25 bg-parchment/70 p-3.5"
                  >
                    <div className="flex items-center justify-between border-b border-bark/15 pb-1.5">
                      <h3 className="font-display text-base font-bold text-ink">
                        {MEAL_SLOT_LABELS[slot]}
                      </h3>
                      <span className="text-xs font-medium text-ink-muted">
                        {slotMeals.length} item{slotMeals.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    {slotMeals.length === 0 ? (
                      <p className="text-xs text-ink-muted">
                        Nothing scheduled.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {slotMeals.map((meal) => {
                          const macros = computeMealMacros(meal);
                          const isEditing = editingMealId === meal.id;
                          const detailHref =
                            meal.recipe.ownerId === meal.userId
                              ? `/cookbook/${meal.recipe.id}`
                              : `/catalog/${meal.recipe.id}`;

                          return (
                            <div
                              key={meal.id}
                              className="space-y-2 rounded-sm border border-bark/20 bg-parchment-hi p-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <Link
                                    href={detailHref}
                                    className="font-display text-sm font-bold text-ink hover:text-primary hover:underline"
                                  >
                                    {meal.recipe.title}
                                  </Link>
                                  <p className="text-xs text-ink-muted">
                                    {meal.planDate} · {meal.servingsMultiplier}×
                                    servings · {macros.calories} kcal ·{" "}
                                    {macros.proteinG}g P
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="min-w-11 sm:min-w-0"
                                    aria-label={`Edit ${meal.recipe.title}`}
                                    disabled={busyMealId === meal.id}
                                    onClick={() => startEditMeal(meal)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="min-w-11 sm:min-w-0"
                                    aria-label={`Remove ${meal.recipe.title}`}
                                    disabled={busyMealId === meal.id}
                                    onClick={() => handleRemoveMeal(meal)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>

                              {isEditing && (
                                <div className="grid gap-2 border-t pt-2 sm:grid-cols-3">
                                  <div className="space-y-1">
                                    <Label htmlFor={`edit-date-${meal.id}`}>
                                      Date
                                    </Label>
                                    <Input
                                      id={`edit-date-${meal.id}`}
                                      type="date"
                                      value={editDate}
                                      onChange={(e) =>
                                        setEditDate(e.target.value)
                                      }
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <Label htmlFor={`edit-slot-${meal.id}`}>
                                      Meal Slot
                                    </Label>
                                    <Select
                                      id={`edit-slot-${meal.id}`}
                                      value={editSlot}
                                      onChange={(e) =>
                                        setEditSlot(e.target.value as MealSlot)
                                      }
                                    >
                                      {MEAL_SLOTS.map((s) => (
                                        <option key={s} value={s}>
                                          {MEAL_SLOT_LABELS[s]}
                                        </option>
                                      ))}
                                    </Select>
                                  </div>
                                  <div className="space-y-1">
                                    <Label htmlFor={`edit-mult-${meal.id}`}>
                                      Edit servings multiplier
                                    </Label>
                                    <Input
                                      id={`edit-mult-${meal.id}`}
                                      type="number"
                                      min={MIN_SERVINGS_MULTIPLIER}
                                      max={MAX_SERVINGS_MULTIPLIER}
                                      step="0.25"
                                      value={editMultiplier}
                                      onChange={(e) =>
                                        setEditMultiplier(e.target.value)
                                      }
                                    />
                                  </div>
                                  <div className="flex gap-2 sm:col-span-3">
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={busyMealId === meal.id}
                                      onClick={() => handleSaveMealEdit(meal)}
                                    >
                                      Save
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setEditingMealId(null)}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
