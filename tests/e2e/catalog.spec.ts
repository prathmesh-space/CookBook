import { expect, test } from "@playwright/test";

function uniqueEmail(prefix: string): string {
  const rand = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}@example.com`;
}

test.describe("Public Catalog discovery and Recipe detail view", () => {
  test("allows anonymous visitors to paginate, filter, search, and inspect/scale Recipe details on desktop and mobile", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
      errors.push(err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push(msg.text());
      }
    });

    await page.goto("/catalog");

    await expect(
      page.getByRole("heading", { level: 1, name: "Catalog" }),
    ).toBeVisible();
    await expect(
      page.getByText(/Showing .* random picks/i),
    ).toBeHidden();
    await expect(
      page.getByRole("button", { name: /shuffle picks/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: /catalog pagination/i }),
    ).toBeHidden();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // Shuffle Picks requests fresh random picks via /api/catalog without pagination
    const shuffleResponsePromise = page.waitForResponse(
      (resp) =>
        resp.url().includes("/api/catalog") &&
        resp.request().method() === "GET" &&
        resp.status() === 200,
    );
    await page.getByRole("button", { name: /shuffle picks/i }).click();
    const shuffleResponse = await shuffleResponsePromise;
    const shuffleBody = await shuffleResponse.json();
    expect(shuffleBody.mode).toBe("random_picks");
    expect(shuffleBody.items).toHaveLength(6);
    await expect(
      page.getByText(/Showing .* random picks/i),
    ).toBeHidden();

    // Filtering transitions from random picks to paginated search
    await page.getByRole("checkbox", { name: /^dinner$/i }).click();
    await expect(
      page.getByRole("button", { name: /shuffle picks/i }),
    ).toBeHidden();
    await expect(page).toHaveURL(/\/catalog\?slot=dinner$/);
    await expect(
      page.getByRole("navigation", { name: /catalog pagination/i }),
    ).toBeVisible();

    await page.getByRole("button", { name: /^next$/i }).click();
    await expect(page).toHaveURL(/\/catalog\?slot=dinner&page=2$/);

    // Combine keyword search with diet, intolerance exclusion, cuisine, and Meal Slot filters
    await page.getByRole("button", { name: /dietary tags/i }).click();
    await page.getByRole("checkbox", { name: /^vegan$/i }).click();
    await page.getByRole("checkbox", { name: /^dairy$/i }).click();
    await page.getByLabel(/^cuisine$/i).selectOption("Indian");
    await page.getByLabel(/search catalog/i).fill("lentil");
    await page.getByRole("button", { name: /^search$/i }).click();

    await expect(
      page.getByText("Spiced Red Lentil Coconut Dahl"),
    ).toBeVisible();
    await expect(page.getByText(/Showing 1–1 of 1 Recipes/i)).toBeVisible();

    // Reloading preserves exact SSR filtered state from URL
    await page.reload();
    await expect(
      page.getByText("Spiced Red Lentil Coconut Dahl"),
    ).toBeVisible();

    // Empty state + Reset filters restores 6 random picks
    await page.getByLabel(/search catalog/i).fill("nonexistent-xyz-dish");
    await page.getByRole("button", { name: /^search$/i }).click();
    await expect(
      page.getByText(/no catalog recipes match your current filters/i),
    ).toBeVisible();

    await page.getByRole("button", { name: /reset filters/i }).click();
    await expect(
      page.getByText(/Showing .* random picks/i),
    ).toBeHidden();
    await expect(
      page.getByRole("button", { name: /shuffle picks/i }),
    ).toBeVisible();

    // Search for Berry Overnight Oats and open Recipe detail view
    await page.getByLabel(/search catalog/i).fill("Berry Overnight Oats");
    await page.getByRole("button", { name: /^search$/i }).click();
    await expect(page.getByText("Berry Overnight Oats")).toBeVisible();
    await page.getByRole("link", { name: "Berry Overnight Oats" }).click();
    await expect(page).toHaveURL(
      /\/catalog\/10000000-0000-4000-8000-000000000001$/,
    );

    await expect(
      page.getByRole("heading", { level: 1, name: "Berry Overnight Oats" }),
    ).toBeVisible();

    const coverImage = page.getByRole("img", { name: "Berry Overnight Oats" });
    await expect(coverImage).toBeVisible();
    const imageLoaded = await coverImage.evaluate(
      (el: HTMLImageElement) => el.complete && el.naturalWidth > 0,
    );
    expect(imageLoaded).toBe(true);

    await expect(page.getByText("Prep 10m")).toBeVisible();
    await expect(page.getByText("American", { exact: true })).toBeVisible();
    await expect(page.getByText("Breakfast", { exact: true })).toBeVisible();
    await expect(page.getByText(/290 kcal/i)).toBeVisible();
    await expect(
      page.getByText(/Chill overnight for at least 6 hours/i),
    ).toBeVisible();

    // Scale servings from 2 -> 4
    await page.getByRole("button", { name: /increase servings/i }).click();
    await page.getByRole("button", { name: /increase servings/i }).click();
    await expect(page.getByLabel(/^servings$/i)).toHaveValue("4");
    await expect(page.getByText(/2 cup rolled oats/i)).toBeVisible();
    await expect(page.getByText(/1 1\/2 cup plain yogurt/i)).toBeVisible();
    const detailStep1Chips = page.getByRole("group", {
      name: /step 1 ingredients/i,
    });
    await expect(detailStep1Chips.getByText("2 cup · rolled oats")).toBeVisible();
    await expect(
      detailStep1Chips.getByText("1 1/2 cup · plain yogurt"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^print$/i })).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: /^print$/i })).toBeHidden();
    await expect(page.getByText(/printing for 4 servings/i)).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    // Check an ingredient
    const oatsCheckbox = page.getByRole("checkbox", { name: /rolled oats/i });
    await oatsCheckbox.check();
    await expect(oatsCheckbox).toBeChecked();
    await expect(page.getByText(/1 of 5 checked/i)).toBeVisible();

    // Launch Cooking Mode, verify shared ingredient state, detected step timer, and clean exit
    await page.getByRole("button", { name: /start cooking/i }).click();
    const cookingDialog = page.getByRole("dialog", {
      name: /cooking mode: berry overnight oats/i,
    });
    await expect(cookingDialog).toBeVisible();
    await expect(cookingDialog.getByText(/step 1 of 3/i)).toBeVisible();
    await expect(
      cookingDialog
        .getByRole("group", { name: /step 1 ingredients/i })
        .getByText("2 cup · rolled oats"),
    ).toBeVisible();

    await cookingDialog
      .getByRole("button", { name: /ingredients \(1\/5\)/i })
      .click();
    await expect(
      cookingDialog.getByRole("checkbox", { name: /rolled oats/i }),
    ).toBeChecked();
    await expect(
      cookingDialog.getByText(/1 1\/2 cup plain yogurt/i),
    ).toBeVisible();
    await cookingDialog
      .getByRole("button", { name: /close ingredients/i })
      .click();

    await cookingDialog.getByRole("button", { name: /^next$/i }).click();
    await cookingDialog.getByRole("button", { name: /^next$/i }).click();
    await expect(cookingDialog.getByText(/step 3 of 3/i)).toBeVisible();

    await cookingDialog
      .getByRole("button", { name: /start 6 hr timer/i })
      .click();
    await expect(cookingDialog.getByText("6:00:00")).toBeVisible();
    await cookingDialog
      .getByRole("button", { name: /dismiss timer/i })
      .click();

    await cookingDialog
      .getByRole("button", { name: /finish cooking/i })
      .click();
    await expect(cookingDialog).toBeHidden();

    const detailOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(detailOverflow).toBe(false);

    expect(errors).toEqual([]);

    // Unknown Recipe ID returns clean 404 state
    const notFoundResponse = await page.goto("/catalog/non-existent-recipe");
    expect(notFoundResponse?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: /recipe not found/i }),
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("allows signed-in users to browse Catalog and inspect Recipe details with active session", async ({
    page,
  }) => {
    const email = uniqueEmail("catalog-user");

    await page.goto("/signup");
    await page.getByLabel(/display name/i).fill("Chef Catalog");
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("link", { name: "Chef Catalog" })).toBeVisible();

    await page.goto("/catalog?q=Mediterranean%20Chickpea%20Herb%20Bowl");
    await expect(page.getByRole("link", { name: "Chef Catalog" })).toBeVisible();
    await expect(
      page.getByText("Mediterranean Chickpea Herb Bowl"),
    ).toBeVisible();

    await page
      .getByRole("link", { name: "Mediterranean Chickpea Herb Bowl" })
      .click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Mediterranean Chickpea Herb Bowl",
      }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Chef Catalog" })).toBeVisible();
  });
});
