import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createCookbookItemHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.getCookbookRecipeById(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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

    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid update payload.",
        }),
      );
    }

    const keys = Object.keys(body.data);
    const result =
      keys.length === 1 && Object.hasOwn(body.data, "isFavorite")
        ? await context.app.setRecipeFavorite(id, body.data)
        : keys.length === 1 && Object.hasOwn(body.data, "isPublic")
          ? await context.app.setRecipePublished(id, body.data)
          : await context.app.updateCookbookRecipe(id, body.data);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json({ recipe: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.deleteCookbookRecipe(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
