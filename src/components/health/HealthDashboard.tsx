"use client";

import * as React from "react";
import Link from "next/link";
import { Calendar as CalendarIcon, Target } from "lucide-react";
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
import type { NutritionGoal, PlannedMeal } from "@/lib/domain/types";
import { fetchNutritionGoalRequest } from "@/lib/health/health-client";
import { evaluateNutritionAgainstGoal } from "@/lib/health/nutrition-goals";
import {
  addDaysToLocalDate,
  expandLocalDateRange,
  formatLocalDate,
  isValidLocalDate,
  MAX_PLAN_RANGE_DAYS,
  normalizeDateRange,
  parseLocalDateParts,
  toLocalDateString,
} from "@/lib/planner/meal-plan";
import { fetchPlannedMealsRequest } from "@/lib/planner/planner-client";

export interface HealthDashboardProps {
  initialDate?: string;
}

export function HealthDashboard({ initialDate }: HealthDashboardProps) {
  const [todayDate] = React.useState(
    () => initialDate ?? toLocalDateString(new Date()),
  );
  const [rangeMode, setRangeMode] = React.useState<"single" | "range">("single");
  const [startInput, setStartInput] = React.useState(todayDate);
  const [endInput, setEndInput] = React.useState(todayDate);

  const [goal, setGoal] = React.useState<NutritionGoal | null>(null);
  const [loadingGoal, setLoadingGoal] = React.useState(true);
  const [goalError, setGoalError] = React.useState<string | null>(null);

  const [meals, setMeals] = React.useState<PlannedMeal[]>([]);
  const [loadedRangeKey, setLoadedRangeKey] = React.useState<string | null>(
    null,
  );
  const [mealsError, setMealsError] = React.useState<string | null>(null);

  const effectiveRange = React.useMemo(() => {
    const safeStart = isValidLocalDate(startInput) ? startInput : todayDate;
    if (rangeMode === "single") {
      return { startDate: safeStart, endDate: safeStart };
    }
    const safeEnd = isValidLocalDate(endInput) ? endInput : safeStart;
    const normalized = normalizeDateRange(safeStart, safeEnd);
    const cappedDates = expandLocalDateRange(
      normalized.startDate,
      normalized.endDate,
      MAX_PLAN_RANGE_DAYS,
    );
    return {
      startDate: normalized.startDate,
      endDate: cappedDates[cappedDates.length - 1] ?? normalized.endDate,
    };
  }, [startInput, endInput, rangeMode, todayDate]);

  const rangeKey = `${effectiveRange.startDate}:${effectiveRange.endDate}`;
  const loadingMeals = loadedRangeKey !== rangeKey;

  React.useEffect(() => {
    const controller = new AbortController();
    fetchNutritionGoalRequest(controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setLoadingGoal(false);
      if (!res.ok) {
        if (!res.aborted) setGoalError(res.message);
        return;
      }
      setGoalError(null);
      setGoal(res.data.goal);
    });
    return () => controller.abort();
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchPlannedMealsRequest(effectiveRange, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setLoadedRangeKey(rangeKey);
      if (!res.ok) {
        if (!res.aborted) setMealsError(res.message);
        return;
      }
      setMealsError(null);
      setMeals(res.data.meals);
    });
    return () => controller.abort();
  }, [effectiveRange, rangeKey]);

  const evaluation = React.useMemo(
    () =>
      evaluateNutritionAgainstGoal({
        meals,
        startDate: effectiveRange.startDate,
        endDate: effectiveRange.endDate,
        goal,
      }),
    [meals, effectiveRange.startDate, effectiveRange.endDate, goal],
  );

  function applySingleToday() {
    setRangeMode("single");
    setStartInput(todayDate);
    setEndInput(todayDate);
  }

  function applyLastSevenDays() {
    setRangeMode("range");
    setStartInput(addDaysToLocalDate(todayDate, -6));
    setEndInput(todayDate);
  }

  function applyCurrentMonth() {
    const parts = parseLocalDateParts(todayDate);
    if (!parts) return;
    const monthStart = formatLocalDate(parts.year, parts.month, 1);
    const daysInMonth = new Date(
      Date.UTC(parts.year, parts.month, 0),
    ).getUTCDate();
    const monthEnd = formatLocalDate(parts.year, parts.month, daysInMonth);
    setRangeMode("range");
    setStartInput(monthStart);
    setEndInput(monthEnd);
  }

  const rangeHeading =
    effectiveRange.startDate === effectiveRange.endDate
      ? effectiveRange.startDate
      : `${effectiveRange.startDate} to ${effectiveRange.endDate}`;

  const rangeTruncated =
    rangeMode === "range" && evaluation.totalDays >= MAX_PLAN_RANGE_DAYS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={rangeMode === "single" ? "default" : "outline"}
            onClick={() => {
              setRangeMode("single");
              setEndInput(startInput);
            }}
          >
            Single day
          </Button>
          <Button
            type="button"
            size="sm"
            variant={rangeMode === "range" ? "default" : "outline"}
            onClick={() => setRangeMode("range")}
          >
            Date range
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={applySingleToday}
          >
            Today
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={applyLastSevenDays}
          >
            Last 7 days
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={applyCurrentMonth}
          >
            This month
          </Button>
        </div>

        <Link
          href="/planner"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <CalendarIcon className="h-4 w-4" aria-hidden="true" />
          Open Meal Planner
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        {/* Macro Summary & Breakdown */}
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-xl">
                    Planned vs. Goal ({rangeHeading})
                  </CardTitle>
                  <CardDescription>
                    Aggregated from {evaluation.scheduledMealCount} scheduled Meal
                    {evaluation.scheduledMealCount === 1 ? "" : "s"} across{" "}
                    {evaluation.totalDays} day
                    {evaluation.totalDays === 1 ? "" : "s"}.
                  </CardDescription>
                </div>
                <Badge variant="secondary">
                  {evaluation.scheduledMealCount} Meal
                  {evaluation.scheduledMealCount === 1 ? "" : "s"}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="health-start-date">
                    {rangeMode === "single" ? "Date" : "Start date"}
                  </Label>
                  <Input
                    id="health-start-date"
                    type="date"
                    value={startInput}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStartInput(next);
                      if (rangeMode === "single") setEndInput(next);
                    }}
                  />
                </div>
                {rangeMode === "range" && (
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="health-end-date">End date</Label>
                    <Input
                      id="health-end-date"
                      type="date"
                      value={endInput}
                      onChange={(e) => setEndInput(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {rangeTruncated && (
                <p className="text-xs text-muted-foreground">
                  Showing up to {MAX_PLAN_RANGE_DAYS} days per range evaluation.
                </p>
              )}
            </CardHeader>

            <CardContent className="space-y-4">
              {mealsError && (
                <p role="alert" className="text-sm text-destructive">
                  {mealsError}
                </p>
              )}
              {loadingMeals ? (
                <p className="text-sm text-muted-foreground">
                  Loading scheduled Meals...
                </p>
              ) : (
                <NutritionGoalComparison evaluation={evaluation} goal={goal} />
              )}
            </CardContent>
          </Card>

          {!loadingMeals && evaluation.days.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Daily Breakdown</CardTitle>
                <CardDescription>
                  Per-day totals for calories, protein, carbs, fat, and sugar.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {evaluation.days.map((day) => (
                    <div
                      key={day.date}
                      className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{day.date}</p>
                        <p className="text-xs text-muted-foreground">
                          {day.mealCount} Meal{day.mealCount === 1 ? "" : "s"}
                          {day.mealsWithoutNutritionCount > 0
                            ? ` (${day.mealsWithoutNutritionCount} without nutrition)`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        <Badge variant="outline">{day.totals.calories} kcal</Badge>
                        <Badge variant="outline">{day.totals.proteinG}g P</Badge>
                        <Badge variant="outline">{day.totals.carbsG}g C</Badge>
                        <Badge variant="outline">{day.totals.fatG}g F</Badge>
                        <Badge variant="outline">{day.totals.sugarG}g S</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Daily Nutrition Goals Form */}
        <Card className="min-w-0 h-fit">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-xl">
                <Target className="h-5 w-5" aria-hidden="true" />
                Daily Nutrition Goals
              </CardTitle>
              {!loadingGoal && goal === null && (
                <Badge variant="outline">Not set</Badge>
              )}
            </div>
            <CardDescription>
              Set non-negative daily targets (including 0) to track calories and
              macros across scheduled Meals.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {goalError && (
              <p role="alert" className="text-sm text-destructive">
                {goalError}
              </p>
            )}
            <NutritionGoalForm
              goal={goal}
              loading={loadingGoal}
              onSaved={(savedGoal) => setGoal(savedGoal)}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
