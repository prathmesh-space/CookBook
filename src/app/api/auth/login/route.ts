import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createLoginPostHandler(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return async function POST(request: Request) {
    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError({
        code: "validation_error",
        message: "Invalid sign-in request payload.",
      });
    }

    const context = await resolveContext(request);
    const result = await context.app.signInWithEmail(body.data);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { session: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  };
}

export const POST = createLoginPostHandler();
