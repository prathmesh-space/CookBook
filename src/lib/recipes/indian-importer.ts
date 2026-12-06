import type {
  MealSlot,
  NutritionPerServing,
  Recipe,
  RecipeIngredient,
  RecipeInstruction,
  UsdaFoodProfile,
} from "@/lib/domain/types";
import type { UsdaFoodCache } from "@/lib/nutrition/cache";
import type { CulinaryProviders } from "@/lib/nutrition/providers";
import { computeNutritionFromFoodMap } from "@/lib/nutrition/usda";
import { MAX_MACRO_VALUE } from "@/lib/recipes/authoring";
import {
  buildInstructionSteps,
  decodeHtmlEntities,
  deterministicRecipeUuid,
  extractCanonicalCuisines,
  inferDietTags,
  inferIntolerances,
  parseCsvStream,
  parseMeasureText,
  simplifyIngredientQuery,
} from "@/lib/recipes/importer-shared";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

export const INDIAN_DATASET_CSV_URL =
  "https://raw.githubusercontent.com/kanishk307/IndianFoodDatasetGeneration/main/Dataset/IndianFoodDatasetCSV.csv";

export const INDIAN_NUTRITION_JSON_URL =
  "https://raw.githubusercontent.com/prabhubng/indian-nutrition-data/main/foods-simple.json";

export interface IndianRawRow {
  Srno?: string;
  RecipeName?: string;
  TranslatedRecipeName?: string;
  Ingredients?: string;
  TranslatedIngredients?: string;
  PrepTimeInMins?: string;
  CookTimeInMins?: string;
  TotalTimeInMins?: string;
  Servings?: string;
  Cuisine?: string;
  Course?: string;
  Diet?: string;
  Instructions?: string;
  TranslatedInstructions?: string;
  URL?: string;
}

export interface IndianNutritionJsonItem {
  name?: string;
  hindi?: string;
  cal?: number;
  pro?: number;
  fat?: number;
  carb?: number;
}

const INDIAN_CANONICAL_CUISINES = new Set<string>([
  "Indian",
  "North Indian",
  "South Indian",
  "Bengali",
  "Maharashtrian",
  "Kerala",
  "Tamil Nadu",
  "Karnataka",
  "Rajasthani",
  "Andhra",
  "Gujarati",
  "Goan",
  "Punjabi",
  "Chettinad",
  "Kashmiri",
  "Mangalorean",
  "Parsi",
  "Indo-Chinese",
  "Awadhi",
  "Odia",
  "Sindhi",
  "Konkan",
  "Mughlai",
  "Bihari",
  "Hyderabadi",
  "Assamese",
  "Northeast Indian",
  "Himachali",
  "Udupi",
  "Coorg",
  "Lucknowi",
  "Malabar",
  "Malvani",
  "Uttarakhand",
  "Haryanvi",
  "Kongunadu",
  "Jharkhand",
]);

const NON_INDIAN_TITLE_KEYWORDS_RE =
  /\b(indian|masala|tandoori|biryani|paneer|dal|daal|dosa|idli|sambar|rasam|paratha|parotta|naan|roti|chapati|phulka|poori|puri|chutney|raita|sabzi|sabji|bhaji|pulao|khichdi|kofta|korma|vindaloo|tikka|kadai|karahi|tadka|halwa|kheer|payasam|laddu|ladoo|barfi|burfi|gulab jamun|jalebi|samosa|pakora|pakoda|bhindi|karela|aloo|baingan|palak|chole|rajma|poha|upma|vada|medu|pongal|uttapam|appam|avial|thepla|dhokla|modak|lassi|thandai|makhani)\b/i;

