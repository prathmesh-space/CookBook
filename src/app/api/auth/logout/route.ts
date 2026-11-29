import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createLogoutPostHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function POST(request: Request) {
    const context = await resolveContext(request);
    const result = await context.backend.signOut();

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    return context.applyCookies(response);
  };
}

export const POST = createLogoutPostHandler();
