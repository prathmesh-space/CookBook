import { NextResponse } from "next/server";
import { getInMemoryRecipeImage } from "@/lib/backend";
import type { StoredRecipeImage } from "@/lib/backend/in-memory-persistence";

function isSafeSegment(segment: string): boolean {
  return Boolean(
    segment &&
      !segment.includes("..") &&
      !segment.includes("/") &&
      !segment.includes("\\"),
  );
}

export function createRecipeImageGetHandler(
  resolveImage: (
    userId: string,
    filename: string,
  ) => StoredRecipeImage | null = getInMemoryRecipeImage,
) {
  return async function GET(
    _request: Request,
    routeContext: { params: Promise<{ userId: string; filename: string }> },
  ) {
    const { userId, filename } = await routeContext.params;
    if (!isSafeSegment(userId) || !isSafeSegment(filename)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const entry = resolveImage(userId, filename);
    if (!entry) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return new NextResponse(Buffer.from(entry.bytes), {
      status: 200,
      headers: {
        "Content-Type": entry.contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  };
}

export const GET = createRecipeImageGetHandler();
