import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

const favoritePatchSchema = z.object({
  isFavorite: z.boolean(),
});

export function createCookbookItemHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.getCookbookRecipeById(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { recipe: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;

    const parsed = await readValidatedJsonBody(
      request,
      favoritePatchSchema,
      "Invalid favorite update payload.",
      "Please provide a valid favorite flag.",
      context,
    );
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = await context.backend.setRecipeFavorite(
      id,
      parsed.data.isFavorite,
    );
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { recipe: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.deleteCookbookRecipe(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json({ deletedId: id }, { status: 200 });
    return context.applyCookies(response);
  }

  return { GET, PATCH, DELETE };
}

const handlers = createCookbookItemHandlers();
export const GET = handlers.GET;
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;
