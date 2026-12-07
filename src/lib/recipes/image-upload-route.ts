import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";
import type { RouteBackendContext } from "@/lib/backend";
import { MAX_RECIPE_IMAGE_BYTES } from "@/lib/recipes/authoring";

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export type ImageUploadContext = CookBookRouteContext | RouteBackendContext;

export interface ImageUploadRouteOptions {
  resolveContext?: (request: Request) => Promise<ImageUploadContext>;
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
  resolveContext = createCookBookRouteContext,
  unauthorizedMessage,
  oversizedMessage,
  missingFileMessage,
  defaultFileName,
  formatResponse,
}: ImageUploadRouteOptions) {
  function oversizedError(context: ImageUploadContext) {
    return context.applyCookies(
      jsonBackendError({
        code: "validation_error",
        message: oversizedMessage,
      }),
    );
  }

  return async function POST(request: Request) {
    const context = await resolveContext(request);
    const session =
      "app" in context
        ? await context.app.getSession()
        : await context.backend.getSession();
    if (!session) {
      return context.applyCookies(
        jsonBackendError({
          code: "unauthorized",
          message: unauthorizedMessage,
        }),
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
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid image upload payload.",
        }),
      );
    }

    const entry = formData.get("file");
    if (
      !entry ||
      typeof entry === "string" ||
      typeof entry.arrayBuffer !== "function"
    ) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: missingFileMessage,
        }),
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
    const uploadInput = {
      fileName,
      contentType: entry.type || "",
      bytes,
    };
    const result =
      "app" in context
        ? await context.app.uploadRecipeImage(uploadInput)
        : await context.backend.uploadRecipeImage(uploadInput);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json(formatResponse(result.data.imageUrl), { status: 201 }),
    );
  };
}
