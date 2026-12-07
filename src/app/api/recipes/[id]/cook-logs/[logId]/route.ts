import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createRecipeCookLogItemHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string; logId: string }> },
  ) {
    const context = await resolveContext(request);
    const { id, logId } = await routeContext.params;
    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid Cook Log update payload.",
        }),
      );
    }

    const result = await context.app.updateCookLog(id, logId, body.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
    const result = await context.app.deleteCookLog(id, logId);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
