import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

const topRecipeBodySchema = z.object({
  recipeId: z.string().trim().min(1, "Recipe ID is required."),
});

export function createProfileTopRecipesHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function POST(request: Request) {
    const context = await resolveContext(request);
    const body = await readValidatedJsonBody(
      request,
      topRecipeBodySchema,
      "Invalid Top 3 recipe payload.",
      "Please provide a valid recipe ID.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.pinTopRecipe(body.data.recipeId);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { profile: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  async function DELETE(request: Request) {
    const context = await resolveContext(request);
    const body = await readValidatedJsonBody(
      request,
      topRecipeBodySchema,
      "Invalid Top 3 recipe payload.",
      "Please provide a valid recipe ID.",
      context,
    );
    if (!body.ok) return body.response;

    const result = await context.backend.unpinTopRecipe(body.data.recipeId);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { profile: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  return { POST, DELETE };
}

const handlers = createProfileTopRecipesHandlers();
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
