// @vitest-environment node
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCatalogGetHandler } from "@/app/api/catalog/route";
import { createCookbookHandlers } from "@/app/api/cookbook/route";
import { createFeedGetHandler } from "@/app/api/feed/route";
import { SESSION_COOKIE_NAME } from "@/lib/backend";
import { createSupabasePersistenceAdapter } from "@/lib/backend/supabase-persistence";
import { createCookBookRouteContext } from "@/lib/app";
import { proxy } from "@/proxy";

describe("Bearer token authentication on /api/* Route Handlers", () => {
  const prevSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    globalThis.__cookbookInMemoryStore = undefined;
  });

  afterEach(() => {
    if (prevSupabaseUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupabaseUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (prevSupabaseKey !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupabaseKey;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    }
  });

  it("authenticates a valid Bearer token across /api/* handlers without emitting Set-Cookie", async () => {
    // Sign up a user via the app seam to obtain a real session token in the shared store
    const signUpReq = new NextRequest("http://localhost:3000/api/auth/signup", {
      method: "POST",
    });
    const signUpCtx = await createCookBookRouteContext(signUpReq);
    const signUpResult = await signUpCtx.app.signUpWithEmail({
      displayName: "Mobile Cook",
      username: "mobilecook",
      email: "mobile@example.com",
      password: "Password123!",
    });
    expect(signUpResult.ok).toBe(true);

    // Extract the session token from the cookie mutation that signup produced
    const cookieRes = signUpCtx.applyCookies(NextResponse.json({ ok: true }));
    const sessionToken = cookieRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(sessionToken).toBeTruthy();

    const handlers = createCookbookHandlers();

    // Create a recipe using Bearer auth
    const postReq = new NextRequest("http://localhost:3000/api/cookbook", {
      method: "POST",
      headers: {
        authorization: `Bearer ${sessionToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        title: "Bearer Pasta",
        summary: "Quick pasta",
        servings: 2,
        prepMinutes: 10,
        cookMinutes: 15,
        cuisines: ["Italian"],
        mealSlots: ["dinner"],
        dietTags: [],
        intolerances: [],
        ingredients: [{ name: "Pasta", amount: 200, unit: "g" }],
        instructions: [{ stepNumber: 1, text: "Boil water and cook pasta." }],
      }),
    });
    const postRes = await handlers.POST(postReq);
    expect(postRes.status).toBe(201);
    expect(postRes.headers.get("set-cookie")).toBeNull();

    // Fetch cookbook using Bearer auth
    const getReq = new NextRequest("http://localhost:3000/api/cookbook", {
      method: "GET",
      headers: {
        authorization: `Bearer ${sessionToken}`,
      },
    });
    const getRes = await handlers.GET(getReq);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("set-cookie")).toBeNull();
    const body = (await getRes.json()) as { items: Array<{ title: string }> };
    expect(body.items.some((r) => r.title === "Bearer Pasta")).toBe(true);
  });

  it("rejects missing, malformed, and invalid Bearer tokens with 401 on protected routes while preserving public access on /api/catalog and /api/feed", async () => {
    // Sign up a user so a valid cookie exists
    const signUpCtx = await createCookBookRouteContext(
      new NextRequest("http://localhost:3000/api/auth/signup", { method: "POST" }),
    );
    const signUpResult = await signUpCtx.app.signUpWithEmail({
      displayName: "Cookie User",
      username: "cookieuser",
      email: "cookie@example.com",
      password: "Password123!",
    });
    expect(signUpResult.ok).toBe(true);
    const cookieRes = signUpCtx.applyCookies(NextResponse.json({ ok: true }));
    const validCookieToken = cookieRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(validCookieToken).toBeTruthy();

    const cookbookHandlers = createCookbookHandlers();
    const catalogGet = createCatalogGetHandler();
    const feedGet = createFeedGetHandler();

    for (const authHeader of [
      undefined,
      "",
      "Bearer",
      "Bearer   ",
      "Bearer invalid-token",
      "Bearer two tokens",
      "Basic dXNlcjpwYXNz",
    ]) {
      const headers = new Headers();
      if (authHeader !== undefined) {
        headers.set("authorization", authHeader);
        // Even if a valid session cookie is also present, an Authorization header must not fall back to cookies
        headers.set("cookie", `${SESSION_COOKIE_NAME}=${validCookieToken}`);
      }

      const protectedRes = await cookbookHandlers.GET(
        new NextRequest("http://localhost:3000/api/cookbook", { headers }),
      );
      expect(protectedRes.status).toBe(401);
      const errBody = (await protectedRes.json()) as { error: { code: string } };
      expect(errBody.error.code).toBe("unauthorized");
      expect(protectedRes.headers.get("set-cookie")).toBeNull();

      // Public endpoints remain accessible anonymously even with missing/invalid Bearer
      const catalogRes = await catalogGet(
        new NextRequest("http://localhost:3000/api/catalog", { headers }),
      );
      expect(catalogRes.status).toBe(200);
      expect(catalogRes.headers.get("set-cookie")).toBeNull();

      const feedRes = await feedGet(
        new NextRequest("http://localhost:3000/api/feed", { headers }),
      );
      expect(feedRes.status).toBe(200);
      expect(feedRes.headers.get("set-cookie")).toBeNull();
    }
  });

  it("validates Bearer JWT via supabase.auth.getUser(jwt) in SupabasePersistenceAdapter and returns null on expired/invalid JWT", async () => {
    const fakeUser = {
      id: "user-supabase-1",
      email: "supabase@example.com",
      user_metadata: { display_name: "Supabase Chef", username: "sbchef" },
    } as unknown as User;

    const getUser = vi.fn(async (jwt?: string) => {
      if (jwt === "valid-supabase-jwt") {
        return { data: { user: fakeUser }, error: null };
      }
      return {
        data: { user: null },
        error: { message: "JWT expired", status: 401 },
      };
    });

    const profileRow = {
      id: "user-supabase-1",
      display_name: "Supabase Chef",
      username: "sbchef",
      bio: "",
      social_links: {},
      avatar_url: null,
      dietary_preferences: [],
    };

    const single = vi.fn().mockResolvedValue({ data: profileRow, error: null });
    const maybeSingle = vi
      .fn()
      .mockResolvedValue({ data: profileRow, error: null });
    const eq = vi.fn().mockReturnValue({ single, maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });

    const fakeSupabase = {
      auth: { getUser },
      from,
    } as unknown as SupabaseClient;

    const validAdapter = createSupabasePersistenceAdapter(fakeSupabase, {
      accessToken: "valid-supabase-jwt",
    });
    const session = await validAdapter.getSession();
    expect(getUser).toHaveBeenCalledWith("valid-supabase-jwt");
    expect(session?.user.id).toBe("user-supabase-1");
    expect(session?.user.email).toBe("supabase@example.com");

    const expiredAdapter = createSupabasePersistenceAdapter(fakeSupabase, {
      accessToken: "expired-supabase-jwt",
    });
    const expiredSession = await expiredAdapter.getSession();
    expect(getUser).toHaveBeenCalledWith("expired-supabase-jwt");
    expect(expiredSession).toBeNull();
  });

  it("preserves browser cookie authentication and same-origin CSRF checks while keeping Bearer requests cookie-free in proxy", async () => {
    const signUpCtx = await createCookBookRouteContext(
      new NextRequest("http://localhost:3000/api/auth/signup", { method: "POST" }),
    );
    await signUpCtx.app.signUpWithEmail({
      displayName: "Web Cook",
      username: "webcook",
      email: "web@example.com",
      password: "Password123!",
    });
    const cookieRes = signUpCtx.applyCookies(NextResponse.json({ ok: true }));
    const sessionToken = cookieRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(sessionToken).toBeTruthy();

    // Browser cookie request authenticates normally
    const handlers = createCookbookHandlers();
    const cookieGetRes = await handlers.GET(
      new NextRequest("http://localhost:3000/api/cookbook", {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
        },
      }),
    );
    expect(cookieGetRes.status).toBe(200);

    // Cross-origin browser mutation is still blocked with 403 by proxy
    const crossOriginPost = new NextRequest("http://localhost:3000/api/cookbook", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
        cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
      },
    });
    const blockedRes = await proxy(crossOriginPost);
    expect(blockedRes.status).toBe(403);

    // Native mobile Bearer POST (no Origin) passes proxy without Set-Cookie
    const mobilePost = new NextRequest("http://localhost:3000/api/cookbook", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        authorization: `Bearer ${sessionToken}`,
      },
    });
    const allowedRes = await proxy(mobilePost);
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get("set-cookie")).toBeNull();
  });
});
