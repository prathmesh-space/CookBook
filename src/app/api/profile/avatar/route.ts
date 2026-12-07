import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { createImageUploadPostHandler } from "@/lib/recipes/image-upload-route";

export function createProfileAvatarHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  return {
    POST: createImageUploadPostHandler({
      resolveContext,
      unauthorizedMessage: "Sign in to upload a profile picture.",
      oversizedMessage: "Profile picture must be 5 MB or smaller.",
      missingFileMessage:
        "Please select a JPEG, PNG, or WebP profile picture to upload.",
      defaultFileName: "avatar",
      formatResponse: (imageUrl) => ({ avatarUrl: imageUrl }),
    }),
  };
}

const handlers = createProfileAvatarHandlers();
export const POST = handlers.POST;
