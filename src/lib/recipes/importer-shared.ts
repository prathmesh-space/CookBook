import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv, getSupabaseServiceRoleKey } from "@/lib/env";
import { BASELINE_USDA_FOODS } from "@/lib/nutrition/providers";
import type {
  MealSlot,
  Recipe,
  RecipeIngredient,
  RecipeInstruction,
  UsdaFoodProfile,
  UsdaNutrientsPer100g,
} from "@/lib/domain/types";
import { normalizeCatalogTag } from "@/lib/recipes/catalog";

const UNICODE_FRACTIONS: Record<string, string> = {
  "½": " 1/2",
  "¼": " 1/4",
  "¾": " 3/4",
  "⅓": " 1/3",
  "⅔": " 2/3",
  "⅛": " 1/8",
  "⅜": " 3/8",
  "⅝": " 5/8",
  "⅞": " 7/8",
};

const UNIT_ALIASES: Record<string, string> = {
  tbs: "tbsp",
  tbl: "tbsp",
  tbls: "tbsp",
  tblsp: "tbsp",
  tbsp: "tbsp",
  tbsps: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tsp: "tsp",
  tsps: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  c: "cup",
  cup: "cup",
  cups: "cup",
  g: "g",
  gm: "g",
  gms: "g",
  gr: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  ml: "ml",
  mls: "ml",
  milliliter: "ml",
  milliliters: "ml",
  l: "l",
  liter: "l",
  liters: "l",
  oz: "oz",
  ozs: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  clove: "clove",
  cloves: "clove",
  slice: "slice",
  slices: "slice",
  stalk: "stalk",
  stalks: "stalk",
  leaf: "leaf",
  leaves: "leaf",
  can: "can",
  cans: "can",
  pinch: "pinch",
  pinches: "pinch",
  dash: "dash",
  dashes: "dash",
  sprig: "sprig",
  sprigs: "sprig",
  pod: "pod",
  pods: "pod",
  inch: "inch",
  inches: "inch",
  stick: "stick",
  sticks: "stick",
  handful: "handful",
  bunch: "bunch",
  bunches: "bunch",
  piece: "piece",
  pieces: "piece",
};

const PREP_DESCRIPTOR_WORDS = new Set([
  "chopped",
  "diced",
  "minced",
  "sliced",
  "grated",
  "crushed",
  "ground",
  "fresh",
  "freshly",
  "dried",
  "melted",
  "softened",
  "beaten",
  "peeled",
  "seeded",
  "trimmed",
  "halved",
  "quartered",
  "cubed",
  "shredded",
  "finely",
  "coarsely",
  "roughly",
  "thinly",
  "cold",
  "warm",
  "hot",
  "boiling",
  "raw",
  "cooked",
  "frozen",
  "canned",
  "drained",
  "rinsed",
  "boneless",
  "skinless",
  "organic",
  "unsalted",
  "salted",
  "extra",
  "virgin",
  "free-range",
  "free",
  "range",
]);

