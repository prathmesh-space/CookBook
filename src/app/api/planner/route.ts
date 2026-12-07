import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { localDateSchema } from "@/lib/planner/meal-plan";

const listQuerySchema = z.object({
  startDate: localDateSchema,
  endDate: localDateSchema,
});

export function createPlannerHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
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
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Provide valid startDate and endDate query parameters.",
        }),
      );
    }

    const result = await context.app.listPlannedMeals(parsed.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json({ meals: result.data }, { status: 200 }),
    );
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid meal scheduling payload.",
        }),
      );
    }

    const result = await context.app.scheduleMeal(body.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
