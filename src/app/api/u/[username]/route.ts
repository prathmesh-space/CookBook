import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createPublicProfileGetHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function GET(
    request: Request,
    routeContext: { params: Promise<{ username: string }> },
  ) {
    const { username } = await routeContext.params;
    const context = await resolveContext(request);
    const result = await context.backend.getPublicProfileByUsername(username);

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
