import type {
  UsdaFoodProfile,
  UsdaNutrientsPer100g,
} from "@/lib/domain/types";
import { AI_CHEF_SYSTEM_INSTRUCTION } from "@/lib/recipes/ai-chef";
import { roundToOneDecimal } from "@/lib/recipes/scaling";

export type { UsdaFoodProfile, UsdaNutrientsPer100g };

/**
 * Server-side port for third-party culinary data sources (USDA FoodData Central,
 * Gemini AI recipe generation, and stock cover photo search).
 */
export interface CulinaryProviders {
  searchUsdaFoods(query: string, limit?: number): Promise<UsdaFoodProfile[]>;
  getUsdaFoodById(fdcId: number): Promise<UsdaFoodProfile | null>;
  generateAiRecipe?(prompt: string): Promise<string>;
  searchStockPhoto?(query: string): Promise<string | null>;
}

const USDA_FDC_BASE_URL = "https://api.nal.usda.gov/fdc/v1";

interface RawUsdaNutrientEntry {
  nutrientId?: unknown;
  nutrientNumber?: unknown;
  unitName?: unknown;
  value?: unknown;
  amount?: unknown;
  nutrient?: {
    id?: unknown;
    number?: unknown;
    unitName?: unknown;
  };
}

function extractNutrientEntry(entry: RawUsdaNutrientEntry) {
  const idRaw = entry.nutrientId ?? entry.nutrient?.id;
  const numberRaw = entry.nutrientNumber ?? entry.nutrient?.number;
  const unitRaw = entry.unitName ?? entry.nutrient?.unitName;
  const valueRaw = entry.value ?? entry.amount;

  return {
    id: typeof idRaw === "number" ? idRaw : Number(idRaw),
    number: typeof numberRaw === "string" ? numberRaw.trim() : String(numberRaw ?? ""),
    unit: typeof unitRaw === "string" ? unitRaw.trim().toUpperCase() : "",
    value: typeof valueRaw === "number" ? valueRaw : Number(valueRaw),
  };
}

export function normalizeUsdaFoodPayload(raw: unknown): UsdaFoodProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const fdcId = Number(record.fdcId);
  const description =
    typeof record.description === "string" ? record.description.trim() : "";

  if (!Number.isInteger(fdcId) || fdcId <= 0 || !description) {
    return null;
  }

  let primaryCalories: number | null = null;
  let atwaterCalories: number | null = null;
  let proteinG = 0;
  let fatG = 0;
  let carbsG = 0;
  let sugarG = 0;

  const foodNutrients = Array.isArray(record.foodNutrients)
    ? (record.foodNutrients as RawUsdaNutrientEntry[])
    : [];

  for (const rawEntry of foodNutrients) {
    if (!rawEntry || typeof rawEntry !== "object") continue;
    const item = extractNutrientEntry(rawEntry);
    if (!Number.isFinite(item.value) || item.value < 0) continue;

    const isKcal = !item.unit || item.unit === "KCAL";
    if (isKcal && (item.number === "208" || item.id === 1008)) {
      primaryCalories = item.value;
    } else if (
      isKcal &&
      (item.number === "957" ||
        item.number === "958" ||
        item.id === 2047 ||
        item.id === 2048)
    ) {
      if (atwaterCalories === null) atwaterCalories = item.value;
    } else if (item.number === "203" || item.id === 1003) {
      proteinG = item.value;
    } else if (item.number === "204" || item.id === 1004) {
      fatG = item.value;
    } else if (item.number === "205" || item.id === 1005) {
      carbsG = item.value;
    } else if (
      item.number === "269" ||
      item.number === "269.3" ||
      item.id === 2000 ||
      item.id === 1235
    ) {
      sugarG = item.value;
    }
  }

  const resolvedCalories = primaryCalories ?? atwaterCalories ?? 0;

  return {
    fdcId,
    description,
    dataType: typeof record.dataType === "string" ? record.dataType : undefined,
    nutrientsPer100g: {
      calories: Math.round(Math.max(0, resolvedCalories)),
      proteinG: roundToOneDecimal(proteinG),
      carbsG: roundToOneDecimal(carbsG),
      fatG: roundToOneDecimal(fatG),
      sugarG: roundToOneDecimal(sugarG),
    },
  };
}

