import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { parseCookbookSearchParams } from "@/lib/recipes/cookbook";

const saveRecipeRequestSchema = z.object({
  sourceRecipeId: z.string().trim().min(1, "Source recipe ID is required."),
});

export function createCookbookHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const query = parseCookbookSearchParams(new URL(request.url).searchParams);
    const result = await context.backend.queryCookbookRecipes(query);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(result.data, { status: 200 });
    return context.applyCookies(response);
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const parsed = await readValidatedJsonBody(
      request,
      saveRecipeRequestSchema,
      "Invalid save recipe payload.",
      "Please specify a valid Recipe to save.",
      context,
    );
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = await context.backend.saveRecipeToCookbook(
      parsed.data.sourceRecipeId,
    );
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { recipe: result.data },
      { status: 201 },
    );
    return context.applyCookies(response);
  }

  return { GET, POST };
}

const handlers = createCookbookHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
