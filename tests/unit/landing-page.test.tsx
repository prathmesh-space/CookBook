import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/page";

describe("Landing page", () => {
  it("renders CookBook masthead, Catalog search, Open Recipe Book, and Catalog & Feed discovery", async () => {
    render(await HomePage());

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /cookbook, open on the counter/i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("search", { name: /search catalog recipes/i }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /more in the catalog/i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /from the feed/i,
      }),
    ).toBeInTheDocument();

    // Redundant Kitchen Index nav and fake guest menu are removed
    expect(screen.queryByText(/kitchen index/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/today's menu/i)).not.toBeInTheDocument();

    // Hero dish appears in the Open Recipe Book, deduplicated from More in the Catalog
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /berry overnight oats/i,
      }),
    ).toBeInTheDocument();
  });

  it("lets visitors switch Meal Slots, cycle dishes, and scale ingredients live", async () => {
    const user = userEvent.setup();
    render(await HomePage());

    const lunchTab = screen.getByRole("tab", { name: /^lunch$/i });
    await user.click(lunchTab);
    expect(lunchTab).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /mediterranean chickpea herb bowl/i,
      }),
    ).toBeInTheDocument();

    // Base servings = 2, cooked chickpeas = 2 cups & baby spinach = 2 cups.
    expect(screen.getAllByText("2 cups")).toHaveLength(2);
    await user.click(
      screen.getByRole("button", { name: /increase servings/i }),
    );
    expect(screen.getAllByText("3 cups")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: /^reset$/i }));
    expect(screen.getAllByText("2 cups")).toHaveLength(2);

    const nextDishButton = screen.getByRole("button", { name: /next dish/i });
    await user.click(nextDishButton);
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: /avocado & poached egg sourdough toast/i,
      }),
    ).toBeInTheDocument();
  });

  it("renders spotlight Meal Slot tabs in a horizontally scrollable row and 2x2 mobile nutrition grid", async () => {
    render(await HomePage());

    const tablist = screen.getByRole("tablist", {
      name: /filter spotlight dish by meal slot/i,
    });
    expect(tablist.className).toContain("flex-nowrap");
    expect(tablist.className).toContain("overflow-x-auto");

    const tabs = screen.getAllByRole("tab");
    for (const tab of tabs) {
      expect(tab.className).toContain("shrink-0");
    }

    const caloriesTerm = screen.getByText("Calories");
    const nutritionDl = caloriesTerm.closest("dl");
    expect(nutritionDl).not.toBeNull();
    expect(nutritionDl?.className).toContain("grid-cols-2");
    expect(nutritionDl?.className).toContain("sm:grid-cols-4");
  });
});
