import { expect, test } from "@playwright/test";

const PLANNED_SECTION_ROUTES = [
  { label: "Home", href: "/" },
  { label: "Catalog", href: "/catalog" },
  { label: "Cookbook", href: "/cookbook" },
  { label: "AI Chef", href: "/ai-chef" },
  { label: "Meal Planner", href: "/planner" },
  { label: "Grocery List", href: "/grocery-list" },
  { label: "Health", href: "/health" },
];

test.describe("Landing route and shell smoke checks", () => {
  test("health endpoint returns service readiness status", async ({
    request,
  }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);

    const payload = await response.json();
    expect(payload).toMatchObject({
      status: "ok",
      app: "cookbook",
      backend: {
        status: "ready",
        adapter: "in-memory",
      },
      supabase: {
        configured: expect.any(Boolean),
      },
    });
  });

  test("public landing renders responsive navigation, keeps public routes open, and redirects personal routes", async ({
    page,
    isMobile,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(msg.text());
      }
    });

    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: /cookbook/i }),
    ).toBeVisible();
    await expect(page.getByText("Berry Overnight Oats")).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // Marker in window proves subsequent navigation happens client-side without full document reload
    await page.evaluate(() => {
      (
        window as Window & { __cookbookSpaMarker?: string }
      ).__cookbookSpaMarker = "alive";
    });

    if (isMobile) {
      await expect(
        page.getByRole("navigation", { name: "Primary navigation" }),
      ).toBeHidden();

      const toggle = page.getByRole("button", {
        name: "Toggle navigation menu",
      });
      await expect(toggle).toBeVisible();
      await toggle.click();

      const mobileNav = page.getByRole("navigation", {
        name: "Mobile navigation",
      });
      await expect(mobileNav).toBeVisible();

      for (const section of PLANNED_SECTION_ROUTES) {
        await expect(
          mobileNav.getByRole("link", { name: section.label }),
        ).toBeVisible();
      }

      await mobileNav.getByRole("link", { name: "Catalog" }).click();
      await expect(page).toHaveURL(/\/catalog$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Catalog" }),
      ).toBeVisible();
      await expect(mobileNav).toBeHidden();

      await toggle.click();
      await mobileNav.getByRole("link", { name: "Cookbook" }).click();
      await expect(page).toHaveURL(/\/login\?next=%2Fcookbook$/);
      await expect(
        page.getByText("Sign in to access Cookbook."),
      ).toBeVisible();
    } else {
      const desktopNav = page.getByRole("navigation", {
        name: "Primary navigation",
      });
      await expect(desktopNav).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Toggle navigation menu" }),
      ).toBeHidden();

      for (const section of PLANNED_SECTION_ROUTES) {
        await expect(
          desktopNav.getByRole("link", { name: section.label }),
        ).toBeVisible();
      }

      await desktopNav.getByRole("link", { name: "Catalog" }).click();
      await expect(page).toHaveURL(/\/catalog$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Catalog" }),
      ).toBeVisible();

      await desktopNav.getByRole("link", { name: "Home" }).click();
      await expect(page).toHaveURL(/\/$/);

      await desktopNav.getByRole("link", { name: "Meal Planner" }).click();
      await expect(page).toHaveURL(/\/login\?next=%2Fplanner$/);
      await expect(
        page.getByText("Sign in to access Meal Planner."),
      ).toBeVisible();
    }

    const spaMarker = await page.evaluate(
      () =>
        (window as Window & { __cookbookSpaMarker?: string })
          .__cookbookSpaMarker,
    );
    expect(spaMarker).toBe("alive");
    expect(errors).toEqual([]);
  });

  test("mobile shell renders bottom navigation, 44px touch targets, 16px inputs, and zero horizontal overflow at 390x844 and 320x568", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Mobile-only shell and viewport smoke check");

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/");

      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasHorizontalOverflow).toBe(false);

      const bottomNav = page.getByRole("navigation", {
        name: "Mobile bottom navigation",
      });
      await expect(bottomNav).toBeVisible();

      for (const label of ["Home", "Catalog", "Cookbook", "Meal Planner"]) {
        const link = bottomNav.getByRole("link", { name: label });
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      const moreButton = bottomNav.getByRole("button", { name: "More" });
      await expect(moreButton).toBeVisible();
      const moreBox = await moreButton.boundingBox();
      expect(moreBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      await moreButton.click();
      const mobileNav = page.getByRole("navigation", {
        name: "Mobile navigation",
      });
      await expect(mobileNav).toBeVisible();
      await expect(
        mobileNav.getByRole("link", { name: "Sign in" }),
      ).toBeVisible();
      await moreButton.click();
      await expect(mobileNav).toBeHidden();

      const searchInput = page.getByRole("searchbox").first();
      if ((await searchInput.count()) > 0) {
        const fontSize = await searchInput.evaluate((el) =>
          parseFloat(getComputedStyle(el).fontSize),
        );
        expect(fontSize).toBeGreaterThanOrEqual(16);
      }
    }
  });
});