const INGREDIENT_QUERY_ALIASES: Record<string, string> = {
  "caster sugar": "granulated sugar",
  "icing sugar": "powdered sugar",
  "demerara sugar": "brown sugar",
  "muscovado sugar": "brown sugar",
  "plain flour": "all purpose flour",
  "self-raising flour": "self rising flour",
  "self raising flour": "self rising flour",
  "strong white bread flour": "bread flour",
  "double cream": "heavy cream",
  "single cream": "light cream",
  "creme fraiche": "sour cream",
  "spring onions": "scallions",
  "spring onion": "scallions",
  "scallion": "scallions",
  aubergine: "eggplant",
  aubergines: "eggplant",
  courgette: "zucchini",
  courgettes: "zucchini",
  coriander: "cilantro",
  "fresh coriander": "cilantro",
  prawns: "shrimp",
  "king prawns": "shrimp",
  "tiger prawns": "shrimp",
  "minced beef": "ground beef",
  "beef mince": "ground beef",
  "minced pork": "ground pork",
  "pork mince": "ground pork",
  "lamb mince": "ground lamb",
  "minced lamb": "ground lamb",
  rocket: "arugula",
  "broad beans": "fava beans",
  "runner beans": "green beans",
  swede: "rutabaga",
  cornflour: "cornstarch",
  "bicarbonate of soda": "baking soda",
  "rapeseed oil": "canola oil",
  "sunflower oil": "vegetable oil",
  "tomato puree": "tomato paste",
  passata: "tomato sauce",
  "stock cube": "bouillon",
  "chicken stock cube": "chicken bouillon",
  "beef stock cube": "beef bouillon",
  "vegetable stock cube": "vegetable bouillon",
  "garam masala": "curry powder",
  haldi: "turmeric",
  "turmeric powder": "turmeric",
  jeera: "cumin",
  "cumin seeds": "cumin",
  dhania: "coriander seed",
  "coriander powder": "coriander seed",
  "red chilli powder": "chili powder",
  "red chili powder": "chili powder",
  besan: "chickpea flour",
  "gram flour": "chickpea flour",
  atta: "whole wheat flour",
  maida: "all purpose flour",
  suji: "semolina",
  sooji: "semolina",
  rava: "semolina",
  curd: "yogurt",
  dahi: "yogurt",
  poha: "rice flakes",
  "flattened rice": "rice flakes",
  palak: "spinach",
  matar: "green peas",
  gajar: "carrots",
  aloo: "potatoes",
  baingan: "eggplant",
  brinjal: "eggplant",
  bhindi: "okra",
  lauki: "bottle gourd",
  karela: "bitter gourd",
  "chana dal": "bengal gram dal",
  "toor dal": "red gram dal",
  "arhar dal": "red gram dal",
  "urad dal": "black gram dal",
  "white urad dal": "black gram dal",
  "moong dal": "green gram dal",
  "masoor dal": "lentils",
  rajma: "kidney beans",
  "kabuli chana": "chickpeas",
  chole: "chickpeas",
  jaggery: "cane jaggery",
  gud: "cane jaggery",
  imli: "tamarind",
};

const MEAT_TERMS_REGEX =
  /\b(beef|pork|lamb|chicken|turkey|duck|bacon|ham|sausage|prosciutto|chorizo|veal|mutton|goat|venison|mince|steak|gammon|pepperoni|salami)\b/i;
const SEAFOOD_TERMS_REGEX =
  /\b(salmon|tuna|cod|haddock|anchovy|anchovies|fish|sardine|sardines|trout|mackerel|halibut|sea bass|tilapia|snapper|herring|kipper)\b/i;
const SHELLFISH_TERMS_REGEX =
  /\b(shrimp|prawn|prawns|crab|lobster|mussel|mussels|clam|clams|oyster|oysters|squid|calamari|scallop|scallops|crawfish|langoustine)\b/i;
const DAIRY_EXCLUSIONS_REGEX =
  /\b(peanut butter|almond butter|cashew butter|cocoa butter|shea butter|coconut milk|almond milk|oat milk|soy milk|rice milk|coconut cream|butternut|lemon curd)\b/gi;
const DAIRY_TERMS_REGEX =
  /\b(milk|cream|butter|cheese|yogurt|yoghurt|curd|dahi|ghee|parmesan|cheddar|mozzarella|feta|ricotta|mascarpone|paneer|pecorino|brie|gruyere|halloumi|whey|buttermilk|half and half|sour cream|creme fraiche)\b/i;
const EGG_TERMS_REGEX =
  /\b(egg|eggs|egg yolk|egg yolks|egg white|egg whites|mayonnaise)\b/i;
const GLUTEN_EXCLUSIONS_REGEX =
  /\b(gram flour|chickpea flour|rice flour|corn ?flour|cornflour|almond flour|coconut flour|tapioca flour|buckwheat flour|millet flour|ragi flour|bajra flour|jowar flour|besan|soya? flour|gluten[- ]free)\b/gi;
const GLUTEN_WHEAT_TERMS_REGEX =
  /\b(flour|wheat|atta|maida|suji|sooji|rava|pasta|spaghetti|penne|macaroni|lasagne|lasagna|noodles|udon|ramen|couscous|bread|baguette|breadcrumbs|panko|tortilla|pita|naan|roti|paratha|chapati|puri|bhatura|pastry|pie crust|crouton|croutons|biscuit|biscuits|barley|rye|semolina|bulgur|farro|soy sauce)\b/i;
