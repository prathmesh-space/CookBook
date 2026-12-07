import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createRecipeCommentItemHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string; commentId: string }> },
  ) {
    const context = await resolveContext(request);
    const { id, commentId } = await routeContext.params;
    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError(
        { code: "validation_error", message: "Invalid comment payload." },
        context,
      );
    }

    const result = await context.app.updateRecipeComment(
      id,
      commentId,
      body.data,
    );
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ comment: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string; commentId: string }> },
  ) {
    const context = await resolveContext(request);
    const { id, commentId } = await routeContext.params;
    const result = await context.app.deleteRecipeComment(id, commentId);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ deleted: true }, { status: 200 }),
    );
  }

  return { PATCH, DELETE };
}

const handlers = createRecipeCommentItemHandlers();
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;
