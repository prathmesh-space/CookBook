import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TodaysMealsCommandCenter } from "@/components/home/TodaysMealsCommandCenter";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { NutritionGoal, PlannedMeal } from "@/lib/domain/types";
import { toLocalDateString } from "@/lib/planner/meal-plan";

const localToday = toLocalDateString(new Date());

const sampleGoal: NutritionGoal = {
  userId: "user-1",
  calories: 2000,
  proteinG: 150,
  carbsG: 225,
  fatG: 65,
  sugarG: 50,
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const sampleMeals: PlannedMeal[] = [
  {
    id: "meal-1",
    userId: "user-1",
    planDate: localToday,
    mealSlot: "breakfast",
    recipeId: BASELINE_CATALOG_RECIPES[0].id,
    servingsMultiplier: 1,
    recipe: BASELINE_CATALOG_RECIPES[0],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "meal-2",
    userId: "user-1",
    planDate: localToday,
    mealSlot: "dinner",
    recipeId: "custom-recipe-1",
    servingsMultiplier: 1.5,
    recipe: {
      ...BASELINE_CATALOG_RECIPES[2],
      id: "custom-recipe-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      title: "Family Skillet Salmon",
    },
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

describe("TodaysMealsCommandCenter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Today's Meals, Nutrition Goal progress, and owner vs Catalog recipe links", () => {
    render(
      <TodaysMealsCommandCenter
        initialMeals={sampleMeals}
        initialServerDate={localToday}
        nutritionGoal={sampleGoal}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: /today's meals/i }),
    ).toBeInTheDocument();

    // 290 * 1 + 460 * 1.5 = 980 kcal
    expect(screen.getByText("980 / 2000 kcal")).toBeInTheDocument();

    const breakfastLink = screen.getByRole("link", {
      name: /berry overnight oats/i,
    });
    expect(breakfastLink).toHaveAttribute(
      "href",
      `/catalog/${BASELINE_CATALOG_RECIPES[0].id}`,
    );

    const customDinnerLink = screen.getByRole("link", {
      name: /family skillet salmon/i,
    });
    expect(customDinnerLink).toHaveAttribute(
      "href",
      "/cookbook/custom-recipe-1",
    );

    expect(
      screen.getByRole("link", { name: /schedule lunch in meal planner/i }),
    ).toHaveAttribute("href", "/planner?slot=lunch");

    expect(
      screen.getByRole("link", { name: /ai chef/i }),
    ).toHaveAttribute("href", "/ai-chef");

    // Recipe titles should wrap cleanly on mobile instead of truncating
    expect(breakfastLink.className).not.toContain("truncate");
    expect(customDinnerLink.className).not.toContain("truncate");
  });

  it("syncs Today's Meals to the browser local calendar date when server UTC date differs", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ meals: sampleMeals.slice(0, 1) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <TodaysMealsCommandCenter
        initialMeals={[]}
        initialServerDate="1999-01-01"
        nutritionGoal={null}
      />,
    );

    expect(
      screen.getByText(/no daily nutrition goal saved yet/i),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/planner?startDate=${localToday}&endDate=${localToday}`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    expect(
      await screen.findByRole("link", { name: /berry overnight oats/i }),
    ).toBeInTheDocument();
  });
});
