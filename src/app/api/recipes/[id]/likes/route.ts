import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";

export function createRecipeLikesHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.getRecipeLikes(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(NextResponse.json(result.data, { status: 200 }));
  }

  async function POST(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.setRecipeLiked(id, true);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(NextResponse.json(result.data, { status: 200 }));
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.setRecipeLiked(id, false);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(NextResponse.json(result.data, { status: 200 }));
  }

  return { GET, POST, DELETE };
}

const handlers = createRecipeLikesHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