export function createUsdaFdcCulinaryProvider(options: {
  apiKey: string;
  fetchFn?: typeof fetch;
}): CulinaryProviders {
  const fetchImpl = options.fetchFn ?? fetch;

  return {
    async searchUsdaFoods(
      query: string,
      limit = 8,
    ): Promise<UsdaFoodProfile[]> {
      const trimmed = query.trim();
      if (!trimmed) return [];

      const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)));
      const url = new URL(`${USDA_FDC_BASE_URL}/foods/search`);
      url.searchParams.set("query", trimmed);
      url.searchParams.set("pageSize", String(safeLimit));
      url.searchParams.set(
        "dataType",
        "Foundation,SR Legacy,Survey (FNDDS)",
      );

      const response = await fetchImpl(url.toString(), {
        headers: { "X-Api-Key": options.apiKey },
      });

      if (!response.ok) {
        throw new Error(
          `USDA FoodData Central search failed with status ${response.status}.`,
        );
      }

      const body = (await response.json()) as { foods?: unknown[] };
      const foods = Array.isArray(body.foods) ? body.foods : [];

      return foods
        .map(normalizeUsdaFoodPayload)
        .filter((item): item is UsdaFoodProfile => item !== null);
    },

    async getUsdaFoodById(fdcId: number): Promise<UsdaFoodProfile | null> {
      if (!Number.isInteger(fdcId) || fdcId <= 0) return null;

      const response = await fetchImpl(`${USDA_FDC_BASE_URL}/food/${fdcId}`, {
        headers: { "X-Api-Key": options.apiKey },
      });

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error(
          `USDA FoodData Central lookup failed with status ${response.status}.`,
        );
      }

      const body: unknown = await response.json();
      return normalizeUsdaFoodPayload(body);
    },
  };
}

