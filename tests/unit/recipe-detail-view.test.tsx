import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RecipeDetailView } from "@/components/recipes/RecipeDetailView";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";

describe("RecipeDetailView", () => {
  it("renders cover photo, metadata, steps, and per-serving nutrition", () => {
    const oats = BASELINE_CATALOG_RECIPES[0];
    render(<RecipeDetailView recipe={oats} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Berry Overnight Oats" }),
    ).toBeInTheDocument();

    const image = screen.getByRole("img", { name: "Berry Overnight Oats" });
    expect(image).toHaveAttribute("src", "/images/recipes/berry-overnight-oats.svg");

    expect(screen.getByText(/10 min/i)).toBeInTheDocument();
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
    expect(screen.getByText(/1\.5 cup plain yogurt/i)).toBeInTheDocument();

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
});
