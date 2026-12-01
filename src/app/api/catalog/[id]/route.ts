import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { redactPublicCatalogRecipe } from "@/lib/recipes/catalog";

export function createCatalogRecipeGetHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;

    const result = await context.backend.getCatalogRecipeById(id);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { recipe: redactPublicCatalogRecipe(result.data) },
      { status: 200 },
    );
    return context.applyCookies(response);
  };
}

export const GET = createCatalogRecipeGetHandler();
