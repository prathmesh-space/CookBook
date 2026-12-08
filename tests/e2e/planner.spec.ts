import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("Calendar Meal Planner", () => {
  test("signed-in user selects a date range, schedules a Catalog Recipe, updates servings, and removes the Meal without mutating Cookbook", async ({
    page,
    isMobile,
  }) => {
    const suffix = uniqueSuffix();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/signup?next=%2Fcookbook%2Fnew");
    await page.getByLabel(/display name/i).fill("Planner Tester");
    await page.getByLabel(/username/i).fill(`planner_${suffix.replace(/-/g, "_")}`);
    await page.getByLabel(/email/i).fill(`planner-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/new$/);

    // Create a custom recipe in Cookbook first
    await page.getByLabel(/title/i).fill("Planner Custom Bowl");
    await page.getByLabel(/ingredient 1 name/i).fill("quinoa");
    await page.getByLabel(/ingredient 1 amount/i).fill("1");
    await page.getByLabel(/ingredient 1 unit/i).fill("cup");
    await page
      .getByRole("textbox", { name: /^step 1$/i })
      .fill("Cook quinoa and serve warm.");
    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/(?!new$)[a-z0-9-]+\?notice=created$/i);

    await page.goto("/planner");
    await expect(
      page.getByRole("heading", { name: /meal planner/i }),
    ).toBeVisible();

    // Wait for recipes to load and verify mobile Week view + Month toggle
    await expect(
      page.getByRole("button", { name: /schedule planner custom bowl/i }),
    ).toBeVisible();

    if (isMobile) {
      await expect(page.getByRole("group", { name: /7-day week strip/i })).toBeVisible();
      await expect(page.getByLabel(/selected day agenda/i)).toBeVisible();

      // Step Next week / Previous week
      await page.getByRole("button", { name: /next week/i }).click();
      await page.getByRole("button", { name: /previous week/i }).click();

      // Verify 44px touch target on Meal Slot and 16px font on inputs
      const dinnerBox = await page.getByRole("button", { name: "Dinner" }).boundingBox();
      expect(dinnerBox?.height).toBeGreaterThanOrEqual(44);
      const multFontSize = await page
        .getByLabel(/servings multiplier/i)
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(multFontSize).toBeGreaterThanOrEqual(16);

      // Expand Month view to pick arbitrary month dates
      await page.getByRole("button", { name: /month view/i }).click();
    }

    await page.getByRole("button", { name: /date range/i }).click();

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const day1 = `${yyyy}-${mm}-10`;
    const day2 = `${yyyy}-${mm}-11`;

    await page.getByRole("button", { name: new RegExp(`^${day1}`) }).click();
    await page.getByRole("button", { name: new RegExp(`^${day2}`) }).click();

    const hasMobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasMobileOverflow).toBe(false);

    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 568 });
      const hasNarrowOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasNarrowOverflow).toBe(false);
      await page.setViewportSize({ width: 390, height: 844 });
    }

    await page.getByRole("button", { name: "Dinner" }).click();
    await page.getByLabel(/servings multiplier/i).fill("2");
    await page
      .getByRole("button", { name: /schedule planner custom bowl/i })
      .click();

    await expect(page.getByText("2 items", { exact: true })).toBeVisible();

    // Update the first scheduled meal
    await page
      .getByRole("button", { name: /edit planner custom bowl/i })
      .first()
      .click();
    await page.getByLabel(/edit servings multiplier/i).fill("3");
    await page.getByRole("button", { name: /^save$/i }).click();
    await expect(page.getByText(/3× servings/i).first()).toBeVisible();

    // Remove the first scheduled meal and verify Cookbook recipe still exists
    await page
      .getByRole("button", { name: /remove planner custom bowl/i })
      .first()
      .click();
    await expect(page.getByText("1 item", { exact: true })).toBeVisible();

    await page.goto("/cookbook");
    await expect(page.getByText("Planner Custom Bowl")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
