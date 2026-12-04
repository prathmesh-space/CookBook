import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { parseFeedSearchParams } from "@/lib/recipes/social";

export function createFeedGetHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function GET(request: Request) {
    const context = await resolveContext(request);
    const url = new URL(request.url);
    const query = parseFeedSearchParams(url.searchParams);
    const result = await context.backend.queryFeedRecipes(query);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(NextResponse.json(result.data, { status: 200 }));
  };
}

export const GET = createFeedGetHandler();