const PEANUT_TERMS_REGEX = /\b(peanut|peanuts|peanut butter|groundnut)\b/i;
const TREE_NUT_TERMS_REGEX =
  /\b(almond|almonds|walnut|walnuts|cashew|cashews|pecan|pecans|pistachio|pistachios|hazelnut|hazelnuts|macadamia|pine nut|pine nuts|chestnut|chestnuts|brazil nut)\b/i;
const SOY_TERMS_REGEX = /\b(soy|soya|tofu|tempeh|edamame|tamari|miso)\b/i;
const SESAME_TERMS_REGEX = /\b(sesame|tahini)\b/i;

const CANONICAL_CUISINES = new Map<string, string>([
  ["african", "African"],
  ["american", "American"],
  ["asian", "Asian"],
  ["british", "British"],
  ["cajun", "Cajun"],
  ["caribbean", "Caribbean"],
  ["chinese", "Chinese"],
  ["cuban", "Cuban"],
  ["dutch", "Dutch"],
  ["netherlands", "Dutch"],
  ["egyptian", "Egyptian"],
  ["european", "European"],
  ["filipino", "Filipino"],
  ["french", "French"],
  ["france", "French"],
  ["german", "German"],
  ["greek", "Greek"],
  ["indian", "Indian"],
  ["india", "Indian"],
  ["irish", "Irish"],
  ["italian", "Italian"],
  ["jamaican", "Jamaican"],
  ["japanese", "Japanese"],
  ["korean", "Korean"],
  ["lebanese", "Lebanese"],
  ["malaysian", "Malaysian"],
  ["mediterranean", "Mediterranean"],
  ["mexican", "Mexican"],
  ["middle eastern", "Middle Eastern"],
  ["moroccan", "Moroccan"],
  ["nordic", "Nordic"],
  ["norwegian", "Norwegian"],
  ["norway", "Norwegian"],
  ["polish", "Polish"],
  ["portuguese", "Portuguese"],
  ["russian", "Russian"],
  ["scandinavian", "Nordic"],
  ["southern", "Southern"],
  ["southwestern", "Southwestern"],
  ["spanish", "Spanish"],
  ["swedish", "Swedish"],
  ["tex-mex", "Tex-Mex"],
  ["thai", "Thai"],
  ["turkish", "Turkish"],
  ["united states", "American"],
  ["vietnamese", "Vietnamese"],
  ["north indian recipes", "North Indian"],
  ["north indian", "North Indian"],
  ["south indian recipes", "South Indian"],
  ["south indian", "South Indian"],
  ["bengali recipes", "Bengali"],
  ["bengali", "Bengali"],
  ["maharashtrian recipes", "Maharashtrian"],
  ["maharashtrian", "Maharashtrian"],
  ["kerala recipes", "Kerala"],
  ["kerala", "Kerala"],
  ["tamil nadu", "Tamil Nadu"],
  ["karnataka", "Karnataka"],
  ["coastal karnataka", "Karnataka"],
  ["north karnataka", "Karnataka"],
  ["south karnataka", "Karnataka"],
  ["rajasthani", "Rajasthani"],
  ["andhra", "Andhra"],
  ["gujarati recipes", "Gujarati"],
  ["gujarati", "Gujarati"],
  ["goan recipes", "Goan"],
  ["goan", "Goan"],
  ["punjabi", "Punjabi"],
  ["chettinad", "Chettinad"],
  ["kashmiri", "Kashmiri"],
  ["mangalorean", "Mangalorean"],
  ["parsi recipes", "Parsi"],
  ["parsi", "Parsi"],
  ["indo chinese", "Indo-Chinese"],
  ["indo-chinese", "Indo-Chinese"],
  ["awadhi", "Awadhi"],
  ["oriya recipes", "Odia"],
  ["odia", "Odia"],
  ["sindhi", "Sindhi"],
  ["konkan", "Konkan"],
  ["mughlai", "Mughlai"],
  ["bihari", "Bihari"],
  ["hyderabadi", "Hyderabadi"],
  ["assamese", "Assamese"],
  ["north east india recipes", "Northeast Indian"],
  ["nagaland", "Northeast Indian"],
  ["himachal", "Himachali"],
  ["himachali", "Himachali"],
  ["udupi", "Udupi"],
  ["coorg", "Coorg"],
  ["uttar pradesh", "Lucknowi"],
  ["lucknowi", "Lucknowi"],
  ["malabar", "Malabar"],
  ["malvani", "Malvani"],
  ["uttarakhand-north kumaon", "Uttarakhand"],
  ["haryana", "Haryanvi"],
  ["kongunadu", "Kongunadu"],
  ["jharkhand", "Jharkhand"],
]);

