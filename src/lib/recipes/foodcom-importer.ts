import type {
  NutritionPerServing,
  Recipe,
  RecipeIngredient,
  UsdaFoodProfile,
} from "@/lib/domain/types";
import {
  isSafeRecipeImageUrl,
  MAX_MACRO_VALUE,
} from "@/lib/recipes/authoring";
import {
  buildInstructionSteps,
  decodeHtmlEntities,
  deterministicRecipeUuid,
  extractCanonicalCuisines,
  inferDietTags,
  inferIntolerances,
  inferMealSlots,
  parseCsvStream,
  parseMeasureText,
  simplifyIngredientQuery,
} from "@/lib/recipes/importer-shared";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

export { parseCsvStream };

const INDIAN_DISH_TITLE_RE =
  /\b(indian|biryani|tandoori|tikka masala|butter chicken|rogan josh|palak paneer|saag paneer|makhani|dal|samosa|pakora|dosa|idli|sambar|rasam|chana masala|rajma|korma|vindaloo|madras curry|aloo gobi|paratha|naan|chapati|roti|gulab jamun|kheer|halwa|lassi|pulao|kofta|paneer|raita|garam masala|bhel|chole|bhindi|khichdi)\b/i;

export const FOODCOM_DATASET_CSV_URL =
  "https://huggingface.co/datasets/untitledwebsite123/food-recipes/resolve/main/recipes.csv";

export interface FoodComRawRow {
  RecipeId?: string;
  Name?: string;
  AuthorName?: string;
  CookTime?: string;
  PrepTime?: string;
  TotalTime?: string;
  DatePublished?: string;
  Description?: string;
  Images?: string;
  RecipeCategory?: string;
  Keywords?: string;
  RecipeIngredientQuantities?: string;
  RecipeIngredientParts?: string;
  AggregatedRating?: string;
  ReviewCount?: string;
  Calories?: string;
  FatContent?: string;
  SugarContent?: string;
  CarbohydrateContent?: string;
  ProteinContent?: string;
  RecipeServings?: string;
  RecipeInstructions?: string;
}

export interface NormalizeFoodComOptions {
  requireImage?: boolean;
  minRating?: number;
  minReviews?: number;
  maxServings?: number;
  cuisineFilter?: string;
  usdaFoodByQuery?: ReadonlyMap<string, UsdaFoodProfile>;
  defaultCreatedAt?: string;
}

/**
 * Deterministic UUID inside the 30000000 namespace for Food.com rows so
 * starter seeds (10000000) and TheMealDB rows (20000000) stay disjoint.
 */
export function foodComIdToUuid(recipeId: string): string {
  return deterministicRecipeUuid("30000000", recipeId);
}

/**
 * Parses R vector notation from the Food.com CSV dataset, such as
 * `c("blueberries", NA, "sugar")`, `"single value"`, or `character(0)`.
 */
export function parseRVector(raw: string | null | undefined): string[] {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed === "NA" || trimmed === "character(0)") {
    return [];
  }

  let body = trimmed;
  if (body.startsWith("c(") && body.endsWith(")")) {
    body = body.slice(2, -1).trim();
  } else if (body.startsWith('"') && body.endsWith('"') && body.length >= 2) {
    return [body.slice(1, -1).replace(/\\"/g, '"').trim()].filter(Boolean);
  } else {
    return [body];
  }

  if (!body) return [];

  const items: string[] = [];
  let i = 0;

  while (i < body.length) {
    while (i < body.length && (body[i] === "," || /\s/.test(body[i]))) {
      i += 1;
    }
    if (i >= body.length) break;

    if (body[i] === '"') {
      i += 1;
      let val = "";
      while (i < body.length) {
        if (body[i] === "\\") {
          if (i + 1 < body.length) {
            val += body[i + 1];
            i += 2;
            continue;
          }
        }
        if (body[i] === '"') {
          i += 1;
          break;
        }
        val += body[i];
        i += 1;
      }
      items.push(val.replace(/\s+/g, " ").trim());
    } else {
      let token = "";
      while (i < body.length && body[i] !== ",") {
        token += body[i];
        i += 1;
      }
      const clean = token.trim();
      items.push(clean === "NA" || clean === "NULL" ? "" : clean);
    }
  }

  return items;
}

/**
 * Parses ISO-8601 durations like `PT45M` or `PT1H30M` into integer minutes (0..1440).
 */
export function parseIsoDurationMinutes(
  raw: string | null | undefined,
): number | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed === "NA") return null;

  const match = trimmed.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
  if (!match) return null;

  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  const total = hours * 60 + minutes;
  if (!Number.isFinite(total) || total <= 0 || total > 1440) {
    return null;
  }
  return Math.round(total);
}

