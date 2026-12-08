import { expect, test, type Locator, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "320x568", width: 320, height: 568 },
] as const;

const ALL_SECTION_LABELS = [
  "Home",
  "Catalog",
  "Feed",
  "Cookbook",
  "AI Chef",
  "Meal Planner",
  "Grocery List",
  "Health",
] as const;

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function assertNoHorizontalOverflow(page: Page, routeLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${routeLabel}: horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function assertTouchTargetAtLeast(
  locator: Locator,
  label: string,
  minHeight = 44,
) {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} should have a bounding box`).not.toBeNull();
  expect(
    box!.height,
    `${label} height (${box!.height}px) should be >= ${minHeight}px`,
  ).toBeGreaterThanOrEqual(minHeight);
}

async function assertContainedInViewport(
  locator: Locator,
  viewportWidth: number,
  label: string,
) {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} should have a bounding box`).not.toBeNull();
  expect(box!.x, `${label} left edge should be >= 0`).toBeGreaterThanOrEqual(0);
  expect(
    box!.x + box!.width,
    `${label} right edge (${box!.x + box!.width}px) should be <= ${viewportWidth}px`,
  ).toBeLessThanOrEqual(viewportWidth + 1);
}

async function assertVisibleInputsAtLeast16px(page: Page, routeLabel: string) {
  const violations = await page.evaluate(() => {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]), textarea, select',
      ),
    );
    return elements
      .filter((el) => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        id: el.id || el.getAttribute("name") || el.getAttribute("aria-label") || "unnamed",
        fontSize: Number.parseFloat(window.getComputedStyle(el).fontSize),
      }))
      .filter((item) => item.fontSize < 16);
  });

  expect(
    violations,
    `${routeLabel}: inputs/textareas/selects with font-size < 16px`,
  ).toEqual([]);
}

async function assertBottomNavAndMoreMenuParity(
  page: Page,
  options: { signedIn: boolean; viewportWidth: number },
) {
  const bottomNav = page.getByRole("navigation", {
    name: "Mobile bottom navigation",
  });
  await assertContainedInViewport(
    bottomNav,
    options.viewportWidth,
    "Mobile bottom navigation",
  );

  for (const label of ["Home", "Catalog", "Cookbook", "Meal Planner"]) {
    await assertTouchTargetAtLeast(
      bottomNav.getByRole("link", { name: label }),
      `Bottom nav link "${label}"`,
    );
  }

  const moreButton = bottomNav.getByRole("button", { name: "More" });
  await assertTouchTargetAtLeast(moreButton, 'Bottom nav "More" button');

  await moreButton.click();
  const mobileNav = page.getByRole("navigation", {
    name: "Mobile navigation",
  });
  await assertContainedInViewport(
    mobileNav,
    options.viewportWidth,
    "Mobile More navigation drawer",
  );

  for (const section of ALL_SECTION_LABELS) {
    await expect(
      mobileNav.getByRole("link", { name: section }),
      `More drawer should contain "${section}"`,
    ).toBeVisible();
  }

  if (options.signedIn) {
    await expect(
      mobileNav.getByRole("link", { name: /^profile$/i }),
    ).toBeVisible();
  } else {
    await expect(
      mobileNav.getByRole("link", { name: /sign in/i }),
    ).toBeVisible();
  }

  await moreButton.click();
  await expect(mobileNav).toBeHidden();
}

