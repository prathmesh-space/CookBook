import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";
import { MAX_RECIPE_IMAGE_BYTES } from "@/lib/recipes/authoring";

const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export function createProfileAvatarHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  function oversizedError(context: CookBookRouteContext) {
    return jsonBackendError(
      {
        code: "validation_error",
        message: "Profile picture must be 5 MB or smaller.",
      },
      context,
    );
  }

  async function POST(request: Request) {
    const context = await resolveContext(request);
    const session = await context.app.getSession();
    if (!session) {
      return jsonBackendError(
        {
          code: "unauthorized",
          message: "Sign in to upload a profile picture.",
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
          message:
            "Please select a JPEG, PNG, or WebP profile picture to upload.",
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
        : "avatar";
    const result = await context.app.uploadRecipeImage({
      fileName,
      contentType: entry.type || "",
      bytes,
    });

    if (!result.ok) {
      return jsonBackendError(result.error, context);
    }

    return context.applyCookies(
      NextResponse.json({ avatarUrl: result.data.imageUrl }, { status: 201 }),
    );
  }

  return { POST };
}

const handlers = createProfileAvatarHandlers();
export const POST = handlers.POST;
