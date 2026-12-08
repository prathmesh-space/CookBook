import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HealthDashboard } from "@/components/health/HealthDashboard";
import type { NutritionGoal, PlannedMeal, Recipe } from "@/lib/domain/types";

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "recipe-1",
    ownerId: "user-1",
    source: "custom",
    isPublic: false,
    title: "Chickpea Salad",
    summary: "Protein-rich salad",
    cuisines: ["Mediterranean"],
    mealSlots: ["lunch"],
    dietTags: ["vegan"],
    intolerances: [],
    servings: 2,
    prepMinutes: 15,
    imageUrl: null,
    ingredients: [{ name: "chickpeas", amount: 1, unit: "cup" }],
    instructions: [{ stepNumber: 1, text: "Toss and serve." }],
    nutritionPerServing: {
      calories: 400,
      proteinG: 20,
      carbsG: 50,
      fatG: 10,
      sugarG: 5,
      source: "manual",
    },
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeMeal(overrides: Partial<PlannedMeal> = {}): PlannedMeal {
  return {
    id: "meal-1",
    userId: "user-1",
    planDate: "2026-12-01",
    mealSlot: "lunch",
    recipeId: "recipe-1",
    servingsMultiplier: 1.5,
    recipe: makeRecipe(),
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("HealthDashboard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("pre-populates saved goals including zero, compares scaled meals with missing nutrition safely, and saves updated goals", async () => {
    const user = userEvent.setup();

    let currentGoal: NutritionGoal = {
      userId: "user-1",
      calories: 1800,
      proteinG: 120,
      carbsG: 200,
      fatG: 0,
      sugarG: 0,
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const meals: PlannedMeal[] = [
      makeMeal({
        id: "m1",
        planDate: "2026-12-01",
        servingsMultiplier: 1.5,
      }),
      makeMeal({
        id: "m2",
        planDate: "2026-12-01",
        mealSlot: "snack",
        servingsMultiplier: 1,
        recipe: makeRecipe({
          id: "recipe-no-macros",
          title: "Mystery Tea",
          nutritionPerServing: null,
        }),
      }),
    ];

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";

        if (url.startsWith("/api/nutrition-goals") && method === "GET") {
          return new Response(JSON.stringify({ goal: currentGoal }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/nutrition-goals") && method === "PUT") {
          const body = JSON.parse(String(init?.body)) as Omit<
            NutritionGoal,
            "userId" | "updatedAt"
          >;
          currentGoal = {
            userId: "user-1",
            ...body,
            updatedAt: "2026-12-01T01:00:00.000Z",
          };
          return new Response(JSON.stringify({ goal: currentGoal }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/planner?") && method === "GET") {
          return new Response(JSON.stringify({ meals }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: { message: "Not found" } }), {
          status: 404,
        });
      });

    render(<HealthDashboard initialDate="2026-12-01" />);

    // Pre-populated values including explicit 0 for fat & sugar
    await waitFor(() => {
      expect(screen.getByLabelText(/calories \(kcal\)/i)).toHaveValue(1800);
    });
    expect(screen.getByLabelText(/protein \(g\)/i)).toHaveValue(120);
    expect(screen.getByLabelText(/carbohydrates \(g\)/i)).toHaveValue(200);
    expect(screen.getByLabelText(/fat \(g\)/i)).toHaveValue(0);
    expect(screen.getByLabelText(/sugar \(g\)/i)).toHaveValue(0);

    // Scaled meal totals (1.5 * 400 = 600 kcal, 30g protein, 75g carbs, 15g fat, 7.5g sugar)
    expect(screen.getByText(/600 kcal/i)).toBeInTheDocument();
    expect(screen.getByText(/30g/i)).toBeInTheDocument();
    expect(screen.getByText(/1 scheduled meal lacks cached nutrition data/i)).toBeInTheDocument();

    // Update goal to negative is rejected cleanly
    const caloriesInput = screen.getByLabelText(/calories \(kcal\)/i);
    await user.clear(caloriesInput);
    await user.type(caloriesInput, "-50");
    await user.click(screen.getByRole("button", { name: /save nutrition goals/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/0 or greater/i);
    });

    // Save valid updated goal including zero sugar
    await user.clear(caloriesInput);
    await user.type(caloriesInput, "2100");
    await user.click(screen.getByRole("button", { name: /save nutrition goals/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/nutrition goals saved/i);
    });

    expect(
      fetchSpy.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/nutrition-goals" && init?.method === "PUT",
      ),
    ).toBe(true);
    expect(screen.getByText(/2100 kcal target/i)).toBeInTheDocument();
  });

  it("renders Health date inputs, mode toggles, presets, and Nutrition Goal controls at 44px/16px mobile ergonomics", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/api/nutrition-goals")) {
        return Promise.resolve(
          new Response(JSON.stringify({ goal: null }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ meals: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });

    render(<HealthDashboard initialDate="2026-04-06" />);

    for (const name of ["Single day", "Date range", "Today", "Last 7 days", "This month"]) {
      expect(screen.getByRole("button", { name }).className).toContain("min-h-11");
    }

    const dateInput = screen.getByLabelText(/^date$/i);
    expect(dateInput.className).toContain("text-base");
    expect(dateInput.className).toContain("min-h-11");
    expect(dateInput.className).toContain("min-w-0");

    const caloriesInput = await screen.findByLabelText(/calories \(kcal\)/i);
    expect(caloriesInput.className).toContain("text-base");
    expect(caloriesInput.className).toContain("min-h-11");
  });
});