const HTML_NAMED_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&apos;": "'",
  "&#39;": "'",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
  "&deg;": "°",
};

/**
 * Generates a deterministic UUID inside a caller-chosen hex namespace (`20000000`
 * for TheMealDB, `30000000` for Food.com) so bulk re-imports upsert idempotently.
 */
export function deterministicRecipeUuid(
  namespacePrefix: string,
  rawNumericId: string,
): string {
  const digits = rawNumericId.trim().replace(/\D/g, "");
  if (!digits) {
    throw new Error(`Invalid numeric recipe ID: "${rawNumericId}"`);
  }
  const suffix = digits.slice(-12).padStart(12, "0");
  return `${namespacePrefix}-0000-4000-8000-${suffix}`;
}

export function decodeHtmlEntities(input: string): string {
  if (!input.includes("&")) return input;
  return input
    .replace(
      /&(?:amp|apos|#39|quot|lt|gt|nbsp|deg);/gi,
      (entity) => HTML_NAMED_ENTITIES[entity.toLowerCase()] ?? entity,
    )
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff
        ? String.fromCodePoint(n)
        : _;
    });
}

function normalizeUnitToken(rawRemainder: string): string {
  const cleaned = rawRemainder
    .replace(/^of\s+/i, "")
    .replace(/[.,;()]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return "";

  const firstWord = cleaned.split(" ")[0]?.toLowerCase() ?? "";
  if (UNIT_ALIASES[firstWord]) {
    return UNIT_ALIASES[firstWord];
  }

  return cleaned.toLowerCase().slice(0, 40);
}

function clampAmount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const rounded = Math.round(value * 100) / 100;
  return Math.min(100000, Math.max(0.01, rounded));
}

export function parseMeasureText(rawMeasure: string | null | undefined): {
  amount: number;
  unit: string;
} {
  let text = (rawMeasure ?? "").trim();
  for (const [symbol, ascii] of Object.entries(UNICODE_FRACTIONS)) {
    text = text.replaceAll(symbol, ascii);
  }
  text = text.replace(/\s+/g, " ").trim();

  if (!text) {
    return { amount: 1, unit: "" };
  }

  // Mixed fraction e.g. "1 1/2 cups"
  const mixedMatch = text.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)(.*)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den > 0) {
      return {
        amount: clampAmount(whole + num / den),
        unit: normalizeUnitToken(mixedMatch[4]),
      };
    }
  }

  // Simple fraction e.g. "1/2 tsp"
  const fractionMatch = text.match(/^(\d+)\s*\/\s*(\d+)(.*)$/);
  if (fractionMatch) {
    const num = Number(fractionMatch[1]);
    const den = Number(fractionMatch[2]);
    if (den > 0) {
      return {
        amount: clampAmount(num / den),
        unit: normalizeUnitToken(fractionMatch[3]),
      };
    }
  }

  // Numeric range e.g. "2-3 tbsp" or "2 to 3 tbsp"
  const rangeMatch = text.match(
    /^(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)(.*)$/i,
  );
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    return {
      amount: clampAmount((low + high) / 2),
      unit: normalizeUnitToken(rangeMatch[3]),
    };
  }

  // Leading integer or decimal e.g. "200g", "1.5 cups", "2 large"
  const numMatch = text.match(/^(\d+(?:\.\d+)?)(.*)$/);
  if (numMatch) {
    return {
      amount: clampAmount(Number(numMatch[1])),
      unit: normalizeUnitToken(numMatch[2]),
    };
  }

  // Qualitative fallback ("pinch", "to taste", "handful")
  const normalizedWord = UNIT_ALIASES[text.toLowerCase()];
  return {
    amount: 1,
    unit: (normalizedWord ?? text.toLowerCase()).slice(0, 40),
  };
}

