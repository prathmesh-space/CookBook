import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { toggleGroceryItemSchema } from "@/lib/grocery/aggregator";

export function createGroceryListItemHandlers(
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
      toggleGroceryItemSchema,
      "Invalid Grocery List update payload.",
      "Provide a valid checked status.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.setGroceryItemChecked(
      id,
      body.data.checked,
    );
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ item: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;

    const result = await context.backend.deleteGroceryItem(id);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ deletedId: id }, { status: 200 }),
    );
  }

  return { PATCH, DELETE };
}

const handlers = createGroceryListItemHandlers();
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;
