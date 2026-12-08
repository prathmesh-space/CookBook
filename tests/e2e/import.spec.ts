import { expect, test } from "@playwright/test";

function uniqueEmail(prefix: string): string {
  const rand = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}@example.com`;
}

test.describe("URL & Paste Recipe Clipper (/cookbook/import)", () => {
  test("redirects guests to login, auto-falls back to Paste Text on 403, saves Imported Recipe, and hands off Edit Draft", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/cookbook/import");
    await expect(page).toHaveURL(/\/login\?next=%2Fcookbook%2Fimport$/);

    await page.getByRole("link", { name: /create an account/i }).click();
    await page.getByLabel(/display name/i).fill("Chef Clipper");
    await page
      .getByLabel(/username/i)
      .fill(`clipper_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    await page.getByLabel(/email/i).fill(uniqueEmail("clipper"));
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/cookbook\/import$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /import recipe/i }),
    ).toBeVisible();

    // Simulate 403/WAF fetch_blocked from /api/cookbook/import without making live external requests
    await page.route("**/api/cookbook/import", async (route) => {
      const postData = route.request().postDataJSON() as { mode?: string };
      if (postData?.mode === "url") {
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "fetch_blocked",
              message:
                "This site blocked automated recipe fetching. Paste the recipe text below instead.",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page
      .getByLabel(/recipe url/i)
      .fill("https://blocked-foodblog.example/roasted-carrots");
    await page.getByRole("button", { name: /import from url/i }).click();

    // Auto-switched to Paste Text tab
    await expect(page.getByLabel(/paste recipe text/i)).toBeVisible();
    await expect(
      page.getByText(/blocked automated recipe fetching/i),
    ).toBeVisible();

    // Submit pasted text to real /api/cookbook/import deterministic extractor
    await page
      .getByLabel(/paste recipe text/i)
      .fill(
        "Honey Roasted Carrots\n2 tbsp olive oil, 1 lb carrots.\nRoast at 200C for 25 minutes until tender.",
      );
    await page.getByRole("button", { name: /extract recipe/i }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: /honey roasted carrots/i }),
    ).toBeVisible();

    // Save to Cookbook as Imported Recipe
    await page.getByRole("button", { name: /save to cookbook/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/.+$/);
    await expect(page.getByText("Imported Recipe")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /publish to catalog/i }),
    ).toHaveCount(0);

    // Also verify Edit Draft handoff to /cookbook/new
    await page.goto("/cookbook/import");
    await page.getByRole("tab", { name: /paste text/i }).click();
    await page
      .getByLabel(/paste recipe text/i)
      .fill(
        "Garlic Lemon Chickpeas\n240g chickpeas, 1 tbsp olive oil.\nSimmer for 10 minutes.",
      );
    await page.getByRole("button", { name: /extract recipe/i }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: /garlic lemon chickpeas/i }),
    ).toBeVisible();

    await page.getByRole("button", { name: /edit draft/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/new\?from=import$/);
    await expect(page.getByLabel(/^title$/i)).toHaveValue(
      /garlic lemon chickpeas/i,
    );

    expect(pageErrors).toEqual([]);
  });
});
