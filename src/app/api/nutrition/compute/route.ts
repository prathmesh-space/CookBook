import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { readValidatedJsonBody } from "@/lib/auth/http";
import {
  getCulinaryNutritionService,
  withAuthenticatedNutritionService,
} from "@/lib/nutrition";
import type { CulinaryNutritionService } from "@/lib/nutrition/usda";
import {
  recipeAuthorSchema,
  recipeIngredientSchema,
} from "@/lib/recipes/authoring";

const computeNutritionRequestSchema = z.object({
  servings: recipeAuthorSchema.shape.servings,
  ingredients: z
    .array(recipeIngredientSchema)
    .min(1, "Add at least one ingredient before calculating nutrition.")
    .max(100, "Maximum of 100 ingredients allowed."),
});

export function createNutritionComputeHandlers(deps?: {
  resolveContext?: (request: Request) => Promise<CookBookRouteContext>;
  resolveService?: () => Promise<CulinaryNutritionService>;
}) {
  const resolveContext = deps?.resolveContext ?? createCookBookRouteContext;
  const resolveService = deps?.resolveService ?? getCulinaryNutritionService;

  async function POST(request: Request) {
    return withAuthenticatedNutritionService(
      request,
      "Sign in to compute recipe nutrition.",
      resolveContext,
      resolveService,
      async (service, context) => {
        const parsed = await readValidatedJsonBody(
          request,
          computeNutritionRequestSchema,
          "Invalid nutrition calculation payload.",
          "Please enter valid ingredients and servings to compute nutrition.",
        );
        if (!parsed.ok) {
          return context.applyCookies(parsed.response);
        }

        const result = await service.computeRecipeNutrition(parsed.data);
        return context.applyCookies(NextResponse.json(result, { status: 200 }));
      },
      "Unable to compute USDA nutrition right now.",
    );
  }

  return { POST };
}

const handlers = createNutritionComputeHandlers();
export const POST = handlers.POST;