const LEADING_QUANTITY_UNIT_RE =
  /^(?:(\d+\s*-\s*\d+\s*\/\s*\d+|\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*(cups?|tablespoons?|tbsp?|teaspoons?|tsp?|grams?|g\b|kilograms?|kg\b|milliliters?|ml\b|liters?|l\b|ounces?|oz\b|pounds?|lbs?|sprigs?|pinch(?:es)?|cloves?|pods?|inch(?:es)?|bunches?|bunch|handfuls?|handful|leaves|leaf|slices?|cans?|pieces?|stalks?|cubes?|sticks?)?)\s*(?:of\s+)?(.+)$/i;

const UNIT_FAMILY_REGEX = /\b(oil|ghee|butter)\b/i;

const DISH_FAMILY_SYNONYMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bdaal\b/g, "dal"],
  [/\baaloo\b/g, "aloo"],
  [/\bparotta\b/g, "paratha"],
  [/\bpakoda\b/g, "pakora"],
  [/\bpoori\b/g, "puri"],
  [/\bladoo\b/g, "laddu"],
  [/\bburfi\b/g, "barfi"],
  [/\brayta\b/g, "raita"],
  [/\bcheela\b/g, "chilla"],
];

/**
 * Deterministic UUID inside the 40000000 namespace for Archana's Kitchen Indian
 * recipes so Starter (10000000), TheMealDB (20000000), and Food.com (30000000) stay disjoint.
 */
export function indianRecipeIdToUuid(srno: string): string {
  return deterministicRecipeUuid("40000000", srno);
}

/**
 * Resolves a dataset cuisine label into `cuisines` ensuring `"Indian"` is always
 * attached for Indian & regional Indian dishes so filtering by `Cuisine = Indian`
 * surfaces every Indian regional recipe. Returns `null` for non-Indian recipes.
 */
export function resolveIndianCuisines(
  rawCuisine: string | null | undefined,
  title: string,
): string[] | null {
  const cleaned = (rawCuisine ?? "").replace(/\uFEFF/g, "").trim();
  const canonical = extractCanonicalCuisines([cleaned]);

  const regionalIndian = canonical.filter((c) =>
    INDIAN_CANONICAL_CUISINES.has(c),
  );
  if (regionalIndian.length > 0) {
    const out = ["Indian"];
    for (const r of regionalIndian) {
      if (!out.includes(r)) out.push(r);
    }
    return out;
  }

  if (NON_INDIAN_TITLE_KEYWORDS_RE.test(title)) {
    const out = ["Indian"];
    for (const c of canonical) {
      if (!out.includes(c)) out.push(c);
    }
    return out;
  }

  return null;
}

export function splitCommaOutsideParens(raw: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let buf = "";

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "(") {
      depth += 1;
      buf += ch;
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
      buf += ch;
    } else if (ch === "," && depth === 0) {
      const trimmed = buf.trim();
      if (trimmed) items.push(trimmed);
      buf = "";
    } else {
      buf += ch;
    }
  }

  const tail = buf.trim();
  if (tail) items.push(tail);
  return items;
}

export function parseIndianIngredientLine(rawEntry: string): RecipeIngredient | null {
  const cleaned = decodeHtmlEntities(rawEntry)
    .replace(/\uFEFF/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || /[\u0900-\u0D7F]/.test(cleaned)) {
    return null;
  }

  // Convert Archana mixed-fraction hyphen notation ("1-1/2 cups", "2-1 / 2 tbsp")
  const normalizedQty = cleaned.replace(
    /^(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)/,
    "$1 $2/$3",
  );

  const match = normalizedQty.match(LEADING_QUANTITY_UNIT_RE);
  if (match) {
    const rawNum = match[1].trim();
    const rawUnit = (match[2] ?? "").trim();
    let namePart = (match[3] ?? "").replace(/^-\s*/, "").trim();
    if (!namePart) namePart = normalizedQty;

    const measure = parseMeasureText(
      rawUnit ? `${rawNum} ${rawUnit}` : rawNum,
    );
    return {
      name: namePart.slice(0, 120),
      amount: measure.amount,
      unit: measure.unit,
    };
  }

  // Handle qualitative entries like "Salt - to taste", "Sunflower Oil - as required"
  const parts = cleaned.split(/\s+-\s+/);
  const baseName = parts[0]?.trim() || cleaned;
  const qualifier = parts.slice(1).join(" - ").trim().toLowerCase();

  const amount = 1;
  let unit = "pinch";
  if (qualifier.includes("required") || qualifier.includes("frying")) {
    unit = UNIT_FAMILY_REGEX.test(baseName) ? "tbsp" : "cup";
  } else if (!qualifier.includes("taste")) {
    unit = "";
  }

  return {
    name: cleaned.slice(0, 120),
    amount,
    unit,
  };
}