export function splitOverlongStep(step: string, maxLength = 950): string[] {
  if (step.length <= maxLength) return [step];
  const sentences = step.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let buffer = "";

  for (const sentence of sentences) {
    if (!sentence) continue;
    if (buffer && buffer.length + 1 + sentence.length > maxLength) {
      chunks.push(buffer.trim());
      buffer = sentence;
    } else {
      buffer = buffer ? `${buffer} ${sentence}` : sentence;
    }
  }
  if (buffer.trim()) {
    chunks.push(buffer.trim());
  }

  return chunks.flatMap((chunk) =>
    chunk.length <= maxLength
      ? [chunk]
      : [chunk.slice(0, maxLength - 3).trimEnd() + "..."],
  );
}

export function buildInstructionSteps(lines: readonly string[]): RecipeInstruction[] {
  const cleanedSteps: string[] = [];
  for (const rawLine of lines) {
    const stripped = decodeHtmlEntities(rawLine)
      .replace(/^STEP\s*\d+\s*[:.)-]?\s*/i, "")
      .replace(/^\d+\s*[.):-]\s+/, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!stripped || /^\d+$/.test(stripped) || /^STEP\s*\d+$/i.test(stripped)) {
      continue;
    }

    for (const chunk of splitOverlongStep(stripped)) {
      cleanedSteps.push(chunk);
    }
  }

  return cleanedSteps.slice(0, 100).map((text, idx) => ({
    stepNumber: idx + 1,
    text,
  }));
}

export function simplifyIngredientQuery(name: string): string {
  const lower = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+-\s+.*$/, " ")
    .replace(/[,;].*$/, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!lower) return "";
  if (INGREDIENT_QUERY_ALIASES[lower]) {
    return INGREDIENT_QUERY_ALIASES[lower];
  }

  const filteredWords = lower
    .split(" ")
    .filter((word) => word && !PREP_DESCRIPTOR_WORDS.has(word));
  const simplified = (
    filteredWords.length > 0 ? filteredWords : lower.split(" ")
  )
    .join(" ")
    .trim();

  return INGREDIENT_QUERY_ALIASES[simplified] ?? simplified;
}

export function extractCanonicalCuisines(
  candidates: readonly (string | null | undefined)[],
): string[] {
  const result = new Set<string>();
  for (const item of candidates) {
    const trimmed = item?.trim();
    if (!trimmed) continue;
    const mapped = CANONICAL_CUISINES.get(trimmed.toLowerCase());
    if (mapped) {
      result.add(mapped);
    }
  }
  return Array.from(result);
}

export function inferMealSlots(
  category: string,
  rawTags: readonly string[],
): MealSlot[] {
  const cat = category.trim().toLowerCase();
  const tagSet = new Set(rawTags.map((t) => normalizeCatalogTag(t)));

  if (
    cat === "breakfast" ||
    cat === "brunch" ||
    tagSet.has("breakfast") ||
    tagSet.has("brunch")
  ) {
    return ["breakfast"];
  }
  if (
    cat === "dessert" ||
    cat === "desserts" ||
    cat === "frozen desserts" ||
    cat === "starter" ||
    cat === "beverages" ||
    tagSet.has("snack") ||
    tagSet.has("dessert") ||
    tagSet.has("appetizer") ||
    tagSet.has("appetizers")
  ) {
    return ["snack"];
  }
  if (cat === "side" || cat === "lunch/snacks" || tagSet.has("lunch")) {
    return ["lunch", "dinner", "snack"];
  }
  return ["lunch", "dinner"];
}

