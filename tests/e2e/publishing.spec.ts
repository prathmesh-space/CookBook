import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("Community publishing & unpublishing of Published Recipes", () => {
  test("authors publish custom Recipes with attribution, second users discover and save isolated copies, and unpublishing removes only Catalog visibility", async ({
    page,
    browser,
  }) => {
    const suffix = uniqueSuffix();
    const recipeTitle = `Golden Herb Flatbread ${suffix}`;
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Author signs up and creates a private custom Recipe
    await page.goto("/signup?next=%2Fcookbook%2Fnew");
    await page.getByLabel(/display name/i).fill("Chef Author");
    await page
      .getByLabel(/username/i)
      .fill(`puba_${Date.now().toString(36)}`);
    await page.getByLabel(/email/i).fill(`pub-author-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/new$/);

    await page.getByLabel(/^title$/i).fill(recipeTitle);
    await page.getByLabel(/^summary$/i).fill("Crisp rosemary flatbread.");
    await page.getByLabel(/cuisines/i).fill("Italian");
    await page.getByRole("checkbox", { name: "Dinner" }).check();
    await page.getByRole("checkbox", { name: "Vegan" }).check();
    await page.getByLabel(/prep time/i).fill("20");
    await page.getByLabel(/^servings$/i).fill("2");

    await page.getByLabel(/ingredient 1 name/i).fill("bread flour");
    await page.getByLabel(/ingredient 1 amount/i).fill("200");
    await page.getByLabel(/ingredient 1 unit/i).fill("g");
    await page.getByLabel(/^step 1$/i).fill("Bake at 220C until golden.");

    await page.getByLabel(/calories \(kcal\)/i).fill("310");
    await page.getByLabel(/protein \(g\)/i).fill("9");
    await page.getByLabel(/carbs \(g\)/i).fill("52");
    await page.getByLabel(/fat \(g\)/i).fill("7");
    await page.getByLabel(/sugar \(g\)/i).fill("2");

    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/([^/?]+)\?notice=created$/);
    const authorDetailUrl = new URL(page.url());
    const recipeId = authorDetailUrl.pathname.split("/").pop()!;

    // 2. Author publishes the custom Recipe to the Catalog
    await expect(
      page.getByText("Custom Recipe", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: /publish to catalog/i }).click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: new RegExp(`published "${recipeTitle}"`, "i") }),
    ).toBeVisible();
    await expect(
      page.getByText("Published Recipe", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /unpublish from catalog/i }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("link", { name: /view in catalog/i }),
    ).toHaveAttribute("href", `/catalog/${recipeId}`);

    const saverContext = await browser.newContext({
      viewport: page.viewportSize() ?? undefined,
    });
    const saverPage = await saverContext.newPage();
    saverPage.on("pageerror", (err) => pageErrors.push(err.message));
    saverPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    try {
      // 3. Guest / second user discovers the Published Recipe in Catalog with author attribution
      await saverPage.goto(`/catalog?q=${encodeURIComponent(suffix)}`);
      await expect(
        saverPage.getByText("Published Recipe", { exact: true }),
      ).toBeVisible();
      await expect(saverPage.getByText("By Chef Author")).toBeVisible();
      await expect(saverPage.getByText(/310 kcal \/ serving/i)).toBeVisible();

      await saverPage.getByRole("link", { name: recipeTitle }).click();
      await expect(saverPage).toHaveURL(new RegExp(`/catalog/${recipeId}$`));
      await expect(
        saverPage.getByText("Published Recipe", { exact: true }),
      ).toBeVisible();
      await expect(saverPage.getByText("By Chef Author")).toBeVisible();

      // 4. Second user signs in and saves an independent snapshot copy
      await saverPage.getByRole("button", { name: /save to cookbook/i }).click();
      await saverPage
        .getByRole("main")
        .getByRole("alert")
        .getByRole("link", { name: /^sign in$/i })
        .click();
      await saverPage.getByRole("link", { name: /create an account/i }).click();
      await saverPage.getByLabel(/display name/i).fill("Chef Saver");
      await saverPage
        .getByLabel(/username/i)
        .fill(`pubs_${Date.now().toString(36)}`);
      await saverPage
        .getByLabel(/email/i)
        .fill(`pub-saver-${suffix}@example.com`);
      await saverPage.getByLabel(/password/i).fill("password-123");
      await saverPage.getByRole("button", { name: /create account/i }).click();

      await expect(saverPage).toHaveURL(new RegExp(`/catalog/${recipeId}$`));
      await saverPage.getByRole("button", { name: /save to cookbook/i }).click();
      await expect(
        saverPage.getByRole("button", { name: /saved in cookbook/i }),
      ).toHaveAttribute("aria-pressed", "true");

      await saverPage.getByRole("link", { name: /view in cookbook/i }).click();
      await expect(saverPage).toHaveURL(/\/cookbook\/.+/);
      await expect(saverPage.getByText("Saved Copy")).toBeVisible();
      await expect(saverPage.getByText("By Chef Author")).toBeVisible();
      await expect(
        saverPage.getByRole("button", { name: /publish/i }),
      ).toHaveCount(0);

      // 5. Author reloads to verify persisted published state, then unpublishes
      await page.goto(`/cookbook/${recipeId}`);
      await expect(
        page.getByText("Published Recipe", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: /unpublish from catalog/i })
        .click();
      await expect(
        page.getByText("Custom Recipe", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /view in catalog/i }),
      ).toHaveCount(0);

      await page.goto("/cookbook");
      await expect(page.getByRole("link", { name: recipeTitle })).toBeVisible();
      await expect(
        page.getByText("Custom Recipe", { exact: true }),
      ).toBeVisible();

      // 6. Unpublished entry disappears from Catalog, while Saver's Cookbook copy remains intact
      await saverPage.goto(`/catalog?q=${encodeURIComponent(suffix)}`);
      await expect(
        saverPage.getByText(/no catalog recipes match your current filters/i),
      ).toBeVisible();

      await saverPage.goto("/cookbook");
      await expect(
        saverPage.getByRole("link", { name: recipeTitle }),
      ).toBeVisible();
      await expect(saverPage.getByText("Saved Copy")).toBeVisible();
      await expect(saverPage.getByText("By Chef Author")).toBeVisible();
      await expect(
        saverPage.getByRole("button", { name: new RegExp(`publish ${recipeTitle}`, "i") }),
      ).toHaveCount(0);

      const hasOverflow = await saverPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow).toBe(false);

      expect(consoleErrors).toEqual([]);

      // Direct Catalog URL for the unpublished Recipe now returns 404 cleanly
      const removedDetail = await saverPage.goto(`/catalog/${recipeId}`);
      expect(removedDetail?.status()).toBe(404);
      await expect(
        saverPage.getByRole("heading", { level: 1, name: /recipe not found/i }),
      ).toBeVisible();
    } finally {
      await page.request
        .patch(`/api/cookbook/${recipeId}`, { data: { isPublic: false } })
        .catch(() => undefined);
      await saverContext.close();
    }

    expect(pageErrors).toEqual([]);
  });
});
