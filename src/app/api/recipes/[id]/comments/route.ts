import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { recipeCommentBodySchema } from "@/lib/recipes/social";

export function createRecipeCommentsHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.listRecipeComments(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ comments: result.data }, { status: 200 }),
    );
  }

  async function POST(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        { code: "unauthorized", message: "Sign in to post comments." },
        context,
      );
    }

    const { id } = await routeContext.params;
    const body = await readValidatedJsonBody(
      request,
      recipeCommentBodySchema,
      "Invalid comment payload.",
      "Please enter a comment between 1 and 500 characters.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.createRecipeComment(id, body.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ comment: result.data }, { status: 201 }),
    );
  }

  return { GET, POST };
}

const handlers = createRecipeCommentsHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