export function inferIntolerances(
  ingredients: readonly RecipeIngredient[],
): string[] {
  const found = new Set<string>();
  const joined = ingredients.map((i) => i.name).join(" | ");
  const dairyScrubbed = joined.replace(DAIRY_EXCLUSIONS_REGEX, " ");
  const glutenScrubbed = joined.replace(GLUTEN_EXCLUSIONS_REGEX, " ");

  if (DAIRY_TERMS_REGEX.test(dairyScrubbed)) found.add("dairy");
  if (EGG_TERMS_REGEX.test(joined)) found.add("egg");
  if (GLUTEN_WHEAT_TERMS_REGEX.test(glutenScrubbed)) {
    found.add("gluten");
    found.add("wheat");
  }
  if (PEANUT_TERMS_REGEX.test(joined)) found.add("peanut");
  if (SEAFOOD_TERMS_REGEX.test(joined)) found.add("seafood");
  if (SHELLFISH_TERMS_REGEX.test(joined)) found.add("shellfish");
  if (SESAME_TERMS_REGEX.test(joined)) found.add("sesame");
  if (SOY_TERMS_REGEX.test(joined)) found.add("soy");
  if (TREE_NUT_TERMS_REGEX.test(joined)) found.add("tree-nut");

  return Array.from(found).sort();
}

export function inferDietTags(
  category: string,
  rawTags: readonly string[],
  ingredients: readonly RecipeIngredient[],
  intolerances: readonly string[],
): string[] {
  const cat = category.trim().toLowerCase();
  const joined = ingredients.map((i) => i.name).join(" | ");
  const hasMeat = MEAT_TERMS_REGEX.test(joined);
  const hasSeafoodOrShellfish =
    SEAFOOD_TERMS_REGEX.test(joined) || SHELLFISH_TERMS_REGEX.test(joined);
  const hasDairy = intolerances.includes("dairy");
  const hasEgg = intolerances.includes("egg");
  const hasHoney = /\bhoney\b/i.test(joined);

  const tags = new Set<string>();
  if (cat === "vegan") {
    tags.add("vegan");
    tags.add("vegetarian");
  } else if (cat === "vegetarian") {
    tags.add("vegetarian");
    if (!hasMeat && !hasSeafoodOrShellfish && !hasDairy && !hasEgg && !hasHoney) {
      tags.add("vegan");
    }
  } else if (cat === "seafood" && !hasMeat) {
    tags.add("pescatarian");
  } else if (!hasMeat && !hasSeafoodOrShellfish) {
    tags.add("vegetarian");
    if (!hasDairy && !hasEgg && !hasHoney) {
      for (const raw of rawTags) {
        if (normalizeCatalogTag(raw) === "vegan") {
          tags.add("vegan");
        }
      }
    }
  }

  if (!hasDairy) {
    tags.add("dairy-free");
  }

  for (const tag of rawTags) {
    const norm = normalizeCatalogTag(tag);
    if (
      norm === "vegetarian" ||
      norm === "gluten-free" ||
      norm === "high-protein" ||
      norm === "low-carb" ||
      norm === "pescatarian" ||
      norm === "dairy-free" ||
      (norm === "vegan" &&
        !hasMeat &&
        !hasSeafoodOrShellfish &&
        !hasDairy &&
        !hasEgg)
    ) {
      tags.add(norm);
    }
  }

  return Array.from(tags).sort();
}

