import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";

export function createCookbookImageHandlers(
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function POST(request: Request) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: "Sign in to upload recipe cover images.",
        },
        context,
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return jsonBackendError(
        {
          code: "validation_error",
          message: "Invalid image upload payload.",
        },
        context,
      );
    }

    const entry = formData.get("file");
    if (
      !entry ||
      typeof entry === "string" ||
      typeof entry.arrayBuffer !== "function"
    ) {
      return jsonBackendError(
        {
          code: "validation_error",
          message: "Please select a JPEG, PNG, or WebP cover image to upload.",
        },
        context,
      );
    }

    const bytes = new Uint8Array(await entry.arrayBuffer());
    const fileName =
      "name" in entry && typeof entry.name === "string" ? entry.name : "cover";
    const result = await context.backend.uploadRecipeImage({
      fileName,
      contentType: entry.type || "",
      bytes,
    });

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json(result.data, { status: 201 }),
    );
  }

  return { POST };
}

const handlers = createCookbookImageHandlers();
export const POST = handlers.POST;
