import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { parseRecipeAuthorInput } from "@/lib/recipes/authoring";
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
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: "Sign in to add recipes to your Cookbook.",
        },
        context,
      );
    }

    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError(
        { code: "validation_error", message: "Invalid recipe payload." },
        context,
      );
    }

    const isSaveCopyPayload =
      Object.hasOwn(body.data, "sourceRecipeId") &&
      !Object.hasOwn(body.data, "title") &&
      !Object.hasOwn(body.data, "ingredients") &&
      !Object.hasOwn(body.data, "instructions");

    if (isSaveCopyPayload) {
      const parsedSave = parseWithValidation(
        saveRecipeRequestSchema,
        body.data,
        "Please specify a valid Recipe to save.",
      );
      if (!parsedSave.ok) {
        return jsonBackendError(parsedSave.error, context);
      }

      const saved = await context.backend.saveRecipeToCookbook(
        parsedSave.data.sourceRecipeId,
      );
      if (!saved.ok) {
        return jsonBackendError(saved.error, context);
      }

      return context.applyCookies(
        NextResponse.json({ recipe: saved.data }, { status: 201 }),
      );
    }

    const parsedRecipe = parseRecipeAuthorInput(body.data);
    if (!parsedRecipe.ok) {
      return jsonBackendError(parsedRecipe.error, context);
    }

    const requestedSource =
      body.data.source === "ai"
        ? "ai"
        : body.data.source === "imported"
          ? "imported"
          : "custom";
    const created =
      requestedSource === "ai"
        ? await context.backend.createAiRecipe(parsedRecipe.data)
        : requestedSource === "imported"
          ? await context.backend.createImportedRecipe(parsedRecipe.data)
          : await context.backend.createCustomRecipe(parsedRecipe.data);
    if (!created.ok) {
      return jsonBackendError(created.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ recipe: created.data }, { status: 201 }),
    );
  }

  return { GET, POST };
}

const handlers = createCookbookHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