export const BASELINE_USDA_FOODS: readonly UsdaFoodProfile[] = [
  {
    fdcId: 173904,
    description: "Oats, rolled, regular and quick, dry",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 379, proteinG: 13.2, carbsG: 67.7, fatG: 6.5, sugarG: 1.0 },
  },
  {
    fdcId: 171284,
    description: "Yogurt, plain, whole milk",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 61, proteinG: 3.5, carbsG: 4.7, fatG: 3.3, sugarG: 4.7 },
  },
  {
    fdcId: 173944,
    description: "Mixed berries, blueberries and strawberries, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 45, proteinG: 0.7, carbsG: 11.1, fatG: 0.3, sugarG: 7.4 },
  },
  {
    fdcId: 171413,
    description: "Olive oil, extra virgin",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 884, proteinG: 0, carbsG: 0, fatG: 100, sugarG: 0 },
  },
  {
    fdcId: 173757,
    description: "Chickpeas (garbanzo beans), cooked, drained",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 164, proteinG: 8.9, carbsG: 27.4, fatG: 2.6, sugarG: 4.8 },
  },
  {
    fdcId: 171077,
    description: "Chicken breast, skinless, boneless, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 120, proteinG: 22.5, carbsG: 0, fatG: 2.6, sugarG: 0 },
  },
  {
    fdcId: 175167,
    description: "Salmon fillets, Atlantic, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 208, proteinG: 20.4, carbsG: 0, fatG: 13.4, sugarG: 0 },
  },
  {
    fdcId: 171287,
    description: "Eggs, whole, fresh, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 143, proteinG: 12.6, carbsG: 0.7, fatG: 9.5, sugarG: 0.4 },
  },
  {
    fdcId: 171705,
    description: "Avocado, ripe, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 160, proteinG: 2.0, carbsG: 8.5, fatG: 14.7, sugarG: 0.7 },
  },
  {
    fdcId: 168462,
    description: "Spinach, baby leaves, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 23, proteinG: 2.9, carbsG: 3.6, fatG: 0.4, sugarG: 0.4 },
  },
  {
    fdcId: 172475,
    description: "Tofu, extra-firm, prepared",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 83, proteinG: 10.0, carbsG: 1.2, fatG: 5.3, sugarG: 0.6 },
  },
  {
    fdcId: 169704,
    description: "Brown rice, long-grain, cooked",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 123, proteinG: 2.7, carbsG: 25.6, fatG: 1.0, sugarG: 0.2 },
  },
  {
    fdcId: 174924,
    description: "Sourdough bread, sliced",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 289, proteinG: 10.7, carbsG: 56.5, fatG: 1.8, sugarG: 3.4 },
  },
  {
    fdcId: 170379,
    description: "Broccoli florets, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 34, proteinG: 2.8, carbsG: 6.6, fatG: 0.4, sugarG: 1.7 },
  },
  {
    fdcId: 170457,
    description: "Tomatoes, red, ripe, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 18, proteinG: 0.9, carbsG: 3.9, fatG: 0.2, sugarG: 2.6 },
  },
  {
    fdcId: 169230,
    description: "Garlic cloves, raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 149, proteinG: 6.4, carbsG: 33.1, fatG: 0.5, sugarG: 1.0 },
  },
  {
    fdcId: 167747,
    description: "Lemon juice, fresh",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 22, proteinG: 0.4, carbsG: 6.9, fatG: 0.2, sugarG: 2.5 },
  },
  {
    fdcId: 170189,
    description: "Tahini, roasted sesame seed butter",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 595, proteinG: 17.0, carbsG: 21.2, fatG: 53.8, sugarG: 0.5 },
  },
  {
    fdcId: 173735,
    description: "Black beans, cooked, drained",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 132, proteinG: 8.9, carbsG: 23.7, fatG: 0.5, sugarG: 0.3 },
  },
  {
    fdcId: 168483,
    description: "Sweet potato, baked or raw",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 86, proteinG: 1.6, carbsG: 20.1, fatG: 0.1, sugarG: 4.2 },
  },
  {
    fdcId: 171265,
    description: "Milk, whole, 3.25% milkfat",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 61, proteinG: 3.2, carbsG: 4.8, fatG: 3.3, sugarG: 5.1 },
  },
  {
    fdcId: 173414,
    description: "Cheddar cheese, shredded",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 403, proteinG: 24.9, carbsG: 1.3, fatG: 33.1, sugarG: 0.5 },
  },
  {
    fdcId: 169640,
    description: "Honey, natural",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 304, proteinG: 0.3, carbsG: 82.4, fatG: 0, sugarG: 82.1 },
  },
  {
    fdcId: 168878,
    description: "Pasta, dry, enriched",
    dataType: "SR Legacy",
    nutrientsPer100g: { calories: 371, proteinG: 13.0, carbsG: 74.7, fatG: 1.5, sugarG: 2.7 },
  },
];

