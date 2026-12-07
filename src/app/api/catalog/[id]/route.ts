import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";

export function createCatalogRecipeGetHandler(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;

    const result = await context.app.getCatalogRecipeDetail(id);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { recipe: result.data.recipe },
      { status: 200 },
    );
    return context.applyCookies(response);
  };
}

export const GET = createCatalogRecipeGetHandler();
