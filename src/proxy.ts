import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginMutation } from "@/lib/auth/http";
import { evaluateProxyRequest } from "@/lib/auth/proxy";
import { isPersonalWorkspacePath } from "@/lib/auth/routes";
import {
  hasValidInMemorySession,
  SESSION_COOKIE_NAME,
} from "@/lib/backend";
import { getSupabaseConfigStatus } from "@/lib/env";
import {
  createSupabaseServerClientFromBridge,
  type CookieMutation,
} from "@/lib/supabase/server";

function applyPendingCookiesAndHeaders(
  target: NextResponse,
  pendingCookies: Map<string, CookieMutation>,
  pendingHeaders: Record<string, string>,
) {
  for (const { name, value, options } of pendingCookies.values()) {
    target.cookies.set(name, value, options);
  }
  for (const [key, value] of Object.entries(pendingHeaders)) {
    target.headers.set(key, value);
  }
}

export async function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname.startsWith("/api/") &&
    !isSameOriginMutation(request)
  ) {
    return NextResponse.json(
      {
        error: {
          code: "forbidden",
          message: "Cross-origin state-changing requests are not allowed.",
        },
      },
      {
        status: 403,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }

  let response = NextResponse.next({ request });
  const pendingCookies = new Map<string, CookieMutation>();
  const pendingHeaders: Record<string, string> = {};

  let isAuthenticated = false;
  const isBearerApiRequest =
    request.nextUrl.pathname.startsWith("/api/") &&
    request.headers.has("authorization");

  if (!isBearerApiRequest) {
    if (getSupabaseConfigStatus().configured) {
      const supabase = createSupabaseServerClientFromBridge({
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const mutation of cookiesToSet) {
            pendingCookies.set(mutation.name, mutation);
            request.cookies.set(mutation.name, mutation.value);
          }
          if (headers) {
            Object.assign(pendingHeaders, headers);
          }

          response = NextResponse.next({ request });
          applyPendingCookiesAndHeaders(response, pendingCookies, pendingHeaders);
        },
      });

      const { data, error } = await supabase.auth.getUser();
      isAuthenticated = !error && Boolean(data.user);
    } else {
      const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
      isAuthenticated = hasValidInMemorySession(token);
    }
  }

  const decision = evaluateProxyRequest({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    isAuthenticated,
    originUrl: request.url,
  });

  if (decision.redirectTo) {
    const redirectResponse = NextResponse.redirect(decision.redirectTo);
    applyPendingCookiesAndHeaders(
      redirectResponse,
      pendingCookies,
      pendingHeaders,
    );
    redirectResponse.headers.set("Cache-Control", "private, no-store");
    return redirectResponse;
  }

  if (
    pendingCookies.size > 0 ||
    isPersonalWorkspacePath(request.nextUrl.pathname)
  ) {
    response.headers.set("Cache-Control", "private, no-store");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
