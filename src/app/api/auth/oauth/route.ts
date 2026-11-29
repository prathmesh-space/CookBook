import { NextResponse } from "next/server";
import {
  jsonBackendError,
  readJsonBody,
  resolveRequestOrigin,
} from "@/lib/auth/http";
import { sanitizeNextPath } from "@/lib/auth/routes";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createOAuthPostHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function POST(request: Request) {
    const body = await readJsonBody(request);
    if (!body.ok || body.data.provider !== "google") {
      return jsonBackendError({
        code: "validation_error",
        message: "Unsupported OAuth provider requested.",
      });
    }

    const safeNext = sanitizeNextPath(
      typeof body.data.next === "string" ? body.data.next : null,
      "/",
    );

    const requestOrigin = resolveRequestOrigin(request);
    const callbackUrl = new URL("/auth/callback", requestOrigin);
    if (safeNext !== "/") {
      callbackUrl.searchParams.set("next", safeNext);
    }

    const context = await resolveContext(request);
    const result = await context.backend.startGoogleOAuth({
      redirectTo: callbackUrl.toString(),
    });

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(result.data, { status: 200 });
    return context.applyCookies(response);
  };
}

export const POST = createOAuthPostHandler();
