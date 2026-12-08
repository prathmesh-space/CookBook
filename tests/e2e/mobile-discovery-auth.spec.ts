import { expect, test, type Page } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

test.describe("Mobile discovery, profile, and auth ergonomics (#44)", () => {
  test.beforeEach(async ({ isMobile }) => {
    test.skip(!isMobile, "Mobile-only ergonomics audit");
  });

  test("Home, Catalog, Feed, Login, and Signup have zero overflow and 44px/16px ergonomics at 320px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });

    // 1. Home
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: /cookbook, open on the counter/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const tablistBox = await page
      .getByRole("tablist", { name: /filter spotlight dish by meal slot/i })
      .boundingBox();
    const firstTabBox = await page.getByRole("tab").first().boundingBox();
    expect(tablistBox).not.toBeNull();
    expect(firstTabBox).not.toBeNull();
    // Single-row scrollable tablist: height should match a single tab row (not wrapped onto 2+ rows)
    expect(tablistBox!.height).toBeLessThanOrEqual(firstTabBox!.height + 6);

    const nextDishBox = await page
      .getByRole("button", { name: /next dish/i })
      .boundingBox();
    expect(nextDishBox!.height).toBeGreaterThanOrEqual(44);
    expect(nextDishBox!.width).toBeGreaterThanOrEqual(44);

    // 2. Catalog
    await page.goto("/catalog");
    await expect(
      page.getByRole("heading", { level: 1, name: "Catalog" }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const searchFontSize = await page
      .getByLabel(/search catalog/i)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(searchFontSize).toBeGreaterThanOrEqual(16);

    const gridViewBtn = page.getByRole("button", { name: /grid view/i });
    await expect(gridViewBtn).toBeVisible();
    const gridBox = await gridViewBtn.boundingBox();
    expect(gridBox!.height).toBeGreaterThanOrEqual(44);
    expect(gridBox!.width).toBeGreaterThanOrEqual(44);

    const dietaryBtn = page.getByRole("button", { name: /dietary tags/i });
    await dietaryBtn.click();
    const dietaryPopover = page.getByRole("group", { name: /dietary options/i });
    await expect(dietaryPopover).toBeVisible();
    const popoverBox = await dietaryPopover.boundingBox();
    expect(popoverBox!.x).toBeGreaterThanOrEqual(0);
    expect(popoverBox!.x + popoverBox!.width).toBeLessThanOrEqual(320);

    // Tap outside to dismiss
    await page.getByRole("heading", { level: 1, name: "Catalog" }).click();
    await expect(dietaryPopover).toBeHidden();

    // 3. Feed
    await page.goto("/feed");
    await expect(
      page.getByRole("heading", { level: 1, name: /community tasting board/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 4. Login & Signup
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { level: 1, name: /sign in to cookbook/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const loginEmailFontSize = await page
      .getByLabel(/email/i)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(loginEmailFontSize).toBeGreaterThanOrEqual(16);

    await page.goto("/signup");
    await expect(
      page.getByRole("heading", { level: 1, name: /create your cookbook account/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Profile settings and Public Profile render cleanly at 320px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const suffix = uniqueSuffix();
    const username = `cook_${suffix}`;

    await page.goto("/signup");
    await page.getByLabel(/display name/i).fill(`Chef ${suffix}`);
    await page.getByLabel(/username/i).fill(username);
    await page.getByLabel(/email/i).fill(`chef-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("Password123!");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/profile");
    await expect(
      page.getByRole("heading", { level: 1, name: /profile settings/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const bioFontSize = await page
      .getByLabel(/bio/i)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(bioFontSize).toBeGreaterThanOrEqual(16);

    await page.getByLabel(/bio/i).fill("Cooking mobile-first meals.");
    await page.getByRole("button", { name: /save profile/i }).click();
    await expect(page.getByRole("status")).toContainText(/profile updated/i);

    await page.getByRole("link", { name: /view public profile/i }).click();
    await expect(page).toHaveURL(new RegExp(`/u/${username}$`));
    await expect(page.getByRole("main").getByText(`@${username}`)).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
