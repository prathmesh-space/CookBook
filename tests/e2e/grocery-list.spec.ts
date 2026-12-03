import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("Meal-Plan Grocery List", () => {
  test("signed-in user pushes scaled Recipe and Meal Plan ingredients, merges matching items, adds manual items, checks off, clears checked, and deletes items", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // Sign up and return to Berry Overnight Oats in Catalog (base servings: 2, 1 cup rolled oats)
    await page.goto(
      "/signup?next=%2Fcatalog%2F10000000-0000-4000-8000-000000000001",
    );
    await page.getByLabel(/display name/i).fill("Grocery Tester");
    await page.getByLabel(/email/i).fill(`grocery-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(
      /\/catalog\/10000000-0000-4000-8000-000000000001$/,
    );

    // Scale servings 2 -> 4 and push to Grocery List (2 cup rolled oats)
    const increaseBtn = page.getByRole("button", {
      name: /increase servings/i,
    });
    await increaseBtn.click();
    await increaseBtn.click();
    await expect(page.getByLabel(/^servings$/i)).toHaveValue("4");

    await page.getByRole("button", { name: /add to grocery list/i }).click();
    await expect(
      page.getByText(/added 5 ingredients \(4 servings\) to your grocery list/i),
    ).toBeVisible();

    // Schedule 1 serving of Berry Overnight Oats on Meal Planner and push selection (0.5 cup oats)
    await page.goto("/planner");
    await expect(
      page.getByRole("heading", { name: /meal planner/i }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: /schedule berry overnight oats/i })
      .click();
    await expect(page.getByText(/1 item/i)).toBeVisible();

    await page.getByRole("button", { name: /add to grocery list/i }).click();
    await expect(
      page.getByText(/added ingredients from 1 scheduled meal/i),
    ).toBeVisible();

    // Navigate to Grocery List and verify merged quantity (2 + 0.5 = 2.5 cup rolled oats)
    await page
      .getByRole("main")
      .getByRole("link", { name: /^grocery list$/i })
      .click();
    await expect(page).toHaveURL(/\/grocery-list$/);
    await expect(
      page.getByRole("heading", { name: /^grocery list$/i }),
    ).toBeVisible();

    await expect(page.getByText(/2 1\/2 cup rolled oats/i)).toBeVisible();

    // Add manual pantry item
    await page.getByLabel(/item name/i).fill("Paper towels");
    await page.getByRole("button", { name: /^add item$/i }).click();
    await expect(page.getByText("Paper towels", { exact: true })).toBeVisible();

    // Check off rolled oats and verify persistence across reload
    await page.getByRole("checkbox", { name: /rolled oats/i }).click();
    await expect(page.getByText(/checked \(1\)/i)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/checked \(1\)/i)).toBeVisible();
    await expect(page.getByText("Paper towels", { exact: true })).toBeVisible();

    // Clear checked items and delete individual manual item
    await page.getByRole("button", { name: /clear checked/i }).click();
    await expect(page.getByText(/2 1\/2 cup rolled oats/i)).not.toBeVisible();

    await page.getByRole("button", { name: /delete paper towels/i }).click();
    await expect(
      page.getByText("Paper towels", { exact: true }),
    ).not.toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
