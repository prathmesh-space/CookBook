import type {
  NutritionPerServing,
  Recipe,
  RecipeIngredient,
  RecipeInstruction,
  UsdaFoodProfile,
} from "@/lib/domain/types";
import type { UsdaFoodCache } from "@/lib/nutrition/cache";
import type { CulinaryProviders } from "@/lib/nutrition/providers";
import { computeNutritionFromFoodMap } from "@/lib/nutrition/usda";
import { isSafeRecipeImageUrl } from "@/lib/recipes/authoring";
import {
  buildInstructionSteps,
  buildUsdaLookupMap,
  deterministicRecipeUuid,
  extractCanonicalCuisines,
  inferDietTags,
  inferIntolerances,
  inferMealSlots,
  parseMeasureText,
  simplifyIngredientQuery,
} from "@/lib/recipes/importer-shared";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

export interface MealDbRawMeal {
  idMeal?: string | null;
  strMeal?: string | null;
  strCategory?: string | null;
  strArea?: string | null;
  strInstructions?: string | null;
  strMealThumb?: string | null;
  strTags?: string | null;
  [key: `strIngredient${number}`]: string | null | undefined;
  [key: `strMeasure${number}`]: string | null | undefined;
}

/**
 * Generates a deterministic UUID for a TheMealDB recipe ID so re-imports
 * upsert idempotently without colliding with starter seed UUIDs (10000000-...).
 */
export function mealDbIdToUuid(idMeal: string): string {
  return deterministicRecipeUuid("20000000", idMeal);
}

export function parseMealDbMeasure(rawMeasure: string | null | undefined): {
  amount: number;
  unit: string;
} {
  return parseMeasureText(rawMeasure);
}

