import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";

export function createPublicProfileGetHandler(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return async function GET(
    request: Request,
    routeContext: { params: Promise<{ username: string }> },
  ) {
    const { username } = await routeContext.params;
    const context = await resolveContext(request);
    const result = await context.app.getPublicProfileByUsername(username);

    if (!result.ok) {
      return jsonBackendError(result.error);
    }

    return NextResponse.json(
      { profile: result.data },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  };
}

export const GET = createPublicProfileGetHandler();
