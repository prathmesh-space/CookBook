import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createNutritionGoalHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const result = await context.app.getNutritionGoal();
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json({ goal: result.data }, { status: 200 }),
    );
  }

  async function PUT(request: Request) {
    const context = await resolveContext(request);
    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid Nutrition Goal payload.",
        }),
      );
    }

    const result = await context.app.upsertNutritionGoal(body.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
