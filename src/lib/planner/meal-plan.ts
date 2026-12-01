import { z } from "zod";
import type {
  MacroTotals,
  MealSlot,
  PlannedMeal,
  ScheduleMealInput,
  UpdatePlannedMealInput,
} from "@/lib/domain/types";
import { MEAL_SLOTS } from "@/lib/recipes/catalog";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const MIN_SERVINGS_MULTIPLIER = 0.25;
export const MAX_SERVINGS_MULTIPLIER = 24;
export const MAX_PLAN_RANGE_DAYS = 62;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function parseLocalDateParts(dateStr: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const match = LOCAL_DATE_PATTERN.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidLocalDate(value: string): boolean {
  return parseLocalDateParts(value) !== null;
}

export function formatLocalDate(
  year: number,
  month: number,
  day: number,
): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Formats a JS Date using its local calendar year/month/day without UTC shifts.
 */
export function toLocalDateString(date: Date): string {
  return formatLocalDate(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
}

export function addDaysToLocalDate(dateStr: string, days: number): string {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) {
    throw new Error(`Invalid local date: ${dateStr}`);
  }
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return formatLocalDate(
    utc.getUTCFullYear(),
    utc.getUTCMonth() + 1,
    utc.getUTCDate(),
  );
}

export function normalizeDateRange(
  start: string,
  end?: string | null,
): { startDate: string; endDate: string } {
  const cleanStart = start.trim();
  const cleanEnd = end?.trim();
  if (!cleanEnd || !isValidLocalDate(cleanEnd)) {
    return { startDate: cleanStart, endDate: cleanStart };
  }
  return cleanEnd < cleanStart
    ? { startDate: cleanEnd, endDate: cleanStart }
    : { startDate: cleanStart, endDate: cleanEnd };
}

export function expandLocalDateRange(
  start: string,
  end?: string | null,
  maxDays = MAX_PLAN_RANGE_DAYS,
): string[] {
  const { startDate, endDate } = normalizeDateRange(start, end);
  if (!isValidLocalDate(startDate) || !isValidLocalDate(endDate)) {
    return [];
  }
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && dates.length < maxDays) {
    dates.push(cursor);
    cursor = addDaysToLocalDate(cursor, 1);
  }
  return dates;
}

export interface CalendarCell {
  date: string;
  day: number;
  inCurrentMonth: boolean;
}

export interface MonthCalendarGrid {
  year: number;
  month: number;
  monthLabel: string;
  startDate: string;
  endDate: string;
  weeks: CalendarCell[][];
}

export function getMonthCalendarGrid(
  year: number,
  month: number,
): MonthCalendarGrid {
  const firstOfMonth = formatLocalDate(year, month, 1);
  const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = Math.ceil((firstDayOfWeek + daysInMonth) / 7) * 7;

  const gridStart = addDaysToLocalDate(firstOfMonth, -firstDayOfWeek);
  const weeks: CalendarCell[][] = [];

  for (let i = 0; i < totalCells; i += 7) {
    const week: CalendarCell[] = [];
    for (let j = 0; j < 7; j += 1) {
      const date = addDaysToLocalDate(gridStart, i + j);
      const parts = parseLocalDateParts(date)!;
      week.push({
        date,
        day: parts.day,
        inCurrentMonth: parts.year === year && parts.month === month,
      });
    }
    weeks.push(week);
  }

  const lastWeek = weeks[weeks.length - 1];
  return {
    year,
    month,
    monthLabel: `${MONTH_NAMES[month - 1]} ${year}`,
    startDate: weeks[0][0].date,
    endDate: lastWeek[6].date,
    weeks,
  };
}

function toFiniteNonNegative(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 0;
  }
  return numeric;
}

