import { expect, test, type Locator, type Page } from "@playwright/test";

function uniqueEmail(prefix: string): string {
  const rand = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}@example.com`;
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
}

async function assertTouchTargetAtLeast(locator: Locator, minHeight = 44) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(minHeight);
}

async function assertInputFontSizeAtLeast(locator: Locator, minPx = 16) {
  const fontSize = await locator.evaluate((el) =>
    parseFloat(window.getComputedStyle(el).fontSize),
  );
  expect(fontSize).toBeGreaterThanOrEqual(minPx);
}

test.describe("Mobile ergonomics across Cookbook, Authoring, Importer, AI Chef, and Health", () => {
  for (const viewport of [
    { name: "390x844", width: 390, height: 844 },
    { name: "320x568", width: 320, height: 568 },
  ]) {
    test(`verifies 44px/16px ergonomics and zero overflow at ${viewport.name}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, "Mobile ergonomics suite targets mobile-chromium.");
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      // Sign up once for authenticated workspaces
      const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      await page.goto("/signup?next=%2Fcookbook");
      await page.getByLabel(/display name/i).fill("Mobile Chef");
      await page.getByLabel(/username/i).fill(`mobile_chef_${suffix}`);
      await page.getByLabel(/email/i).fill(uniqueEmail(`mobile-${viewport.name}`));
      await page.getByLabel(/password/i).fill("password-123");
      await page.getByRole("button", { name: /create account/i }).click();
      await expect(page).toHaveURL(/\/cookbook$/);

      // 1. Cookbook
      await assertNoHorizontalOverflow(page);
      await assertInputFontSizeAtLeast(page.getByLabel(/search cookbook/i));
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /all recipes/i }),
      );
      await assertTouchTargetAtLeast(
        page.getByRole("checkbox", { name: /favorites only/i }).locator(".."),
      );

      // 2. Recipe Authoring (/cookbook/new)
      await page.goto("/cookbook/new");
      await expect(
        page.getByRole("heading", { level: 1, name: /create custom recipe/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertInputFontSizeAtLeast(page.getByLabel(/^title$/i));
      await assertTouchTargetAtLeast(
        page.getByRole("checkbox", { name: "Breakfast" }).locator(".."),
      );

      // Name full-width above side-by-side Amount + Unit
      const nameBox = await page
        .getByLabel(/ingredient 1 name/i)
        .boundingBox();
      const amountBox = await page
        .getByLabel(/ingredient 1 amount/i)
        .boundingBox();
      const unitBox = await page
        .getByLabel(/ingredient 1 unit/i)
        .boundingBox();
      expect(nameBox).not.toBeNull();
      expect(amountBox).not.toBeNull();
      expect(unitBox).not.toBeNull();
      expect(nameBox!.width).toBeGreaterThan(amountBox!.width * 1.4);
      expect(Math.abs(amountBox!.y - unitBox!.y)).toBeLessThan(8);
      expect(unitBox!.x).toBeGreaterThan(amountBox!.x);

      // 3. Imported Recipe (/cookbook/import) with long preserved URL
      await page.goto("/cookbook/import");
      await expect(
        page.getByRole("heading", { level: 1, name: /import recipe/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertTouchTargetAtLeast(
        page.getByRole("tab", { name: /from url/i }),
      );
      await assertTouchTargetAtLeast(
        page.getByRole("tab", { name: /paste text/i }),
      );
      await assertInputFontSizeAtLeast(page.getByLabel(/recipe url/i));

      await page.route("**/api/cookbook/import", async (route) => {
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "fetch_blocked",
              message: "Blocked by host.",
            },
          }),
        });
      });

      await page
        .getByLabel(/recipe url/i)
        .fill(
          "https://very-long-food-blog.example.com/recipes/2026/12/super-long-slug-without-spaces-for-mobile-overflow-check",
        );
      await page.getByRole("button", { name: /import from url/i }).click();
      await expect(page.getByLabel(/paste recipe text/i)).toBeVisible();
      await assertNoHorizontalOverflow(page);

      // 4. AI Chef (/ai-chef)
      await page.goto("/ai-chef");
      await expect(
        page.getByRole("heading", { level: 1, name: /ai chef/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Dinner" }),
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "vegan" }),
      );
      await assertInputFontSizeAtLeast(page.getByLabel(/max calories/i));

      // 5. Health (/health)
      await page.goto("/health");
      await expect(
        page.getByRole("heading", { level: 1, name: /health/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Single day" }),
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Last 7 days" }),
      );
      await assertInputFontSizeAtLeast(page.getByLabel(/^date$/i));
      await assertInputFontSizeAtLeast(page.getByLabel(/calories \(kcal\)/i));
    });
  }
});
