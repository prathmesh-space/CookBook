import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { CookBookRouteContext } from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";
import {
  createSupabaseReaderClient,
  getSharedInMemoryStore,
} from "@/lib/backend";
import {
  getGeminiApiKey,
  getStockPhotoApiKey,
  getSupabaseConfigStatus,
  getSupabasePublicEnv,
  getSupabaseServiceRoleKey,
  getUsdaFdcApiKey,
} from "@/lib/env";
import {
  createInMemoryUsdaFoodCache,
  createPostgresUsdaFoodCache,
  type UsdaFoodCache,
} from "@/lib/nutrition/cache";
import {
  createFixtureCulinaryProvider,
  createGeminiRecipeGenerator,
  createPexelsStockPhotoProvider,
  createUsdaFdcCulinaryProvider,
  type CulinaryProviders,
} from "@/lib/nutrition/providers";
import {
  createCulinaryNutritionService,
  type CulinaryNutritionService,
} from "@/lib/nutrition/usda";

async function createSupabaseCacheClients(): Promise<{
  reader: SupabaseClient;
  writer: SupabaseClient | null;
}> {
  const reader = await createSupabaseReaderClient();
  const publicEnv = getSupabasePublicEnv();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  const writer =
    publicEnv && serviceRoleKey
      ? createClient(publicEnv.url, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;

  return { reader, writer };
}

export function getCulinaryProviders(): CulinaryProviders {
  const fixture = createFixtureCulinaryProvider();
  const usdaKey = getUsdaFdcApiKey();
  const geminiKey = getGeminiApiKey();
  const stockPhotoKey = getStockPhotoApiKey();

  const usda = usdaKey
    ? createUsdaFdcCulinaryProvider({ apiKey: usdaKey })
    : fixture;

  return {
    searchUsdaFoods: usda.searchUsdaFoods,
    getUsdaFoodById: usda.getUsdaFoodById,
    generateAiRecipe: geminiKey
      ? createGeminiRecipeGenerator({ apiKey: geminiKey })
      : fixture.generateAiRecipe,
    searchStockPhoto: stockPhotoKey
      ? createPexelsStockPhotoProvider({ apiKey: stockPhotoKey })
      : fixture.searchStockPhoto,
  };
}

export async function getUsdaFoodCache(): Promise<UsdaFoodCache> {
  if (getSupabaseConfigStatus().configured) {
    const clients = await createSupabaseCacheClients();
    return createPostgresUsdaFoodCache(clients);
  }
  return createInMemoryUsdaFoodCache(getSharedInMemoryStore().usdaFoodCache);
}

export async function getCulinaryNutritionService(): Promise<CulinaryNutritionService> {
  const [providers, cache] = await Promise.all([
    Promise.resolve(getCulinaryProviders()),
    getUsdaFoodCache(),
  ]);
  return createCulinaryNutritionService({ providers, cache });
}

export async function withAuthenticatedNutritionService(
  request: Request,
  unauthorizedMessage: string,
  resolveContext: (request: Request) => Promise<CookBookRouteContext>,
  resolveService: () => Promise<CulinaryNutritionService>,
  handler: (
    service: CulinaryNutritionService,
    context: CookBookRouteContext,
  ) => Promise<NextResponse>,
  fallbackErrorMessage: string,
): Promise<NextResponse> {
  const context = await resolveContext(request);
  const session = await context.app.getSession();
  if (!session) {
    return context.applyCookies(
      jsonBackendError({ code: "unauthorized", message: unauthorizedMessage }),
    );
  }

  try {
    const service = await resolveService();
    return await handler(service, context);
  } catch (error) {
    console.error("[nutrition-route]", error);
    return context.applyCookies(
      jsonBackendError({
        code: "backend_error",
        message: fallbackErrorMessage,
      }),
    );
  }
}