export function computeMealMacros(
  meal: Pick<PlannedMeal, "servingsMultiplier" | "recipe">,
): MacroTotals {
  const n = meal.recipe.nutritionPerServing;
  if (!n) {
    return { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, sugarG: 0 };
  }
  const m = toFiniteNonNegative(meal.servingsMultiplier);
  return {
    calories: roundToOneDecimal(toFiniteNonNegative(n.calories) * m),
    proteinG: roundToOneDecimal(toFiniteNonNegative(n.proteinG) * m),
    carbsG: roundToOneDecimal(toFiniteNonNegative(n.carbsG) * m),
    fatG: roundToOneDecimal(toFiniteNonNegative(n.fatG) * m),
    sugarG: roundToOneDecimal(toFiniteNonNegative(n.sugarG) * m),
  };
}

export function summarizeDailyMacros(
  meals: readonly Pick<PlannedMeal, "servingsMultiplier" | "recipe">[],
): MacroTotals {
  let calories = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let sugarG = 0;

  for (const meal of meals) {
    const m = computeMealMacros(meal);
    calories += m.calories;
    proteinG += m.proteinG;
    carbsG += m.carbsG;
    fatG += m.fatG;
    sugarG += m.sugarG;
  }

  return {
    calories: roundToOneDecimal(calories),
    proteinG: roundToOneDecimal(proteinG),
    carbsG: roundToOneDecimal(carbsG),
    fatG: roundToOneDecimal(fatG),
    sugarG: roundToOneDecimal(sugarG),
  };
}

export function createEmptySlotMap(): Record<MealSlot, PlannedMeal[]> {
  return {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
  };
}

export function groupMealsByDateAndSlot(
  meals: readonly PlannedMeal[],
): Record<string, Record<MealSlot, PlannedMeal[]>> {
  const grouped: Record<string, Record<MealSlot, PlannedMeal[]>> = {};
  for (const meal of meals) {
    if (!grouped[meal.planDate]) {
      grouped[meal.planDate] = createEmptySlotMap();
    }
    grouped[meal.planDate][meal.mealSlot].push(meal);
  }
  return grouped;
}

export const localDateSchema = z
  .string()
  .trim()
  .refine(isValidLocalDate, "Enter a valid YYYY-MM-DD calendar date.");

export const mealSlotSchema = z.enum(MEAL_SLOTS);

export const servingsMultiplierSchema = z
  .number({ error: "Enter a valid servings multiplier." })
  .finite("Enter a valid servings multiplier.")
  .min(
    MIN_SERVINGS_MULTIPLIER,
    `Servings multiplier must be at least ${MIN_SERVINGS_MULTIPLIER}.`,
  )
  .max(
    MAX_SERVINGS_MULTIPLIER,
    `Servings multiplier must be ${MAX_SERVINGS_MULTIPLIER} or fewer.`,
  )
  .transform((v) => Math.round((v + Number.EPSILON) * 100) / 100);

export const scheduleMealInputSchema = z
  .object({
    planDate: localDateSchema.optional(),
    planDates: z.array(localDateSchema).min(1).max(MAX_PLAN_RANGE_DAYS).optional(),
    mealSlot: mealSlotSchema,
    recipeId: z.string().trim().min(1, "Select a Recipe to schedule."),
    servingsMultiplier: servingsMultiplierSchema.default(1),
  })
  .refine(
    (data) => Boolean(data.planDate) || Boolean(data.planDates?.length),
    {
      message: "Select at least one calendar date.",
      path: ["planDates"],
    },
  )
  .transform(
    (data): ScheduleMealInput => ({
      planDates: Array.from(
        new Set(data.planDates ?? (data.planDate ? [data.planDate] : [])),
      ),
      mealSlot: data.mealSlot,
      recipeId: data.recipeId,
      servingsMultiplier: data.servingsMultiplier,
    }),
  );

export const updatePlannedMealSchema = z
  .object({
    planDate: localDateSchema.optional(),
    mealSlot: mealSlotSchema.optional(),
    servingsMultiplier: servingsMultiplierSchema.optional(),
  })
  .refine(
    (data) =>
      data.planDate !== undefined ||
      data.mealSlot !== undefined ||
      data.servingsMultiplier !== undefined,
    { message: "Provide at least one field to update." },
  )
  .transform((data): UpdatePlannedMealInput => data);
