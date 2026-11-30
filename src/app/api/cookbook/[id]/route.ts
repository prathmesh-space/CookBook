import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import type { BackendResult, Recipe } from "@/lib/domain/types";
import { parseRecipeAuthorInput } from "@/lib/recipes/authoring";

const favoritePatchSchema = z.object({
  isFavorite: z.boolean(),
});

const publishPatchSchema = z.object({
  isPublic: z.boolean(),
});

async function handleSingleFlagPatch<T extends Record<string, boolean>>(
  context: RouteBackendContext,
  data: Record<string, unknown>,
  schema: z.ZodType<T>,
  validationMessage: string,
  applyUpdate: (parsed: T) => Promise<BackendResult<Recipe>>,
) {
  const parsed = parseWithValidation(schema, data, validationMessage);
  if (!parsed.ok) {
    return jsonBackendError(parsed.error, context);
  }

  const result = await applyUpdate(parsed.data);
  if (!result.ok) {
    return jsonBackendError(result.error, context);
  }

  return context.applyCookies(
    NextResponse.json({ recipe: result.data }, { status: 200 }),
  );
}

export function createCookbookItemHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.getCookbookRecipeById(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json(
      { recipe: result.data },
      { status: 200 },
    );
    return context.applyCookies(response);
  }

  async function PATCH(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: "Sign in to update Cookbook recipes.",
        },
        context,
      );
    }

    const { id } = await routeContext.params;

    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError(
        { code: "validation_error", message: "Invalid update payload." },
        context,
      );
    }

    const keys = Object.keys(body.data);
    if (keys.length === 1 && Object.hasOwn(body.data, "isFavorite")) {
      return handleSingleFlagPatch(
        context,
        body.data,
        favoritePatchSchema,
        "Please provide a valid favorite flag.",
        (parsed) => context.backend.setRecipeFavorite(id, parsed.isFavorite),
      );
    }

    if (keys.length === 1 && Object.hasOwn(body.data, "isPublic")) {
      return handleSingleFlagPatch(
        context,
        body.data,
        publishPatchSchema,
        "Please provide a valid publish flag.",
        (parsed) => context.backend.setRecipePublished(id, parsed.isPublic),
      );
    }

    const parsedRecipe = parseRecipeAuthorInput(body.data);
    if (!parsedRecipe.ok) {
      return jsonBackendError(parsedRecipe.error, context);
    }

    const result = await context.backend.updateCookbookRecipe(
      id,
      parsedRecipe.data,
    );
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ recipe: result.data }, { status: 200 }),
    );
  }

  async function DELETE(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.deleteCookbookRecipe(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    const response = NextResponse.json({ deletedId: id }, { status: 200 });
    return context.applyCookies(response);
  }

  return { GET, PATCH, DELETE };
}

const handlers = createCookbookItemHandlers();
export const GET = handlers.GET;
export const PATCH = handlers.PATCH;
export const DELETE = handlers.DELETE;
