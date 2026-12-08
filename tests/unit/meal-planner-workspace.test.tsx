import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MealPlannerWorkspace } from "@/components/planner/MealPlannerWorkspace";
import type { PlannedMeal, Recipe } from "@/lib/domain/types";

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "recipe-custom-1",
    ownerId: "user-1",
    source: "custom",
    isPublic: false,
    title: "Custom Chickpea Curry",
    summary: "Spiced chickpeas",
    cuisines: ["Indian"],
    mealSlots: ["dinner"],
    dietTags: ["vegan"],
    intolerances: [],
    servings: 2,
    prepMinutes: 25,
    imageUrl: null,
    ingredients: [{ name: "chickpeas", amount: 1, unit: "cup" }],
    instructions: [{ stepNumber: 1, text: "Simmer chickpeas." }],
    nutritionPerServing: {
      calories: 300,
      proteinG: 12,
      carbsG: 42,
      fatG: 8,
      sugarG: 5,
      source: "manual",
    },
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
    ...overrides,
  };
}

function makeMeal(overrides: Partial<PlannedMeal> = {}): PlannedMeal {
  return {
    id: "meal-1",
    userId: "user-1",
    planDate: "2026-12-01",
    mealSlot: "lunch",
    recipeId: "recipe-custom-1",
    servingsMultiplier: 1,
    recipe: makeRecipe(),
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("MealPlannerWorkspace", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads meals, lets user select a date range and schedule a recipe, update servings, and remove a meal", async () => {
    const user = userEvent.setup();
    const customRecipe = makeRecipe();
    const catalogRecipe = makeRecipe({
      id: "catalog-1",
      ownerId: null,
      source: "curated",
      isPublic: true,
      title: "Catalog Berry Oatmeal",
      mealSlots: ["breakfast"],
      nutritionPerServing: {
        calories: 250,
        proteinG: 9,
        carbsG: 40,
        fatG: 5,
        sugarG: 8,
        source: "estimated",
      },
    });
    const initialMeal = makeMeal();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";

        if (url.startsWith("/api/planner?") && method === "GET") {
          return new Response(JSON.stringify({ meals: [initialMeal] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/cookbook") && method === "GET") {
          return new Response(
            JSON.stringify({
              items: [customRecipe],
              counts: { all: 1, savedCopy: 0, custom: 1, ai: 0, favorites: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.startsWith("/api/catalog") && method === "GET") {
          return new Response(
            JSON.stringify({
              items: [catalogRecipe],
              totalCount: 1,
              page: 1,
              pageSize: 24,
              totalPages: 1,
              facets: { diets: [], intolerances: [], cuisines: [], mealSlots: [] },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "/api/planner" && method === "POST") {
          const body = JSON.parse(String(init?.body)) as {
            planDates: string[];
            mealSlot: "breakfast" | "lunch" | "dinner" | "snack";
            recipeId: string;
            servingsMultiplier: number;
          };
          const created = body.planDates.map((d, idx) =>
            makeMeal({
              id: `new-meal-${idx}`,
              planDate: d,
              mealSlot: body.mealSlot,
              recipeId: body.recipeId,
              servingsMultiplier: body.servingsMultiplier,
              recipe: catalogRecipe,
            }),
          );
          return new Response(JSON.stringify({ meals: created }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === `/api/planner/${initialMeal.id}` && method === "PATCH") {
          const body = JSON.parse(String(init?.body)) as {
            servingsMultiplier?: number;
          };
          return new Response(
            JSON.stringify({
              meal: {
                ...initialMeal,
                servingsMultiplier: body.servingsMultiplier ?? 1,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === `/api/planner/${initialMeal.id}` && method === "DELETE") {
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ error: { message: "Unhandled" } }), {
          status: 404,
        });
      });

    render(<MealPlannerWorkspace initialDate="2026-12-01" />);

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: "Custom Chickpea Curry" }),
      ).toBeInTheDocument();
    });

    // Update existing meal servings multiplier
    await user.click(screen.getByRole("button", { name: /edit/i }));
    const multiplierInput = screen.getByLabelText(/edit servings multiplier/i);
    await user.clear(multiplierInput);
    await user.type(multiplierInput, "2");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/600 kcal/i).length).toBeGreaterThan(0);
    });

    // Switch to Date range mode and pick 2026-12-01 to 2026-12-03
    await user.click(screen.getByRole("button", { name: /date range/i }));
    await user.click(screen.getByRole("button", { name: /2026-12-01/i }));
    await user.click(screen.getByRole("button", { name: /2026-12-03/i }));

    await user.click(screen.getByRole("button", { name: "Dinner" }));
    await user.click(screen.getByRole("button", { name: /^catalog$/i }));

    const scheduleBtn = screen.getByRole("button", {
      name: /schedule catalog berry oatmeal/i,
    });
    await user.click(scheduleBtn);

    await waitFor(() => {
      const postCall = fetchSpy.mock.calls.find(
        ([url, init]) => url === "/api/planner" && init?.method === "POST",
      );
      expect(postCall).toBeTruthy();
      const payload = JSON.parse(String(postCall?.[1]?.body));
      expect(payload.planDates).toEqual([
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
      ]);
      expect(payload.mealSlot).toBe("dinner");
      expect(payload.recipeId).toBe("catalog-1");
    });

    // Remove the initial meal
    await user.click(
      screen.getByRole("button", { name: /remove custom chickpea curry/i }),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: /remove custom chickpea curry/i }),
      ).not.toBeInTheDocument();
    });
  });

  it("displays Nutrition Goal comparison in Calendar summary and lets user edit goals inline", async () => {
    const user = userEvent.setup();
    const initialMeal = makeMeal({ servingsMultiplier: 2 });
    let savedGoal = {
      userId: "user-1",
      calories: 1000,
      proteinG: 50,
      carbsG: 120,
      fatG: 30,
      sugarG: 0,
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.startsWith("/api/planner?") && method === "GET") {
        return new Response(JSON.stringify({ meals: [initialMeal] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("/api/cookbook") && method === "GET") {
        return new Response(
          JSON.stringify({
            items: [],
            counts: { all: 0, savedCopy: 0, custom: 0, ai: 0, favorites: 0 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith("/api/catalog") && method === "GET") {
        return new Response(
          JSON.stringify({
            items: [],
            totalCount: 0,
            page: 1,
            pageSize: 24,
            totalPages: 0,
            facets: { diets: [], intolerances: [], cuisines: [], mealSlots: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/nutrition-goals" && method === "GET") {
        return new Response(JSON.stringify({ goal: savedGoal }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/nutrition-goals" && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as typeof savedGoal;
        savedGoal = { ...savedGoal, ...body };
        return new Response(JSON.stringify({ goal: savedGoal }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: { message: "Unhandled" } }), {
        status: 404,
      });
    });

    render(<MealPlannerWorkspace initialDate="2026-12-01" />);

    await waitFor(() => {
      expect(screen.getByText(/1000 kcal target/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/over by 10g/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /manage goals/i }));
    const sugarInput = screen.getByLabelText(/sugar \(g\)/i);
    expect(sugarInput).toHaveValue(0);

    await user.clear(sugarInput);
    await user.type(sugarInput, "20");
    await user.click(
      screen.getByRole("button", { name: /save nutrition goals/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/^20g target$/i)).toBeInTheDocument();
    });
  });

  it("pushes scheduled Meals for the selected Calendar date range to the Grocery List", async () => {
    const user = userEvent.setup();
    const initialMeal = makeMeal();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";

        if (url.startsWith("/api/planner?") && method === "GET") {
          return new Response(JSON.stringify({ meals: [initialMeal] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/cookbook") && method === "GET") {
          return new Response(
            JSON.stringify({
              items: [],
              counts: { all: 0, savedCopy: 0, custom: 0, ai: 0, favorites: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.startsWith("/api/catalog") && method === "GET") {
          return new Response(
            JSON.stringify({
              items: [],
              totalCount: 0,
              page: 1,
              pageSize: 24,
              totalPages: 0,
              facets: { diets: [], intolerances: [], cuisines: [], mealSlots: [] },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "/api/nutrition-goals" && method === "GET") {
          return new Response(JSON.stringify({ goal: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/grocery-list" && method === "POST") {
          return new Response(
            JSON.stringify({
              items: [],
              addedCount: 1,
              updatedCount: 0,
              mealCount: 1,
            }),
            { status: 201, headers: { "Content-Type": "application/json" } },
          );
        }

        return new Response(JSON.stringify({ error: { message: "Unhandled" } }), {
          status: 404,
        });
      });

    render(<MealPlannerWorkspace initialDate="2026-12-01" />);

    const addBtn = await screen.findByRole("button", {
      name: /add to grocery list/i,
    });
    await waitFor(() => expect(addBtn).toBeEnabled());

    await user.click(addBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/grocery-list",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            mode: "meal_plan",
            startDate: "2026-12-01",
            endDate: "2026-12-01",
          }),
        }),
      );
    });
    expect(
      await screen.findByText(/added ingredients from 1 scheduled meal/i),
    ).toBeInTheDocument();
  });

  it("defaults to a 7-day Week view with calorie totals, week stepping, and an expandable Month view toggle on mobile viewports", async () => {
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

    const customRecipe = makeRecipe();
    const initialMeal = makeMeal();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";

        if (url.startsWith("/api/planner?") && method === "GET") {
          return new Response(JSON.stringify({ meals: [initialMeal] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/cookbook") && method === "GET") {
          return new Response(
            JSON.stringify({
              items: [customRecipe],
              counts: { all: 1, savedCopy: 0, custom: 1, ai: 0, favorites: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.startsWith("/api/catalog") && method === "GET") {
          return new Response(
            JSON.stringify({
              items: [],
              totalCount: 0,
              page: 1,
              pageSize: 24,
              totalPages: 0,
              facets: { diets: [], intolerances: [], cuisines: [], mealSlots: [] },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === "/api/nutrition-goals" && method === "GET") {
          return new Response(JSON.stringify({ goal: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/planner" && method === "POST") {
          const body = JSON.parse(String(init?.body)) as {
            planDates: string[];
            mealSlot: "breakfast" | "lunch" | "dinner" | "snack";
            recipeId: string;
            servingsMultiplier: number;
          };
          const created = body.planDates.map((d, idx) =>
            makeMeal({
              id: `range-meal-${idx}`,
              planDate: d,
              mealSlot: body.mealSlot,
              recipeId: body.recipeId,
              servingsMultiplier: body.servingsMultiplier,
              recipe: customRecipe,
            }),
          );
          return new Response(JSON.stringify({ meals: created }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ error: { message: "Unhandled" } }), {
          status: 404,
        });
      });

    render(<MealPlannerWorkspace initialDate="2026-12-01" />);

    // Defaults to Week view on < md
    expect(await screen.findByText("Nov 29 – Dec 5, 2026")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /2026-12-01, 1 scheduled meal, 300 kcal/i }),
    ).toBeInTheDocument();
    // Day 2026-12-15 is outside the current week so not rendered yet
    expect(
      screen.queryByRole("button", { name: /^2026-12-15/i }),
    ).not.toBeInTheDocument();

    // Selected-day agenda shows the scheduled meal
    expect(screen.getByLabelText(/selected day agenda/i)).toHaveTextContent(
      "Custom Chickpea Curry",
    );

    // Step to next week and back
    await user.click(screen.getByRole("button", { name: /next week/i }));
    expect(screen.getByText("Dec 6 – 12, 2026")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /previous week/i }));
    expect(screen.getByText("Nov 29 – Dec 5, 2026")).toBeInTheDocument();

    // Expand Month view and schedule a Date range
    await user.click(screen.getByRole("button", { name: /month view/i }));
    expect(screen.getByText("December 2026")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /date range/i }));
    await user.click(screen.getByRole("button", { name: /^2026-12-15/i }));
    await user.click(screen.getByRole("button", { name: /^2026-12-16/i }));
    await user.click(screen.getByRole("button", { name: "Dinner" }));
    await user.click(
      screen.getByRole("button", { name: /schedule custom chickpea curry/i }),
    );

    await waitFor(() => {
      const postCall = fetchSpy.mock.calls.find(
        ([url, init]) => url === "/api/planner" && init?.method === "POST",
      );
      expect(postCall).toBeTruthy();
      const payload = JSON.parse(String(postCall?.[1]?.body));
      expect(payload.planDates).toEqual(["2026-12-15", "2026-12-16"]);
    });

    // Can switch back to Week view
    await user.click(screen.getByRole("button", { name: /week view/i }));
    expect(screen.getByText("Dec 13 – 19, 2026")).toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
