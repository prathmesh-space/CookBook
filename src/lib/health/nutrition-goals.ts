import { z } from "zod";
import type {
  BackendResult,
  MacroTotals,
  NutritionGoalInput,
  PlannedMeal,
} from "@/lib/domain/types";
import {
  expandLocalDateRange,
  normalizeDateRange,
  summarizeDailyMacros,
} from "@/lib/planner/meal-plan";
import { MAX_MACRO_VALUE } from "@/lib/recipes/authoring";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

export type MacroKey = keyof MacroTotals;

export interface MacroFieldMeta {
  key: MacroKey;
  label: string;
  unit: "kcal" | "g";
}

export const NUTRITION_GOAL_FIELDS: readonly MacroFieldMeta[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "proteinG", label: "Protein", unit: "g" },
  { key: "carbsG", label: "Carbohydrates", unit: "g" },
  { key: "fatG", label: "Fat", unit: "g" },
  { key: "sugarG", label: "Sugar", unit: "g" },
] as const;

export const DEFAULT_NUTRITION_GOAL: NutritionGoalInput = {
  calories: 2000,
  proteinG: 150,
  carbsG: 225,
  fatG: 65,
  sugarG: 50,
};

const goalMacroValueSchema = z
  .number({ error: "Enter a valid non-negative number." })
  .finite("Enter a valid non-negative number.")
  .min(0, "Target must be 0 or greater.")
  .max(MAX_MACRO_VALUE, `Target must be ${MAX_MACRO_VALUE} or fewer.`)
  .transform(roundToOneDecimal);

export const nutritionGoalInputSchema = z.object({
  calories: goalMacroValueSchema,
  proteinG: goalMacroValueSchema,
  carbsG: goalMacroValueSchema,
  fatG: goalMacroValueSchema,
  sugarG: goalMacroValueSchema,
});

export function parseNutritionGoalInput(
  input: NutritionGoalInput,
): BackendResult<NutritionGoalInput> {
  const parsed = nutritionGoalInputSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".");
    if (!key) continue;
    fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
  }
  return {
    ok: false,
    error: {
      code: "validation_error",
      message: "Please enter valid non-negative Nutrition Goal targets.",
      fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
    },
  };
}

export type NutritionGoalFormValues = Record<MacroKey, string>;

export function toNutritionGoalFormValues(
  goal: NutritionGoalInput | null | undefined,
): NutritionGoalFormValues {
  const source = goal ?? DEFAULT_NUTRITION_GOAL;
  return {
    calories: String(source.calories ?? 0),
    proteinG: String(source.proteinG ?? 0),
    carbsG: String(source.carbsG ?? 0),
    fatG: String(source.fatG ?? 0),
    sugarG: String(source.sugarG ?? 0),
  };
}

export function parseNutritionGoalFormValues(
  raw: NutritionGoalFormValues,
): BackendResult<NutritionGoalInput> {
  const fieldErrors: Record<string, string[]> = {};
  const numericValues: Partial<NutritionGoalInput> = {};

  for (const field of NUTRITION_GOAL_FIELDS) {
    const trimmed = (raw[field.key] ?? "").trim();
    if (!trimmed) {
      fieldErrors[field.key] = [`${field.label} target is required.`];
      continue;
    }
    const parsed = Number(trimmed);
    const result = goalMacroValueSchema.safeParse(parsed);
    if (!result.success) {
      fieldErrors[field.key] = [
        result.error.issues[0]?.message || `Enter a valid ${field.label} target.`,
      ];
      continue;
    }
    numericValues[field.key] = result.data;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message: "Please enter valid non-negative Nutrition Goal targets.",
        fieldErrors,
      },
    };
  }

  return {
    ok: true,
    data: numericValues as NutritionGoalInput,
  };
}

export type MacroComparisonStatus = "unset" | "under" | "on_target" | "over";

export interface MacroComparison {
  key: MacroKey;
  label: string;
  unit: "kcal" | "g";
  planned: number;
  dailyAverage: number;
  target: number | null;
  dailyTarget: number | null;
  delta: number | null;
  percentOfTarget: number | null;
  status: MacroComparisonStatus;
}

export interface DailyNutritionBreakdown {
  date: string;
  mealCount: number;
  mealsWithoutNutritionCount: number;
  totals: MacroTotals;
}

