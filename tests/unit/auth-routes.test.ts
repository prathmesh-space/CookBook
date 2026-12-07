import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { createLoginPostHandler } from "@/app/api/auth/login/route";
import { createLogoutPostHandler } from "@/app/api/auth/logout/route";
import { createOAuthPostHandler } from "@/app/api/auth/oauth/route";
import { createSignupPostHandler } from "@/app/api/auth/signup/route";
import { createProfileHandlers } from "@/app/api/profile/route";
import { createAuthCallbackGetHandler } from "@/app/auth/callback/route";
import { createCookBookApp, type CookBookRouteContext } from "@/lib/app";
import { createInMemoryStore } from "@/lib/backend/in-memory-persistence";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import { evaluateProxyRequest } from "@/lib/auth/proxy";

function createTestRouteContext(
  app = createCookBookApp(createInMemoryPersistenceAdapter()),
  cookieTracker?: { setCount: number; cleared: boolean },
): CookBookRouteContext {
  return {
    app,
    applyCookies(response: NextResponse) {
      if (cookieTracker) {
        response.headers.set("x-test-cookies-applied", "1");
      }
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    },
  };
}

describe("Auth and Profile Route Handlers", () => {
  it("signs up, creates session, rejects duplicate email, and logs in/out", async () => {
    const store = createInMemoryStore();
    let token: string | null = null;
    const resolveContext = async (): Promise<CookBookRouteContext> =>
      createTestRouteContext(
        createCookBookApp(
          createInMemoryPersistenceAdapter({
            store,
            getSessionToken: () => token,
            setSessionToken: (next) => {
              token = next;
            },
          }),
        ),
      );

    const signup = createSignupPostHandler(resolveContext);
    const login = createLoginPostHandler(resolveContext);
    const logout = createLogoutPostHandler(resolveContext);

    const badSignup = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName: "A", email: "bad", password: "123" }),
      }),
    );
    expect(badSignup.status).toBe(400);

    const created = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Ada",
          username: "chef_ada",
          email: "ada@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.session.user.displayName).toBe("Chef Ada");
    expect(token).toBeTruthy();

    const duplicate = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Ada",
          username: "chef_ada_2",
          email: "ada@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(duplicate.status).toBe(409);

    const signedOut = await logout(
      new Request("http://localhost/api/auth/logout", { method: "POST" }),
    );
    expect(signedOut.status).toBe(200);
    expect(token).toBeNull();

    const failedLogin = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "ada@example.com",
          password: "wrong-password",
        }),
      }),
    );
    expect(failedLogin.status).toBe(401);
    const failedBody = await failedLogin.json();
    expect(failedBody.error.message).toMatch(/invalid email or password/i);

    const okLogin = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "ada@example.com",
          password: "password-123",
        }),
      }),
    );
    expect(okLogin.status).toBe(200);
    expect(token).toBeTruthy();
  });

  it("handles Google OAuth start and callback code exchange with safe redirects", async () => {
    const store = createInMemoryStore({
      oauthConfig: {
        googleAuthUrl: "https://accounts.google.example/auth",
        codes: {
          "valid-code": {
            id: "oauth-1",
            email: "grace@example.com",
            displayName: "Grace Hopper",
          },
        },
      },
    });
    let token: string | null = null;
    const resolveContext = async (): Promise<CookBookRouteContext> =>
      createTestRouteContext(
        createCookBookApp(
          createInMemoryPersistenceAdapter({
            store,
            getSessionToken: () => token,
            setSessionToken: (next) => {
              token = next;
            },
          }),
        ),
      );

    const oauthStart = createOAuthPostHandler(resolveContext);
    const callback = createAuthCallbackGetHandler(resolveContext);

    const prevAllowedHosts = process.env.ALLOWED_HOSTS;
    process.env.ALLOWED_HOSTS = "cookbook.example.com";
    let startRes: Response;
    try {
      startRes = await oauthStart(
        new NextRequest("http://localhost:3000/api/auth/oauth", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-host": "cookbook.example.com",
            "x-forwarded-proto": "https",
          },
          body: JSON.stringify({
            provider: "google",
            next: "https://evil.example/steal",
          }),
        }),
      );
    } finally {
      if (prevAllowedHosts === undefined) {
        delete process.env.ALLOWED_HOSTS;
      } else {
        process.env.ALLOWED_HOSTS = prevAllowedHosts;
      }
    }
    expect(startRes.status).toBe(200);
    const startJson = await startRes.json();
    expect(startJson.url).toContain(
      encodeURIComponent("https://cookbook.example.com/auth/callback"),
    );
    expect(startJson.url).not.toContain("evil.example");

    const callbackSuccess = await callback(
      new NextRequest(
        "http://localhost:3000/auth/callback?code=valid-code&next=%2Fcookbook",
      ),
    );
    expect(callbackSuccess.status).toBe(307);
    expect(callbackSuccess.headers.get("location")).toBe(
      "http://localhost:3000/cookbook",
    );
    expect(token).toBeTruthy();

    const callbackInvalid = await callback(
      new NextRequest("http://localhost:3000/auth/callback?code=bad-code"),
    );
    expect(callbackInvalid.status).toBe(307);
    expect(callbackInvalid.headers.get("location")).toBe(
      "http://localhost:3000/login?errorCode=oauth_failed",
    );
  });

  it("enforces auth and owner isolation on /api/profile", async () => {
    const store = createInMemoryStore();
    let activeToken: string | null = null;
    const resolveContext = async (): Promise<CookBookRouteContext> =>
      createTestRouteContext(
        createCookBookApp(
          createInMemoryPersistenceAdapter({
            store,
            getSessionToken: () => activeToken,
            setSessionToken: (next) => {
              activeToken = next;
            },
          }),
        ),
      );

    const { GET, PATCH } = createProfileHandlers(resolveContext);

    const unauthGet = await GET(new Request("http://localhost/api/profile"));
    expect(unauthGet.status).toBe(401);

    const signup = createSignupPostHandler(resolveContext);
    await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Chef Ada",
          username: "chef_ada_profile",
          email: "ada@example.com",
          password: "password-123",
        }),
      }),
    );

    const ownGet = await GET(new Request("http://localhost/api/profile"));
    expect(ownGet.status).toBe(200);
    expect((await ownGet.json()).profile.displayName).toBe("Chef Ada");

    const crossPatch = await PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          profileId: "someone-elses-id",
          displayName: "Hijacked",
        }),
      }),
    );
    expect(crossPatch.status).toBe(403);

    const invalidTypePatch = await PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: 12345,
        }),
      }),
    );
    expect(invalidTypePatch.status).toBe(400);

    const ownPatch = await PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Ada L.",
          dietaryPreferences: ["vegan"],
        }),
      }),
    );
    expect(ownPatch.status).toBe(200);
    expect((await ownPatch.json()).profile).toMatchObject({
      displayName: "Ada L.",
      dietaryPreferences: ["vegan"],
    });
  });

  it("redirects unauthenticated personal route requests in proxy while keeping public routes open", () => {
    const unauthCookbook = evaluateProxyRequest({
      pathname: "/cookbook",
      search: "",
      isAuthenticated: false,
      originUrl: "http://localhost:3000/cookbook",
    });
    expect(unauthCookbook.redirectTo).toBe(
      "http://localhost:3000/login?next=%2Fcookbook",
    );

    const unauthLanding = evaluateProxyRequest({
      pathname: "/",
      search: "",
      isAuthenticated: false,
      originUrl: "http://localhost:3000/",
    });
    expect(unauthLanding.redirectTo).toBeNull();

    const unauthCatalog = evaluateProxyRequest({
      pathname: "/catalog",
      search: "",
      isAuthenticated: false,
      originUrl: "http://localhost:3000/catalog",
    });
    expect(unauthCatalog.redirectTo).toBeNull();

    const authCookbook = evaluateProxyRequest({
      pathname: "/cookbook",
      search: "",
      isAuthenticated: true,
      originUrl: "http://localhost:3000/cookbook",
    });
    expect(authCookbook.redirectTo).toBeNull();
  });
});
