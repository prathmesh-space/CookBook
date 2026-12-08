import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogBrowser } from "@/components/catalog/CatalogBrowser";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import {
  normalizeCatalogQuery,
  parseCatalogSearchParams,
  queryCatalogRecipes,
} from "@/lib/recipes/catalog";

function deferredResponse() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("CatalogBrowser", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("renders 6 random picks with Shuffle Picks button, total-count banner, and no pagination by default, and shuffles on click", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES);
    const shuffledItems = [...BASELINE_CATALOG_RECIPES]
      .reverse()
      .slice(0, 6);
    const shuffledResult = {
      ...initialResult,
      items: shuffledItems,
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(shuffledResult), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({})}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Catalog" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Showing .* random picks/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /shuffle picks/i }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("navigation", { name: /catalog pagination/i }),
    ).not.toBeInTheDocument();

    const firstPick = initialResult.items[0];
    expect(
      screen.getByRole("link", { name: firstPick.title }),
    ).toHaveAttribute("href", `/catalog/${firstPick.id}`);

    await user.click(screen.getByRole("button", { name: /shuffle picks/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: shuffledItems[0].title }),
      ).toBeInTheDocument();
    });
    expect(String(fetchSpy.mock.calls[0]?.[0] ?? "")).toBe("/api/catalog");
  });

  it("transitions from random_picks to paginated search on filter input and back on Clear filters", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES);

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = new URL(String(input), "http://localhost");
      const parsedQuery = parseCatalogSearchParams(url.searchParams);
      const result = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, parsedQuery);
      return Promise.resolve(
        new Response(JSON.stringify(result), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({})}
      />,
    );

    expect(
      screen.getByRole("button", { name: /shuffle picks/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: /^dinner$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Showing 1–6 of \d+ Recipes/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /shuffle picks/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: /catalog pagination/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /clear filters/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /shuffle picks/i }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/Showing .* random picks/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: /catalog pagination/i }),
    ).not.toBeInTheDocument();
  });

  it("shows loading state while querying combined filters and renders matching results and pagination", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      page: 1,
      pageSize: 6,
    });

    const pending = deferredResponse();
    let callIndex = 0;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input) => {
        callIndex += 1;
        if (callIndex === 1) {
          return pending.promise;
        }
        const url = new URL(String(input), "http://localhost");
        const parsedQuery = parseCatalogSearchParams(url.searchParams);
        const result = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, parsedQuery);
        return Promise.resolve(
          new Response(JSON.stringify(result), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      });

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
      />,
    );

    await user.click(screen.getByRole("checkbox", { name: /^dinner$/i }));

    // Loading state appears immediately while fetch is in flight
    expect(await screen.findByRole("status")).toHaveTextContent(/loading/i);

    pending.resolve(
      new Response(
        JSON.stringify(
          queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
            mealSlots: ["dinner"],
            page: 1,
            pageSize: 6,
          }),
        ),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await waitFor(() => {
      expect(screen.queryByText(/loading catalog/i)).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /dietary tags/i }));
    expect(
      screen.getByRole("checkbox", { name: /dietary: all/i }),
    ).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /^vegan$/i }));
    await user.click(screen.getByRole("checkbox", { name: /^dairy$/i }));
    await user.selectOptions(screen.getByLabelText(/^cuisine$/i), "Indian");
    await user.type(screen.getByLabelText(/search catalog/i), "lentil");
    await user.click(screen.getByRole("button", { name: /^search$/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Spiced Red Lentil Coconut Dahl"),
      ).toBeInTheDocument();
    });

    const lastCallUrl = String(fetchSpy.mock.calls.at(-1)?.[0] ?? "");
    expect(lastCallUrl).toContain("/api/catalog?");
    expect(lastCallUrl).toContain("q=lentil");
    expect(lastCallUrl).toContain("diet=vegan");
    expect(lastCallUrl).toContain("exclude=dairy");
    expect(lastCallUrl).toContain("cuisine=Indian");
    expect(lastCallUrl).toContain("slot=dinner");
  });

  it("navigates across pages via pagination controls", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      mode: "search",
      page: 1,
      pageSize: 6,
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input) => {
        const url = new URL(String(input), "http://localhost");
        const parsedQuery = parseCatalogSearchParams(url.searchParams);
        const result = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, parsedQuery);
        return Promise.resolve(
          new Response(JSON.stringify(result), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      });

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^next$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Showing 7–12 of 15 Recipes/i)).toBeInTheDocument();
    });
    expect(String(fetchSpy.mock.calls.at(-1)?.[0] ?? "")).toContain("page=2");
  });

  it("renders a clear empty state with Reset filters and handles API errors gracefully", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      mode: "search",
      page: 1,
      pageSize: 6,
    });
    const emptyResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      query: "nonexistent-dish-xyz",
      page: 1,
      pageSize: 6,
    });

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: "Catalog service unavailable" } }),
          { status: 500, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(emptyResult), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(initialResult), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
      />,
    );

    await user.type(
      screen.getByLabelText(/search catalog/i),
      "nonexistent-dish-xyz",
    );
    await user.click(screen.getByRole("button", { name: /^search$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /catalog service unavailable/i,
    );

    await user.click(screen.getByRole("button", { name: /retry/i }));

    expect(
      await screen.findByText(/no catalog recipes match/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /reset filters/i }));

    await waitFor(() => {
      expect(screen.getByText("Berry Overnight Oats")).toBeInTheDocument();
    });
  });

  it("prompts guests to sign in when clicking Save and lets signed-in users save and unsave with feedback", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      mode: "search",
      page: 1,
      pageSize: 6,
    });

    const { unmount } = render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
        isAuthenticated={false}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /save berry overnight oats/i }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/sign in to save recipes/i);
    expect(
      screen.getByRole("link", { name: /^sign in$/i }),
    ).toHaveAttribute("href", "/login?next=%2Fcatalog");
    unmount();

    const oatsId = BASELINE_CATALOG_RECIPES[0].id;
    const savedCopy = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "saved-copy-oats",
      ownerId: "user-1",
      source: "saved_copy" as const,
      isPublic: false,
      sourceRecipeId: oatsId,
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ recipe: savedCopy }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ deletedId: "saved-copy-oats" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
        isAuthenticated={true}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /save berry overnight oats/i }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      /saved "berry overnight oats" to your cookbook/i,
    );
    expect(
      screen.getByRole("button", { name: /saved berry overnight oats/i }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(
      screen.getByRole("button", { name: /saved berry overnight oats/i }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      /removed "berry overnight oats" from your cookbook/i,
    );
    expect(
      screen.getByRole("button", { name: /save berry overnight oats/i }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("displays Published Recipe badge and author attribution on Catalog cards even when nutrition is present", () => {
    const publishedCommunity = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "community-ada-1",
      ownerId: "user-ada",
      source: "custom" as const,
      isPublic: true,
      authorName: "Chef Ada",
      title: "Ada Herb Flatbread",
      createdAt: "2026-11-30T00:00:00.000Z",
    };
    const initialResult = queryCatalogRecipes([publishedCommunity], {
      page: 1,
      pageSize: 6,
    });

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
      />,
    );

    expect(screen.getByText("Published Recipe")).toBeInTheDocument();
    expect(screen.getByText("By Chef Ada")).toBeInTheDocument();
    expect(screen.getByText(/290 kcal \/ serving/i)).toBeInTheDocument();
  });

  it("windows pagination buttons with ellipsis when totalPages exceeds 7", () => {
    const baseResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      page: 1,
      pageSize: 6,
    });
    const pagedResult = {
      ...baseResult,
      mode: "search" as const,
      page: 10,
      total: 150,
      totalPages: 25,
    };

    render(
      <CatalogBrowser
        initialResult={pagedResult}
        initialQuery={normalizeCatalogQuery({ page: 10, pageSize: 6 })}
      />,
    );

    const nav = screen.getByRole("navigation", { name: /catalog pagination/i });
    expect(nav).toHaveTextContent("…");

    for (const expectedPage of ["Page 1", "Page 9", "Page 10", "Page 11", "Page 25"]) {
      expect(
        screen.getByRole("button", { name: expectedPage }),
      ).toBeInTheDocument();
    }

    for (const hiddenPage of ["Page 2", "Page 15", "Page 24"]) {
      expect(
        screen.queryByRole("button", { name: hiddenPage }),
      ).not.toBeInTheDocument();
    }
  });

  it("closes dietary filter popover on outside pointerdown, keeps view toggle visible on mobile, and applies 44px/16px ergonomics", async () => {
    const user = userEvent.setup();
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      mode: "search",
      page: 1,
      pageSize: 6,
    });

    render(
      <div>
        <div data-testid="outside-area">Outside</div>
        <CatalogBrowser
          initialResult={initialResult}
          initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
        />
      </div>,
    );

    const searchInput = screen.getByLabelText(/search catalog/i);
    expect(searchInput.className).toContain("text-base");

    const dietaryBtn = screen.getByRole("button", { name: /dietary tags/i });
    await user.click(dietaryBtn);
    expect(dietaryBtn).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("group", { name: /dietary options/i }),
    ).toBeInTheDocument();

    // Outside pointerdown (touch/pen/mouse) closes the dietary dropdown
    const outside = screen.getByTestId("outside-area");
    outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await waitFor(() => {
      expect(dietaryBtn).toHaveAttribute("aria-expanded", "false");
    });

    // View toggle is accessible on mobile (not hidden below sm)
    const gridViewBtn = screen.getByRole("button", { name: /grid view/i });
    const listViewBtn = screen.getByRole("button", { name: /list view/i });
    expect(gridViewBtn.parentElement?.className).not.toContain("hidden");
    expect(gridViewBtn.className).toContain("h-11");
    expect(listViewBtn.className).toContain("h-11");

    // Card Save & View actions have 44px mobile touch targets
    const saveBtn = screen.getByRole("button", {
      name: /save berry overnight oats/i,
    });
    expect(saveBtn.className).toContain("min-h-11");
    const viewLinks = screen.getAllByRole("link", { name: /^view$/i });
    expect(viewLinks[0].className).toContain("min-h-11");
  });
});