export interface NutritionEvaluation {
  startDate: string;
  endDate: string;
  totalDays: number;
  scheduledMealCount: number;
  missingNutritionMealCount: number;
  totals: MacroTotals;
  dailyAverage: MacroTotals;
  days: DailyNutritionBreakdown[];
  comparisons: Record<MacroKey, MacroComparison>;
}

function buildMacroComparison(
  field: MacroFieldMeta,
  planned: number,
  dailyAverage: number,
  dailyTarget: number | null,
  totalDays: number,
): MacroComparison {
  if (dailyTarget === null) {
    return {
      key: field.key,
      label: field.label,
      unit: field.unit,
      planned,
      dailyAverage,
      target: null,
      dailyTarget: null,
      delta: null,
      percentOfTarget: null,
      status: "unset",
    };
  }

  const target = roundToOneDecimal(dailyTarget * totalDays);
  const delta = Math.round((planned - target + Number.EPSILON) * 10) / 10;

  let status: MacroComparisonStatus = "under";
  if (planned > target) {
    status = "over";
  } else if (planned === target) {
    status = "on_target";
  }

  const percentOfTarget =
    target === 0
      ? planned === 0
        ? 100
        : null
      : Math.round((planned / target) * 100);

  return {
    key: field.key,
    label: field.label,
    unit: field.unit,
    planned,
    dailyAverage,
    target,
    dailyTarget,
    delta,
    percentOfTarget,
    status,
  };
}

export function evaluateNutritionAgainstGoal(input: {
  meals: readonly Pick<PlannedMeal, "planDate" | "servingsMultiplier" | "recipe">[];
  startDate: string;
  endDate?: string | null;
  goal: NutritionGoalInput | null;
}): NutritionEvaluation {
  const { startDate, endDate } = normalizeDateRange(
    input.startDate,
    input.endDate,
  );
  const dates = expandLocalDateRange(startDate, endDate);
  const effectiveEndDate = dates[dates.length - 1] ?? endDate;
  const dateSet = new Set(dates);

  const mealsByDate = new Map<
    string,
    Pick<PlannedMeal, "planDate" | "servingsMultiplier" | "recipe">[]
  >();
  for (const date of dates) {
    mealsByDate.set(date, []);
  }

  const inRangeMeals: Pick<
    PlannedMeal,
    "planDate" | "servingsMultiplier" | "recipe"
  >[] = [];

  for (const meal of input.meals) {
    if (!dateSet.has(meal.planDate)) continue;
    inRangeMeals.push(meal);
    mealsByDate.get(meal.planDate)?.push(meal);
  }

  const days: DailyNutritionBreakdown[] = dates.map((date) => {
    const dayMeals = mealsByDate.get(date) ?? [];
    const mealsWithoutNutritionCount = dayMeals.filter(
      (m) => m.recipe.nutritionPerServing === null,
    ).length;
    return {
      date,
      mealCount: dayMeals.length,
      mealsWithoutNutritionCount,
      totals: summarizeDailyMacros(dayMeals),
    };
  });

  const totalDays = Math.max(1, dates.length);
  const totals = summarizeDailyMacros(inRangeMeals);
  const dailyAverage: MacroTotals = {
    calories: roundToOneDecimal(totals.calories / totalDays),
    proteinG: roundToOneDecimal(totals.proteinG / totalDays),
    carbsG: roundToOneDecimal(totals.carbsG / totalDays),
    fatG: roundToOneDecimal(totals.fatG / totalDays),
    sugarG: roundToOneDecimal(totals.sugarG / totalDays),
  };

  const missingNutritionMealCount = inRangeMeals.filter(
    (m) => m.recipe.nutritionPerServing === null,
  ).length;

  const comparisons = Object.fromEntries(
    NUTRITION_GOAL_FIELDS.map((field) => [
      field.key,
      buildMacroComparison(
        field,
        totals[field.key],
        dailyAverage[field.key],
        input.goal ? input.goal[field.key] : null,
        totalDays,
      ),
    ]),
  ) as Record<MacroKey, MacroComparison>;

  return {
    startDate,
    endDate: effectiveEndDate,
    totalDays: dates.length,
    scheduledMealCount: inRangeMeals.length,
    missingNutritionMealCount,
    totals,
    dailyAverage,
    days,
    comparisons,
  };
}
