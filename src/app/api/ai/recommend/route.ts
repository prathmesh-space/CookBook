import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import {
  getCulinaryNutritionService,
  getCulinaryProviders,
} from "@/lib/nutrition";
import type { CulinaryProviders } from "@/lib/nutrition/providers";
import type { CulinaryNutritionService } from "@/lib/nutrition/usda";
import {
  aiChefRequestSchema,
  buildAiChefPrompt,
  extractCookbookInspirations,
  parseAiChefModelOutput,
  resolveAiCoverImageUrl,
  type AiChefRecommendResponse,
} from "@/lib/recipes/ai-chef";

export interface AiRecommendHandlerDeps {
  resolveContext?: (request: Request) => Promise<CookBookRouteContext>;
  resolveProviders?: () => CulinaryProviders;
  resolveNutritionService?: () => Promise<CulinaryNutritionService>;
}

export function createAiRecommendHandlers(deps: AiRecommendHandlerDeps = {}) {
  const resolveContext = deps.resolveContext ?? createCookBookRouteContext;
  const resolveProviders = deps.resolveProviders ?? getCulinaryProviders;
  const resolveNutritionService =
    deps.resolveNutritionService ?? getCulinaryNutritionService;

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const session = await context.app.getSession();
    if (!session) {
      return context.applyCookies(
        jsonBackendError({
          code: "unauthorized",
          message: "Sign in to use AI Chef.",
        }),
      );
    }

    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid AI Chef request payload.",
        }),
      );
    }

    const parsedRequest = parseWithValidation(
      aiChefRequestSchema,
      body.data,
      "Please check your AI Chef filters and try again.",
    );
    if (!parsedRequest.ok) {
      return context.applyCookies(jsonBackendError(parsedRequest.error));
    }

    const providers = resolveProviders();
    if (!providers.generateAiRecipe) {
      return context.applyCookies(
        jsonBackendError({
          code: "backend_error",
          message: "AI Chef recipe generation is not configured.",
        }),
      );
    }

    const cookbookResult = await context.app.queryCookbookRecipes();
    const cookbookInspirations = cookbookResult.ok
      ? extractCookbookInspirations(cookbookResult.data.items)
      : [];

    const prompt = buildAiChefPrompt({
      request: parsedRequest.data,
      cookbookInspirations,
      profileDietaryPreferences: session.user.dietaryPreferences,
    });

    let rawModelOutput: string;
    try {
      rawModelOutput = await providers.generateAiRecipe(prompt);
    } catch (error) {
      console.error("[ai-recommend]", error);
      return context.applyCookies(
        jsonBackendError({
          code: "backend_error",
          message: "Unable to generate a recipe right now.",
        }),
      );
    }

    const parsedModel = parseAiChefModelOutput(rawModelOutput);
    if (!parsedModel.ok) {
      return context.applyCookies(jsonBackendError(parsedModel.error));
    }

    const generated = parsedModel.data;

    let rawCoverUrl: string | null = null;
    if (providers.searchStockPhoto) {
      try {
        rawCoverUrl = await providers.searchStockPhoto(
          generated.imageSearchQuery,
        );
      } catch {
        rawCoverUrl = null;
      }
    }
    const imageUrl = resolveAiCoverImageUrl(rawCoverUrl);

    let nutritionPerServing = null;
    let resolvedIngredients: AiChefRecommendResponse["nutritionMeta"]["resolvedIngredients"] =
      [];
    let unresolvedIngredients: string[] = [];
    let ingredients = generated.ingredients;

    try {
      const nutritionService = await resolveNutritionService();
      const computed = await nutritionService.computeRecipeNutrition({
        servings: generated.servings,
        ingredients: generated.ingredients,
      });
      nutritionPerServing = computed.nutritionPerServing;
      resolvedIngredients = computed.resolvedIngredients;
      unresolvedIngredients = computed.unresolvedIngredients;

      const fdcByIndex = new Map(
        computed.resolvedIngredients.map((item) => [item.index, item.fdcId]),
      );
      ingredients = generated.ingredients.map((item, idx) => {
        const fdcId = fdcByIndex.get(idx);
        return fdcId ? { ...item, usdaFdcId: fdcId } : item;
      });
    } catch {
      // Keep recipe draft usable even if USDA lookup is temporarily unavailable
    }

    const ensuredMealSlots = generated.mealSlots.includes(
      parsedRequest.data.mealSlot,
    )
      ? generated.mealSlots
      : [parsedRequest.data.mealSlot, ...generated.mealSlots];

    const payload: AiChefRecommendResponse = {
      recipe: {
        title: generated.title,
        summary: generated.summary,
        cuisines: generated.cuisines,
        mealSlots: ensuredMealSlots,
        dietTags: generated.dietTags,
        intolerances: [],
        servings: generated.servings,
        prepMinutes: generated.prepMinutes,
        cookMinutes: generated.cookMinutes,
        imageUrl,
        inspirationReasoning: generated.inspirationReasoning,
        ingredients,
        instructions: generated.instructions,
        nutritionPerServing,
      },
      nutritionMeta: {
        resolvedIngredients,
        unresolvedIngredients,
      },
    };

    return context.applyCookies(NextResponse.json(payload, { status: 200 }));
  }

  return { POST };
}

const handlers = createAiRecommendHandlers();
export const POST = handlers.POST;
