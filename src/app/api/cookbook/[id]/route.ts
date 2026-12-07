import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import type { BackendResult, Recipe } from "@/lib/domain/types";

const favoritePatchSchema = z.object({
  isFavorite: z.boolean(),
});

const publishPatchSchema = z.object({
  isPublic: z.boolean(),
});

async function handleSingleFlagPatch<T extends Record<string, boolean>>(
  context: CookBookRouteContext,
  data: Record<string, unknown>,
  schema: z.ZodType<T>,
  validationMessage: string,
  applyUpdate: (parsed: T) => Promise<BackendResult<Recipe>>,
) {
  const parsed = parseWithValidation(schema, data, validationMessage);
  if (!parsed.ok) {
    return context.applyCookies(jsonBackendError(parsed.error));
  }

  const result = await applyUpdate(parsed.data);
  if (!result.ok) {
    return context.applyCookies(jsonBackendError(result.error));
  }

  return context.applyCookies(
    NextResponse.json({ recipe: result.data }, { status: 200 }),
  );
}

export function createCookbookItemHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.getCookbookRecipeById(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
    const { id } = await routeContext.params;

    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid update payload.",
        }),
      );
    }

    const keys = Object.keys(body.data);
    if (keys.length === 1 && Object.hasOwn(body.data, "isFavorite")) {
      return handleSingleFlagPatch(
        context,
        body.data,
        favoritePatchSchema,
        "Please provide a valid favorite flag.",
        (parsed) => context.app.setRecipeFavorite(id, parsed.isFavorite),
      );
    }

    if (keys.length === 1 && Object.hasOwn(body.data, "isPublic")) {
      return handleSingleFlagPatch(
        context,
        body.data,
        publishPatchSchema,
        "Please provide a valid publish flag.",
        (parsed) => context.app.setRecipePublished(id, parsed.isPublic),
      );
    }

    const result = await context.app.updateCookbookRecipe(id, body.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
    const result = await context.app.deleteCookbookRecipe(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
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
