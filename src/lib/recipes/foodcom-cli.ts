import { streamFoodComRecipes } from "@/lib/recipes/foodcom-importer";
import {
  buildUsdaLookupMap,
  createServiceRoleSeedClient,
  preloadCachedUsdaFoods,
  upsertCuratedRecipesInBatches,
  type UpsertSupabaseClientLike,
} from "@/lib/recipes/importer-shared";

export function parseSeedLimitArg(
  argv: readonly string[],
  fallback = 20000,
): number {
  for (const arg of argv) {
    const match = arg.match(/^--limit=(\d+)$/);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100000) {
        return Math.round(parsed);
      }
    }
  }
  return fallback;
}

export function parseSeedCuisineArg(argv: readonly string[]): string | undefined {
  for (const arg of argv) {
    const match = arg.match(/^--cuisine=(.+)$/);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  return undefined;
}

export async function runFoodComBulkSeed(
  argv: readonly string[] = [],
): Promise<void> {
  const limit = parseSeedLimitArg(argv, 20000);
  const cuisineFilter = parseSeedCuisineArg(argv);
  const supabase = createServiceRoleSeedClient();
  const seededFoods = await preloadCachedUsdaFoods(supabase);
  const usdaFoodByQuery = buildUsdaLookupMap(seededFoods);

  console.log(
    `Streaming open Food.com dataset (target=${limit}${cuisineFilter ? `, cuisine=${cuisineFilter}` : ""}, photographed recipes with nutrition, ${usdaFoodByQuery.size} cached USDA ingredient keys)...`,
  );

  let upsertedTotal = 0;
  let lastLoggedMilestone = 0;

  const summary = await streamFoodComRecipes({
    limit,
    batchSize: 200,
    minRating: cuisineFilter ? 0 : 3.5,
    minReviews: cuisineFilter ? 0 : 1,
    requireImage: true,
    maxServings: 24,
    cuisineFilter,
    usdaFoodByQuery,
    onBatch: async (batch, stats) => {
      await upsertCuratedRecipesInBatches(
        supabase as unknown as UpsertSupabaseClientLike,
        batch,
        { batchSize: 200 },
      );
      upsertedTotal += batch.length;
      if (
        upsertedTotal - lastLoggedMilestone >= (cuisineFilter ? 250 : 2000) ||
        stats.accepted >= limit
      ) {
        lastLoggedMilestone = upsertedTotal;
        console.log(
          `Upserted ${upsertedTotal}/${limit} recipes (scanned ${stats.scanned} Food.com rows)...`,
        );
      }
    },
  });

  const { count } = await supabase
    .from("recipes")
    .select("id", { count: "exact", head: true })
    .eq("is_public", true);

  console.log(
    `Food.com bulk import complete: scanned ${summary.scanned} rows, upserted ${upsertedTotal} recipes (skipped ${summary.skipped}). Total public Catalog recipes in Supabase: ${count ?? "unknown"}.`,
  );
}