function parseMacroNumber(raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(MAX_MACRO_VALUE, roundToOneDecimal(parsed));
}

function resolveTimestamp(rawDate: string | undefined, fallback: string): string {
  const trimmed = rawDate?.trim();
  if (!trimmed) return fallback;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return fallback;
  const maxDateMs = Date.parse("2025-12-31T23:59:59.000Z");
  return new Date(Math.min(ms, maxDateMs)).toISOString();
}

export function normalizeFoodComRecipe(
  raw: FoodComRawRow,
  options: NormalizeFoodComOptions = {},
): Recipe | null {
  const recipeId = raw.RecipeId?.trim() ?? "";
  if (!recipeId || !/^\d+$/.test(recipeId)) {
    return null;
  }

  const minReviews = options.minReviews ?? 1;
  const minRating = options.minRating ?? 3.5;
  const reviewCount = Number(raw.ReviewCount ?? 0);
  const rating = Number(raw.AggregatedRating ?? 0);

  if (
    minReviews > 0 &&
    (!Number.isFinite(reviewCount) || reviewCount < minReviews)
  ) {
    return null;
  }
  if (minRating > 0 && (!Number.isFinite(rating) || rating < minRating)) {
    return null;
  }

  const title = decodeHtmlEntities(raw.Name ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (title.length < 2) {
    return null;
  }

  const imageCandidates = parseRVector(raw.Images)
    .map((url) => url.trim().replace(/^http:\/\//i, "https://"))
    .filter((url) => isSafeRecipeImageUrl(url));
  const imageUrl = imageCandidates[0] ?? null;

  if ((options.requireImage ?? true) && !imageUrl) {
    return null;
  }

  const rawServings = Number(raw.RecipeServings);
  const maxServings = options.maxServings ?? 24;
  if (
    !Number.isFinite(rawServings) ||
    rawServings < 1 ||
    Math.round(rawServings) > maxServings
  ) {
    return null;
  }
  const servings = Math.round(rawServings);

  const rawCalories = Number(raw.Calories);
  if (
    !Number.isFinite(rawCalories) ||
    rawCalories <= 0 ||
    rawCalories > MAX_MACRO_VALUE
  ) {
    return null;
  }

  const nutritionPerServing: NutritionPerServing = {
    calories: Math.round(rawCalories),
    proteinG: parseMacroNumber(raw.ProteinContent),
    carbsG: parseMacroNumber(raw.CarbohydrateContent),
    fatG: parseMacroNumber(raw.FatContent),
    sugarG: parseMacroNumber(raw.SugarContent),
    source: "estimated",
  };

  const parts = parseRVector(raw.RecipeIngredientParts);
  const quantities = parseRVector(raw.RecipeIngredientQuantities);
  const ingredients: RecipeIngredient[] = [];

  for (let i = 0; i < parts.length && ingredients.length < 100; i += 1) {
    const cleanName = decodeHtmlEntities(parts[i] ?? "")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanName) continue;

    const measure = parseMeasureText(quantities[i] ?? "");
    const simplified = simplifyIngredientQuery(cleanName);
    const matchedUsda = simplified
      ? options.usdaFoodByQuery?.get(simplified)
      : undefined;

    ingredients.push({
      name: cleanName.slice(0, 120),
      amount: measure.amount,
      unit: measure.unit,
      ...(matchedUsda ? { usdaFdcId: matchedUsda.fdcId } : {}),
    });
  }

  if (ingredients.length < 2) {
    return null;
  }

  const rawSteps = parseRVector(raw.RecipeInstructions);
  const instructions = buildInstructionSteps(rawSteps);
  if (instructions.length === 0) {
    return null;
  }

  const category = decodeHtmlEntities(raw.RecipeCategory ?? "").trim();
  const keywords = parseRVector(raw.Keywords).map((kw) =>
    decodeHtmlEntities(kw).trim(),
  );

  const cuisines = extractCanonicalCuisines([category, ...keywords]).slice(
    0,
    5,
  );
  if (options.cuisineFilter) {
    const wanted = options.cuisineFilter.trim().toLowerCase();
    const matchesCuisine =
      cuisines.some((c) => c.toLowerCase() === wanted) ||
      (wanted === "indian" &&
        (INDIAN_DISH_TITLE_RE.test(title) ||
          keywords.some((kw) => INDIAN_DISH_TITLE_RE.test(kw))));
    if (!matchesCuisine) {
      return null;
    }
    if (wanted === "indian" && !cuisines.includes("Indian")) {
      cuisines.unshift("Indian");
    }
  }
  const mealSlots = inferMealSlots(category, keywords);
  const intolerances = inferIntolerances(ingredients);
  const dietTags = inferDietTags(category, keywords, ingredients, intolerances);
  const prepMinutes =
    parseIsoDurationMinutes(raw.PrepTime) ??
    parseIsoDurationMinutes(raw.TotalTime);

  const rawDesc = decodeHtmlEntities(raw.Description ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const isBoilerplateDesc =
    !rawDesc ||
    /^Make and share this .+ recipe from Food\.com\.?$/i.test(rawDesc);

  const topIngredients = ingredients
    .slice(0, 3)
    .map((ing) => ing.name.toLowerCase())
    .join(", ");
  const descriptor = [cuisines[0] ?? null, category ? category.toLowerCase() : null]
    .filter(Boolean)
    .join(" ");
  const summary = (
    isBoilerplateDesc
      ? descriptor
        ? `${descriptor.charAt(0).toUpperCase()}${descriptor.slice(1)} recipe made with ${topIngredients}.`
        : `Home-cooked recipe made with ${topIngredients}.`
      : rawDesc
  ).slice(0, 500);

  const defaultTs = options.defaultCreatedAt ?? "2025-12-01T00:00:00.000Z";
  const timestamp = resolveTimestamp(raw.DatePublished, defaultTs);
  const authorName =
    decodeHtmlEntities(raw.AuthorName ?? "").trim().slice(0, 80) || "Food.com";

  return {
    id: foodComIdToUuid(recipeId),
    ownerId: null,
    source: "curated",
    isPublic: true,
    authorName,
    title: title.slice(0, 120),
    summary,
    cuisines,
    mealSlots,
    dietTags,
    intolerances,
    servings,
    prepMinutes,
    imageUrl,
    ingredients,
    instructions,
    nutritionPerServing,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export interface StreamFoodComOptions extends NormalizeFoodComOptions {
  csvUrl?: string;
  limit?: number;
  batchSize?: number;
  fetchFn?: typeof fetch;
  onBatch: (
    batch: Recipe[],
    stats: { scanned: number; accepted: number },
  ) => Promise<void>;
}

export interface StreamFoodComSummary {
  scanned: number;
  accepted: number;
  skipped: number;
}

/**
 * Streams the Food.com open CSV dataset, normalizes passing high-quality rows,
 * flushes each batch via `onBatch`, and aborts the HTTP download once `limit`
 * recipes are collected.
 */
export async function streamFoodComRecipes(
  options: StreamFoodComOptions,
): Promise<StreamFoodComSummary> {
  const url = options.csvUrl ?? FOODCOM_DATASET_CSV_URL;
  const limit = Math.max(1, options.limit ?? 20000);
  const batchSize = Math.max(1, options.batchSize ?? 200);
  const fetchFn = options.fetchFn ?? fetch;

  const controller = new AbortController();
  const response = await fetchFn(url, { signal: controller.signal });
  if (!response.ok || !response.body) {
    throw new Error(
      `Failed to fetch Food.com dataset from ${url}: status ${response.status}.`,
    );
  }

  let headers: string[] | null = null;
  let scanned = 0;
  let accepted = 0;
  let skipped = 0;
  const seenIds = new Set<string>();
  let pendingBatch: Recipe[] = [];

  try {
    await parseCsvStream(response.body, async (fields) => {
      if (!headers) {
        headers = fields;
        return true;
      }

      if (fields.length !== headers.length) {
        skipped += 1;
        return true;
      }

      scanned += 1;
      const record: Record<string, string> = {};
      for (let i = 0; i < headers.length; i += 1) {
        record[headers[i]] = fields[i];
      }

      const recipe = normalizeFoodComRecipe(record, options);
      if (!recipe || seenIds.has(recipe.id)) {
        skipped += 1;
        return true;
      }

      seenIds.add(recipe.id);
      pendingBatch.push(recipe);
      accepted += 1;

      if (pendingBatch.length >= batchSize || accepted >= limit) {
        const toFlush = pendingBatch;
        pendingBatch = [];
        await options.onBatch(toFlush, { scanned, accepted });
      }

      if (accepted >= limit) {
        controller.abort();
        return false;
      }

      return true;
    });
  } catch (error) {
    // Ignore expected AbortError once we stopped early at `limit`
    if (!(accepted >= limit && error instanceof Error && error.name === "AbortError")) {
      throw error;
    }
  }

  if (pendingBatch.length > 0) {
    await options.onBatch(pendingBatch, { scanned, accepted });
  }

  return { scanned, accepted, skipped };
}