export function parseIndianInstructionsText(
  rawInstructions: string | null | undefined,
): RecipeInstruction[] {
  const cleaned = decodeHtmlEntities(rawInstructions ?? "")
    .replace(/\uFEFF/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/([.!?])([A-Z])/g, "$1 $2")
    .trim();

  if (!cleaned || /[\u0900-\u0D7F]/.test(cleaned)) {
    return [];
  }

  const lines = cleaned
    .split(/\n+/)
    .flatMap((paragraph) =>
      paragraph
        .trim()
        .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
        .map((s) => s.trim()),
    )
    .filter((s) => s.length >= 4);

  return buildInstructionSteps(lines);
}

function inferIndianMealSlots(course: string, diet: string): MealSlot[] {
  const c = course.trim().toLowerCase();
  if (c.includes("breakfast") || c === "brunch") {
    return ["breakfast"];
  }
  if (c === "dessert" || c === "snack" || c === "appetizer") {
    return ["snack"];
  }
  if (c === "lunch") {
    return ["lunch"];
  }
  if (c === "dinner") {
    return ["dinner"];
  }
  if (diet.toLowerCase().includes("breakfast")) {
    return ["breakfast"];
  }
  return ["lunch", "dinner"];
}

function normalizeDishPhrase(raw: string): string {
  let text = raw
    .toLowerCase()
    .replace(/recipe/gi, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, replacement] of DISH_FAMILY_SYNONYMS) {
    text = text.replace(pattern, replacement);
  }
  return text.trim();
}

export function buildIndianDishPhotoEntries(
  entries: ReadonlyArray<readonly [string, string]>,
): Array<{ phrase: string; regex: RegExp; url: string }> {
  const byPhrase = new Map<string, string>();
  for (const [rawSlug, url] of entries) {
    const phrase = normalizeDishPhrase(rawSlug);
    if (phrase.length < 3) continue;
    if (!byPhrase.has(phrase)) {
      byPhrase.set(phrase, url);
    }
  }

  return Array.from(byPhrase.entries())
    .sort((a, b) => b[0].length - a[0].length)
    .map(([phrase, url]) => ({
      phrase,
      regex: new RegExp(
        `\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        "i",
      ),
      url,
    }));
}

export async function fetchIndianDishPhotoIndex(
  fetchFn: typeof fetch = fetch,
): Promise<Array<{ phrase: string; regex: RegExp; url: string }>> {
  const rawPairs: Array<readonly [string, string]> = [];

  try {
    const resK = await fetchFn(
      "https://huggingface.co/api/datasets/ketanpatil03/indian-food-vlm-dataset",
    );
    if (resK.ok) {
      const json = (await resK.json()) as {
        siblings?: Array<{ rfilename: string }>;
      };
      const seen = new Set<string>();
      for (const s of json.siblings ?? []) {
        const m = s.rfilename.match(
          /^images\/([^/]+)\/(.+\.(?:jpg|jpeg|png|webp))$/i,
        );
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          rawPairs.push([
            m[1],
            `https://huggingface.co/datasets/ketanpatil03/indian-food-vlm-dataset/resolve/main/${encodeURI(s.rfilename)}`,
          ]);
        }
      }
    }
  } catch {
    // Non-fatal: continue with remaining image sources
  }

  try {
    const resS = await fetchFn(
      "https://huggingface.co/api/datasets/snow3751/Indian_food_images",
    );
    if (resS.ok) {
      const json = (await resS.json()) as {
        siblings?: Array<{ rfilename: string }>;
      };
      const seen = new Set<string>();
      for (const s of json.siblings ?? []) {
        const m = s.rfilename.match(/^([^/]+)\/(\d+\.(?:jpg|jpeg|png))$/i);
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          rawPairs.push([
            m[1],
            `https://huggingface.co/datasets/snow3751/Indian_food_images/resolve/main/${encodeURI(s.rfilename)}`,
          ]);
        }
      }
    }
  } catch {
    // Non-fatal
  }

  return buildIndianDishPhotoEntries(rawPairs);
}

