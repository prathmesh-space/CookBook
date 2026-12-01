import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { MAX_RECIPE_IMAGE_BYTES } from "@/lib/recipes/authoring";

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

function oversizedImageError(context: RouteBackendContext) {
  return jsonBackendError(
    {
      code: "validation_error",
      message: "Cover image must be 5 MB or smaller.",
    },
    context,
  );
}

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

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_RECIPE_IMAGE_BYTES + MULTIPART_OVERHEAD_BYTES
      ) {
        return oversizedImageError(context);
      }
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

    if (
      "size" in entry &&
      typeof entry.size === "number" &&
      entry.size > MAX_RECIPE_IMAGE_BYTES
    ) {
      return oversizedImageError(context);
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
