import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";
import { parseCatalogSearchParams } from "@/lib/recipes/catalog";

export function createCatalogGetHandler(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return async function GET(request: Request) {
    const context = await resolveContext(request);
    const searchParams = new URL(request.url).searchParams;
    const query = parseCatalogSearchParams(searchParams);

    const result = await context.app.queryCatalogRecipes(query);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(result.data, {
      status: 200,
    });
    return context.applyCookies(response);
  };
}

export const GET = createCatalogGetHandler();
