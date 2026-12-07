import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";

export function createLogoutPostHandler(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return async function POST(request: Request) {
    const context = await resolveContext(request);
    const result = await context.app.signOut();

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    return context.applyCookies(response);
  };
}

export const POST = createLogoutPostHandler();
