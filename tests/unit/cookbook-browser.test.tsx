import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookbookBrowser } from "@/components/cookbook/CookbookBrowser";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { Recipe } from "@/lib/domain/types";
import {
  normalizeCookbookQuery,
  queryCookbookRecipes,
} from "@/lib/recipes/cookbook";

function makeCookbookFixtures(): Recipe[] {
  return [
    {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "saved-1",
      ownerId: "user-1",
      source: "saved_copy",
      isPublic: false,
      sourceRecipeId: BASELINE_CATALOG_RECIPES[0].id,
      authorName: "CookBook Test Kitchen",
      title: "Berry Overnight Oats",
      isFavorite: false,
      updatedAt: "2026-11-28T00:00:00.000Z",
    },
    {
      ...BASELINE_CATALOG_RECIPES[1],
      id: "custom-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      sourceRecipeId: null,
      authorName: "Chef Ada",
      title: "Ada Chickpea Herb Bowl",
      isFavorite: true,
      updatedAt: "2026-11-27T00:00:00.000Z",
    },
    {
      ...BASELINE_CATALOG_RECIPES[4],
      id: "ai-1",
      ownerId: "user-1",
      source: "ai",
      isPublic: false,
      sourceRecipeId: null,
      authorName: "AI Chef",
      title: "AI Ginger Tofu Stir-Fry",
      isFavorite: false,
      updatedAt: "2026-11-26T00:00:00.000Z",
    },
  ];
}