export function matchIndianDishPhoto(
  title: string,
  photoEntries: ReadonlyArray<{ phrase: string; regex: RegExp; url: string }>,
): string | null {
  const normalizedTitle = normalizeDishPhrase(title);
  if (!normalizedTitle) return null;

  for (const entry of photoEntries) {
    if (entry.regex.test(normalizedTitle)) {
      return entry.url;
    }
  }

  return null;
}

export function buildIndianNutritionLookupMap(
  items: readonly IndianNutritionJsonItem[],
): Map<string, UsdaFoodProfile> {
  const map = new Map<string, UsdaFoodProfile>();
  let syntheticId = -1;

  for (const item of items) {
    const cal = Number(item.cal);
    if (!Number.isFinite(cal) || cal < 0) continue;

    const profile: UsdaFoodProfile = {
      fdcId: syntheticId,
      description: item.name?.trim() || item.hindi?.trim() || "Indian food",
      nutrientsPer100g: {
        calories: cal,
        proteinG: Number.isFinite(Number(item.pro)) ? Number(item.pro) : 0,
        carbsG: Number.isFinite(Number(item.carb)) ? Number(item.carb) : 0,
        fatG: Number.isFinite(Number(item.fat)) ? Number(item.fat) : 0,
        sugarG: 0,
      },
    };
    syntheticId -= 1;

    for (const candidate of [item.name, item.hindi]) {
      if (!candidate) continue;
      const key = simplifyIngredientQuery(candidate);
      if (key && !map.has(key)) {
        map.set(key, profile);
      }
    }
  }

  return map;
}

export interface NormalizeIndianOptions {
  defaultCreatedAt?: string;
  usdaFoodByQuery?: ReadonlyMap<string, UsdaFoodProfile>;
  indianNutritionByQuery?: ReadonlyMap<string, UsdaFoodProfile>;
  photoEntries?: ReadonlyArray<{ phrase: string; regex: RegExp; url: string }>;
}

