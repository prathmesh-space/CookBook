import { NextResponse } from "next/server";
import { getAppBackend } from "@/lib/backend";
import { getSupabaseConfigStatus } from "@/lib/env";

export async function GET() {
  const backend = await getAppBackend().checkHealth();
  const supabase = getSupabaseConfigStatus();

  return NextResponse.json(
    {
      status: "ok",
      app: "cookbook",
      timestamp: new Date().toISOString(),
      backend,
      supabase,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