export function createServiceRoleSeedClient() {
  const supabaseEnv = getSupabasePublicEnv();
  const serviceRoleKey = getSupabaseServiceRoleKey();

  if (!supabaseEnv || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in environment.",
    );
  }

  return createClient(supabaseEnv.url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function preloadCachedUsdaFoods(
  supabase: ReturnType<typeof createServiceRoleSeedClient>,
): Promise<UsdaFoodProfile[]> {
  const seededFoods: UsdaFoodProfile[] = [...BASELINE_USDA_FOODS];
  const { data: existingCacheRows } = await supabase
    .from("usda_food_cache")
    .select("fdc_id, description, nutrients_per_100g")
    .limit(2000);

  if (Array.isArray(existingCacheRows)) {
    for (const row of existingCacheRows as Array<{
      fdc_id: number;
      description: string;
      nutrients_per_100g: UsdaNutrientsPer100g | null;
    }>) {
      if (row.nutrients_per_100g) {
        seededFoods.push({
          fdcId: row.fdc_id,
          description: row.description,
          nutrientsPer100g: row.nutrients_per_100g,
        });
      }
    }
  }

  return seededFoods;
}

export function buildUsdaLookupMap(
  foods: readonly UsdaFoodProfile[],
): Map<string, UsdaFoodProfile> {
  const map = new Map<string, UsdaFoodProfile>();
  for (const food of foods) {
    const key = simplifyIngredientQuery(food.description);
    if (key && !map.has(key)) {
      map.set(key, food);
    }
  }
  return map;
}

/**
 * Streams RFC-4180 CSV records chunk by chunk from a Web ReadableStream, handling
 * quoted multi-line fields and escaped quotes (`""`) across chunk boundaries.
 */
export async function parseCsvStream(
  body: ReadableStream<Uint8Array>,
  onRecord: (fields: string[]) => boolean | void | Promise<boolean | void>,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");

  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let pendingCloseQuote = false;
  let stopped = false;

  const processChunkText = async (chunkText: string) => {
    for (let i = 0; i < chunkText.length; i += 1) {
      const ch = chunkText[i];

      if (inQuotes && pendingCloseQuote) {
        if (ch === '"') {
          field += '"';
          pendingCloseQuote = false;
          continue;
        }
        inQuotes = false;
        pendingCloseQuote = false;
      }

      if (inQuotes) {
        if (ch === '"') {
          pendingCloseQuote = true;
        } else {
          field += ch;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r") {
        // Ignore CR in CRLF
      } else if (ch === "\n") {
        row.push(field);
        field = "";
        const emitted = row;
        row = [];
        const keepGoing = await onRecord(emitted);
        if (keepGoing === false) {
          stopped = true;
          return;
        }
      } else {
        field += ch;
      }
    }
  };

  try {
    while (!stopped) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunkText = decoder.decode(value, { stream: true });
      if (chunkText) {
        await processChunkText(chunkText);
      }
    }

    if (!stopped) {
      const flushText = decoder.decode();
      if (flushText) {
        await processChunkText(flushText);
      }
      if (!stopped && (field.length > 0 || row.length > 0)) {
        row.push(field);
        await onRecord(row);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export interface UpsertSupabaseClientLike {
  from: (table: string) => {
    upsert: (
      rows: Record<string, unknown>[],
      options: { onConflict: string },
    ) => Promise<{ error: { message: string } | null }>;
  };
}

export async function upsertCuratedRecipesInBatches(
  supabase: UpsertSupabaseClientLike,
  recipes: readonly Recipe[],
  options: { batchSize?: number; onBatch?: (done: number, total: number) => void } = {},
): Promise<number> {
  const batchSize = options.batchSize ?? 100;
  let upsertedCount = 0;

  for (let i = 0; i < recipes.length; i += batchSize) {
    const slice = recipes.slice(i, i + batchSize);
    const rows = slice.map((recipe) => ({
      id: recipe.id,
      owner_id: null,
      source: "curated",
      is_public: true,
      author_name: recipe.authorName ?? "Curated",
      title: recipe.title,
      summary: recipe.summary,
      cuisines: recipe.cuisines,
      meal_slots: recipe.mealSlots,
      diet_tags: recipe.dietTags,
      intolerances: recipe.intolerances ?? [],
      servings: recipe.servings,
      prep_minutes: recipe.prepMinutes,
      image_url: recipe.imageUrl,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      nutrition_per_serving: recipe.nutritionPerServing,
      is_favorite: false,
      created_at: recipe.createdAt,
      updated_at: recipe.updatedAt,
    }));

    const { error } = await supabase
      .from("recipes")
      .upsert(rows, { onConflict: "id" });

    if (error) {
      throw new Error(
        `Supabase upsert failed at offset ${i}: ${error.message}`,
      );
    }

    upsertedCount += slice.length;
    options.onBatch?.(upsertedCount, recipes.length);
  }

  return upsertedCount;
}
