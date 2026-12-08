import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("Health Dashboard & Nutrition Goals", () => {
  test("signed-in user sets Nutrition Goals including zero, schedules a Meal, and verifies Health and Planner summaries", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/signup?next=%2Fhealth");
    await page.getByLabel(/display name/i).fill("Health Tester");
    await page.getByLabel(/username/i).fill(`health_${suffix.replace(/-/g, "_")}`);
    await page.getByLabel(/email/i).fill(`health-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/health$/);

    await expect(
      page.getByRole("heading", { name: /health & nutrition/i }),
    ).toBeVisible();

    // Set non-negative Nutrition Goals including 0 sugar
    await page.getByLabel(/calories \(kcal\)/i).fill("1800");
    await page.getByLabel(/protein \(g\)/i).fill("120");
    await page.getByLabel(/carbohydrates \(g\)/i).fill("200");
    await page.getByLabel(/fat \(g\)/i).fill("55");
    await page.getByLabel(/sugar \(g\)/i).fill("0");
    await page.getByRole("button", { name: /save nutrition goals/i }).click();
    await expect(page.getByText(/nutrition goals saved/i)).toBeVisible();

    // Reload and verify pre-populated saved goals including 0
    await page.reload();
    await expect(page.getByLabel(/calories \(kcal\)/i)).toHaveValue("1800");
    await expect(page.getByLabel(/sugar \(g\)/i)).toHaveValue("0");

    // Verify no horizontal overflow on current viewport (desktop & mobile)
    const hasHealthOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHealthOverflow).toBe(false);

    // Schedule a recipe on today's date in Meal Planner and check Calendar summary
    await page.getByRole("link", { name: /open meal planner/i }).click();
    await expect(page).toHaveURL(/\/planner$/);
    await expect(page.getByText(/1800 kcal target/i)).toBeVisible();

    await page.getByRole("button", { name: "Lunch" }).click();
    await page.getByLabel(/servings multiplier/i).fill("2");
    await page
      .getByRole("button", { name: /^schedule /i })
      .first()
      .click();

    await expect(page.getByText(/1 item/i)).toBeVisible();

    // Navigate back to Health Dashboard and confirm scheduled Meal macros appear
    await page.getByRole("link", { name: /health dashboard/i }).click();
    await expect(page).toHaveURL(/\/health$/);
    await expect(page.getByText(/1 Meal$/i)).toBeVisible();

    // Switch to Date range and verify multi-day breakdown renders without overflow
    await page.getByRole("button", { name: /last 7 days/i }).click();
    await expect(
      page.getByRole("heading", { name: /daily breakdown/i }),
    ).toBeVisible();

    const hasRangeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasRangeOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