export function normalizeIndianDatasetRow(
  raw: IndianRawRow,
  options: NormalizeIndianOptions = {},
): Recipe | null {
  const srno = raw.Srno?.trim() ?? "";
  if (!srno || !/^\d+$/.test(srno)) return null;

  const titleRaw = (raw.TranslatedRecipeName || raw.RecipeName || "").trim();
  const title = decodeHtmlEntities(titleRaw)
    .replace(/\uFEFF/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (title.length < 2 || !/[A-Za-z]{2,}/.test(title) || /[\u0900-\u0D7F]/.test(title)) {
    return null;
  }

  const cuisines = resolveIndianCuisines(raw.Cuisine, title);
  if (!cuisines) {
    return null;
  }

  const rawIngredientsStr = (
    raw.TranslatedIngredients ||
    raw.Ingredients ||
    ""
  ).trim();
  if (!rawIngredientsStr) return null;

  const parsedIngredients: RecipeIngredient[] = [];
  for (const part of splitCommaOutsideParens(rawIngredientsStr)) {
    if (parsedIngredients.length >= 100) break;
    const ing = parseIndianIngredientLine(part);
    if (ing) parsedIngredients.push(ing);
  }
  if (parsedIngredients.length < 2) return null;

  const instructions = parseIndianInstructionsText(
    raw.TranslatedInstructions || raw.Instructions,
  );
  if (instructions.length === 0) return null;

  const rawServings = Number(raw.Servings);
  const servings =
    Number.isFinite(rawServings) && rawServings >= 1
      ? Math.min(24, Math.round(rawServings))
      : 4;

  const rawPrep = Number(raw.PrepTimeInMins);
  const rawTotal = Number(raw.TotalTimeInMins);
  const prepMinutes =
    Number.isFinite(rawTotal) && rawTotal >= 1 && rawTotal <= 1440
      ? Math.round(rawTotal)
      : Number.isFinite(rawPrep) && rawPrep >= 1 && rawPrep <= 1440
        ? Math.round(rawPrep)
        : null;

  // Match nutrition from USDA cache and NIN Indian food profiles
  const profileByIndex = new Map<number, UsdaFoodProfile>();
  let usedIndianTable = false;

  const ingredients = parsedIngredients.map((ingredient, index) => {
    const simplified = simplifyIngredientQuery(ingredient.name);
    if (!simplified) return ingredient;

    const usdaMatch = options.usdaFoodByQuery?.get(simplified);
    if (usdaMatch) {
      profileByIndex.set(index, usdaMatch);
      return {
        ...ingredient,
        usdaFdcId: usdaMatch.fdcId,
      };
    }

    const indianMatch = options.indianNutritionByQuery?.get(simplified);
    if (indianMatch) {
      usedIndianTable = true;
      profileByIndex.set(index, indianMatch);
    }

    return ingredient;
  });

  let nutritionPerServing: NutritionPerServing | null = null;
  if (profileByIndex.size > 0) {
    const computed = computeNutritionFromFoodMap(
      ingredients,
      servings,
      profileByIndex,
    );
    if (
      computed.nutritionPerServing &&
      computed.nutritionPerServing.calories > 0 &&
      computed.nutritionPerServing.calories <= MAX_MACRO_VALUE
    ) {
      nutritionPerServing = {
        calories: Math.round(computed.nutritionPerServing.calories),
        proteinG: Math.min(
          MAX_MACRO_VALUE,
          roundToOneDecimal(computed.nutritionPerServing.proteinG),
        ),
        carbsG: Math.min(
          MAX_MACRO_VALUE,
          roundToOneDecimal(computed.nutritionPerServing.carbsG),
        ),
        fatG: Math.min(
          MAX_MACRO_VALUE,
          roundToOneDecimal(computed.nutritionPerServing.fatG),
        ),
        sugarG: Math.min(
          MAX_MACRO_VALUE,
          roundToOneDecimal(computed.nutritionPerServing.sugarG),
        ),
        source: usedIndianTable ? "estimated" : "usda",
      };
    }
  }

  const course = (raw.Course ?? "").replace(/\uFEFF/g, "").trim();
  const diet = (raw.Diet ?? "").replace(/\uFEFF/g, "").trim();
  const mealSlots = inferIndianMealSlots(course, diet);
  const intolerances = inferIntolerances(ingredients);
  const dietTags = inferDietTags(diet, [diet, course], ingredients, intolerances);

  if (diet.toLowerCase().includes("high protein")) {
    if (!dietTags.includes("high-protein")) {
      dietTags.push("high-protein");
      dietTags.sort();
    }
  }

  const imageUrl = options.photoEntries
    ? matchIndianDishPhoto(title, options.photoEntries)
    : null;

  const regionLabel = cuisines[1] ?? "Indian";
  const topIngredients = ingredients
    .slice(0, 3)
    .map((i) => i.name.replace(/\s+-\s+.*$/, "").toLowerCase())
    .join(", ");
  const courseDescriptor = course ? ` ${course.toLowerCase()}` : " dish";
  const summary =
    `${regionLabel}${courseDescriptor} made with ${topIngredients}.`.slice(
      0,
      500,
    );

  const timestamp = options.defaultCreatedAt ?? "2026-11-28T00:00:00.000Z";

  return {
    id: indianRecipeIdToUuid(srno),
    ownerId: null,
    source: "curated",
    isPublic: true,
    authorName: "Archana's Kitchen",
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

export async function fetchAndNormalizeIndianRecipes(options: {
  csvUrl?: string;
  nutritionUrl?: string;
  usdaFoodByQuery?: ReadonlyMap<string, UsdaFoodProfile>;
  photoEntries?: ReadonlyArray<{ phrase: string; regex: RegExp; url: string }>;
  usdaProvider?: Pick<CulinaryProviders, "searchUsdaFoods">;
  usdaCache?: UsdaFoodCache;
  maxLiveUsdaQueries?: number;
  fetchFn?: typeof fetch;
  onProgress?: (msg: string) => void;
}): Promise<{
  recipes: Recipe[];
  scanned: number;
  skipped: number;
  matchedPhotos: number;
  enrichedNutrition: number;
}> {
  const fetchFn = options.fetchFn ?? fetch;

  // Load 620 NIN Indian foods
  let indianNutritionByQuery = new Map<string, UsdaFoodProfile>();
  try {
    const nutrRes = await fetchFn(
      options.nutritionUrl ?? INDIAN_NUTRITION_JSON_URL,
    );
    if (nutrRes.ok) {
      const items = (await nutrRes.json()) as IndianNutritionJsonItem[];
      indianNutritionByQuery = buildIndianNutritionLookupMap(items);
    }
  } catch {
    // Non-fatal fallback to USDA only
  }

  const csvRes = await fetchFn(options.csvUrl ?? INDIAN_DATASET_CSV_URL);
  if (!csvRes.ok || !csvRes.body) {
    throw new Error(
      `Failed to fetch Indian recipes CSV: status ${csvRes.status}`,
    );
  }

  const rawRows: IndianRawRow[] = [];
  let headers: string[] | null = null;
  let scanned = 0;

  await parseCsvStream(csvRes.body, (fields) => {
    if (!headers) {
      headers = fields.map((h) => h.replace(/\uFEFF/g, "").trim());
      return;
    }
    if (fields.length !== headers.length) return;
    scanned += 1;
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i += 1) {
      obj[headers[i]] = fields[i];
    }
    rawRows.push(obj as IndianRawRow);
  });

  // Optionally pre-warm USDA cache for top unmatched Indian ingredients
  const usdaMap = new Map<string, UsdaFoodProfile>(
    options.usdaFoodByQuery ?? [],
  );

  if (options.usdaProvider && (options.maxLiveUsdaQueries ?? 100) > 0) {
    const freq = new Map<string, number>();
    for (const raw of rawRows) {
      const ingText = raw.TranslatedIngredients || raw.Ingredients || "";
      for (const part of splitCommaOutsideParens(ingText)) {
        const parsed = parseIndianIngredientLine(part);
        if (!parsed) continue;
        const key = simplifyIngredientQuery(parsed.name);
        if (!key || usdaMap.has(key) || indianNutritionByQuery.has(key)) {
          continue;
        }
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
    }

    const topUnmatched = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, options.maxLiveUsdaQueries ?? 100)
      .map(([query]) => query);

    const newlyMatched: UsdaFoodProfile[] = [];
    let queriesDone = 0;
    for (const query of topUnmatched) {
      try {
        const matches = await options.usdaProvider.searchUsdaFoods(query, 1);
        queriesDone += 1;
        if (matches[0]) {
          usdaMap.set(query, matches[0]);
          newlyMatched.push(matches[0]);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("429")) {
          options.onProgress?.(
            `USDA rate limit hit after ${queriesDone} Indian ingredient queries; using local tables for remaining.`,
          );
          break;
        }
      }
    }

    if (newlyMatched.length > 0 && options.usdaCache) {
      await options.usdaCache.upsertFoods(newlyMatched);
    }
  }

  const recipes: Recipe[] = [];
  const seenIds = new Set<string>();
  let skipped = 0;
  let matchedPhotos = 0;
  let enrichedNutrition = 0;

  for (const raw of rawRows) {
    const recipe = normalizeIndianDatasetRow(raw, {
      usdaFoodByQuery: usdaMap,
      indianNutritionByQuery,
      photoEntries: options.photoEntries,
    });
    if (!recipe || seenIds.has(recipe.id)) {
      skipped += 1;
      continue;
    }
    seenIds.add(recipe.id);
    if (recipe.imageUrl) matchedPhotos += 1;
    if (recipe.nutritionPerServing) enrichedNutrition += 1;
    recipes.push(recipe);
  }

  return {
    recipes,
    scanned,
    skipped,
    matchedPhotos,
    enrichedNutrition,
  };
}