export function createFixtureCulinaryProvider(
  foods: readonly UsdaFoodProfile[] = BASELINE_USDA_FOODS,
): CulinaryProviders {
  const fixtureFoods = foods.map((item) => structuredClone(item));

  return {
    async searchUsdaFoods(
      query: string,
      limit = 8,
    ): Promise<UsdaFoodProfile[]> {
      const tokens = query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      if (tokens.length === 0) return [];

      const safeLimit = Math.min(20, Math.max(1, Math.floor(limit)));
      const normalizedQuery = tokens.join(" ");

      const matched = fixtureFoods
        .filter((food) => {
          const hay = food.description.toLowerCase();
          return tokens.every((token) => hay.includes(token));
        })
        .sort((a, b) => {
          const aStarts = a.description.toLowerCase().startsWith(normalizedQuery)
            ? 0
            : 1;
          const bStarts = b.description.toLowerCase().startsWith(normalizedQuery)
            ? 0
            : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
          return a.description.localeCompare(b.description);
        })
        .slice(0, safeLimit);

      return structuredClone(matched);
    },

    async getUsdaFoodById(fdcId: number): Promise<UsdaFoodProfile | null> {
      const found = fixtureFoods.find((food) => food.fdcId === fdcId);
      return found ? structuredClone(found) : null;
    },

    async generateAiRecipe(prompt: string): Promise<string> {
      const mealSlotMatch = prompt.match(/Meal Slot:\s*(breakfast|lunch|dinner|snack)/i);
      const mealSlot = (mealSlotMatch?.[1]?.toLowerCase() ?? "dinner") as
        | "breakfast"
        | "lunch"
        | "dinner"
        | "snack";

      const fixtureBySlot = {
        breakfast: {
          title: "Warm Spiced Berry Oatmeal",
          summary: "Creamy rolled oats with Greek yogurt and blueberries.",
          cuisines: ["American"],
          mealSlots: ["breakfast"],
          dietTags: ["vegetarian"],
          servings: 2,
          prepMinutes: 5,
          cookMinutes: 10,
          inspirationReasoning:
            "Tailored for a quick, balanced breakfast using pantry staples.",
          imageSearchQuery: "berry oatmeal bowl",
          ingredients: [
            { name: "Oats, rolled", amount: 80, unit: "g" },
            { name: "Yogurt, plain", amount: 150, unit: "g" },
            { name: "Blueberries, raw", amount: 100, unit: "g" },
          ],
          instructions: [
            { stepNumber: 1, text: "Simmer rolled oats with water until tender." },
            { stepNumber: 2, text: "Top with plain yogurt and fresh blueberries." },
          ],
        },
        lunch: {
          title: "Lemon Herb Chickpea Bowl",
          summary: "Protein-rich chickpeas tossed with baby spinach and olive oil.",
          cuisines: ["Mediterranean"],
          mealSlots: ["lunch"],
          dietTags: ["vegan", "gluten-free"],
          servings: 2,
          prepMinutes: 10,
          cookMinutes: 5,
          inspirationReasoning:
            "Built for a bright midday lunch with fast pantry ingredients.",
          imageSearchQuery: "chickpea spinach bowl",
          ingredients: [
            { name: "Chickpeas", amount: 240, unit: "g" },
            { name: "Spinach", amount: 80, unit: "g" },
            { name: "Olive oil", amount: 1, unit: "tbsp" },
          ],
          instructions: [
            { stepNumber: 1, text: "Warm chickpeas with olive oil in a skillet." },
            { stepNumber: 2, text: "Fold in fresh spinach until lightly wilted and serve." },
          ],
        },
        dinner: {
          title: "Garlic Herb Salmon & Sweet Potato",
          summary: "Roasted salmon fillet paired with tender sweet potato and spinach.",
          cuisines: ["American"],
          mealSlots: ["dinner"],
          dietTags: ["gluten-free", "high-protein"],
          servings: 2,
          prepMinutes: 10,
          cookMinutes: 25,
          inspirationReasoning:
            "Designed for a nutrient-dense dinner matching your Cookbook profile.",
          imageSearchQuery: "roasted salmon greens",
          ingredients: [
            { name: "Salmon, Atlantic", amount: 300, unit: "g" },
            { name: "Sweet potato", amount: 250, unit: "g" },
            { name: "Spinach", amount: 80, unit: "g" },
          ],
          instructions: [
            { stepNumber: 1, text: "Roast diced sweet potato at 200C for 15 minutes." },
            { stepNumber: 2, text: "Add salmon and roast 10 more minutes, then serve over spinach." },
          ],
        },
        snack: {
          title: "Crunchy Banana Oat Bites",
          summary: "No-bake rolled oats, banana, and honey energy bites.",
          cuisines: ["American"],
          mealSlots: ["snack"],
          dietTags: ["vegetarian"],
          servings: 4,
          prepMinutes: 10,
          cookMinutes: 0,
          inspirationReasoning:
            "A light, portable snack inspired by wholesome pantry staples.",
          imageSearchQuery: "banana oat bites",
          ingredients: [
            { name: "Oats, rolled", amount: 120, unit: "g" },
            { name: "Banana", amount: 120, unit: "g" },
            { name: "Honey", amount: 1, unit: "tbsp" },
          ],
          instructions: [
            { stepNumber: 1, text: "Mash banana and stir with rolled oats and honey." },
            { stepNumber: 2, text: "Roll into bite-sized portions and chill 10 minutes." },
          ],
        },
      }[mealSlot];

      return JSON.stringify(fixtureBySlot);
    },

    async searchStockPhoto(query: string): Promise<string | null> {
      const normalized = query.toLowerCase();
      if (normalized.includes("oat")) {
        return "/images/recipes/berry-overnight-oats.svg";
      }
      if (normalized.includes("chickpea")) {
        return "/images/recipes/chickpea-herb-bowl.svg";
      }
      if (normalized.includes("salmon")) {
        return "/images/recipes/roasted-salmon-greens.svg";
      }
      return "/images/recipes/placeholder.svg";
    },
  };
}

