import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroceryListWorkspace } from "@/components/grocery/GroceryListWorkspace";
import type { GroceryItem } from "@/lib/domain/types";

function makeItem(overrides: Partial<GroceryItem> = {}): GroceryItem {
  return {
    id: "item-1",
    userId: "user-1",
    name: "rolled oats",
    amount: 2,
    unit: "cup",
    checked: false,
    sourceRecipeId: "recipe-1",
    sourceDateRange: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("GroceryListWorkspace", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads items, adds manual items, checks/unchecks items, clears checked items, deletes items, and generates from Meal Plan", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    const initialOats = makeItem();
    const manualTowels = makeItem({
      id: "item-manual",
      name: "Paper towels",
      amount: null,
      unit: "",
      sourceRecipeId: null,
    });
    const planSpinach = makeItem({
      id: "item-spinach",
      name: "baby spinach",
      amount: 3,
      unit: "cup",
      sourceRecipeId: null,
      sourceDateRange: "2026-12-01..2026-12-07",
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";

        if (url === "/api/grocery-list" && method === "GET") {
          return new Response(JSON.stringify({ items: [initialOats] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/grocery-list" && method === "POST") {
          const body = JSON.parse(String(init?.body)) as {
            mode: string;
            name?: string;
          };
          if (body.mode === "manual") {
            return new Response(
              JSON.stringify({
                items: [initialOats, manualTowels],
                addedCount: 1,
                updatedCount: 0,
              }),
              { status: 201, headers: { "Content-Type": "application/json" } },
            );
          }
          if (body.mode === "meal_plan") {
            return new Response(
              JSON.stringify({
                items: [initialOats, manualTowels, planSpinach],
                addedCount: 1,
                updatedCount: 0,
                mealCount: 2,
              }),
              { status: 201, headers: { "Content-Type": "application/json" } },
            );
          }
        }
        if (url === `/api/grocery-list/${initialOats.id}` && method === "PATCH") {
          const body = JSON.parse(String(init?.body)) as { checked: boolean };
          return new Response(
            JSON.stringify({ item: { ...initialOats, checked: body.checked } }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "/api/grocery-list" && method === "DELETE") {
          return new Response(JSON.stringify({ deletedCount: 1 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (
          url === `/api/grocery-list/${manualTowels.id}` &&
          method === "DELETE"
        ) {
          return new Response(JSON.stringify({ deletedId: manualTowels.id }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ error: { message: "Unexpected" } }), {
          status: 500,
        });
      });

    render(<GroceryListWorkspace initialDate="2026-12-01" />);

    expect(await screen.findByText(/2 cup rolled oats/i)).toBeInTheDocument();
    expect(screen.getByText(/1 to buy · 0 checked/i)).toBeInTheDocument();

    // Add manual item
    await user.type(screen.getByLabelText(/item name/i), "Paper towels");
    await user.click(screen.getByRole("button", { name: /^add item$/i }));
    expect(await screen.findByText("Paper towels")).toBeInTheDocument();

    // Generate from Meal Plan
    await user.click(screen.getByRole("button", { name: /next 7 days/i }));
    await user.click(
      screen.getByRole("button", { name: /add from meal plan/i }),
    );
    expect(await screen.findByText(/3 cup baby spinach/i)).toBeInTheDocument();

    // Check off rolled oats, uncheck it, then check it again
    const oatsCheckbox = screen.getByRole("checkbox", {
      name: /rolled oats/i,
    });
    await user.click(oatsCheckbox);
    await waitFor(() => {
      expect(screen.getByText(/2 to buy · 1 checked/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("checkbox", { name: /rolled oats/i }));
    await waitFor(() => {
      expect(screen.getByText(/3 to buy · 0 checked/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("checkbox", { name: /rolled oats/i }));
    await waitFor(() => {
      expect(screen.getByText(/2 to buy · 1 checked/i)).toBeInTheDocument();
    });

    // Clear checked items
    await user.click(screen.getByRole("button", { name: /clear checked/i }));
    await waitFor(() => {
      expect(screen.queryByText(/2 cup rolled oats/i)).not.toBeInTheDocument();
    });

    // Delete individual item
    await user.click(
      screen.getByRole("button", { name: /delete paper towels/i }),
    );
    await waitFor(() => {
      expect(screen.queryByText("Paper towels")).not.toBeInTheDocument();
    });
    expect(screen.getByText(/3 cup baby spinach/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("renders non-metric fractional amounts as kitchen fractions while keeping metric amounts decimal", async () => {
    const yogurt = makeItem({
      id: "item-yogurt",
      name: "plain yogurt",
      amount: 0.75,
      unit: "cup",
    });
    const oil = makeItem({
      id: "item-oil",
      name: "olive oil",
      amount: 1.5,
      unit: "tbsp",
    });
    const oatsMetric = makeItem({
      id: "item-oats-g",
      name: "rolled oats",
      amount: 150.5,
      unit: "g",
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [yogurt, oil, oatsMetric] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<GroceryListWorkspace initialDate="2026-12-01" />);

    expect(
      await screen.findByText(/3\/4 cup plain yogurt/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 1\/2 tbsp olive oil/i)).toBeInTheDocument();
    expect(screen.getByText(/150\.5 g rolled oats/i)).toBeInTheDocument();
  });

  it("renders Shopping Checklist before collapsible Import from Meal Plan with compact quick-add on mobile viewports", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );

    const initialOats = makeItem();
    const planSpinach = makeItem({
      id: "item-spinach",
      name: "baby spinach",
      amount: 3,
      unit: "cup",
      sourceRecipeId: null,
      sourceDateRange: "2026-12-01..2026-12-07",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url === "/api/grocery-list" && method === "GET") {
        return new Response(JSON.stringify({ items: [initialOats] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/grocery-list" && method === "POST") {
        return new Response(
          JSON.stringify({
            items: [initialOats, planSpinach],
            addedCount: 1,
            updatedCount: 0,
            mealCount: 1,
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ error: { message: "Unexpected" } }), {
        status: 500,
      });
    });

    render(<GroceryListWorkspace initialDate="2026-12-01" />);

    expect(await screen.findByText(/2 cup rolled oats/i)).toBeInTheDocument();

    // Quick-add is present and Import from Meal Plan is collapsed by default
    expect(screen.getByLabelText(/item name/i)).toBeInTheDocument();
    const importToggle = screen.getByRole("button", {
      name: /import from meal plan/i,
    });
    expect(importToggle).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("button", { name: /add from meal plan/i }),
    ).not.toBeInTheDocument();

    // Shopping Checklist appears before Import from Meal Plan in DOM order
    const checklistHeading = screen.getByText(/shopping checklist/i);
    expect(
      checklistHeading.compareDocumentPosition(importToggle) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Delete button does not use 32px h-8 w-8 override
    const deleteBtn = screen.getByRole("button", { name: /delete rolled oats/i });
    expect(deleteBtn.className).not.toContain("h-8");
    expect(deleteBtn.className).toContain("h-11");

    // Expand Import from Meal Plan and generate items
    await user.click(importToggle);
    expect(importToggle).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: /next 7 days/i }));
    await user.click(
      screen.getByRole("button", { name: /add from meal plan/i }),
    );
    expect(await screen.findByText(/3 cup baby spinach/i)).toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
