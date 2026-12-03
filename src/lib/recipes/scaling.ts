import type { RecipeIngredient } from "@/lib/domain/types";

export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 24;

export interface ScaledIngredient {
  name: string;
  unit: string;
  baseAmount: number;
  scaledAmount: number;
  formattedAmount: string;
}

/**
 * Clamps a requested serving count into a safe integer range [1, 24].
 */
export function clampServings(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_SERVINGS;
  }
  const rounded = Math.round(value);
  return Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, rounded));
}

export function roundToTwoDecimals(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundToOneDecimal(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

const METRIC_DECIMAL_UNITS = new Set([
  "g",
  "gram",
  "grams",
  "kg",
  "kilogram",
  "kilograms",
  "mg",
  "milligram",
  "milligrams",
  "ml",
  "milliliter",
  "milliliters",
  "l",
  "liter",
  "liters",
]);

const CULINARY_FRACTIONS: ReadonlyArray<readonly [number, string]> = [
  [1 / 8, "1/8"],
  [1 / 4, "1/4"],
  [1 / 3, "1/3"],
  [3 / 8, "3/8"],
  [1 / 2, "1/2"],
  [5 / 8, "5/8"],
  [2 / 3, "2/3"],
  [3 / 4, "3/4"],
  [7 / 8, "7/8"],
];

const FRACTION_SNAP_TOLERANCE = 0.02;

/**
 * Formats a scaled ingredient quantity cleanly without trailing zeroes.
 */
export function formatScaledAmount(amount: number): string {
  const rounded = roundToTwoDecimals(amount);
  if (rounded === 0) return "0";
  return Number.isInteger(rounded)
    ? String(rounded)
    : String(Number(rounded.toFixed(2)));
}

/**
 * Formats non-metric quantities using kitchen-friendly fractions (e.g. "1 1/2")
 * while keeping metric weights/volumes and off-grid spice measurements decimal.
 */
export function formatCulinaryAmount(amount: number, unit = ""): string {
  const normalizedUnit = unit.trim().replace(/\.+$/, "").toLowerCase();
  if (METRIC_DECIMAL_UNITS.has(normalizedUnit)) {
    return formatScaledAmount(amount);
  }

  const rounded = roundToTwoDecimals(amount);
  if (rounded === 0) return "0";

  const whole = Math.floor(rounded);
  const frac = rounded - whole;
  if (whole > 0 && frac < FRACTION_SNAP_TOLERANCE) {
    return String(whole);
  }
  if (frac >= 1 - FRACTION_SNAP_TOLERANCE) {
    return String(whole + 1);
  }

  let bestLabel: string | null = null;
  let bestDiff = FRACTION_SNAP_TOLERANCE;
  for (const [value, label] of CULINARY_FRACTIONS) {
    const diff = Math.abs(frac - value);
    if (diff <= bestDiff) {
      bestDiff = diff;
      bestLabel = label;
    }
  }

  if (bestLabel) {
    return whole > 0 ? `${whole} ${bestLabel}` : bestLabel;
  }

  return formatScaledAmount(rounded);
}

/**
 * Scales a recipe's ingredient list from baseServings to targetServings without mutating inputs.
 */
export function scaleIngredients(
  ingredients: readonly RecipeIngredient[],
  baseServings: number,
  targetServings: number,
): ScaledIngredient[] {
  const safeBase = Number.isFinite(baseServings) && baseServings >= 1 ? baseServings : 1;
  const safeTarget = clampServings(targetServings);
  const ratio = safeTarget / safeBase;

  return ingredients.map((ingredient) => {
    const scaledAmount = roundToTwoDecimals(ingredient.amount * ratio);
    return {
      name: ingredient.name,
      unit: ingredient.unit,
      baseAmount: ingredient.amount,
      scaledAmount,
      formattedAmount: formatScaledAmount(scaledAmount),
    };
  });
}
