import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";
import { parseFeedSearchParams } from "@/lib/recipes/social";

export function createFeedGetHandler(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return async function GET(request: Request) {
    const context = await resolveContext(request);
    const url = new URL(request.url);
    const query = parseFeedSearchParams(url.searchParams);
    const result = await context.app.queryFeedRecipes(query);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(NextResponse.json(result.data, { status: 200 }));
  };
}

export const GET = createFeedGetHandler();
