import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  createInMemoryUsdaFoodCache,
  createPostgresUsdaFoodCache,
} from "@/lib/nutrition/cache";
import {
  createFixtureCulinaryProvider,
  createUsdaFdcCulinaryProvider,
  normalizeUsdaFoodPayload,
  type CulinaryProviders,
  type UsdaFoodProfile,
} from "@/lib/nutrition/providers";
import {
  convertIngredientAmountToGrams,
  createCulinaryNutritionService,
} from "@/lib/nutrition/usda";

const SAMPLE_OATS: UsdaFoodProfile = {
  fdcId: 173904,
  description: "Oats, rolled, regular and quick, dry",
  dataType: "SR Legacy",
  nutrientsPer100g: {
    calories: 379,
    proteinG: 13.2,
    carbsG: 67.7,
    fatG: 6.5,
    sugarG: 1.0,
  },
};

const SAMPLE_YOGURT: UsdaFoodProfile = {
  fdcId: 171284,
  description: "Yogurt, plain, whole milk",
  dataType: "SR Legacy",
  nutrientsPer100g: {
    calories: 61,
    proteinG: 3.5,
    carbsG: 4.7,
    fatG: 3.3,
    sugarG: 4.7,
  },
};

describe("USDA normalization, unit conversion, and Postgres/in-memory caching", () => {
  it("normalizes both USDA search payloads and detail payloads without confusing kJ for kcal", () => {
    const fromSearch = normalizeUsdaFoodPayload({
      fdcId: 173904,
      description: "Oats, rolled, regular and quick, dry",
      dataType: "SR Legacy",
      foodNutrients: [
        { nutrientId: 1062, nutrientNumber: "268", unitName: "kJ", value: 1586 },
        { nutrientId: 1008, nutrientNumber: "208", unitName: "KCAL", value: 379 },
        { nutrientId: 1003, nutrientNumber: "203", unitName: "G", value: 13.2 },
        { nutrientId: 1004, nutrientNumber: "204", unitName: "G", value: 6.5 },
        { nutrientId: 1005, nutrientNumber: "205", unitName: "G", value: 67.7 },
        { nutrientId: 2000, nutrientNumber: "269", unitName: "G", value: 1.0 },
      ],
    });

    expect(fromSearch).toEqual(SAMPLE_OATS);

    const fromDetail = normalizeUsdaFoodPayload({
      fdcId: 171284,
      description: "Yogurt, plain, whole milk",
      dataType: "SR Legacy",
      foodNutrients: [
        { nutrient: { id: 2047, number: "957", unitName: "KCAL" }, amount: 61 },
        { nutrient: { id: 1003, number: "203", unitName: "G" }, amount: 3.5 },
        { nutrient: { id: 1004, number: "204", unitName: "G" }, amount: 3.3 },
        { nutrient: { id: 1005, number: "205", unitName: "G" }, amount: 4.7 },
        { nutrient: { id: 1235, number: "269.3", unitName: "G" }, amount: 4.7 },
      ],
    });

    expect(fromDetail).toEqual(SAMPLE_YOGURT);
  });

  it("converts common culinary mass, volume, and count units to grams deterministically", () => {
    expect(convertIngredientAmountToGrams(250, "g")).toBe(250);
    expect(convertIngredientAmountToGrams(0.5, "kg")).toBe(500);
    expect(convertIngredientAmountToGrams(1, "cup")).toBe(240);
    expect(convertIngredientAmountToGrams(2, "tbsp")).toBe(30);
    expect(convertIngredientAmountToGrams(1, "tsp")).toBe(5);
  });

  it("populates cache on search and serves subsequent macro computations from cache without hitting USDA food lookup again", async () => {
    const fixture = createFixtureCulinaryProvider([SAMPLE_OATS, SAMPLE_YOGURT]);
    const searchSpy = vi.fn(fixture.searchUsdaFoods);
    const getByIdSpy = vi.fn(fixture.getUsdaFoodById);

    const spyProviders: CulinaryProviders = {
      searchUsdaFoods: searchSpy,
      getUsdaFoodById: getByIdSpy,
    };

    const cache = createInMemoryUsdaFoodCache();
    const service = createCulinaryNutritionService({
      providers: spyProviders,
      cache,
    });

    // 1. Search populates cache for returned fdcIds
    const results = await service.searchIngredients("oats");
    expect(results).toHaveLength(1);
    expect(results[0].fdcId).toBe(173904);
    expect(searchSpy).toHaveBeenCalledTimes(1);

    // 2. Computing with cached oats (100g) + uncached yogurt (200g) for 2 servings:
    //    Oats (100g): 379 kcal, 13.2P, 67.7C, 6.5F, 1.0S
    //    Yogurt (200g): 122 kcal, 7.0P, 9.4C, 6.6F, 9.4S
    //    Total / 2 servings: 251 kcal (501/2=250.5->251), 10.1P, 38.6C (77.1/2=38.55->38.6), 6.6F (13.1/2=6.55->6.6), 5.2S
    const firstCompute = await service.computeRecipeNutrition({
      servings: 2,
      ingredients: [
        { name: "rolled oats", amount: 100, unit: "g", usdaFdcId: 173904 },
        { name: "plain yogurt", amount: 200, unit: "g", usdaFdcId: 171284 },
      ],
    });

    // Oats came from search cache; only yogurt hit getUsdaFoodById
    expect(getByIdSpy).toHaveBeenCalledTimes(1);
    expect(getByIdSpy).toHaveBeenCalledWith(171284);
    expect(firstCompute.nutritionPerServing).toEqual({
      calories: 251,
      proteinG: 10.1,
      carbsG: 38.6,
      fatG: 6.6,
      sugarG: 5.2,
      source: "usda",
    });

    // 3. Second computation with same FDC IDs hits cache exclusively (0 extra USDA calls)
    const secondCompute = await service.computeRecipeNutrition({
      servings: 1,
      ingredients: [
        { name: "rolled oats", amount: 100, unit: "g", usdaFdcId: 173904 },
        { name: "plain yogurt", amount: 100, unit: "g", usdaFdcId: 171284 },
      ],
    });

    expect(getByIdSpy).toHaveBeenCalledTimes(1);
    expect(secondCompute.nutritionPerServing).toEqual({
      calories: 440,
      proteinG: 16.7,
      carbsG: 72.4,
      fatG: 9.8,
      sugarG: 5.7,
      source: "usda",
    });
  });

  it("reports unresolved ingredients cleanly when USDA has no match and passes X-Api-Key header on live provider calls", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          foods: [
            {
              fdcId: 173904,
              description: "Oats, regular and quick, dry",
              dataType: "SR Legacy",
              foodNutrients: [
                { nutrientId: 1008, nutrientNumber: "208", unitName: "KCAL", value: 379 },
                { nutrientId: 1003, nutrientNumber: "203", unitName: "G", value: 13.2 },
                { nutrientId: 1004, nutrientNumber: "204", unitName: "G", value: 6.5 },
                { nutrientId: 1005, nutrientNumber: "205", unitName: "G", value: 67.7 },
                { nutrientId: 2000, nutrientNumber: "269", unitName: "G", value: 1.0 },
              ],
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const liveProvider = createUsdaFdcCulinaryProvider({
      apiKey: "secret-usda-key",
      fetchFn: fetchMock,
    });
    const foods = await liveProvider.searchUsdaFoods("oats", 5);
    expect(foods).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("query=oats&pageSize=5"),
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Api-Key": "secret-usda-key" }),
      }),
    );

    const service = createCulinaryNutritionService({
      providers: createFixtureCulinaryProvider([SAMPLE_OATS]),
      cache: createInMemoryUsdaFoodCache(),
    });
    const partial = await service.computeRecipeNutrition({
      servings: 1,
      ingredients: [
        { name: "rolled oats", amount: 100, unit: "g" },
        { name: "unicorn dust", amount: 10, unit: "g" },
      ],
    });
    expect(partial.unresolvedIngredients).toEqual(["unicorn dust"]);
    expect(partial.resolvedIngredients).toHaveLength(1);
    expect(partial.nutritionPerServing?.calories).toBe(379);
  });

  it("reads from and upserts into Postgres usda_food_cache when writer is provided", async () => {
    const storedRows = new Map<
      number,
      { fdc_id: number; description: string; nutrients_per_100g: UsdaFoodProfile["nutrientsPer100g"] }
    >();

    const makeFakeClient = () =>
      ({
        from(table: string) {
          expect(table).toBe("usda_food_cache");
          return {
            select() {
              return {
                async in(_col: string, ids: number[]) {
                  const data = ids
                    .map((id) => storedRows.get(id))
                    .filter(Boolean);
                  return { data, error: null };
                },
              };
            },
            async upsert(
              rows: Array<{
                fdc_id: number;
                description: string;
                nutrients_per_100g: UsdaFoodProfile["nutrientsPer100g"];
              }>,
            ) {
              for (const row of rows) {
                storedRows.set(row.fdc_id, {
                  fdc_id: row.fdc_id,
                  description: row.description,
                  nutrients_per_100g: row.nutrients_per_100g,
                });
              }
              return { error: null };
            },
          };
        },
      }) as unknown as SupabaseClient;

    const pgCache = createPostgresUsdaFoodCache({
      reader: makeFakeClient(),
      writer: makeFakeClient(),
    });

    await pgCache.upsertFoods([SAMPLE_OATS]);
    const loaded = await pgCache.getFoodsByIds([173904, 999999]);
    expect(loaded.size).toBe(1);
    expect(loaded.get(173904)).toEqual({
      fdcId: 173904,
      description: SAMPLE_OATS.description,
      nutrientsPer100g: SAMPLE_OATS.nutrientsPer100g,
    });
  });
});
