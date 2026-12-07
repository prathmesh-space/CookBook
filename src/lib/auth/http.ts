import { NextResponse } from "next/server";
import type { z } from "zod";
import { parseWithValidation } from "@/lib/auth/validation";
import type { BackendError, BackendErrorCode } from "@/lib/domain/types";

export interface CookieApplyingContext {
  applyCookies(response: NextResponse): NextResponse;
}

const ERROR_STATUS_MAP: Record<BackendErrorCode, number> = {
  validation_error: 400,
  invalid_credentials: 401,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  email_taken: 409,
  username_taken: 409,
  oauth_unavailable: 503,
  oauth_failed: 400,
  backend_error: 500,
};

const VALID_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const SAFE_BACKEND_ERROR_MESSAGE =
  "Something went wrong. Please try again.";
const SAFE_OAUTH_ERROR_MESSAGE =
  "Unable to start Google sign-in right now.";

function parseConfiguredOrigin(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function getConfiguredOrigin(): URL | null {
  return parseConfiguredOrigin(
    process.env.APP_ORIGIN ?? process.env.NEXT_PUBLIC_SITE_URL,
  );
}

function getAllowedForwardedHosts(
  requestHost: string,
  configuredOrigin: URL | null,
): Set<string> {
  const allowed = new Set<string>([requestHost.toLowerCase()]);
  if (configuredOrigin) {
    allowed.add(configuredOrigin.host.toLowerCase());
  }

  for (const envHost of [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ]) {
    if (envHost && VALID_HOST_PATTERN.test(envHost.trim())) {
      allowed.add(envHost.trim().toLowerCase());
    }
  }

  const rawAllowed = process.env.ALLOWED_HOSTS;
  if (rawAllowed) {
    for (const host of rawAllowed.split(",")) {
      const trimmed = host.trim().toLowerCase();
      if (trimmed && VALID_HOST_PATTERN.test(trimmed)) {
        allowed.add(trimmed);
      }
    }
  }

  return allowed;
}

export function isTrustedHttpsRequest(
  request: Request,
  targetHost?: string,
): boolean {
  if (process.env.VERCEL === "1") {
    return true;
  }

  let fallbackProtocol = "";
  let fallbackHost = targetHost ?? "";
  try {
    const parsed = new URL(request.url);
    fallbackProtocol = parsed.protocol;
    if (!fallbackHost) {
      fallbackHost = parsed.host;
    }
  } catch {
    if (process.env.NODE_ENV === "production") {
      return true;
    }
  }

  const hostLower = fallbackHost.toLowerCase();
  const isLocalHost =
    hostLower === "localhost" ||
    hostLower.startsWith("localhost:") ||
    hostLower === "127.0.0.1" ||
    hostLower.startsWith("127.0.0.1:");

  if (process.env.NODE_ENV === "production" && !isLocalHost) {
    return true;
  }

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "http" || forwardedProto === "https") {
    return forwardedProto === "https";
  }

  return fallbackProtocol === "https:";
}

export function sanitizeBackendError(error: BackendError): BackendError {
  if (error.code === "oauth_failed") {
    if (error.message) {
      console.error("[oauth_failed]", error.message);
    }
    return {
      code: "oauth_failed",
      message: SAFE_OAUTH_ERROR_MESSAGE,
    };
  }
  if (error.code !== "backend_error") {
    return error;
  }
  if (error.message) {
    console.error("[backend_error]", error.message);
  }
  return {
    code: "backend_error",
    message: SAFE_BACKEND_ERROR_MESSAGE,
  };
}

export function statusForBackendError(code: BackendErrorCode): number {
  return ERROR_STATUS_MAP[code] ?? 500;
}

export function jsonBackendError(
  error: BackendError,
  context?: CookieApplyingContext,
): NextResponse {
  const safeError = sanitizeBackendError(error);
  const response = NextResponse.json(
    { error: safeError },
    { status: statusForBackendError(safeError.code) },
  );
  return context ? context.applyCookies(response) : response;
}

export function resolveRequestOrigin(request: Request): string {
  const fallbackUrl = new URL(request.url);
  const fallbackOrigin = fallbackUrl.origin;
  const configuredOrigin = getConfiguredOrigin();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();

  if (!forwardedHost || !VALID_HOST_PATTERN.test(forwardedHost)) {
    return configuredOrigin ? configuredOrigin.origin : fallbackOrigin;
  }

  const isVercelEdge = process.env.VERCEL === "1";
  const allowedHosts = getAllowedForwardedHosts(
    fallbackUrl.host,
    configuredOrigin,
  );
  if (!isVercelEdge && !allowedHosts.has(forwardedHost.toLowerCase())) {
    return configuredOrigin ? configuredOrigin.origin : fallbackOrigin;
  }

  const proto = isTrustedHttpsRequest(request, forwardedHost)
    ? "https"
    : "http";

  return `${proto}://${forwardedHost}`;
}

export function isSameOriginMutation(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const fetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (fetchSite === "cross-site") {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  const expectedOrigin = new URL(resolveRequestOrigin(request));
  if (parsedOrigin.origin === expectedOrigin.origin) {
    return true;
  }

  if (getConfiguredOrigin()) {
    return false;
  }

  const requestHost = request.headers.get("host")?.trim().toLowerCase();
  return (
    Boolean(requestHost) &&
    parsedOrigin.protocol === expectedOrigin.protocol &&
    parsedOrigin.host.toLowerCase() === requestHost
  );
}

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false }> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false };
  }
}

export async function readValidatedJsonBody<TOutput>(
  request: Request,
  schema: z.ZodType<TOutput>,
  invalidJsonMessage: string,
  validationMessage: string,
  context?: CookieApplyingContext,
): Promise<{ ok: true; data: TOutput } | { ok: false; response: NextResponse }> {
  const body = await readJsonBody(request);
  if (!body.ok) {
    return {
      ok: false,
      response: jsonBackendError(
        { code: "validation_error", message: invalidJsonMessage },
        context,
      ),
    };
  }

  const parsed = parseWithValidation(schema, body.data, validationMessage);
  if (!parsed.ok) {
    return {
      ok: false,
      response: jsonBackendError(parsed.error, context),
    };
  }

  return { ok: true, data: parsed.data };
}
