import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("Calendar Meal Planner", () => {
  test("signed-in user selects a date range, schedules a Catalog Recipe, updates servings, and removes the Meal without mutating Cookbook", async ({
    page,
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

    // Wait for recipes to load and select Date range mode
    await expect(
      page.getByRole("button", { name: /schedule planner custom bowl/i }),
    ).toBeVisible();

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
