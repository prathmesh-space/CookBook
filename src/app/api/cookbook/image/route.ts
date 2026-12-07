import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { createImageUploadPostHandler } from "@/lib/recipes/image-upload-route";

export function createCookbookImageHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  const POST = createImageUploadPostHandler({
    resolveContext,
    unauthorizedMessage: "Sign in to upload recipe cover images.",
    oversizedMessage: "Cover image must be 5 MB or smaller.",
    missingFileMessage:
      "Please select a JPEG, PNG, or WebP cover image to upload.",
    defaultFileName: "cover",
    formatResponse: (imageUrl) => ({ imageUrl }),
  });

  return { POST };
}

const handlers = createCookbookImageHandlers();
export const POST = handlers.POST;
