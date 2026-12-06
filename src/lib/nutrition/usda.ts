import type {
  ComputeNutritionResult,
  RecipeIngredient,
  ResolvedNutritionIngredient,
  UsdaFoodProfile,
} from "@/lib/domain/types";
import type { UsdaFoodCache } from "@/lib/nutrition/cache";
import type { CulinaryProviders } from "@/lib/nutrition/providers";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

export type { ComputeNutritionResult, ResolvedNutritionIngredient };

const UNIT_TO_GRAMS: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  mg: 0.001,
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  oz: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
  tsp: 5,
  teaspoon: 5,
  teaspoons: 5,
  tbsp: 15,
  tablespoon: 15,
  tablespoons: 15,
  "fl oz": 30,
  floz: 30,
  cup: 240,
  cups: 240,
  clove: 5,
  cloves: 5,
  slice: 30,
  slices: 30,
  stalk: 40,
  stalks: 40,
  leaf: 10,
  leaves: 10,
  pinch: 0.5,
  dash: 0.5,
  sprig: 3,
  sprigs: 3,
  pod: 1,
  pods: 1,
  inch: 10,
  inches: 10,
  stick: 5,
  sticks: 5,
  handful: 30,
  bunch: 50,
  bunches: 50,
  whole: 100,
  piece: 100,
  pieces: 100,
  can: 400,
  cans: 400,
};

/**
 * Converts a recipe ingredient quantity and unit into approximate grams
 * for per-100g USDA nutrient scaling.
 */
export function convertIngredientAmountToGrams(
  amount: number,
  unit: string,
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const normalizedUnit = unit.trim().toLowerCase().replace(/\.$/, "");
  const factor = UNIT_TO_GRAMS[normalizedUnit] ?? 100;
  return amount * factor;
}

export function computeNutritionFromFoodMap(
  ingredients: readonly RecipeIngredient[],
  servings: number,
  profileByIndex: Map<number, UsdaFoodProfile>,
): ComputeNutritionResult {
  const safeServings =
    Number.isFinite(servings) && servings >= 1 ? servings : 1;

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let totalSugar = 0;

  const resolvedIngredients: ResolvedNutritionIngredient[] = [];
  const unresolvedIngredients: string[] = [];

  for (let i = 0; i < ingredients.length; i += 1) {
    const ingredient = ingredients[i];
    const profile = profileByIndex.get(i);
    if (!profile) {
      unresolvedIngredients.push(ingredient.name);
      continue;
    }

    const grams = convertIngredientAmountToGrams(
      ingredient.amount,
      ingredient.unit,
    );
    const scale = grams / 100;

    totalCalories += profile.nutrientsPer100g.calories * scale;
    totalProtein += profile.nutrientsPer100g.proteinG * scale;
    totalCarbs += profile.nutrientsPer100g.carbsG * scale;
    totalFat += profile.nutrientsPer100g.fatG * scale;
    totalSugar += profile.nutrientsPer100g.sugarG * scale;

    resolvedIngredients.push({
      index: i,
      fdcId: profile.fdcId,
      description: profile.description,
    });
  }

  if (resolvedIngredients.length === 0) {
    return {
      nutritionPerServing: null,
      resolvedIngredients,
      unresolvedIngredients,
    };
  }

  return {
    nutritionPerServing: {
      calories: Math.round(totalCalories / safeServings),
      proteinG: roundToOneDecimal(totalProtein / safeServings),
      carbsG: roundToOneDecimal(totalCarbs / safeServings),
      fatG: roundToOneDecimal(totalFat / safeServings),
      sugarG: roundToOneDecimal(totalSugar / safeServings),
      source: "usda",
    },
    resolvedIngredients,
    unresolvedIngredients,
  };
}

export interface CulinaryNutritionService {
  searchIngredients(query: string, limit?: number): Promise<UsdaFoodProfile[]>;
  computeRecipeNutrition(input: {
    ingredients: readonly RecipeIngredient[];
    servings: number;
  }): Promise<ComputeNutritionResult>;
}

export function createCulinaryNutritionService(deps: {
  providers: CulinaryProviders;
  cache: UsdaFoodCache;
}): CulinaryNutritionService {
  return {
    async searchIngredients(
      query: string,
      limit = 8,
    ): Promise<UsdaFoodProfile[]> {
      const trimmed = query.trim();
      if (!trimmed) return [];

      const results = await deps.providers.searchUsdaFoods(trimmed, limit);
      await deps.cache.upsertFoods(results);
      return results;
    },

    async computeRecipeNutrition(input: {
      ingredients: readonly RecipeIngredient[];
      servings: number;
    }): Promise<ComputeNutritionResult> {
      const explicitIds = Array.from(
        new Set(
          input.ingredients
            .map((item) => item.usdaFdcId)
            .filter(
              (id): id is number =>
                typeof id === "number" && Number.isInteger(id) && id > 0,
            ),
        ),
      );

      const cachedById = await deps.cache.getFoodsByIds(explicitIds);
      const newlyFetched: UsdaFoodProfile[] = [];

      for (const fdcId of explicitIds) {
        if (cachedById.has(fdcId)) continue;
        const fetched = await deps.providers.getUsdaFoodById(fdcId);
        if (fetched) {
          cachedById.set(fdcId, fetched);
          newlyFetched.push(fetched);
        }
      }

      const profileByIndex = new Map<number, UsdaFoodProfile>();
      const searchCacheByName = new Map<string, UsdaFoodProfile | null>();

      for (let i = 0; i < input.ingredients.length; i += 1) {
        const ingredient = input.ingredients[i];
        if (ingredient.usdaFdcId && cachedById.has(ingredient.usdaFdcId)) {
          profileByIndex.set(i, cachedById.get(ingredient.usdaFdcId)!);
          continue;
        }

        const nameKey = ingredient.name.trim().toLowerCase();
        if (!nameKey) continue;

        let matched = searchCacheByName.get(nameKey);
        if (matched === undefined) {
          const candidates = await deps.providers.searchUsdaFoods(nameKey, 1);
          matched = candidates[0] ?? null;
          searchCacheByName.set(nameKey, matched);
          if (matched) {
            newlyFetched.push(matched);
          }
        }

        if (matched) {
          profileByIndex.set(i, matched);
        }
      }

      if (newlyFetched.length > 0) {
        await deps.cache.upsertFoods(newlyFetched);
      }

      return computeNutritionFromFoodMap(
        input.ingredients,
        input.servings,
        profileByIndex,
      );
    },
  };
}
