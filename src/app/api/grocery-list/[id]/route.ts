import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { toggleGroceryItemSchema } from "@/lib/grocery/aggregator";

export function createGroceryListItemHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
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
    );
    if (!body.ok) return context.applyCookies(body.response);

    const result = await context.app.setGroceryItemChecked(
      id,
      body.data.checked,
    );
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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

    const result = await context.app.deleteGroceryItem(id);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