describe("CookbookBrowser", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("unifies saved, custom, and AI recipes with source counts, attribution, and zero legacy cart actions", () => {
    const recipes = makeCookbookFixtures();
    const initialResult = queryCookbookRecipes(recipes);

    render(
      <CookbookBrowser
        initialResult={initialResult}
        initialQuery={normalizeCookbookQuery()}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Cookbook" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /new recipe/i }),
    ).toHaveAttribute("href", "/cookbook/new");
    expect(screen.getByRole("link", { name: "Berry Overnight Oats" })).toHaveAttribute(
      "href",
      "/cookbook/saved-1",
    );
    expect(screen.getByText("Ada Chickpea Herb Bowl")).toBeInTheDocument();
    expect(screen.getByText("AI Ginger Tofu Stir-Fry")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /all recipes \(3\)/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /saved \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /custom \(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ai chef \(1\)/i })).toBeInTheDocument();

    expect(screen.getByText(/by cookbook test kitchen/i)).toBeInTheDocument();
    expect(screen.getByText(/by chef ada/i)).toBeInTheDocument();

    // Dead legacy Cart actions must be completely absent
    expect(screen.queryByText(/add to cart/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cart/i })).not.toBeInTheDocument();
  });

  it("filters by source, search, and favorites, and updates UI on favorite toggle and removal", async () => {
    const user = userEvent.setup();
    let recipes = makeCookbookFixtures();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input, init) => {
        const url = new URL(String(input), "http://localhost");
        const method = init?.method ?? "GET";

        if (method === "PATCH" && url.pathname.startsWith("/api/cookbook/")) {
          const id = url.pathname.split("/").pop()!;
          const body = JSON.parse(String(init?.body)) as { isFavorite: boolean };
          recipes = recipes.map((r) =>
            r.id === id ? { ...r, isFavorite: body.isFavorite } : r,
          );
          const updated = recipes.find((r) => r.id === id)!;
          return Promise.resolve(
            new Response(JSON.stringify({ recipe: updated }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        }

        if (method === "DELETE" && url.pathname.startsWith("/api/cookbook/")) {
          const id = url.pathname.split("/").pop()!;
          recipes = recipes.filter((r) => r.id !== id);
          return Promise.resolve(
            new Response(JSON.stringify({ deletedId: id }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        }

        const sourceParam = (url.searchParams.get("source") ?? "all") as
          | "all"
          | "saved_copy"
          | "custom"
          | "ai";
        const result = queryCookbookRecipes(recipes, {
          query: url.searchParams.get("q") ?? "",
          source: sourceParam,
          favoritesOnly: url.searchParams.get("favorites") === "1",
        });
        return Promise.resolve(
          new Response(JSON.stringify(result), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      });

    render(
      <CookbookBrowser
        initialResult={queryCookbookRecipes(recipes)}
        initialQuery={normalizeCookbookQuery()}
      />,
    );

    // Filter by AI Chef
    await user.click(screen.getByRole("button", { name: /ai chef \(1\)/i }));
    await waitFor(() => {
      expect(screen.getByText("AI Ginger Tofu Stir-Fry")).toBeInTheDocument();
      expect(screen.queryByText("Berry Overnight Oats")).not.toBeInTheDocument();
    });

    // Toggle favorite on AI recipe
    await user.click(
      screen.getByRole("button", { name: /favorite ai ginger tofu stir-fry/i }),
    );
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/favorited/i);
    });

    // Filter favorites + search
    await user.click(screen.getByRole("button", { name: /all recipes/i }));
    await user.click(screen.getByRole("checkbox", { name: /favorites only/i }));
    await user.type(screen.getByLabelText(/search cookbook/i), "tofu");
    await user.click(screen.getByRole("button", { name: /^search$/i }));

    await waitFor(() => {
      expect(screen.getByText("AI Ginger Tofu Stir-Fry")).toBeInTheDocument();
      expect(
        screen.queryByText("Ada Chickpea Herb Bowl"),
      ).not.toBeInTheDocument();
    });

    // Remove the AI recipe
    await user.click(
      screen.getByRole("button", { name: /remove ai ginger tofu stir-fry/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByText(/no cookbook recipes match your current filters/i),
      ).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalled();
  });

  it("shows a sign-in link when a Cookbook mutation returns 401 unauthorized", async () => {
    const user = userEvent.setup();
    const recipes = makeCookbookFixtures();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "unauthorized", message: "Sign in to update favorite recipes." },
        }),
        { status: 401, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <CookbookBrowser
        initialResult={queryCookbookRecipes(recipes)}
        initialQuery={normalizeCookbookQuery()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /favorite berry overnight oats/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/sign in/i);
    expect(screen.getByRole("link", { name: /^sign in$/i })).toHaveAttribute(
      "href",
      "/login?next=%2Fcookbook",
    );
  });

  it("toggles Publish/Unpublish on custom and AI cards while hiding publish controls for saved copies", async () => {
    const user = userEvent.setup();
    let recipes = makeCookbookFixtures();

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = new URL(String(input), "http://localhost");
      const method = init?.method ?? "GET";

      if (method === "PATCH" && url.pathname.startsWith("/api/cookbook/")) {
        const id = url.pathname.split("/").pop()!;
        const body = JSON.parse(String(init?.body)) as { isPublic: boolean };
        recipes = recipes.map((r) =>
          r.id === id ? { ...r, isPublic: body.isPublic } : r,
        );
        const updated = recipes.find((r) => r.id === id)!;
        return Promise.resolve(
          new Response(JSON.stringify({ recipe: updated }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      }

      return Promise.resolve(
        new Response(JSON.stringify(queryCookbookRecipes(recipes)), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });

    render(
      <CookbookBrowser
        initialResult={queryCookbookRecipes(recipes)}
        initialQuery={normalizeCookbookQuery()}
      />,
    );

    // Saved copy has no publish button
    expect(
      screen.queryByRole("button", { name: /publish berry overnight oats/i }),
    ).not.toBeInTheDocument();

    // Custom and AI recipes do have Publish buttons
    const publishCustomBtn = screen.getByRole("button", {
      name: /^publish ada chickpea herb bowl$/i,
    });
    expect(publishCustomBtn).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", {
        name: /^publish ai ginger tofu stir-fry$/i,
      }),
    ).toBeInTheDocument();

    await user.click(publishCustomBtn);

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /published "ada chickpea herb bowl" to the public catalog/i,
      );
    });
    expect(
      screen.getByRole("button", {
        name: /^unpublish ada chickpea herb bowl$/i,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Published Recipe")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: /^unpublish ada chickpea herb bowl$/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /unpublished "ada chickpea herb bowl" from the public catalog/i,
      );
    });
    expect(screen.queryByText("Published Recipe")).not.toBeInTheDocument();
  });

  it("renders 44px mobile touch targets on Favorites only toggle and isolates card link overlay from footer actions", () => {
    const recipes = makeCookbookFixtures();

    render(
      <CookbookBrowser
        initialResult={queryCookbookRecipes(recipes)}
        initialQuery={normalizeCookbookQuery()}
      />,
    );

    const favoritesToggleLabel = screen
      .getByRole("checkbox", { name: /favorites only/i })
      .closest("label");
    expect(favoritesToggleLabel?.className).toContain("min-h-11");

    const cardLink = screen.getByRole("link", {
      name: "Ada Chickpea Herb Bowl",
    });
    const cardBody = cardLink.closest("div.relative");
    expect(cardBody).not.toBeNull();
    const favoriteBtn = screen.getByRole("button", {
      name: /favorite.*ada chickpea herb bowl/i,
    });
    expect(cardBody).not.toContainElement(favoriteBtn);
  });
});
