import { afterEach, describe, expect, it, vi } from "vitest";
import { createHealthGetHandler, GET } from "@/app/api/health/route";
import type { AppBackend } from "@/lib/backend/port";

describe("GET /api/health", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("responds with service readiness status when Supabase env vars are unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.app).toBe("cookbook");
    expect(body.backend).toEqual({
      status: "ready",
      adapter: "in-memory",
      catalogCount: expect.any(Number),
    });
    expect(body.supabase).toEqual({ configured: false });
    expect(typeof body.timestamp).toBe("string");
  });

  it("reports Supabase configured status without leaking raw credentials", async () => {
    const fakeUrl = "https://demo-project.supabase.co";
    const fakeKey = "anon-public-key-value";
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", fakeUrl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", fakeKey);

    const response = await GET();
    const raw = await response.text();
    const body = JSON.parse(raw);

    expect(response.status).toBe(200);
    expect(body.supabase).toEqual({ configured: true });
    expect(raw).not.toContain(fakeUrl);
    expect(raw).not.toContain(fakeKey);
  });

  it("treats malformed Supabase URLs as unconfigured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-valid-url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.supabase).toEqual({ configured: false });
  });

  it("returns 503 degraded status when the AppBackend health check fails", async () => {
    const failingBackend: AppBackend = {
      async checkHealth() {
        throw new Error("Database unreachable");
      },
      async getSession() {
        return null;
      },
      async listCatalogRecipes() {
        return [];
      },
    };

    const handler = createHealthGetHandler(() => failingBackend);
    const response = await handler();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.backend).toEqual({ status: "degraded" });
  });
});
