import { NextResponse } from "next/server";
import { jsonBackendError } from "@/lib/auth/http";
import { parseWithValidation } from "@/lib/auth/validation";
import { createRouteAppBackend, type RouteBackendContext } from "@/lib/backend";
import { createCookLogSchema } from "@/lib/recipes/kitchen-log";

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
  resolveContext: (request: Request) => Promise<RouteBackendContext> =
    createRouteAppBackend,
) {
  async function GET(
    request: Request,
    routeContext: { params: Promise<{ id: string }> },
  ) {
    const context = await resolveContext(request);
    const { id } = await routeContext.params;
    const result = await context.backend.listCookLogs(id);

    if (!result.ok) {
      return jsonBackendError(result.error, context);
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
    const session = await context.backend.getSession();
    if (!session) {
      return jsonBackendError(
        { code: "unauthorized", message: "Sign in to log cooking." },
        context,
      );
    }

    const { id } = await routeContext.params;
    const raw = await readOptionalCookLogBody(request);
    if (!raw.ok) {
      return jsonBackendError(
        { code: "validation_error", message: "Invalid Cook Log payload." },
        context,
      );
    }

    const parsed = parseWithValidation(
      createCookLogSchema,
      raw.data,
      "Please provide valid Cook Log details.",
    );
    if (!parsed.ok) {
      return jsonBackendError(parsed.error, context);
    }

    const result = await context.backend.createCookLog(id, parsed.data);
    if (!result.ok) {
      return jsonBackendError(result.error, context);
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
