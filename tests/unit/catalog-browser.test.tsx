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

  it("renders initial Catalog cards, filter controls, and pagination", () => {
    const initialResult = queryCatalogRecipes(BASELINE_CATALOG_RECIPES, {
      page: 1,
      pageSize: 6,
    });

    render(
      <CatalogBrowser
        initialResult={initialResult}
        initialQuery={normalizeCatalogQuery({ page: 1, pageSize: 6 })}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Catalog" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Showing 1–6 of 15 Recipes/i)).toBeInTheDocument();

    const oatsLink = screen.getByRole("link", {
      name: "Berry Overnight Oats",
    });
    expect(oatsLink).toHaveAttribute(
      "href",
      `/catalog/${BASELINE_CATALOG_RECIPES[0].id}`,
    );

    expect(
      screen.getByRole("navigation", { name: /catalog pagination/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /previous/i })).toBeDisabled();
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
});
