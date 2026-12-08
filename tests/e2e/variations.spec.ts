import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const OATS_ID = "10000000-0000-4000-8000-000000000001";
const OATS_TITLE = "Berry Overnight Oats";

test.describe("Recipe variations with Adapted from attribution", () => {
  test("duplicates a public Catalog recipe as a variation, leaves no orphan on cancel, and publishes with Adapted from link", async ({
    page,
  }) => {
    const suffix = uniqueSuffix();
    const variationTitle = `Spiced Berry Oats ${suffix}`;
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Sign up
    await page.goto(`/signup?next=${encodeURIComponent(`/catalog/${OATS_ID}`)}`);
    await page.getByLabel(/display name/i).fill("Chef Variation");
    await page
      .getByLabel(/username/i)
      .fill(`variation_${suffix.replace(/[^a-z0-9]/gi, "_")}`);
    await page.getByLabel(/email/i).fill(`var-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(new RegExp(`/catalog/${OATS_ID}$`));

    // 2. Click Duplicate as Variation -> pre-filled form, cancel leaves no orphan row
    await page.getByRole("link", { name: /duplicate as variation/i }).click();
    await expect(page).toHaveURL(
      new RegExp(`/cookbook/new\\?variationOf=${OATS_ID}$`),
    );
    await expect(page.getByLabel(/^title$/i)).toHaveValue(
      `${OATS_TITLE} (Variation)`,
    );

    await page.getByRole("link", { name: /back to cookbook/i }).click();
    await expect(page).toHaveURL(/\/cookbook$/);
    await expect(page.getByText(/your cookbook is empty/i)).toBeVisible();

    // 3. Duplicate again, edit title & cook time, and save
    await page.goto(`/catalog/${OATS_ID}`);
    await page.getByRole("link", { name: /duplicate as variation/i }).click();
    await expect(page).toHaveURL(
      new RegExp(`/cookbook/new\\?variationOf=${OATS_ID}$`),
    );

    const titleInput = page.getByLabel(/^title$/i);
    await titleInput.clear();
    await titleInput.fill(variationTitle);
    await page.getByLabel(/cook time \(minutes\)/i).fill("12");

    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/([^/?]+)\?notice=created$/);

    await expect(
      page.getByText("Custom Recipe", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/cook 12m/i)).toBeVisible();

    // 4. Publish and verify Adapted from attribution in Catalog
    await page.getByRole("button", { name: /publish to catalog/i }).click();
    await expect(
      page.getByText("Published Recipe", { exact: true }),
    ).toBeVisible();

    await page.getByRole("link", { name: /view in catalog/i }).click();
    await expect(page).toHaveURL(/\/catalog\/([^/?]+)$/);

    await expect(page.getByText(/adapted from/i)).toBeVisible();
    const adaptedLink = page.getByRole("link", { name: OATS_TITLE });
    await expect(adaptedLink).toHaveAttribute("href", `/catalog/${OATS_ID}`);
    await adaptedLink.click();
    await expect(page).toHaveURL(new RegExp(`/catalog/${OATS_ID}$`));

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
