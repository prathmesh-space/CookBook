import { NextResponse } from "next/server";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createSignupPostHandler(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  return async function POST(request: Request) {
    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError({
        code: "validation_error",
        message: "Invalid sign-up request payload.",
      });
    }

    const context = await resolveContext(request);
    const result = await context.backend.signUpWithEmail({
      displayName:
        typeof body.data.displayName === "string" ? body.data.displayName : "",
      username:
        typeof body.data.username === "string" ? body.data.username : "",
      email: typeof body.data.email === "string" ? body.data.email : "",
      password:
        typeof body.data.password === "string" ? body.data.password : "",
    });

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(result.data, { status: 201 });
    return context.applyCookies(response);
  };
}

export const POST = createSignupPostHandler();
