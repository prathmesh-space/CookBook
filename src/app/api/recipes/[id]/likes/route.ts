import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createRecipeLikesHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.getRecipeLikes(id);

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
    const result = await context.backend.likeRecipe(id);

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
    const result = await context.backend.unlikeRecipe(id);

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
