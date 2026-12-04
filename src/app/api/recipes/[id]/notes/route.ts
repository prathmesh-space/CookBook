import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { upsertRecipeNoteSchema } from "@/lib/recipes/kitchen-log";

export function createRecipeNotesHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.getRecipeNote(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ note: result.data }, { status: 200 }),
    );
  }

  async function PUT(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        { code: "unauthorized", message: "Sign in to save Private Notes." },
        context,
      );
    }

    const { id } = await routeContext.params;
    const body = await readValidatedJsonBody(
      request,
      upsertRecipeNoteSchema,
      "Invalid Private Note payload.",
      "Please provide a valid Private Note.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.upsertRecipeNote(id, body.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ note: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.deleteRecipeNote(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ deleted: true }, { status: 200 }),
    );
  }

  return { GET, PUT, DELETE };
}

const handlers = createRecipeNotesHandlers();
export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
