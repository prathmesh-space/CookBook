import { getUsdaFdcApiKey } from "@/lib/env";
import { createPostgresUsdaFoodCache } from "@/lib/nutrition/cache";
import { createUsdaFdcCulinaryProvider } from "@/lib/nutrition/providers";
import {
  buildUsdaLookupMap,
  createServiceRoleSeedClient,
  preloadCachedUsdaFoods,
  upsertCuratedRecipesInBatches,
  type UpsertSupabaseClientLike,
} from "@/lib/recipes/importer-shared";
import {
  fetchAndNormalizeIndianRecipes,
  fetchIndianDishPhotoIndex,
} from "@/lib/recipes/indian-importer";

export async function runIndianCatalogSeed(): Promise<void> {
  const usdaKey = getUsdaFdcApiKey();
  const supabase = createServiceRoleSeedClient();
  const seededFoods = await preloadCachedUsdaFoods(supabase);
  const usdaFoodByQuery = buildUsdaLookupMap(seededFoods);

  console.log("Fetching verified Indian dish photo index from Hugging Face...");
  const photoEntries = await fetchIndianDishPhotoIndex();
  console.log(`Loaded ${photoEntries.length} Indian dish image entries.`);

  console.log(
    `Downloading & normalizing regional Indian recipes dataset (${usdaFoodByQuery.size} cached USDA keys + 620 NIN Indian foods)...`,
  );

  const usdaProvider = usdaKey
    ? createUsdaFdcCulinaryProvider({ apiKey: usdaKey })
    : undefined;
  const usdaCache = createPostgresUsdaFoodCache({
    reader: supabase,
    writer: supabase,
  });

  const result = await fetchAndNormalizeIndianRecipes({
    usdaFoodByQuery,
    photoEntries,
    usdaProvider,
    usdaCache,
    maxLiveUsdaQueries: 100,
    onProgress: (msg) => console.log(msg),
  });

  console.log(
    `Normalized ${result.recipes.length} authentic Indian recipes (scanned ${result.scanned}, skipped ${result.skipped}, ${result.matchedPhotos} with dish photos, ${result.enrichedNutrition} with nutrition).`,
  );

  const upserted = await upsertCuratedRecipesInBatches(
    supabase as unknown as UpsertSupabaseClientLike,
    result.recipes,
    {
      batchSize: 150,
      onBatch: (done, total) => {
        if (done % 1500 === 0 || done === total) {
          console.log(`Upserted ${done}/${total} Indian recipes...`);
        }
      },
    },
  );

  const { count } = await supabase
    .from("recipes")
    .select("id", { count: "exact", head: true })
    .contains("cuisines", ["Indian"])
    .eq("is_public", true);

  console.log(
    `Indian catalog seed complete: upserted ${upserted} recipes. Total public Indian recipes in Supabase: ${count ?? "unknown"}.`,
  );
}
