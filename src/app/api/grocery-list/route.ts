import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError, readJsonBody } from "@/lib/auth/http";

export function createGroceryListHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const result = await context.app.listGroceryItems();
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json({ items: result.data }, { status: 200 }),
    );
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const body = await readJsonBody(request);
    if (!body.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid Grocery List payload.",
        }),
      );
    }

    const result = await context.app.addToGroceryList(body.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json(result.data, { status: 201 }),
    );
  }

  async function DELETE(request: Request) {
    const context = await resolveContext(request);
    const result = await context.app.clearCheckedGroceryItems();
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json(result.data, { status: 200 }),
    );
  }

  return { GET, POST, DELETE };
}

const handlers = createGroceryListHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
