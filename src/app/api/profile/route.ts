import { NextResponse } from "next/server";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import {
  parseWithValidation,
  profilePatchRequestSchema,
} from "@/lib/auth/validation";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createProfileHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const requestedId =
      new URL(request.url).searchParams.get("profileId") ?? undefined;
    const result = await context.backend.getProfile(requestedId);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { profile: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  async function PATCH(request: Request) {
    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError({
        code: "validation_error",
        message: "Invalid profile update payload.",
      });
    }

    const parsed = parseWithValidation(
      profilePatchRequestSchema,
      body.data,
      "Please check your profile details.",
    );
    if (!parsed.ok) {
      return jsonBackendError(parsed.error);
    }

    const context = await resolveContext(request);
    const result = await context.backend.updateProfile(parsed.data);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { profile: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  return { GET, PATCH };
}

const handlers = createProfileHandlers();
export const GET = handlers.GET;
export const PATCH = handlers.PATCH;
