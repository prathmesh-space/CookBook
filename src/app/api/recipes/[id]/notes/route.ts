import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createRecipeNotesHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.getRecipeNote(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
    const { id } = await routeContext.params;
    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid Private Note payload.",
        }),
      );
    }

    const result = await context.app.upsertRecipeNote(id, body.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
    const result = await context.app.deleteRecipeNote(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
