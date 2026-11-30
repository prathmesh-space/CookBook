import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  UsdaFoodProfile,
  UsdaNutrientsPer100g,
} from "@/lib/domain/types";

/**
 * Persistence cache for USDA FoodData Central food nutrient profiles keyed by fdcId.
 */
export interface UsdaFoodCache {
  getFoodsByIds(fdcIds: readonly number[]): Promise<Map<number, UsdaFoodProfile>>;
  upsertFoods(foods: readonly UsdaFoodProfile[]): Promise<void>;
}

export function createInMemoryUsdaFoodCache(
  backingMap: Map<number, UsdaFoodProfile> = new Map(),
): UsdaFoodCache {
  return {
    async getFoodsByIds(
      fdcIds: readonly number[],
    ): Promise<Map<number, UsdaFoodProfile>> {
      const result = new Map<number, UsdaFoodProfile>();
      for (const fdcId of fdcIds) {
        const entry = backingMap.get(fdcId);
        if (entry) {
          result.set(fdcId, structuredClone(entry));
        }
      }
      return result;
    },

    async upsertFoods(foods: readonly UsdaFoodProfile[]): Promise<void> {
      for (const food of foods) {
        backingMap.set(food.fdcId, structuredClone(food));
      }
    },
  };
}

interface UsdaFoodCacheRow {
  fdc_id: number;
  description: string;
  nutrients_per_100g: UsdaNutrientsPer100g;
}

export function createPostgresUsdaFoodCache(options: {
  reader: SupabaseClient;
  writer?: SupabaseClient | null;
}): UsdaFoodCache {
  return {
    async getFoodsByIds(
      fdcIds: readonly number[],
    ): Promise<Map<number, UsdaFoodProfile>> {
      const uniqueIds = Array.from(
        new Set(fdcIds.filter((id) => Number.isInteger(id) && id > 0)),
      );
      const result = new Map<number, UsdaFoodProfile>();
      if (uniqueIds.length === 0) return result;

      const { data, error } = await options.reader
        .from("usda_food_cache")
        .select("fdc_id, description, nutrients_per_100g")
        .in("fdc_id", uniqueIds);

      if (error || !data) {
        return result;
      }

      for (const row of data as UsdaFoodCacheRow[]) {
        if (!row.nutrients_per_100g) continue;
        result.set(row.fdc_id, {
          fdcId: row.fdc_id,
          description: row.description,
          nutrientsPer100g: { ...row.nutrients_per_100g },
        });
      }
      return result;
    },

    async upsertFoods(foods: readonly UsdaFoodProfile[]): Promise<void> {
      if (!options.writer || foods.length === 0) return;

      const deduped = Array.from(
        new Map(foods.map((food) => [food.fdcId, food])).values(),
      );

      const now = new Date().toISOString();
      const rows = deduped.map((food) => ({
        fdc_id: food.fdcId,
        description: food.description,
        nutrients_per_100g: food.nutrientsPer100g,
        cached_at: now,
      }));

      const { error } = await options.writer
        .from("usda_food_cache")
        .upsert(rows, { onConflict: "fdc_id" });

      if (error) {
        console.warn("USDA food cache upsert failed:", error.message);
      }
    },
  };
}
