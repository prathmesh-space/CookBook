import { NextResponse } from "next/server";
import { getCookBookApp, type CookBookApp } from "@/lib/app";
import { getSupabaseConfigStatus } from "@/lib/env";

export function createHealthGetHandler(
  resolveApp: () => Promise<Pick<CookBookApp, "checkHealth">> = getCookBookApp,
) {
  return async function GET() {
    const supabase = getSupabaseConfigStatus();
    const timestamp = new Date().toISOString();

    try {
      const app = await resolveApp();
      const backend = await app.checkHealth();
      const isReady = backend.status === "ready";

      return NextResponse.json(
        {
          status: isReady ? "ok" : "degraded",
          app: "cookbook",
          timestamp,
          backend,
          supabase,
        },
        {
          status: isReady ? 200 : 503,
          headers: {
            "Cache-Control": "no-store",
          },
        },
      );
    } catch {
      return NextResponse.json(
        {
          status: "degraded",
          app: "cookbook",
          timestamp,
          backend: { status: "degraded" },
          supabase,
        },
        {
          status: 503,
          headers: {
            "Cache-Control": "no-store",
          },
        },
      );
    }
  };
}

export const GET = createHealthGetHandler();
