import { getUsdaFdcApiKey } from "@/lib/env";
import { createPostgresUsdaFoodCache } from "@/lib/nutrition/cache";
import { createUsdaFdcCulinaryProvider } from "@/lib/nutrition/providers";
import {
  createServiceRoleSeedClient,
  preloadCachedUsdaFoods,
  upsertCuratedRecipesInBatches,
  type UpsertSupabaseClientLike,
} from "@/lib/recipes/importer-shared";
import {
  enrichRecipesNutritionWithUsda,
  fetchAllMealDbRecipes,
  normalizeMealDbRecipe,
} from "@/lib/recipes/mealdb-importer";
import type { Recipe } from "@/lib/domain/types";

export async function runMealDbCatalogSeed(): Promise<void> {
  const usdaKey = getUsdaFdcApiKey();
  const supabase = createServiceRoleSeedClient();

  console.log("Fetching recipes from TheMealDB (a-z)...");
  const rawMeals = await fetchAllMealDbRecipes();
  console.log(`Fetched ${rawMeals.length} raw recipes from TheMealDB.`);

  const normalizedRecipes: Recipe[] = [];
  let skippedCount = 0;

  for (const rawMeal of rawMeals) {
    const recipe = normalizeMealDbRecipe(rawMeal);
    if (!recipe) {
      skippedCount += 1;
      continue;
    }
    normalizedRecipes.push(recipe);
  }
  console.log(
    `Normalized ${normalizedRecipes.length} recipes (skipped ${skippedCount}).`,
  );

  const seededFoods = await preloadCachedUsdaFoods(supabase);

  if (usdaKey) {
    console.log(
      `Enriching nutrition via USDA FoodData Central (${seededFoods.length} preloaded cached foods)...`,
    );
    const usdaProvider = createUsdaFdcCulinaryProvider({ apiKey: usdaKey });
    const cache = createPostgresUsdaFoodCache({
      reader: supabase,
      writer: supabase,
    });
    const stats = await enrichRecipesNutritionWithUsda({
      recipes: normalizedRecipes,
      providers: usdaProvider,
      cache,
      seededFoods,
      onProgress: (msg) => console.log(msg),
    });
    console.log(
      `USDA enrichment complete: ${stats.recipesEnriched}/${normalizedRecipes.length} recipes enriched (${stats.usdaQueriesMade} USDA queries, ${stats.usdaCacheHits} cache hits, rateLimited=${stats.rateLimited}).`,
    );
  } else {
    console.log(
      "USDA_FDC_API_KEY not set — skipping live USDA nutrition lookup.",
    );
  }

  const upsertedCount = await upsertCuratedRecipesInBatches(
    supabase as unknown as UpsertSupabaseClientLike,
    normalizedRecipes,
    { batchSize: 50 },
  );

  const { count } = await supabase
    .from("recipes")
    .select("id", { count: "exact", head: true })
    .eq("is_public", true);

  console.log(
    `Upserted ${upsertedCount} TheMealDB recipes. Total public Catalog recipes in Supabase: ${count ?? "unknown"}.`,
  );
}
