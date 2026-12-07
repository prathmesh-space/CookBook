import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createProfileHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const requestedId =
      new URL(request.url).searchParams.get("profileId") ?? undefined;
    const result = await context.app.getProfile(requestedId);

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

    const context = await resolveContext(request);
    const result = await context.app.updateProfile(body.data);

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
