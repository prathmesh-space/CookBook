import { expect, test } from "@playwright/test";

function uniqueSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

test.describe("Social Feed, Likes, Comments, and Share", () => {
  test("publishes a recipe via Share, browses /feed, likes, comments, and updates creator totalLikesReceived", async ({
    browser,
  }) => {
    const suffix = uniqueSuffix().replace(/[^a-z0-9]/gi, "").slice(-10);
    const aliceUsername = `alice_${suffix}`;
    const bobUsername = `bob_${suffix}`;
    const recipeTitle = `Feed Garlic Noodles ${suffix}`;

    const aliceContext = await browser.newContext();
    const alicePage = await aliceContext.newPage();

    // 1. Alice signs up and creates a custom recipe
    await alicePage.goto("/signup?next=/cookbook/new");
    await alicePage.getByLabel(/display name/i).fill("Chef Alice");
    await alicePage.getByLabel(/username/i).fill(aliceUsername);
    await alicePage.getByLabel(/email/i).fill(`alice-${suffix}@example.com`);
    await alicePage.getByLabel(/password/i).fill("password-123");
    await alicePage.getByRole("button", { name: /create account/i }).click();
    await expect(alicePage).toHaveURL(/\/cookbook\/new$/);

    await alicePage.getByLabel(/^title$/i).fill(recipeTitle);
    await alicePage.getByLabel(/^ingredient 1 name$/i).fill("Udon noodles");
    await alicePage.getByLabel(/^ingredient 1 amount$/i).fill("200");
    await alicePage.getByLabel(/^ingredient 1 unit$/i).fill("g");
    await alicePage.getByLabel(/^step 1$/i).fill("Toss noodles in garlic oil.");
    await alicePage.getByRole("button", { name: /save recipe/i }).click();
    await expect(alicePage).toHaveURL(/\/cookbook\/.+$/);

    // 2. Alice clicks Share on private custom recipe and chooses "Publish to Feed & Copy Link"
    await alicePage.getByRole("button", { name: /^share$/i }).click();
    await alicePage
      .getByRole("button", { name: /publish to feed & copy link/i })
      .click();
    await expect(
      alicePage.getByText(/published to feed/i).first(),
    ).toBeVisible();

    // 3. Bob signs up, visits /feed, sees Alice's recipe, likes & comments
    const bobContext = await browser.newContext();
    const bobPage = await bobContext.newPage();

    await bobPage.goto("/signup?next=/feed");
    await bobPage.getByLabel(/display name/i).fill("Chef Bob");
    await bobPage.getByLabel(/username/i).fill(bobUsername);
    await bobPage.getByLabel(/email/i).fill(`bob-${suffix}@example.com`);
    await bobPage.getByLabel(/password/i).fill("password-123");
    await bobPage.getByRole("button", { name: /create account/i }).click();
    await expect(bobPage).toHaveURL(/\/feed$/);

    await expect(bobPage.getByText(recipeTitle)).toBeVisible();
    await expect(
      bobPage.getByRole("link", { name: `@${aliceUsername}` }),
    ).toBeVisible();

    // Like on /feed
    const card = bobPage
      .locator("div")
      .filter({ has: bobPage.getByRole("link", { name: recipeTitle }) })
      .filter({ has: bobPage.getByRole("button", { name: /like recipe|unlike recipe/i }) })
      .last();
    await card.getByRole("button", { name: /like recipe/i }).click();
    await expect(
      card.getByRole("button", { name: /unlike recipe/i }),
    ).toBeVisible();

    // Open recipe detail from Feed, verify Liked by popover, and post a comment
    await bobPage.getByRole("link", { name: recipeTitle }).first().click();
    await expect(bobPage).toHaveURL(/\/catalog\/.+$/);
    await bobPage.getByRole("button", { name: /liked by/i }).click();
    await expect(
      bobPage.getByRole("link", { name: `@${bobUsername}` }),
    ).toBeVisible();
    await bobPage.getByLabel(/add a comment/i).fill("Amazing garlic aroma!");
    await bobPage.getByRole("button", { name: /post comment/i }).click();
    await expect(bobPage.getByText("Amazing garlic aroma!")).toBeVisible();

    // Verify Alice's public profile shows 1 like received
    await bobPage.goto(`/u/${aliceUsername}`);
    await expect(bobPage.getByText(/1\s+likes?\s+received/i)).toBeVisible();

    await aliceContext.close();
    await bobContext.close();
  });
});
