import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { MAX_RECIPE_IMAGE_BYTES } from "@/lib/recipes/authoring";

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export interface ImageUploadRouteOptions {
  resolveContext?: (request: Request) => Promise<RouteBackendContext>;
  unauthorizedMessage: string;
  oversizedMessage: string;
  missingFileMessage: string;
  defaultFileName: string;
  formatResponse: (imageUrl: string) => Record<string, unknown>;
}

/**
 * Shared multipart image upload handler factory for recipe cover photos and profile avatars.
 */
export function createImageUploadPostHandler({
  resolveContext = createRouteAppBackend,
  unauthorizedMessage,
  oversizedMessage,
  missingFileMessage,
  defaultFileName,
  formatResponse,
}: ImageUploadRouteOptions) {
  function oversizedError(context: RouteBackendContext) {
    return jsonBackendError(
      {
        code: "validation_error",
        message: oversizedMessage,
      },
      context,
    );
  }

  return async function POST(request: Request) {
    const context = await resolveContext(request);
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: unauthorizedMessage,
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
        return oversizedError(context);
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
          message: missingFileMessage,
        },
        context,
      );
    }

    if (
      "size" in entry &&
      typeof entry.size === "number" &&
      entry.size > MAX_RECIPE_IMAGE_BYTES
    ) {
      return oversizedError(context);
    }

    const bytes = new Uint8Array(await entry.arrayBuffer());
    const fileName =
      "name" in entry && typeof entry.name === "string"
        ? entry.name
        : defaultFileName;
    const result = await context.backend.uploadRecipeImage({
      fileName,
      contentType: entry.type || "",
      bytes,
    });

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json(formatResponse(result.data.imageUrl), { status: 201 }),
    );
  };
}
