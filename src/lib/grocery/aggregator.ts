import { z } from "zod";
import type {
  AddManualGroceryItemInput,
  AddMealPlanToGroceryListInput,
  AddRecipeToGroceryListInput,
  GroceryItem,
  PlannedMeal,
  Recipe,
  RecipeIngredient,
} from "@/lib/domain/types";
import {
  localDateSchema,
  normalizeDateRange,
} from "@/lib/planner/meal-plan";
import {
  clampServings,
  MAX_SERVINGS,
  MIN_SERVINGS,
  roundToTwoDecimals,
} from "@/lib/recipes/scaling";

const UNIT_ALIASES: Record<string, string> = {
  c: "cup",
  cup: "cup",
  cups: "cup",
  tbs: "tbsp",
  tbsp: "tbsp",
  tbsps: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tsp: "tsp",
  tsps: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  g: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  mg: "mg",
  milligram: "mg",
  milligrams: "mg",
  ml: "ml",
  mls: "ml",
  milliliter: "ml",
  milliliters: "ml",
  l: "l",
  ls: "l",
  liter: "l",
  liters: "l",
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  "fl oz": "fl oz",
  floz: "fl oz",
  clove: "clove",
  cloves: "clove",
  piece: "piece",
  pieces: "piece",
  slice: "slice",
  slices: "slice",
  can: "can",
  cans: "can",
  stalk: "stalk",
  stalks: "stalk",
  leaf: "leaf",
  leaves: "leaf",
  pinch: "pinch",
  pinches: "pinch",
  dash: "dash",
  dashes: "dash",
  whole: "whole",
  wholes: "whole",
  bunch: "bunch",
  bunches: "bunch",
  sprig: "sprig",
  sprigs: "sprig",
  head: "head",
  heads: "head",
  pkg: "package",
  pkgs: "package",
  package: "package",
  packages: "package",
  bottle: "bottle",
  bottles: "bottle",
};

export interface AggregatedIngredientDraft {
  name: string;
  amount: number | null;
  unit: string;
  sourceRecipeId: string | null;
  sourceDateRange: string | null;
}

export interface GroceryMergeUpdate {
  id: string;
  amount: number | null;
  sourceRecipeId: string | null;
  sourceDateRange: string | null;
}

export interface GroceryMergePlan {
  updates: GroceryMergeUpdate[];
  inserts: AggregatedIngredientDraft[];
}

function cleanDisplayText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function resolveSafeBaseServings(servings: number): number {
  return Number.isFinite(servings) && servings >= 1 ? servings : 1;
}

function combineSourceRecipeId(
  current: string | null,
  incoming: string | null,
): string | null {
  return current === incoming ? current : null;
}

export function normalizeIngredientName(name: string): string {
  return cleanDisplayText(name).toLowerCase();
}

export function normalizeGroceryUnit(unit: string): string {
  const cleaned = cleanDisplayText(unit).replace(/\.+$/, "").toLowerCase();
  if (!cleaned) return "";
  return UNIT_ALIASES[cleaned] ?? cleaned;
}

export function formatGroceryDateRange(
  startDate: string,
  endDate: string,
): string {
  const normalized = normalizeDateRange(startDate, endDate);
  return normalized.startDate === normalized.endDate
    ? normalized.startDate
    : `${normalized.startDate}..${normalized.endDate}`;
}

function buildIngredientKey(name: string, unit: string): string {
  return `${normalizeIngredientName(name)}::${normalizeGroceryUnit(unit)}`;
}

interface IngredientOccurrence {
  ingredient: RecipeIngredient;
  scaleRatio: number;
  sourceRecipeId: string | null;
  sourceDateRange: string | null;
}

function aggregateOccurrences(
  occurrences: readonly IngredientOccurrence[],
): AggregatedIngredientDraft[] {
  const drafts: AggregatedIngredientDraft[] = [];
  const indexByKey = new Map<string, number>();

  for (const entry of occurrences) {
    const cleanName = cleanDisplayText(entry.ingredient.name);
    if (!cleanName) continue;

    const rawAmount = entry.ingredient.amount;
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || entry.scaleRatio <= 0) {
      continue;
    }

    const scaled = roundToTwoDecimals(rawAmount * entry.scaleRatio);
    if (scaled <= 0) continue;

    const unit = normalizeGroceryUnit(entry.ingredient.unit ?? "");
    const key = buildIngredientKey(cleanName, unit);
    const existingIdx = indexByKey.get(key);

    if (existingIdx === undefined) {
      indexByKey.set(key, drafts.length);
      drafts.push({
        name: cleanName,
        amount: scaled,
        unit,
        sourceRecipeId: entry.sourceRecipeId,
        sourceDateRange: entry.sourceDateRange,
      });
      continue;
    }

    const current = drafts[existingIdx];
    current.amount = roundToTwoDecimals((current.amount ?? 0) + scaled);
    current.sourceRecipeId = combineSourceRecipeId(
      current.sourceRecipeId,
      entry.sourceRecipeId,
    );
  }

  return drafts;
}

