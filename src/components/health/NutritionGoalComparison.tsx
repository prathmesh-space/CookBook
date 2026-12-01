"use client";

import { Badge } from "@/components/ui/badge";
import type { NutritionGoalInput } from "@/lib/domain/types";
import {
  NUTRITION_GOAL_FIELDS,
  type MacroComparison,
  type NutritionEvaluation,
} from "@/lib/health/nutrition-goals";
import { cn } from "@/lib/utils";

export interface NutritionGoalComparisonProps {
  evaluation: NutritionEvaluation;
  goal: NutritionGoalInput | null;
  compact?: boolean;
}

function formatMacroAmount(value: number, unit: "kcal" | "g"): string {
  return unit === "kcal" ? `${value} kcal` : `${value}g`;
}

function getComparisonStatusBadge(comparison: MacroComparison): {
  label: string;
  variant: "secondary" | "outline" | "default";
  className?: string;
} {
  if (comparison.status === "unset" || comparison.target === null || comparison.delta === null) {
    return { label: "No target", variant: "outline" };
  }
  if (comparison.status === "on_target") {
    return { label: "On target", variant: "secondary" };
  }
  if (comparison.status === "over") {
    return {
      label: `Over by ${formatMacroAmount(comparison.delta, comparison.unit)}`,
      variant: "outline",
      className: "border-red-300 bg-red-50 text-red-900",
    };
  }
  const remaining = Math.abs(comparison.delta);
  return {
    label: `${formatMacroAmount(remaining, comparison.unit)} left`,
    variant: "outline",
  };
}

function getProgressPercent(comparison: MacroComparison): number {
  if (comparison.target === null) return 0;
  if (comparison.target === 0) {
    return 100;
  }
  return Math.min(100, Math.max(0, comparison.percentOfTarget ?? 0));
}

export function NutritionGoalComparison({
  evaluation,
  goal,
  compact = false,
}: NutritionGoalComparisonProps) {
  return (
    <div className="space-y-3">
      {evaluation.missingNutritionMealCount > 0 && (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          {evaluation.missingNutritionMealCount} scheduled Meal
          {evaluation.missingNutritionMealCount === 1 ? " lacks" : "s lack"}{" "}
          cached nutrition data and {evaluation.missingNutritionMealCount === 1 ? "counts" : "count"} as 0.
        </p>
      )}

      {goal === null && (
        <p className="text-xs text-muted-foreground">
          No daily Nutrition Goal saved yet — showing planned totals without targets.
        </p>
      )}

      <div
        className={cn(
          "grid gap-3",
          compact
            ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5"
            : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3",
        )}
      >
        {NUTRITION_GOAL_FIELDS.map((field) => {
          const item = evaluation.comparisons[field.key];
          const badge = getComparisonStatusBadge(item);
          const progress = getProgressPercent(item);

          return (
            <div
              key={field.key}
              className="min-w-0 space-y-2 rounded-lg border bg-card p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {field.label}
                </span>
                <Badge variant={badge.variant} className={cn("text-[11px]", badge.className)}>
                  {badge.label}
                </Badge>
              </div>

              <div className="space-y-0.5">
                <p className="text-lg font-semibold leading-tight">
                  {formatMacroAmount(item.planned, item.unit)}
                </p>
                {item.target !== null && (
                  <p className="text-xs text-muted-foreground">
                    {formatMacroAmount(item.target, item.unit)} target
                    {evaluation.totalDays > 1 && item.dailyTarget !== null
                      ? ` (${formatMacroAmount(item.dailyTarget, item.unit)}/day)`
                      : ""}
                  </p>
                )}
                {evaluation.totalDays > 1 && (
                  <p className="text-xs text-muted-foreground">
                    Avg {formatMacroAmount(item.dailyAverage, item.unit)}/day
                  </p>
                )}
              </div>

              {item.target !== null && (
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label={`${field.label} progress`}
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={cn(
                      "h-full transition-all",
                      item.status === "over" ? "bg-destructive" : "bg-primary",
                    )}
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