const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

async function callGeminiEndpoint(
  fetchImpl: typeof fetch,
  endpoint: string,
  apiKey: string,
  requestBody: string,
): Promise<Response> {
  return fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: requestBody,
  });
}

async function readSafeErrorSnippet(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    if (!text) return "";
    return text.slice(0, 300);
  } catch {
    return "";
  }
}

export interface GeminiStructuredCallOptions {
  apiKey: string;
  systemInstruction: string;
  temperature?: number;
  responseSchema?: Record<string, unknown>;
  model?: string;
  fetchFn?: typeof fetch;
}

/**
 * Creates a server-side Gemini REST caller using header authentication.
 * Supports both Google AI Studio (`generativelanguage.googleapis.com`) and
 * Vertex AI Express Mode (`aiplatform.googleapis.com`) for `AQ.` keys.
 */
export function createGeminiStructuredCaller(
  options: GeminiStructuredCallOptions,
): (prompt: string) => Promise<string> {
  const fetchImpl = options.fetchFn ?? fetch;
  const model = options.model ?? GEMINI_DEFAULT_MODEL;
  const encodedModel = encodeURIComponent(model);
  const aiStudioEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`;
  const vertexExpressEndpoint = `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`;

  return async (prompt: string): Promise<string> => {
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      temperature: options.temperature ?? 0.7,
    };
    if (options.responseSchema) {
      generationConfig.responseSchema = options.responseSchema;
    }

    const requestBody = JSON.stringify({
      systemInstruction: {
        parts: [{ text: options.systemInstruction }],
      },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig,
    });

    let response = await callGeminiEndpoint(
      fetchImpl,
      aiStudioEndpoint,
      options.apiKey,
      requestBody,
    );

    if (
      !response.ok &&
      options.apiKey.startsWith("AQ.") &&
      (response.status === 400 ||
        response.status === 401 ||
        response.status === 403)
    ) {
      response = await callGeminiEndpoint(
        fetchImpl,
        vertexExpressEndpoint,
        options.apiKey,
        requestBody,
      );
    }

    if (!response.ok) {
      const snippet = await readSafeErrorSnippet(response);
      throw new Error(
        `Gemini recipe generation failed with status ${response.status}${snippet ? `: ${snippet}` : "."}`,
      );
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error("Gemini returned an empty recipe response.");
    }

    return text;
  };
}

export function createGeminiRecipeGenerator(options: {
  apiKey: string;
  model?: string;
  fetchFn?: typeof fetch;
}): (prompt: string) => Promise<string> {
  return createGeminiStructuredCaller({
    apiKey: options.apiKey,
    model: options.model,
    fetchFn: options.fetchFn,
    systemInstruction: AI_CHEF_SYSTEM_INSTRUCTION,
    temperature: 0.7,
  });
}

/**
 * Creates a server-side Pexels stock food photo searcher.
 */
export function createPexelsStockPhotoProvider(options: {
  apiKey: string;
  fetchFn?: typeof fetch;
}): (query: string) => Promise<string | null> {
  const fetchImpl = options.fetchFn ?? fetch;

  return async (query: string): Promise<string | null> => {
    const trimmed = query.trim();
    if (!trimmed) return null;

    const url = new URL("https://api.pexels.com/v1/search");
    url.searchParams.set("query", trimmed);
    url.searchParams.set("per_page", "1");
    url.searchParams.set("orientation", "landscape");

    try {
      const response = await fetchImpl(url.toString(), {
        headers: {
          Authorization: options.apiKey,
        },
      });
      if (!response.ok) return null;

      const payload = (await response.json()) as {
        photos?: Array<{ src?: { large?: string; medium?: string } }>;
      };
      const photo = payload.photos?.[0]?.src;
      return photo?.large ?? photo?.medium ?? null;
    } catch {
      return null;
    }
  };
}