/**
 * Scales a single Recipe's ingredients from its base servings to targetServings
 * and merges duplicate matching ingredients cleanly.
 */
export function aggregateRecipeIngredients(
  recipe: Pick<Recipe, "id" | "servings" | "ingredients">,
  targetServings?: number,
): AggregatedIngredientDraft[] {
  const safeBase = resolveSafeBaseServings(recipe.servings);
  const safeTarget =
    targetServings === undefined ? safeBase : clampServings(targetServings);
  const ratio = safeTarget / safeBase;

  return aggregateOccurrences(
    recipe.ingredients.map((ingredient) => ({
      ingredient,
      scaleRatio: ratio,
      sourceRecipeId: recipe.id,
      sourceDateRange: null,
    })),
  );
}

/**
 * Scales each scheduled Meal's Recipe ingredients by `servingsMultiplier / recipe.servings`
 * and merges matching ingredients across the entire Meal Plan range.
 */
export function aggregateMealPlanIngredients(
  meals: readonly (Pick<PlannedMeal, "servingsMultiplier" | "recipe"> & {
    recipeId?: string | null;
  })[],
  dateRangeLabel: string,
): AggregatedIngredientDraft[] {
  const occurrences: IngredientOccurrence[] = [];

  for (const meal of meals) {
    const safeBase = resolveSafeBaseServings(meal.recipe.servings);
    const multiplier =
      Number.isFinite(meal.servingsMultiplier) && meal.servingsMultiplier > 0
        ? meal.servingsMultiplier
        : 1;
    const ratio = multiplier / safeBase;
    const sourceRecipeId =
      meal.recipeId !== undefined
        ? meal.recipeId || null
        : meal.recipe.id || null;

    for (const ingredient of meal.recipe.ingredients) {
      occurrences.push({
        ingredient,
        scaleRatio: ratio,
        sourceRecipeId,
        sourceDateRange: dateRangeLabel,
      });
    }
  }

  return aggregateOccurrences(occurrences);
}

/**
 * Plans updates and inserts against existing Grocery List items.
 * Only unchecked items are merged into; checked items stay untouched.
 */
export function mergeGroceryItemDrafts(
  existing: readonly GroceryItem[],
  incoming: readonly AggregatedIngredientDraft[],
): GroceryMergePlan {
  const uncheckedByKey = new Map<string, GroceryItem>();
  const workingAmounts = new Map<string, number | null>();

  for (const item of existing) {
    if (item.checked) continue;
    const key = buildIngredientKey(item.name, item.unit);
    if (!uncheckedByKey.has(key)) {
      uncheckedByKey.set(key, item);
      workingAmounts.set(key, item.amount);
    }
  }

  const updatesById = new Map<string, GroceryMergeUpdate>();
  const inserts: AggregatedIngredientDraft[] = [];
  const pendingInsertIdxByKey = new Map<string, number>();

  for (const draft of incoming) {
    const cleanName = cleanDisplayText(draft.name);
    if (!cleanName) continue;
    const unit = normalizeGroceryUnit(draft.unit);
    const key = buildIngredientKey(cleanName, unit);

    const matched = uncheckedByKey.get(key);
    if (matched) {
      const currentAmount = workingAmounts.get(key) ?? null;
      if (currentAmount === null && draft.amount === null) {
        // Avoid duplicating identical unmeasured unchecked items.
        continue;
      }
      if (currentAmount !== null && draft.amount !== null) {
        const nextAmount = roundToTwoDecimals(currentAmount + draft.amount);
        workingAmounts.set(key, nextAmount);
        const priorUpdate = updatesById.get(matched.id);
        updatesById.set(matched.id, {
          id: matched.id,
          amount: nextAmount,
          sourceRecipeId: combineSourceRecipeId(
            priorUpdate ? priorUpdate.sourceRecipeId : matched.sourceRecipeId,
            draft.sourceRecipeId,
          ),
          sourceDateRange:
            draft.sourceDateRange ??
            priorUpdate?.sourceDateRange ??
            matched.sourceDateRange,
        });
        continue;
      }
      // One has an amount and the other is unmeasured (null): keep separate.
    }

    const pendingIdx = pendingInsertIdxByKey.get(key);
    if (pendingIdx !== undefined) {
      const pending = inserts[pendingIdx];
      if (pending.amount === null && draft.amount === null) {
        continue;
      }
      if (pending.amount !== null && draft.amount !== null) {
        pending.amount = roundToTwoDecimals(pending.amount + draft.amount);
        pending.sourceRecipeId = combineSourceRecipeId(
          pending.sourceRecipeId,
          draft.sourceRecipeId,
        );
        continue;
      }
    }

    if (draft.amount !== null || !pendingInsertIdxByKey.has(key)) {
      pendingInsertIdxByKey.set(key, inserts.length);
    }
    inserts.push({
      name: cleanName,
      amount: draft.amount !== null ? roundToTwoDecimals(draft.amount) : null,
      unit,
      sourceRecipeId: draft.sourceRecipeId,
      sourceDateRange: draft.sourceDateRange,
    });
  }

  return {
    updates: Array.from(updatesById.values()),
    inserts,
  };
}

const manualGroceryItemObjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter an item name.")
    .max(120, "Item name must be 120 characters or fewer."),
  amount: z
    .number({ error: "Enter a valid positive amount." })
    .finite("Enter a valid positive amount.")
    .positive("Amount must be greater than 0.")
    .max(100000, "Amount is unreasonably large.")
    .nullable()
    .optional()
    .default(null),
  unit: z
    .string()
    .trim()
    .max(40, "Unit must be 40 characters or fewer.")
    .optional()
    .default(""),
});

function normalizeManualItem(
  data: z.infer<typeof manualGroceryItemObjectSchema>,
): AddManualGroceryItemInput {
  return {
    name: cleanDisplayText(data.name),
    amount: data.amount === null ? null : roundToTwoDecimals(data.amount),
    unit: normalizeGroceryUnit(data.unit),
  };
}

export const manualGroceryItemSchema =
  manualGroceryItemObjectSchema.transform(normalizeManualItem);

const addRecipeToGroceryListObjectSchema = z.object({
  recipeId: z.string().trim().min(1, "Select a Recipe."),
  targetServings: z
    .number({ error: "Servings must be a whole number." })
    .int("Servings must be a whole number.")
    .min(MIN_SERVINGS, `Servings must be at least ${MIN_SERVINGS}.`)
    .max(MAX_SERVINGS, `Servings cannot exceed ${MAX_SERVINGS}.`)
    .optional(),
});

export const addRecipeToGroceryListSchema =
  addRecipeToGroceryListObjectSchema.transform(
    (data): AddRecipeToGroceryListInput => data,
  );

const addMealPlanToGroceryListObjectSchema = z.object({
  startDate: localDateSchema,
  endDate: localDateSchema,
});

export const addMealPlanToGroceryListSchema =
  addMealPlanToGroceryListObjectSchema.transform(
    (data): AddMealPlanToGroceryListInput =>
      normalizeDateRange(data.startDate, data.endDate),
  );

export const postGroceryListSchema = z
  .discriminatedUnion("mode", [
    manualGroceryItemObjectSchema.extend({ mode: z.literal("manual") }),
    addRecipeToGroceryListObjectSchema.extend({ mode: z.literal("recipe") }),
    addMealPlanToGroceryListObjectSchema.extend({ mode: z.literal("meal_plan") }),
  ])
  .transform((data) => {
    if (data.mode === "manual") {
      return { mode: "manual" as const, ...normalizeManualItem(data) };
    }
    if (data.mode === "recipe") {
      return {
        mode: "recipe" as const,
        recipeId: data.recipeId,
        ...(data.targetServings !== undefined
          ? { targetServings: data.targetServings }
          : {}),
      };
    }
    return {
      mode: "meal_plan" as const,
      ...normalizeDateRange(data.startDate, data.endDate),
    };
  });

export const toggleGroceryItemSchema = z.object({
  checked: z.boolean({ error: "Provide a valid checked status." }),
});
