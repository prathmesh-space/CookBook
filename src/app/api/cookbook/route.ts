import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
  type CreateRecipeSource,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import { parseCookbookSearchParams } from "@/lib/recipes/cookbook";

const saveRecipeRequestSchema = z.object({
  sourceRecipeId: z.string().trim().min(1, "Source recipe ID is required."),
});

export function createCookbookHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const query = parseCookbookSearchParams(new URL(request.url).searchParams);
    const result = await context.app.queryCookbookRecipes(query);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    const response = NextResponse.json(result.data, { status: 200 });
    return context.applyCookies(response);
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid recipe payload.",
        }),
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
        return context.applyCookies(jsonBackendError(parsedSave.error));
      }

      const saved = await context.app.saveRecipeToCookbook(
        parsedSave.data.sourceRecipeId,
      );
      if (!saved.ok) {
        return context.applyCookies(jsonBackendError(saved.error));
      }

      return context.applyCookies(
        NextResponse.json({ recipe: saved.data }, { status: 201 }),
      );
    }

    const requestedSource: CreateRecipeSource =
      body.data.source === "ai"
        ? "ai"
        : body.data.source === "imported"
          ? "imported"
          : "custom";
    const created = await context.app.createRecipe(requestedSource, body.data);
    if (!created.ok) {
      return context.applyCookies(jsonBackendError(created.error));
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
