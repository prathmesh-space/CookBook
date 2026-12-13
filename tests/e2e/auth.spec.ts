import { expect, test } from "@playwright/test";

function uniqueEmail(prefix: string): string {
  const rand = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}@example.com`;
}

test.describe("Authentication, profile bootstrap, and route protection", () => {
  test("redirects unauthenticated personal routes server-side while keeping public routes open", async ({
    request,
    page,
  }) => {
    const protectedPaths = [
      "/cookbook",
      "/ai-chef",
      "/planner",
      "/grocery-list",
      "/health",
      "/profile",
    ];

    for (const protectedPath of protectedPaths) {
      const response = await request.get(protectedPath, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      const location = response.headers()["location"];
      expect(location).toContain(
        `/login?next=${encodeURIComponent(protectedPath)}`,
      );
    }

    expect((await request.get("/")).status()).toBe(200);
    expect((await request.get("/catalog")).status()).toBe(200);

    await page.goto("/cookbook");
    await expect(page).toHaveURL(/\/login\?next=%2Fcookbook$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /sign in to cookbook/i }),
    ).toBeVisible();
    await expect(page.getByText("Sign in to access Cookbook.")).toBeVisible();
  });

  test("supports sign-up without full reload, persists display name, updates profile, enforces owner isolation, and signs out", async ({
    page,
    request,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    const email = uniqueEmail("signup");

    await page.goto("/");
    await page.evaluate(() => {
      (
        window as Window & { __cookbookAuthSpaMarker?: string }
      ).__cookbookAuthSpaMarker = "alive";
    });

    await page
      .getByRole("banner")
      .getByRole("link", { name: /^sign in$/i })
      .click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByRole("link", { name: /create an account/i }).click();
    await expect(page).toHaveURL(/\/signup$/);

    await page.getByLabel(/display name/i).fill("Chef Ada");
    await page.getByLabel(/username/i).fill(`chef_ada_${Date.now()}`);
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name: "Chef Ada" })).toBeVisible();

    const spaMarker = await page.evaluate(
      () =>
        (window as Window & { __cookbookAuthSpaMarker?: string })
          .__cookbookAuthSpaMarker,
    );
    expect(spaMarker).toBe("alive");

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // Reload proves cookie-backed server session persists across full SSR round-trips
    await page.reload();
    await expect(page.getByRole("link", { name: "Chef Ada" })).toBeVisible();

    // Personal workspace routes are now accessible
    await page.goto("/cookbook");
    await expect(
      page.getByRole("heading", { level: 1, name: "Cookbook" }),
    ).toBeVisible();

    // Update profile and verify persistence + owner isolation
    await page.getByRole("link", { name: "Chef Ada" }).click();
    await expect(page).toHaveURL(/\/u\/chef_ada_/);
    await page.getByRole("link", { name: /edit profile/i }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await page.getByLabel(/display name/i).fill("Ada Lovelace");
    await page.getByRole("button", { name: /save profile/i }).click();
    await expect(page.getByText("Profile updated.")).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole("link", { name: "Ada Lovelace" }),
    ).toBeVisible();

    const crossProfilePatch = await page.request.patch("/api/profile", {
      data: { profileId: "other-user-id", displayName: "Hijacked" },
    });
    expect(crossProfilePatch.status()).toBe(403);

    const anonymousProfileGet = await request.get("/api/profile");
    expect(anonymousProfileGet.status()).toBe(401);

    // Sign out cleanly
    await page.getByRole("button", { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("banner").getByRole("link", { name: /^sign in$/i }),
    ).toBeVisible();

    await page.goto("/cookbook");
    await expect(page).toHaveURL(/\/login\?next=%2Fcookbook$/);
    expect(errors).toEqual([]);
  });

  test("surfaces inline errors on invalid login or unconfigured OAuth and redirects back to requested personal route on login", async ({
    page,
    playwright,
    baseURL,
  }) => {
    const email = uniqueEmail("login");
    const apiContext = await playwright.request.newContext({
      baseURL: baseURL ?? "http://127.0.0.1:3100",
    });

    try {
      const seeded = await apiContext.post("/api/auth/signup", {
        data: {
          displayName: "Chef Grace",
          username: `chef_grace_${Date.now()}`,
          email,
          password: "correct-password-1",
        },
      });
      expect(seeded.status()).toBe(201);
    } finally {
      await apiContext.dispose();
    }

    await page.goto("/planner");
    await expect(page).toHaveURL(/\/login\?next=%2Fplanner$/);
    await expect(
      page.getByText("Sign in to access Meal Planner."),
    ).toBeVisible();

    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/password/i).fill("wrong-password");
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Invalid email or password.",
    );

    await page.getByRole("button", { name: /continue with google/i }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      /google sign-in is not configured/i,
    );

    await page.getByLabel(/password/i).fill("correct-password-1");
    await page.getByRole("button", { name: /^sign in$/i }).click();

    await expect(page).toHaveURL(/\/planner$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Meal Planner" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Chef Grace" })).toBeVisible();
  });

  test("handles OAuth callback errors cleanly without spoofing arbitrary text", async ({
    page,
  }) => {
    await page.goto("/auth/callback?error=access_denied");
    await expect(page).toHaveURL(/\/login\?errorCode=oauth_cancelled$/);
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Google sign-in was cancelled or denied.",
    );

    await page.goto("/login?errorCode=spoofed_text");
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  });
});
