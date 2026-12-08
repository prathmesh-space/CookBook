import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("AI Chef recipe generation and Cookbook saving", () => {
  test("signed-in user generates an AI Recipe with cover photo and USDA nutrition and saves it to Cookbook", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/signup?next=%2Fai-chef");
    await page.getByLabel(/display name/i).fill("Chef AI Tester");
    await page.getByLabel(/username/i).fill(`ai_chef_${suffix.replace(/-/g, "_")}`);
    await page.getByLabel(/email/i).fill(`ai-chef-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/ai-chef$/);

    await page.getByRole("button", { name: "Lunch" }).click();
    await page
      .getByLabel(/pantry ingredients/i)
      .fill("chickpeas, spinach");
    await page.getByLabel(/max calories/i).fill("600");
    await page.getByRole("button", { name: /generate recipe/i }).click();

    await expect(
      page.getByRole("heading", { name: "Lemon Herb Chickpea Bowl" }),
    ).toBeVisible();
    await expect(page.getByText(/USDA\)/i)).toBeVisible();

    await page.getByRole("button", { name: /save to cookbook/i }).click();
    const viewLink = page.getByRole("link", { name: /view in cookbook/i });
    await expect(viewLink).toBeVisible();
    await viewLink.click();

    await expect(page).toHaveURL(/\/cookbook\/[a-z0-9-]+$/i);
    await expect(
      page.getByRole("heading", { name: "Lemon Herb Chickpea Bowl" }),
    ).toBeVisible();
    await expect(
      page.getByText("AI Chef Recipe", { exact: true }),
    ).toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
