import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createProfileTopRecipesHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function POST(request: Request) {
    const context = await resolveContext(request);
    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError(
        { code: "validation_error", message: "Invalid Top 3 recipe payload." },
        context,
      );
    }

    const recipeId =
      typeof body.data.recipeId === "string" ? body.data.recipeId : "";
    const result = await context.app.setTopRecipePinned(recipeId, true);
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
    const body = await readJsonBody(request);
    if (!body.ok) {
      return jsonBackendError(
        { code: "validation_error", message: "Invalid Top 3 recipe payload." },
        context,
      );
    }

    const recipeId =
      typeof body.data.recipeId === "string" ? body.data.recipeId : "";
    const result = await context.app.setTopRecipePinned(recipeId, false);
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
