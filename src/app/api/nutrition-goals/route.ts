import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { nutritionGoalInputSchema } from "@/lib/health/nutrition-goals";

export function createNutritionGoalHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const result = await context.backend.getNutritionGoal();
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ goal: result.data }, { status: 200 }),
    );
  }

  async function PUT(request: Request) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: "Sign in to save your Nutrition Goals.",
        },
        context,
      );
    }

    const body = await readValidatedJsonBody(
      request,
      nutritionGoalInputSchema,
      "Invalid Nutrition Goal payload.",
      "Please enter valid non-negative Nutrition Goal targets.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.upsertNutritionGoal(body.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ goal: result.data }, { status: 200 }),
    );
  }

  return { GET, PUT };
}

const handlers = createNutritionGoalHandlers();
export const GET = handlers.GET;
export const PUT = handlers.PUT;
