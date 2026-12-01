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