test.describe("Full-app mobile layout, touch-target, and input-font audit (#48)", () => {
  test.beforeEach(async ({ isMobile }) => {
    test.skip(!isMobile, "Mobile layout audit targets mobile-chromium.");
  });

  for (const viewport of VIEWPORTS) {
    test(`audits all public and authenticated routes at ${viewport.name}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });

      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      // --- Public Routes ---

      // 1. Home (/)
      await page.goto("/");
      await expect(
        page.getByRole("heading", { level: 1, name: /cookbook, open on the counter/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/ (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/ (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /next dish/i }),
        "Home Next dish button",
      );
      await assertBottomNavAndMoreMenuParity(page, {
        signedIn: false,
        viewportWidth: viewport.width,
      });

      // 2. Catalog (/catalog) + Dietary popover containment
      await page.goto("/catalog");
      await expect(
        page.getByRole("heading", { level: 1, name: "Catalog" }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/catalog (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/catalog (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /grid view/i }),
        "Catalog Grid view button",
      );
      await page.getByRole("button", { name: /dietary tags/i }).click();
      const dietaryPopover = page.getByRole("group", { name: /dietary options/i });
      await assertContainedInViewport(
        dietaryPopover,
        viewport.width,
        "Catalog Dietary popover",
      );
      await page.getByRole("heading", { level: 1, name: "Catalog" }).click();
      await expect(dietaryPopover).toBeHidden();

      // 3. Public Recipe detail (/catalog/[id]) & Cooking Mode
      await page.goto("/catalog/10000000-0000-4000-8000-000000000001");
      await expect(
        page.getByRole("heading", { level: 1, name: /berry overnight oats/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(
        page,
        `/catalog/[id] (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/catalog/[id] (${viewport.name})`,
      );

      // Likes popover stays within viewport bounds
      await page.getByRole("button", { name: /liked by/i }).click();
      const likesDialog = page.getByRole("dialog", {
        name: /users who liked this recipe/i,
      });
      await assertContainedInViewport(
        likesDialog,
        viewport.width,
        "Recipe detail Likes popover",
      );
      await likesDialog.getByRole("button", { name: /close/i }).click();
      await expect(likesDialog).toBeHidden();

      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const stickyStartCooking = page
        .getByRole("region", { name: /quick cooking action/i })
        .getByRole("button", { name: /start cooking/i });
      await assertTouchTargetAtLeast(
        stickyStartCooking,
        "Sticky Start Cooking button",
      );
      await stickyStartCooking.click();

      const cookingDialog = page.getByRole("dialog", {
        name: /cooking mode/i,
      });
      await expect(cookingDialog).toBeVisible();
      await assertNoHorizontalOverflow(
        page,
        `Cooking Mode (${viewport.name})`,
      );
      await assertTouchTargetAtLeast(
        cookingDialog.getByRole("button", { name: /^next$/i }),
        "Cooking Mode Next button",
      );
      await cookingDialog.getByRole("button", { name: /ingredients/i }).click();
      const closeIngredientsBtn = cookingDialog.getByRole("button", {
        name: /close ingredients/i,
      });
      await assertTouchTargetAtLeast(
        closeIngredientsBtn,
        "Cooking Mode Close ingredients button",
      );
      await closeIngredientsBtn.click();
      await cookingDialog.getByRole("button", { name: /exit/i }).click();
      await expect(cookingDialog).toBeHidden();

      // 4. Feed (/feed)
      await page.goto("/feed");
      await expect(
        page.getByRole("heading", { level: 1, name: /community tasting board/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/feed (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/feed (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /newest/i }),
        "Feed Newest sort button",
      );

      // 5. Login (/login)
      await page.goto("/login");
      await expect(
        page.getByRole("heading", { level: 1, name: /sign in to cookbook/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/login (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/login (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /^sign in$/i }),
        "Login submit button",
      );

      // 6. Signup (/signup) -> Sign up for authenticated route audit
      const suffix = uniqueSuffix();
      const username = `audit_${suffix}`;
      await page.goto("/signup");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: /create your cookbook account/i,
        }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/signup (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/signup (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /create account/i }),
        "Signup submit button",
      );

      await page.getByLabel(/display name/i).fill(`Audit Chef ${suffix}`);
      await page.getByLabel(/username/i).fill(username);
      await page.getByLabel(/email/i).fill(`audit-${suffix}@example.com`);
      await page.getByLabel(/password/i).fill("Password123!");
      await page.getByRole("button", { name: /create account/i }).click();
      await expect(page).toHaveURL(/\/$/);

      // --- Authenticated Routes ---

      // Signed-in Home bottom nav & More drawer parity
      await assertBottomNavAndMoreMenuParity(page, {
        signedIn: true,
        viewportWidth: viewport.width,
      });

      // 7. Cookbook (/cookbook)
      await page.goto("/cookbook");
      await expect(
        page.getByRole("heading", { level: 1, name: /^cookbook$/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/cookbook (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/cookbook (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /all recipes/i }),
        "Cookbook All recipes filter",
      );

      // 8. Recipe Authoring (/cookbook/new) + Owned Recipe Detail (/cookbook/[id]) + Edit (/cookbook/[id]/edit)
      await page.goto("/cookbook/new");
      await expect(
        page.getByRole("heading", { level: 1, name: /create custom recipe/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(
        page,
        `/cookbook/new (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/cookbook/new (${viewport.name})`,
      );
      const saveRecipeBtn = page.getByRole("button", { name: /save recipe/i });
      await assertTouchTargetAtLeast(saveRecipeBtn, "Save Recipe button");

      await page.getByLabel(/^title$/i).fill(`Audit Dish ${suffix}`);
      await page.getByLabel(/ingredient 1 name/i).fill("rice");
      await page.getByLabel(/ingredient 1 amount/i).fill("1");
      await page.getByLabel(/ingredient 1 unit/i).fill("cup");
      await page.getByRole("textbox", { name: /^step 1$/i }).fill("Simmer for 15 minutes.");
      await saveRecipeBtn.click();
      await expect(page).toHaveURL(/\/cookbook\/(?!new$)[a-z0-9-]+\?notice=created$/i);

      // 9. Owned Recipe Detail (/cookbook/[id])
      await assertNoHorizontalOverflow(
        page,
        `/cookbook/[id] (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/cookbook/[id] (${viewport.name})`,
      );
      const editLink = page.getByRole("link", { name: /edit recipe/i });
      await assertTouchTargetAtLeast(editLink, "Edit Recipe link");
      await editLink.click();
      await expect(page).toHaveURL(/\/cookbook\/[a-z0-9-]+\/edit$/i);

      // 10. Recipe Edit (/cookbook/[id]/edit)
      await assertNoHorizontalOverflow(
        page,
        `/cookbook/[id]/edit (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/cookbook/[id]/edit (${viewport.name})`,
      );

      // 11. Recipe Clipper (/cookbook/import)
      await page.goto("/cookbook/import");
      await expect(
        page.getByRole("heading", { level: 1, name: /import recipe/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(
        page,
        `/cookbook/import (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/cookbook/import (${viewport.name})`,
      );
      await assertTouchTargetAtLeast(
        page.getByRole("tab", { name: /from url/i }),
        "Importer From URL tab",
      );
      await assertTouchTargetAtLeast(
        page.getByRole("tab", { name: /paste text/i }),
        "Importer Paste Text tab",
      );

      // 12. AI Chef (/ai-chef)
      await page.goto("/ai-chef");
      await expect(
        page.getByRole("heading", { level: 1, name: /ai chef/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/ai-chef (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/ai-chef (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Dinner" }),
        "AI Chef Dinner slot button",
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /generate recipe/i }),
        "AI Chef Generate Recipe button",
      );

      // 13. Meal Planner (/planner)
      await page.goto("/planner");
      await expect(
        page.getByRole("heading", { level: 1, name: /meal planner/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/planner (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/planner (${viewport.name})`);
      await expect(
        page.getByRole("group", { name: /7-day week strip/i }),
      ).toBeVisible();
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /month view/i }),
        "Planner Month view toggle",
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Dinner" }),
        "Planner Dinner slot button",
      );

      // 14. Grocery List (/grocery-list)
      await page.goto("/grocery-list");
      await expect(
        page.getByRole("heading", { level: 1, name: /^grocery list$/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(
        page,
        `/grocery-list (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/grocery-list (${viewport.name})`,
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /import from meal plan/i }),
        "Grocery List Import toggle",
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /^add item$/i }),
        "Grocery List Add Item button",
      );

      // 15. Health (/health)
      await page.goto("/health");
      await expect(
        page.getByRole("heading", { level: 1, name: /health/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/health (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/health (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Single day" }),
        "Health Single day button",
      );
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: "Last 7 days" }),
        "Health Last 7 days button",
      );

      // 16. Profile Settings (/profile)
      await page.goto("/profile");
      await expect(
        page.getByRole("heading", { level: 1, name: /profile settings/i }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `/profile (${viewport.name})`);
      await assertVisibleInputsAtLeast16px(page, `/profile (${viewport.name})`);
      await assertTouchTargetAtLeast(
        page.getByRole("button", { name: /save profile/i }),
        "Profile Save button",
      );

      // 17. Public Profile (/u/[username])
      await page.goto(`/u/${username}`);
      await expect(
        page.getByRole("main").getByText(`@${username}`),
      ).toBeVisible();
      await assertNoHorizontalOverflow(
        page,
        `/u/${username} (${viewport.name})`,
      );
      await assertVisibleInputsAtLeast16px(
        page,
        `/u/${username} (${viewport.name})`,
      );
      await assertTouchTargetAtLeast(
        page.getByRole("link", { name: /edit profile/i }),
        "Public Profile Edit profile link",
      );

      expect(pageErrors).toEqual([]);
    });
  }
});
