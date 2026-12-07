import { NextResponse } from "next/server";
import {
  createCookBookRouteContext,
  type CookBookRouteContext,
} from "@/lib/app";
import { jsonBackendError } from "@/lib/auth/http";

async function readOptionalCookLogBody(
  request: Request,
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  const text = await request.text();
  if (text.trim() === "") {
    return { ok: true, data: {} };
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false };
  }
}

export function createRecipeCookLogsHandlers(
  resolveContext: (request: Request) => Promise<CookBookRouteContext> =
    createCookBookRouteContext,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.app.listCookLogs(id);

    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json(
        { logs: result.data, totalCount: result.data.length },
        { status: 200 },
      ),
    );
  }

  async function POST(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const raw = await readOptionalCookLogBody(request);
    if (!raw.ok) {
      return context.applyCookies(
        jsonBackendError({
          code: "validation_error",
          message: "Invalid Cook Log payload.",
        }),
      );
    }

    const result = await context.app.createCookLog(id, raw.data);
    if (!result.ok) {
      return context.applyCookies(jsonBackendError(result.error));
    }

    return context.applyCookies(
      NextResponse.json({ log: result.data }, { status: 201 }),
    );
  }

  return { GET, POST };
}

const handlers = createRecipeCookLogsHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
