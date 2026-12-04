import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { recipeCommentBodySchema } from "@/lib/recipes/social";

export function createRecipeCommentItemHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string; commentId: string }> },
  ) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        { code: "unauthorized", message: "Sign in to edit comments." },
        context,
      );
    }

    const { id, commentId } = await routeContext.params;
    const body = await readValidatedJsonBody(
      request,
      recipeCommentBodySchema,
      "Invalid comment payload.",
      "Please enter a comment between 1 and 500 characters.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.updateRecipeComment(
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
    const result = await context.backend.deleteRecipeComment(id, commentId);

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
