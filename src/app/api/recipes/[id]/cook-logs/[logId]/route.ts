import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { updateCookLogSchema } from "@/lib/recipes/kitchen-log";

export function createRecipeCookLogItemHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string; logId: string }> },
  ) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        { code: "unauthorized", message: "Sign in to update Cook Logs." },
        context,
      );
    }

    const { id, logId } = await routeContext.params;
    const body = await readValidatedJsonBody(
      request,
      updateCookLogSchema,
      "Invalid Cook Log update payload.",
      "Please provide valid Cook Log update fields.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.updateCookLog(id, logId, body.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ log: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string; logId: string }> },
  ) {
    const context = await resolveContext(request);
    const { id, logId } = await routeContext.params;
    const result = await context.backend.deleteCookLog(id, logId);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ deletedId: logId }, { status: 200 }),
    );
  }

  return { PATCH, DELETE };
}

const handlers = createRecipeCookLogItemHandlers();
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;
