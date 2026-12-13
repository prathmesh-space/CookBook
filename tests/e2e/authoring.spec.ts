import { expect, test } from "@playwright/test";

function uniqueEmail(prefix: string): string {
  const rand = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}@example.com`;
}

// Minimal valid 1x1 PNG buffer (89 50 4E 47 0D 0A 1A 0A + IHDR + IDAT + IEND)
const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=",
  "base64",
);

test.describe("Custom Recipe Authoring, Photo Upload & USDA Nutrition", () => {
  test("authors, uploads cover photo, computes USDA nutrition, overrides macros with validation, and edits a custom Recipe", async ({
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

    // Unauthenticated visitor is redirected from /cookbook/new to /login?next=...
    await page.goto("/cookbook/new");
    await expect(page).toHaveURL(/\/login\?next=%2Fcookbook%2Fnew$/);

    await page.getByRole("link", { name: /create an account/i }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fcookbook%2Fnew$/);

    await page.getByLabel(/display name/i).fill("Chef Author");
    await page
      .getByLabel(/username/i)
      .fill(`author_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    await page.getByLabel(/email/i).fill(uniqueEmail("author"));
    await page.getByLabel(/password/i).fill("password-123");
    await page.getByRole("button", { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/cookbook\/new$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /create custom recipe/i }),
    ).toBeVisible();

    // Fill recipe details
    await page.getByLabel(/^title$/i).fill("Golden Maple Oat Bowl");
    await page
      .getByLabel(/^summary$/i)
      .fill("Creamy stovetop oats topped with yogurt.");
    await page.getByLabel(/cuisines/i).fill("American");
    await page.getByRole("checkbox", { name: "Breakfast" }).check();
    await page.getByRole("checkbox", { name: "Vegetarian" }).check();
    await page.getByLabel(/prep time/i).fill("15");
    await page.getByLabel(/^servings$/i).fill("2");

    // Upload cover photo
    await page.locator("#recipe-cover-upload").setInputFiles({
      name: "oat-bowl.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUFFER,
    });
    await expect(page.getByRole("status")).toContainText(
      /cover photo uploaded/i,
    );

    const previewImg = page.getByRole("img", { name: "Golden Maple Oat Bowl" });
    await expect(previewImg).toBeVisible();
    await expect
      .poll(() =>
        previewImg.evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
        ),
      )
      .toBe(true);

    // Ingredient 1 via USDA autocomplete
    const ing1Name = page.getByLabel(/ingredient 1 name/i);
    await ing1Name.fill("oats");
    await page
      .getByRole("option", { name: /oats, rolled, regular and quick, dry/i })
      .click();
    await expect(ing1Name).toHaveValue("Oats, rolled, regular and quick, dry");
    await page.getByLabel(/ingredient 1 amount/i).fill("100");
    await page.getByLabel(/ingredient 1 unit/i).fill("g");

    // Ingredient 2 via USDA autocomplete
    await page.getByRole("button", { name: /add ingredient/i }).click();
    const ing2Name = page.getByLabel(/ingredient 2 name/i);
    await ing2Name.fill("yogurt");
    await page
      .getByRole("option", { name: /yogurt, plain, whole milk/i })
      .click();
    await page.getByLabel(/ingredient 2 amount/i).fill("200");
    await page.getByLabel(/ingredient 2 unit/i).fill("g");

    // Step-by-step instructions
    await page
      .getByLabel(/^step 1$/i)
      .fill("Simmer rolled oats in water for 8 minutes.");
    await page.getByRole("button", { name: /add step/i }).click();
    await page
      .getByLabel(/^step 2$/i)
      .fill("Transfer to bowls and swirl with plain yogurt.");

    // Compute USDA nutrition & verify values
    await page
      .getByRole("button", { name: /calculate usda nutrition/i })
      .click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: /computed per-serving nutrition from usda/i }),
    ).toBeVisible();
    const caloriesInput = page.getByLabel(/calories \(kcal\)/i);
    await expect(caloriesInput).toHaveValue("251");

    // Verify inline validation on negative override, then valid manual override
    await caloriesInput.fill("-20");
    await caloriesInput.blur();
    await expect(page.getByText(/must be 0 or greater/i)).toBeVisible();

    await caloriesInput.fill("275");
    await expect(page.getByText(/manual override/i)).toBeVisible();

    const hasNewPageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasNewPageOverflow).toBe(false);

    // Save custom Recipe
    await page.getByRole("button", { name: /save recipe/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/.+\?notice=created$/);
    await expect(page.getByRole("status")).toContainText(
      /recipe created in your cookbook/i,
    );

    const detailImg = page.getByRole("img", { name: "Golden Maple Oat Bowl" });
    await expect(detailImg).toBeVisible();
    await expect
      .poll(() =>
        detailImg.evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
        ),
      )
      .toBe(true);

    await expect(page.getByText("275 kcal")).toBeVisible();
    await expect(page.getByText(/manual/i).first()).toBeVisible();
    await expect(
      page.getByText("Transfer to bowls and swirl with plain yogurt."),
    ).toBeVisible();

    // Edit the custom Recipe
    await page.getByRole("link", { name: /edit recipe/i }).click();
    await expect(page).toHaveURL(/\/cookbook\/.+\/edit$/);

    await page.getByLabel(/^title$/i).fill("Golden Maple Oat Bowl Deluxe");
    await page
      .getByLabel(/^step 2$/i)
      .fill("Swirl with plain yogurt and serve warm.");
    await page.getByRole("button", { name: /save changes/i }).click();

    await expect(page).toHaveURL(/\/cookbook\/.+\?notice=updated$/);
    await expect(page.getByRole("status")).toContainText(
      /recipe changes saved/i,
    );

    await page.reload();
    await expect(
      page.getByRole("heading", { level: 1, name: "Golden Maple Oat Bowl Deluxe" }),
    ).toBeVisible();
    await expect(
      page.getByText("Swirl with plain yogurt and serve warm."),
    ).toBeVisible();

    // Verify in Cookbook Custom filter
    await page.goto("/cookbook");
    await page.getByRole("button", { name: /custom \(1\)/i }).click();
    await expect(
      page.getByRole("link", { name: "Golden Maple Oat Bowl Deluxe" }),
    ).toBeVisible();

    const hasCookbookOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasCookbookOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
