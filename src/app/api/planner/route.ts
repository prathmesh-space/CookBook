import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import {
  localDateSchema,
  scheduleMealInputSchema,
} from "@/lib/planner/meal-plan";

const listQuerySchema = z.object({
  startDate: localDateSchema,
  endDate: localDateSchema,
});

export function createPlannerHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const url = new URL(request.url);
    const rawStart = url.searchParams.get("startDate") ?? "";
    const rawEnd = url.searchParams.get("endDate") ?? "";

    const parsed = listQuerySchema.safeParse({
      startDate: rawStart,
      endDate: rawEnd,
    });
    if (!parsed.success) {
      return jsonBackendError(
        {
          code: "validation_error",
          message: "Provide valid startDate and endDate query parameters.",
        },
        context,
      );
    }

    const result = await context.backend.listPlannedMeals(parsed.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ meals: result.data }, { status: 200 }),
    );
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const body = await readValidatedJsonBody(
      request,
      scheduleMealInputSchema,
      "Invalid meal scheduling payload.",
      "Please check your meal scheduling inputs.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.scheduleMeal(body.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ meals: result.data }, { status: 201 }),
    );
  }

  return { GET, POST };
}

const handlers = createPlannerHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
