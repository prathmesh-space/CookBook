import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { updatePlannedMealSchema } from "@/lib/planner/meal-plan";

export function createPlannerItemHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;

    const body = await readValidatedJsonBody(
      request,
      updatePlannedMealSchema,
      "Invalid meal update payload.",
      "Please check your meal update inputs.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.updatePlannedMeal(id, body.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ meal: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;

    const result = await context.backend.removePlannedMeal(id);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ ok: true }, { status: 200 }),
    );
  }

  return { PATCH, DELETE };
}

const handlers = createPlannerItemHandlers();
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;
