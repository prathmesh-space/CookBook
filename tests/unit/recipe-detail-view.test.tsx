import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecipeDetailView } from "@/components/recipes/RecipeDetailView";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

describe("RecipeDetailView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    refreshMock.mockReset();
  });
  it("renders cover photo, metadata, steps, and per-serving nutrition", () => {
    const oats = BASELINE_CATALOG_RECIPES[0];
    render(<RecipeDetailView recipe={oats} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Berry Overnight Oats" }),
    ).toBeInTheDocument();

    const image = screen.getByRole("img", { name: "Berry Overnight Oats" });
    expect(image).toHaveAttribute("src", "/images/recipes/berry-overnight-oats.svg");

    expect(screen.getByText("Prep 10m")).toBeInTheDocument();
    expect(screen.getByText("American")).toBeInTheDocument();
    expect(screen.getByText("Breakfast")).toBeInTheDocument();
    expect(screen.getByText(/vegetarian/i)).toBeInTheDocument();
    expect(screen.getByText(/CookBook Test Kitchen/i)).toBeInTheDocument();

    const stepsList = screen.getByRole("list", { name: /cooking instructions/i });
    expect(within(stepsList).getAllByRole("listitem")).toHaveLength(
      oats.instructions.length,
    );
    expect(
      screen.getByText(/Chill overnight for at least 6 hours/i),
    ).toBeInTheDocument();

    const nutritionSection = screen.getByRole("region", {
      name: /nutrition per serving/i,
    });
    expect(within(nutritionSection).getByText(/^290\s*kcal$/i)).toBeInTheDocument();
    expect(within(nutritionSection).getByText(/^12\s*g$/i)).toBeInTheDocument();
    expect(within(nutritionSection).getByText(/^46\s*g$/i)).toBeInTheDocument();
    expect(within(nutritionSection).getByText(/^6\s*g$/i)).toBeInTheDocument();
    expect(within(nutritionSection).getByText(/^10\s*g$/i)).toBeInTheDocument();
  });

  it("displays Prep, Cook, and Total timing when cookMinutes is present", () => {
    const timedRecipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      prepMinutes: 15,
      cookMinutes: 25,
    };
    render(<RecipeDetailView recipe={timedRecipe} />);
    expect(
      screen.getByText("Prep 15m · Cook 25m · Total 40m"),
    ).toBeInTheDocument();
  });

  it("scales ingredient quantities interactively without altering per-serving nutrition and lets cooks check off ingredients", async () => {
    const user = userEvent.setup();
    const oats = BASELINE_CATALOG_RECIPES[0]; // base servings: 2
    render(<RecipeDetailView recipe={oats} />);

    const increaseBtn = screen.getByRole("button", {
      name: /increase servings/i,
    });
    await user.click(increaseBtn);
    await user.click(increaseBtn); // 2 -> 4 servings

    expect(screen.getByLabelText(/^servings$/i)).toHaveValue(4);
    expect(screen.getByText(/2 cup rolled oats/i)).toBeInTheDocument();
    expect(screen.getByText(/1 1\/2 cup plain yogurt/i)).toBeInTheDocument();

    // Per-serving nutrition remains 290 kcal
    const nutritionSection = screen.getByRole("region", {
      name: /nutrition per serving/i,
    });
    expect(within(nutritionSection).getByText(/290/)).toBeInTheDocument();

    const oatsCheckbox = screen.getByRole("checkbox", {
      name: /rolled oats/i,
    });
    expect(oatsCheckbox).not.toBeChecked();
    await user.click(oatsCheckbox);
    expect(oatsCheckbox).toBeChecked();
    expect(screen.getByText(/1 of 5 checked/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /reset/i }));
    expect(screen.getByLabelText(/^servings$/i)).toHaveValue(2);
    expect(screen.getByText(/1 cup rolled oats/i)).toBeInTheDocument();
  });

  it("prompts guests to sign in on Save and supports favorite and remove actions in Cookbook mode without cart actions", async () => {
    const user = userEvent.setup();
    const oats = BASELINE_CATALOG_RECIPES[0];

    const { unmount } = render(
      <RecipeDetailView recipe={oats} isAuthenticated={false} />,
    );
    await user.click(
      screen.getByRole("button", { name: /save to cookbook/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /sign in to save recipes/i,
    );
    unmount();

    const savedCopy = {
      ...oats,
      id: "saved-oats-1",
      ownerId: "user-1",
      source: "saved_copy" as const,
      isPublic: false,
      sourceRecipeId: oats.id,
      isFavorite: false,
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ recipe: { ...savedCopy, isFavorite: true } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deletedId: savedCopy.id }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    render(
      <RecipeDetailView
        recipe={savedCopy}
        mode="cookbook"
        backHref="/cookbook"
        backLabel="Back to Cookbook"
        isAuthenticated={true}
      />,
    );

    expect(screen.queryByText(/add to cart/i)).not.toBeInTheDocument();
    expect(screen.getByText("Saved Copy")).toBeInTheDocument();
    expect(screen.getByText(/by cookbook test kitchen/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /edit recipe/i }),
    ).toHaveAttribute("href", `/cookbook/${savedCopy.id}/edit`);

    const favButton = screen.getByRole("button", {
      name: /add to favorites/i,
    });
    await user.click(favButton);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /favorited/i }),
      ).toHaveAttribute("aria-pressed", "true");
    });

    await user.click(
      screen.getByRole("button", { name: /remove from cookbook/i }),
    );
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/cookbook");
      expect(refreshMock).toHaveBeenCalled();
    });
  });

  it("uses the Cookbook detail path for sign-in prompt when unauthorized in Cookbook mode", async () => {
    const user = userEvent.setup();
    const savedCopy = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "saved-oats-1",
      ownerId: "user-1",
      source: "saved_copy" as const,
      isPublic: false,
      sourceRecipeId: BASELINE_CATALOG_RECIPES[0].id,
      isFavorite: false,
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "unauthorized", message: "Sign in to update favorite recipes." },
        }),
        { status: 401, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <RecipeDetailView
        recipe={savedCopy}
        mode="cookbook"
        backHref="/cookbook"
        backLabel="Back to Cookbook"
        isAuthenticated={true}
      />,
    );

    await user.click(screen.getByRole("button", { name: /add to favorites/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/sign in/i);
    expect(screen.getByRole("link", { name: /^sign in$/i })).toHaveAttribute(
      "href",
      "/login?next=%2Fcookbook%2Fsaved-oats-1",
    );
  });

  it("allows publishing and unpublishing custom Recipes in Cookbook mode while hiding publish controls on saved copies", async () => {
    const user = userEvent.setup();
    const savedCopy = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "saved-oats-2",
      ownerId: "user-1",
      source: "saved_copy" as const,
      isPublic: false,
      sourceRecipeId: BASELINE_CATALOG_RECIPES[0].id,
    };

    const { unmount } = render(
      <RecipeDetailView
        recipe={savedCopy}
        mode="cookbook"
        backHref="/cookbook"
        backLabel="Back to Cookbook"
        isAuthenticated={true}
      />,
    );
    expect(
      screen.queryByRole("button", { name: /publish/i }),
    ).not.toBeInTheDocument();
    unmount();

    const customRecipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "custom-ada-1",
      ownerId: "user-ada",
      source: "custom" as const,
      isPublic: false,
      sourceRecipeId: null,
      authorName: "Chef Ada",
      title: "Ada Berry Oats",
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ recipe: { ...customRecipe, isPublic: true } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ recipe: { ...customRecipe, isPublic: false } }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    render(
      <RecipeDetailView
        recipe={customRecipe}
        mode="cookbook"
        backHref="/cookbook"
        backLabel="Back to Cookbook"
        isAuthenticated={true}
      />,
    );

    expect(screen.getByText("Custom Recipe")).toBeInTheDocument();
    const publishBtn = screen.getByRole("button", {
      name: /publish to catalog/i,
    });
    expect(publishBtn).toHaveAttribute("aria-pressed", "false");

    await user.click(publishBtn);

    await waitFor(() => {
      expect(screen.getByText("Published Recipe")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /unpublish from catalog/i }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("link", { name: /view in catalog/i }),
    ).toHaveAttribute("href", "/catalog/custom-ada-1");
    expect(screen.getByRole("status")).toHaveTextContent(
      /published "ada berry oats" to the public catalog/i,
    );

    await user.click(
      screen.getByRole("button", { name: /unpublish from catalog/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("Custom Recipe")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("link", { name: /view in catalog/i }),
    ).not.toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("prompts guests to sign in on Add to Grocery List and pushes scaled servings when authenticated", async () => {
    const user = userEvent.setup();
    const oats = BASELINE_CATALOG_RECIPES[0]; // base servings: 2

    const { unmount } = render(
      <RecipeDetailView recipe={oats} isAuthenticated={false} />,
    );
    await user.click(
      screen.getByRole("button", { name: /add to grocery list/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /sign in to add ingredients to your grocery list/i,
    );
    unmount();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ items: [], addedCount: 5, updatedCount: 0 }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    render(<RecipeDetailView recipe={oats} isAuthenticated={true} />);

    const increaseBtn = screen.getByRole("button", {
      name: /increase servings/i,
    });
    await user.click(increaseBtn); // 2 -> 3 servings
    await user.click(
      screen.getByRole("button", { name: /add to grocery list/i }),
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/grocery-list",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            mode: "recipe",
            recipeId: oats.id,
            targetServings: 3,
          }),
        }),
      );
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      /added 5 ingredients \(3 servings\) to your grocery list/i,
    );
    expect(
      screen.getByRole("link", { name: /view grocery list/i }),
    ).toHaveAttribute("href", "/grocery-list");
  });

  it("launches Cooking Mode with shared servings and checked ingredients, restores body overflow on exit, and disables Start Cooking when instructions are empty", async () => {
    const user = userEvent.setup();
    const oats = BASELINE_CATALOG_RECIPES[0];

    const { unmount } = render(<RecipeDetailView recipe={oats} />);

    await user.click(screen.getByRole("button", { name: /start cooking/i }));

    const dialog = screen.getByRole("dialog", {
      name: /cooking mode: berry overnight oats/i,
    });
    expect(dialog).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    await user.click(
      within(dialog).getByRole("button", { name: /ingredients \(0\/5\)/i }),
    );
    const drawer = within(dialog).getByRole("dialog", {
      name: /recipe ingredients/i,
    });
    await user.click(
      within(drawer).getByRole("button", { name: /increase servings/i }),
    );
    await user.click(
      within(drawer).getByRole("checkbox", { name: /rolled oats/i }),
    );

    await user.click(within(dialog).getByRole("button", { name: /^exit$/i }));
    expect(
      screen.queryByRole("dialog", { name: /cooking mode/i }),
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(screen.getByLabelText(/^servings$/i)).toHaveValue(3);
    expect(screen.getByText(/1 of 5 checked/i)).toBeInTheDocument();

    unmount();

    render(<RecipeDetailView recipe={{ ...oats, instructions: [] }} />);
    expect(
      screen.getByRole("button", { name: /start cooking/i }),
    ).toBeDisabled();
  });

  it("renders step-matched inline ingredient chips that update live when servings change", async () => {
    const user = userEvent.setup();
    const oats = BASELINE_CATALOG_RECIPES[0]; // base servings: 2

    render(<RecipeDetailView recipe={oats} />);

    const step1Chips = screen.getByRole("group", { name: /step 1 ingredients/i });
    expect(within(step1Chips).getByText("1 cup · rolled oats")).toBeInTheDocument();
    expect(within(step1Chips).getByText("3/4 cup · plain yogurt")).toBeInTheDocument();
    expect(within(step1Chips).getByText("2 tbsp · chia seeds")).toBeInTheDocument();
    expect(within(step1Chips).getByText("1 tbsp · maple syrup")).toBeInTheDocument();
    expect(within(step1Chips).queryByText(/mixed berries/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /increase servings/i }));

    expect(within(step1Chips).getByText("1 1/2 cup · rolled oats")).toBeInTheDocument();
    expect(within(step1Chips).getByText("1 1/8 cup · plain yogurt")).toBeInTheDocument();
    expect(within(step1Chips).getByText("3 tbsp · chia seeds")).toBeInTheDocument();
    expect(within(step1Chips).getByText("1 1/2 tbsp · maple syrup")).toBeInTheDocument();
  });

  it("triggers window.print() from Print button with print-hidden chrome and preserved active servings scale", async () => {
    const user = userEvent.setup();
    const printSpy = vi.fn();
    Object.defineProperty(window, "print", {
      value: printSpy,
      configurable: true,
      writable: true,
    });

    const oats = BASELINE_CATALOG_RECIPES[0];
    render(<RecipeDetailView recipe={oats} />);

    await user.click(screen.getByRole("button", { name: /increase servings/i }));
    const printButton = screen.getByRole("button", { name: /^print$/i });
    await user.click(printButton);

    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(printButton.closest(".print\\:hidden")).not.toBeNull();
    expect(
      screen.getByRole("link", { name: /back to catalog/i }).closest(".print\\:hidden"),
    ).not.toBeNull();
    expect(screen.getByText(/printing for 3 servings/i)).toBeInTheDocument();
  });

  it("renders Duplicate as Variation link in Catalog and Cookbook modes and Adapted from link when adaptedFrom is set", () => {
    const oats = BASELINE_CATALOG_RECIPES[0];

    const { rerender } = render(
      <RecipeDetailView recipe={oats} mode="catalog" isAuthenticated={true} />,
    );
    const catalogVarLink = screen.getByRole("link", {
      name: /duplicate as variation/i,
    });
    expect(catalogVarLink).toHaveAttribute(
      "href",
      `/cookbook/new?variationOf=${oats.id}`,
    );
    expect(screen.queryByText(/adapted from/i)).not.toBeInTheDocument();

    const variationRecipe = {
      ...oats,
      id: "variation-1",
      ownerId: "user-1",
      source: "custom" as const,
      isPublic: true,
      sourceRecipeId: oats.id,
      adaptedFrom: { id: oats.id, title: oats.title },
      title: `${oats.title} (Variation)`,
    };

    rerender(
      <RecipeDetailView
        recipe={variationRecipe}
        mode="cookbook"
        isAuthenticated={true}
      />,
    );

    const cookbookVarLink = screen.getByRole("link", {
      name: /duplicate as variation/i,
    });
    expect(cookbookVarLink).toHaveAttribute(
      "href",
      `/cookbook/new?variationOf=${variationRecipe.id}`,
    );

    expect(screen.getByText(/adapted from/i)).toBeInTheDocument();
    const adaptedLink = screen.getByRole("link", { name: oats.title });
    expect(adaptedLink).toHaveAttribute("href", `/catalog/${oats.id}`);
  });

  it("renders Private Kitchen Notes & Cook Log panel, saves private notes, and logs/edits/deletes cook history", async () => {
    const user = userEvent.setup();
    const oats = BASELINE_CATALOG_RECIPES[0];

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            note: {
              userId: "user-1",
              recipeId: oats.id,
              note: "Use oat milk",
              createdAt: "2026-12-01T10:00:00.000Z",
              updatedAt: "2026-12-01T10:00:00.000Z",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            log: {
              id: "log-2",
              userId: "user-1",
              recipeId: oats.id,
              cookedAt: "2026-12-04T08:00:00.000Z",
              note: "Added toasted pecans",
              createdAt: "2026-12-04T08:00:00.000Z",
              updatedAt: "2026-12-04T08:00:00.000Z",
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            log: {
              id: "log-2",
              userId: "user-1",
              recipeId: oats.id,
              cookedAt: "2026-12-04T08:00:00.000Z",
              note: "Added toasted walnuts",
              createdAt: "2026-12-04T08:00:00.000Z",
              updatedAt: "2026-12-04T08:05:00.000Z",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deletedId: "log-1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    render(
      <RecipeDetailView
        recipe={oats}
        mode="catalog"
        isAuthenticated={true}
        initialPrivateNote={null}
        initialCookLogs={[
          {
            id: "log-1",
            userId: "user-1",
            recipeId: oats.id,
            cookedAt: "2026-12-01T08:00:00.000Z",
            note: "Initial batch",
            createdAt: "2026-12-01T08:00:00.000Z",
            updatedAt: "2026-12-01T08:00:00.000Z",
          },
        ]}
      />,
    );

    const kitchenPanel = screen.getByRole("region", {
      name: /private kitchen notes & cook log/i,
    });
    expect(within(kitchenPanel).getByText(/cooked 1 time/i)).toBeInTheDocument();
    expect(within(kitchenPanel).getByText(/last cooked/i)).toBeInTheDocument();
    expect(within(kitchenPanel).getByText("Initial batch")).toBeInTheDocument();

    // Save private note
    const noteInput = within(kitchenPanel).getByLabelText(/private note/i);
    await user.type(noteInput, "Use oat milk");
    await user.click(
      within(kitchenPanel).getByRole("button", { name: /save note/i }),
    );
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        `/api/recipes/${oats.id}/notes`,
        expect.objectContaining({ method: "PUT" }),
      );
    });

    // Log "Cooked It!"
    const cookNoteInput = within(kitchenPanel).getByLabelText(/cook log note/i);
    await user.type(cookNoteInput, "Added toasted pecans");
    await user.click(
      within(kitchenPanel).getByRole("button", { name: /cooked it!/i }),
    );

    await waitFor(() => {
      expect(
        within(kitchenPanel).getByText(/cooked 2 times/i),
      ).toBeInTheDocument();
    });
    expect(
      within(kitchenPanel).getByText("Added toasted pecans"),
    ).toBeInTheDocument();

    // Edit the new cook log entry
    const historyList = within(kitchenPanel).getByRole("list", {
      name: /cook history/i,
    });
    const items = within(historyList).getAllByRole("listitem");
    await user.click(within(items[0]).getByRole("button", { name: /edit/i }));
    const editInput = within(items[0]).getByLabelText(/edit cook log note/i);
    await user.clear(editInput);
    await user.type(editInput, "Added toasted walnuts");
    await user.click(within(items[0]).getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(
        within(kitchenPanel).getByText("Added toasted walnuts"),
      ).toBeInTheDocument();
    });

    // Delete the older cook log entry
    const updatedItems = within(historyList).getAllByRole("listitem");
    await user.click(
      within(updatedItems[1]).getByRole("button", { name: /delete/i }),
    );
    await waitFor(() => {
      expect(
        within(kitchenPanel).getByText(/cooked 1 time/i),
      ).toBeInTheDocument();
    });
    expect(
      within(kitchenPanel).queryByText("Initial batch"),
    ).not.toBeInTheDocument();
  });

  it("renders creator profile picture and clickable avatar + @username links to /u/[username] on public recipes", () => {
    const publicRecipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      source: "custom" as const,
      isPublic: true,
      authorName: "Chef Ada",
      authorUsername: "chef_ada",
      authorAvatarUrl: "https://example.com/ada-avatar.png",
    };

    render(<RecipeDetailView recipe={publicRecipe} mode="catalog" />);

    const authorLink = screen.getByRole("link", { name: "@chef_ada" });
    expect(authorLink).toHaveAttribute("href", "/u/chef_ada");

    const nameLink = screen.getByRole("link", { name: "Chef Ada" });
    expect(nameLink).toHaveAttribute("href", "/u/chef_ada");

    const avatarLink = screen.getByRole("link", {
      name: "View Chef Ada's profile",
    });
    expect(avatarLink).toHaveAttribute("href", "/u/chef_ada");
    expect(
      within(avatarLink).getByRole("img", { name: "Chef Ada" }),
    ).toHaveAttribute("src", "https://example.com/ada-avatar.png");
  });

  it("shows a sticky mobile Start Cooking bar once scrolled past the hero header when instructions exist", async () => {
    const user = userEvent.setup();
    let observerCallback: IntersectionObserverCallback | undefined;
    const observeMock = vi.fn();
    const disconnectMock = vi.fn();

    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb;
      }
      observe = observeMock;
      disconnect = disconnectMock;
      unobserve = vi.fn();
      takeRecords = vi.fn(() => []);
      root = null;
      rootMargin = "";
      thresholds = [0];
    }

    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    const oats = BASELINE_CATALOG_RECIPES[0];
    const { unmount } = render(<RecipeDetailView recipe={oats} />);

    expect(observeMock).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("region", { name: /quick cooking action/i }),
    ).not.toBeInTheDocument();

    // Simulate scrolling past hero header
    const triggerObserver = observerCallback as
      | IntersectionObserverCallback
      | undefined;
    triggerObserver?.(
      [
        {
          isIntersecting: false,
          boundingClientRect: { bottom: -20 } as DOMRectReadOnly,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );

    const stickyBar = await screen.findByRole("region", {
      name: /quick cooking action/i,
    });
    expect(stickyBar).toBeInTheDocument();

    await user.click(
      within(stickyBar).getByRole("button", { name: /start cooking/i }),
    );
    expect(
      screen.getByRole("dialog", { name: /cooking mode: berry overnight oats/i }),
    ).toBeInTheDocument();

    unmount();

    // Does not render sticky bar when instructions are empty
    const noStepsRecipe = { ...oats, instructions: [] };
    render(<RecipeDetailView recipe={noStepsRecipe} />);
    (observerCallback as IntersectionObserverCallback | undefined)?.(
      [
        {
          isIntersecting: false,
          boundingClientRect: { bottom: -20 } as DOMRectReadOnly,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );
    expect(
      screen.queryByRole("region", { name: /quick cooking action/i }),
    ).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
