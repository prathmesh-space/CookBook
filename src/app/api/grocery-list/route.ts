import { NextResponse } from "next/server";
import { jsonBackendError, readValidatedJsonBody } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { postGroceryListSchema } from "@/lib/grocery/aggregator";

export function createGroceryListHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(request: Request) {
    const context = await resolveContext(request);
    const result = await context.backend.listGroceryItems();
    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ items: result.data }, { status: 200 }),
    );
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: "Sign in to update your Grocery List.",
        },
        context,
      );
    }

    const body = await readValidatedJsonBody(
      request,
      postGroceryListSchema,
      "Invalid Grocery List payload.",
      "Please check your Grocery List input.",
      context,
    );
    if (!body.ok) return body.response;

    const payload = body.data;
    const result =
      payload.mode === "manual"
        ? await context.backend.addManualGroceryItem(payload)
        : payload.mode === "recipe"
          ? await context.backend.addRecipeToGroceryList(payload)
          : await context.backend.addMealPlanToGroceryList(payload);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json(result.data, { status: 201 }),
    );
  }

  async function DELETE(request: Request) {
    const context = await resolveContext(request);
    const result = await context.backend.clearCheckedGroceryItems();
    if (!result.ok) {
      return jsonBackendError(result.error, context);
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
