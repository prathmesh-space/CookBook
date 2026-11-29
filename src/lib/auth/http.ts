import { NextResponse } from "next/server";
import type { RouteBackendContext } from "@/lib/backend";
import type { BackendError, BackendErrorCode } from "@/lib/domain/types";

const ERROR_STATUS_MAP: Record<BackendErrorCode, number> = {
  validation_error: 400,
  invalid_credentials: 401,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  email_taken: 409,
  oauth_unavailable: 503,
  oauth_failed: 400,
  backend_error: 500,
};

const VALID_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

export function statusForBackendError(code: BackendErrorCode): number {
  return ERROR_STATUS_MAP[code] ?? 500;
}

export function jsonBackendError(
  error: BackendError,
  context?: RouteBackendContext,
): NextResponse {
  const response = NextResponse.json(
    { error },
    { status: statusForBackendError(error.code) },
  );
  return context ? context.applyCookies(response) : response;
}

export function resolveRequestOrigin(request: Request): string {
  const fallbackOrigin = new URL(request.url).origin;
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();

  if (!forwardedHost || !VALID_HOST_PATTERN.test(forwardedHost)) {
    return fallbackOrigin;
  }

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const proto =
    forwardedProto === "http" || forwardedProto === "https"
      ? forwardedProto
      : new URL(fallbackOrigin).protocol.replace(":", "");

  return `${proto}://${forwardedHost}`;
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
