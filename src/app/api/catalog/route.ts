import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import {
  parseCatalogSearchParams,
  redactPublicCatalogPage,
} from "@/lib/recipes/catalog";

export function createCatalogGetHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function GET(request: Request) {
    const context = await resolveContext(request);
    const searchParams = new URL(request.url).searchParams;
    const query = parseCatalogSearchParams(searchParams);

    const result = await context.backend.queryCatalogRecipes(query);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(redactPublicCatalogPage(result.data), {
      status: 200,
    });
    return context.applyCookies(response);
  };
}

export const GET = createCatalogGetHandler();
