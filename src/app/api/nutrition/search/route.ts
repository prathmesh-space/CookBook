import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import {
  getCulinaryNutritionService,
  withAuthenticatedNutritionService,
} from "@/lib/nutrition";
import type { CulinaryNutritionService } from "@/lib/nutrition/usda";

export function createNutritionSearchHandlers(deps?: {
  resolveContext?: (request: Request) => Promise<RouteBackendContext>;
  resolveService?: () => Promise<CulinaryNutritionService>;
}) {
  const resolveContext = deps?.resolveContext ?? createRouteAppBackend;
  const resolveService = deps?.resolveService ?? getCulinaryNutritionService;

  async function GET(request: Request) {
    return withAuthenticatedNutritionService(
      request,
      "Sign in to search USDA ingredients.",
      resolveContext,
      resolveService,
      async (service, context) => {
        const { searchParams } = new URL(request.url);
        const q = searchParams.get("q")?.trim() ?? "";
        if (!q) {
          return jsonBackendError(
            {
              code: "validation_error",
              message: "Enter an ingredient query to search.",
              fieldErrors: { q: ["Ingredient query is required."] },
            },
            context,
          );
        }

        const rawLimit = Number.parseInt(searchParams.get("limit") ?? "8", 10);
        const limit = Number.isFinite(rawLimit)
          ? Math.min(15, Math.max(1, rawLimit))
          : 8;

        const foods = await service.searchIngredients(q, limit);
        return context.applyCookies(
          NextResponse.json({ foods }, { status: 200 }),
        );
      },
      "Unable to search USDA FoodData Central right now.",
    );
  }

  return { GET };
}

const handlers = createNutritionSearchHandlers();
export const GET = handlers.GET;
