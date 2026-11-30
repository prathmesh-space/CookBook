import { NextResponse } from "next/server";
import type { z } from "zod";
import { parseWithValidation } from "@/lib/auth/validation";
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

export async function readValidatedJsonBody<TOutput>(
  request: Request,
  schema: z.ZodType<TOutput>,
  invalidJsonMessage: string,
  validationMessage: string,
  context?: RouteBackendContext,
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
