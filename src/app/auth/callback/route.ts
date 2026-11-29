import { NextResponse, type NextRequest } from "next/server";
import { resolveRequestOrigin } from "@/lib/auth/http";
import {
  type AuthCallbackErrorCode,
  sanitizeNextPath,
} from "@/lib/auth/routes";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

function buildLoginErrorRedirect(
  origin: string,
  errorCode: AuthCallbackErrorCode,
  safeNext: string,
): NextResponse {
  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("errorCode", errorCode);
  if (safeNext !== "/") {
    loginUrl.searchParams.set("next", safeNext);
  }
  return NextResponse.redirect(loginUrl);
}

export function createAuthCallbackGetHandler(
  resolveContext: (request: NextRequest) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function GET(request: NextRequest) {
    const origin = resolveRequestOrigin(request);
    const searchParams = request.nextUrl.searchParams;
    const safeNext = sanitizeNextPath(searchParams.get("next"), "/");
    const oauthError = searchParams.get("error");

    if (oauthError) {
      const response = buildLoginErrorRedirect(
        origin,
        "oauth_cancelled",
        safeNext,
      );
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }

    const code = searchParams.get("code");
    if (!code) {
      const response = buildLoginErrorRedirect(
        origin,
        "oauth_missing_code",
        safeNext,
      );
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }

    const context = await resolveContext(request);
    const result = await context.backend.exchangeOAuthCode(code);

    if (!result.ok) {
      const response = buildLoginErrorRedirect(
        origin,
        "oauth_failed",
        safeNext,
      );
      return context.applyCookies(response);
    }

    const destination = new URL(safeNext, origin);
    return context.applyCookies(NextResponse.redirect(destination));
  };
}

export const GET = createAuthCallbackGetHandler();
