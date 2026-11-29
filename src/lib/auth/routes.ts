import { WORKSPACE_SECTIONS } from "@/lib/navigation";

export const PERSONAL_WORKSPACE_PATHS: readonly string[] = [
  ...WORKSPACE_SECTIONS.filter((section) => section.requiresAuth).map(
    (section) => section.href,
  ),
  "/profile",
];

export const AUTH_PAGE_PATHS = ["/login", "/signup"] as const;

export type AuthCallbackErrorCode =
  | "oauth_cancelled"
  | "oauth_missing_code"
  | "oauth_failed";

const AUTH_ERROR_MESSAGES: Record<AuthCallbackErrorCode, string> = {
  oauth_cancelled: "Google sign-in was cancelled or denied.",
  oauth_missing_code: "Missing authorization code from Google sign-in.",
  oauth_failed: "Unable to verify Google sign-in. Please try again.",
};

export function getAuthErrorMessage(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  if (Object.hasOwn(AUTH_ERROR_MESSAGES, code)) {
    return AUTH_ERROR_MESSAGES[code as AuthCallbackErrorCode];
  }
  return null;
}

function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPersonalWorkspacePath(pathname: string): boolean {
  return PERSONAL_WORKSPACE_PATHS.some((prefix) =>
    matchesRoutePrefix(pathname, prefix),
  );
}

export function isAuthPagePath(pathname: string): boolean {
  return AUTH_PAGE_PATHS.some((prefix) => matchesRoutePrefix(pathname, prefix));
}

/**
 * Ensures post-auth redirect targets stay inside this app and do not loop back into auth routes.
 */
export function sanitizeNextPath(
  next: string | null | undefined,
  fallback = "/",
): string {
  const safeFallback =
    fallback.startsWith("/") && !fallback.startsWith("//") ? fallback : "/";

  if (!next) return safeFallback;
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f]/.test(trimmed)
  ) {
    return safeFallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return safeFallback;
    }
    if (isAuthPagePath(parsed.pathname)) {
      return safeFallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return safeFallback;
  }
}

export function buildLoginRedirectUrl(nextPath: string): string {
  const safeNext = sanitizeNextPath(nextPath, "/");
  if (safeNext === "/") {
    return "/login";
  }
  return `/login?next=${encodeURIComponent(safeNext)}`;
}

export function getAuthPromptForPath(
  nextPath: string | null | undefined,
): string | null {
  if (!nextPath) return null;
  const pathname = nextPath.split(/[?#]/)[0] ?? "";
  if (!isPersonalWorkspacePath(pathname)) return null;

  if (matchesRoutePrefix(pathname, "/profile")) {
    return "Sign in to view and manage your CookBook profile.";
  }

  const matchedSection = WORKSPACE_SECTIONS.find((section) =>
    matchesRoutePrefix(pathname, section.href),
  );

  if (matchedSection) {
    return `Sign in to access ${matchedSection.label}.`;
  }

  return "Sign in to access your personal CookBook workspace.";
}