export function parseMealDbInstructions(
  rawInstructions: string | null | undefined,
): RecipeInstruction[] {
  const normalized = (rawInstructions ?? "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  let lines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 1 && lines[0].length > 260) {
    lines = lines[0]
      .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  return buildInstructionSteps(lines);
}

export function simplifyIngredientForUsda(name: string): string {
  return simplifyIngredientQuery(name);
}

export function normalizeMealDbRecipe(
  raw: MealDbRawMeal,
  options: { createdAt?: string } = {},
): Recipe | null {
  const idMeal = raw.idMeal?.trim() ?? "";
  const title = raw.strMeal?.trim() ?? "";
  if (!idMeal || !/^\d+$/.test(idMeal) || !title) {
    return null;
  }

  const ingredients: RecipeIngredient[] = [];
  for (let i = 1; i <= 20; i += 1) {
    const rawName = raw[`strIngredient${i}`]?.trim() ?? "";
    if (!rawName) continue;
    const rawMeasure = raw[`strMeasure${i}`];
    const parsedMeasure = parseMealDbMeasure(rawMeasure);
    ingredients.push({
      name: rawName.slice(0, 120),
      amount: parsedMeasure.amount,
      unit: parsedMeasure.unit,
    });
  }

  const instructions = parseMealDbInstructions(raw.strInstructions);
  if (ingredients.length === 0 || instructions.length === 0) {
    return null;
  }

  const area = raw.strArea?.trim() ?? "";
  const canonicalCuisines = extractCanonicalCuisines([area]);
  const cuisines =
    canonicalCuisines.length > 0
      ? canonicalCuisines
      : area && area.toLowerCase() !== "unknown"
        ? [area]
        : [];
  const category = raw.strCategory?.trim() ?? "";
  const rawTags = (raw.strTags ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const mealSlots = inferMealSlots(category, rawTags);
  const intolerances = inferIntolerances(ingredients);
  const dietTags = inferDietTags(category, rawTags, ingredients, intolerances);
  const servings =
    mealSlots.includes("breakfast") || category.toLowerCase() === "starter"
      ? 2
      : 4;

  const rawThumb = raw.strMealThumb?.trim() ?? "";
  const imageUrl =
    rawThumb && isSafeRecipeImageUrl(rawThumb) ? rawThumb : null;

  const topIngredients = ingredients
    .slice(0, 3)
    .map((ing) => ing.name.toLowerCase())
    .join(", ");
  const descriptor = [
    area && area.toLowerCase() !== "unknown" ? area : null,
    category ? category.toLowerCase() : null,
  ]
    .filter(Boolean)
    .join(" ");
  const summary = descriptor
    ? `${descriptor.charAt(0).toUpperCase()}${descriptor.slice(1)} dish made with ${topIngredients}.`
    : `Classic dish made with ${topIngredients}.`;

  const timestamp = options.createdAt ?? new Date().toISOString();

  return {
    id: mealDbIdToUuid(idMeal),
    ownerId: null,
    source: "curated",
    isPublic: true,
    authorName: "TheMealDB",
    title: title.slice(0, 120),
    summary: summary.slice(0, 500),
    cuisines,
    mealSlots,
    dietTags,
    intolerances,
    servings,
    prepMinutes: null,
    imageUrl,
    ingredients,
    instructions,
    nutritionPerServing: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export async function fetchAllMealDbRecipes(
  fetchFn: typeof fetch = fetch,
): Promise<MealDbRawMeal[]> {
  const letters = "abcdefghijklmnopqrstuvwxyz".split("");
  const byId = new Map<string, MealDbRawMeal>();

  const batches = await Promise.all(
    letters.map(async (letter) => {
      const response = await fetchFn(
        `https://www.themealdb.com/api/json/v1/1/search.php?f=${letter}`,
      );
      if (!response.ok) {
        throw new Error(
          `TheMealDB fetch failed for '${letter}' with status ${response.status}.`,
        );
      }
      const data = (await response.json()) as {
        meals?: MealDbRawMeal[] | null;
      };
      return Array.isArray(data.meals) ? data.meals : [];
    }),
  );

  for (const meals of batches) {
    for (const meal of meals) {
      const id = meal.idMeal?.trim();
      if (id && !byId.has(id)) {
        byId.set(id, meal);
      }
    }
  }

  return Array.from(byId.values());
}

export interface BatchNutritionEnrichmentStats {
  recipesEnriched: number;
  usdaQueriesMade: number;
  usdaCacheHits: number;
  rateLimited: boolean;
}

/**
 * Resolves unique ingredients across an entire recipe catalog once per simplified query,
 * populates the USDA food cache, and attaches per-serving nutrition where resolved.
 */
export async function enrichRecipesNutritionWithUsda(options: {
  recipes: Recipe[];
  providers: Pick<CulinaryProviders, "searchUsdaFoods">;
  cache: UsdaFoodCache;
  seededFoods?: readonly UsdaFoodProfile[];
  onProgress?: (msg: string) => void;
}): Promise<BatchNutritionEnrichmentStats> {
  const queryToProfile = new Map<string, UsdaFoodProfile | null>(
    buildUsdaLookupMap(options.seededFoods ?? []),
  );

  const uniqueQueries = new Set<string>();
  for (const recipe of options.recipes) {
    for (const ingredient of recipe.ingredients) {
      const simplified = simplifyIngredientForUsda(ingredient.name);
      if (simplified) uniqueQueries.add(simplified);
    }
  }

  const newlyMatched: UsdaFoodProfile[] = [];
  let usdaQueriesMade = 0;
  let usdaCacheHits = 0;
  let rateLimited = false;

  const queryList = Array.from(uniqueQueries);
  for (let i = 0; i < queryList.length; i += 1) {
    const query = queryList[i];
    if (queryToProfile.has(query)) {
      usdaCacheHits += 1;
      continue;
    }

    if (rateLimited) {
      queryToProfile.set(query, null);
      continue;
    }

    try {
      const matches = await options.providers.searchUsdaFoods(query, 1);
      usdaQueriesMade += 1;
      const top = matches[0] ?? null;
      queryToProfile.set(query, top);
      if (top) {
        newlyMatched.push(top);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("429")) {
        rateLimited = true;
        options.onProgress?.(
          `USDA rate limit hit after ${usdaQueriesMade} queries; skipping remaining lookups.`,
        );
      }
      queryToProfile.set(query, null);
    }

    if (newlyMatched.length >= 40) {
      await options.cache.upsertFoods(
        newlyMatched.splice(0, newlyMatched.length),
      );
    }
  }

  if (newlyMatched.length > 0) {
    await options.cache.upsertFoods(newlyMatched);
  }

  let recipesEnriched = 0;
  for (const recipe of options.recipes) {
    const profileByIndex = new Map<number, UsdaFoodProfile>();
    const nextIngredients = recipe.ingredients.map((ingredient, index) => {
      const simplified = simplifyIngredientForUsda(ingredient.name);
      const matched = simplified ? queryToProfile.get(simplified) : null;
      if (!matched) return ingredient;
      profileByIndex.set(index, matched);
      return {
        ...ingredient,
        usdaFdcId: matched.fdcId,
      };
    });

    recipe.ingredients = nextIngredients;
    const computed = computeNutritionFromFoodMap(
      recipe.ingredients,
      recipe.servings,
      profileByIndex,
    );

    if (computed.nutritionPerServing) {
      const nutrition: NutritionPerServing = {
        calories: Math.round(computed.nutritionPerServing.calories),
        proteinG: roundToOneDecimal(computed.nutritionPerServing.proteinG),
        carbsG: roundToOneDecimal(computed.nutritionPerServing.carbsG),
        fatG: roundToOneDecimal(computed.nutritionPerServing.fatG),
        sugarG: roundToOneDecimal(computed.nutritionPerServing.sugarG),
        source: "usda",
      };
      recipe.nutritionPerServing = nutrition;
      recipesEnriched += 1;
    }
  }

  return {
    recipesEnriched,
    usdaQueriesMade,
    usdaCacheHits,
    rateLimited,
  };
}
