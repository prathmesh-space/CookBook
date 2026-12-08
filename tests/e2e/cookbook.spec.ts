import { expect, test } from "@playwright/test";

function uniqueEmail(prefix: string): string {
  const rand = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}@example.com`;
}

test.describe("Private Cookbook & Snapshot Copy on Save", () => {
  test("requires sign-in for guest save actions, saves Catalog snapshot copies, filters/favorites in Cookbook, and removes entries", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    // Guest clicking Save on Catalog is prompted to sign in with return URL
    await page.goto("/catalog?q=Berry%20Overnight%20Oats");
    await page
      .getByRole("button", { name: /^save berry overnight oats$/i })
      .click();

    const authAlert = page.getByRole("main").getByRole("alert");
    await expect(authAlert).toContainText(/sign in to save recipes/i);
    await authAlert.getByRole("link", { name: /^sign in$/i }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcatalog%3Fq%3DBerry%2BOvernight%2BOats$/);

    // Sign up and return automatically to /catalog
    await page.getByRole("link", { name: /create an account/i }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fcatalog%3Fq%3DBerry%2BOvernight%2BOats$/);

    const email = uniqueEmail("cookbook");
    await page.getByLabel(/display name/i).fill("Chef Cookbook");
    await page
      .getByLabel(/username/i)
      .fill(`cookbook_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/catalog\?q=Berry\+Overnight\+Oats$/);

    // Save directly from Catalog card
    await page
      .getByRole("button", { name: /^save berry overnight oats$/i })
      .click();
    await expect(page.getByRole("main").getByRole("status")).toContainText(
      /saved "berry overnight oats" to your cookbook/i,
    );
    await expect(
      page.getByRole("button", { name: /^saved berry overnight oats$/i }),
    ).toHaveAttribute("aria-pressed", "true");

    // Save from Catalog Recipe detail view
    await page.goto("/catalog?q=Mediterranean%20Chickpea%20Herb%20Bowl");
    await page
      .getByRole("link", { name: "Mediterranean Chickpea Herb Bowl" })
      .click();
    await expect(page).toHaveURL(
      /\/catalog\/10000000-0000-4000-8000-000000000002$/,
    );
    await page.getByRole("button", { name: /save to cookbook/i }).click();
    await expect(
      page.getByRole("button", { name: /saved in cookbook/i }),
    ).toHaveAttribute("aria-pressed", "true");

    // Reload Catalog to verify server-persisted Saved state
    await page.goto("/catalog?q=Berry%20Overnight%20Oats");
    await expect(
      page.getByRole("button", { name: /^saved berry overnight oats$/i }),
    ).toBeVisible();
    await page.goto("/catalog?q=Mediterranean%20Chickpea%20Herb%20Bowl");
    await expect(
      page.getByRole("button", {
        name: /^saved mediterranean chickpea herb bowl$/i,
      }),
    ).toBeVisible();

    // Navigate to Cookbook and verify unified view, attribution, filters, favorites, and zero Cart actions
    await page.goto("/cookbook");
    await expect(
      page.getByRole("heading", { level: 1, name: "Cookbook" }),
    ).toBeVisible();
    await expect(page.getByText("Berry Overnight Oats")).toBeVisible();
    await expect(page.getByText("Mediterranean Chickpea Herb Bowl")).toBeVisible();
    await expect(page.getByText(/add to cart/i)).toHaveCount(0);

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // Toggle favorite on Chickpea Bowl and filter Favorites + search
    await page
      .getByRole("button", {
        name: /^favorite mediterranean chickpea herb bowl$/i,
      })
      .click();
    await expect(page.getByRole("main").getByRole("status")).toContainText(
      /favorited "mediterranean chickpea herb bowl"/i,
    );

    await page.getByRole("checkbox", { name: /favorites only/i }).check();
    await expect(page.getByText("Mediterranean Chickpea Herb Bowl")).toBeVisible();
    await expect(page.getByText("Berry Overnight Oats")).toHaveCount(0);

    await page.getByRole("button", { name: /clear filters/i }).click();
    await expect(page.getByText("Berry Overnight Oats")).toBeVisible();

    // Inspect Cookbook detail view, toggle favorite, and remove saved entry
    await page.getByRole("link", { name: "Berry Overnight Oats" }).click();
    await expect(page).toHaveURL(/\/cookbook\/.+/);
    await expect(page.getByText("Saved Copy")).toBeVisible();
    await expect(page.getByText(/by cookbook test kitchen/i)).toBeVisible();
    await expect(page.getByText(/add to cart/i)).toHaveCount(0);

    await page.getByRole("button", { name: /add to favorites/i }).click();
    await expect(page.getByRole("button", { name: /favorited/i })).toBeVisible();

    await page.getByRole("button", { name: /remove from cookbook/i }).click();
    await expect(page).toHaveURL(/\/cookbook$/);
    await expect(page.getByText("Berry Overnight Oats")).toHaveCount(0);
    await expect(page.getByText("Mediterranean Chickpea Herb Bowl")).toBeVisible();

    // Reload Cookbook to confirm removal persisted while Catalog still keeps the original recipe
    await page.reload();
    await expect(page.getByText("Berry Overnight Oats")).toHaveCount(0);
    await expect(page.getByText("Mediterranean Chickpea Herb Bowl")).toBeVisible();

    await page.goto("/catalog?q=Berry%20Overnight%20Oats");
    await expect(page.getByText("Berry Overnight Oats")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
