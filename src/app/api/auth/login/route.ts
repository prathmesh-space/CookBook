import { NextResponse } from "next/server";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createLoginPostHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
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
    const result = await context.backend.signInWithEmail({
      email: typeof body.data.email === "string" ? body.data.email : "",
      password:
        typeof body.data.password === "string" ? body.data.password : "",
    });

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
