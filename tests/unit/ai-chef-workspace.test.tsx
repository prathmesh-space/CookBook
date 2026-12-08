import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiChefWorkspace } from "@/components/ai-chef/AiChefWorkspace";

describe("AiChefWorkspace", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("submits Meal Slot, pantry ingredients, dietary tags, and macro targets, renders the draft, and saves to Cookbook", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            recipe: {
              title: "Lemon Herb Chickpea Bowl",
              summary: "Protein-rich chickpeas tossed with baby spinach.",
              cuisines: ["Mediterranean"],
              mealSlots: ["lunch"],
              dietTags: ["vegan", "gluten-free"],
              intolerances: [],
              servings: 2,
              prepMinutes: 15,
              cookMinutes: 20,
              imageUrl: "/images/recipes/chickpea-herb-bowl.svg",
              inspirationReasoning:
                "Built for a bright midday lunch with fast pantry ingredients.",
              ingredients: [
                { name: "Chickpeas", amount: 240, unit: "g", usdaFdcId: 173757 },
                { name: "Spinach", amount: 80, unit: "g", usdaFdcId: 168462 },
              ],
              instructions: [
                { stepNumber: 1, text: "Warm chickpeas with olive oil." },
                { stepNumber: 2, text: "Fold in fresh spinach and serve." },
              ],
              nutritionPerServing: {
                calories: 210,
                proteinG: 11.5,
                carbsG: 32.0,
                fatG: 3.5,
                sugarG: 4.0,
                source: "usda",
              },
            },
            nutritionMeta: {
              resolvedIngredients: [
                { index: 0, fdcId: 173757, description: "Chickpeas" },
              ],
              unresolvedIngredients: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            recipe: {
              id: "ai-recipe-1",
              title: "Lemon Herb Chickpea Bowl",
              source: "ai",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(<AiChefWorkspace initialDietaryPreferences={["vegan"]} />);

    await user.click(screen.getByRole("button", { name: "Lunch" }));
    await user.type(
      screen.getByLabelText(/pantry ingredients/i),
      "chickpeas, spinach",
    );
    await user.type(screen.getByLabelText(/max calories/i), "500");

    await user.click(screen.getByRole("button", { name: /generate recipe/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Lemon Herb Chickpea Bowl" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText(/Built for a bright midday lunch/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Prep 15m · Cook 20m · Total 35m"),
    ).toBeInTheDocument();
    expect(screen.getByText("Warm chickpeas with olive oil.")).toBeInTheDocument();
    expect(screen.getByText(/210 kcal/i)).toBeInTheDocument();

    const [, generateInit] = fetchSpy.mock.calls[0];
    const generateBody = JSON.parse(String(generateInit?.body));
    expect(generateBody).toEqual({
      mealSlot: "lunch",
      pantryIngredients: ["chickpeas", "spinach"],
      dietTags: ["vegan"],
      macroTargets: { maxCalories: 500 },
    });

    await user.click(
      screen.getByRole("button", { name: /save to cookbook/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: /view in cookbook/i }),
      ).toHaveAttribute("href", "/cookbook/ai-recipe-1");
    });

    const [, saveInit] = fetchSpy.mock.calls[1];
    const saveBody = JSON.parse(String(saveInit?.body));
    expect(saveBody.source).toBe("ai");
    expect(saveBody.imageUrl).toBe("/images/recipes/chickpea-herb-bowl.svg");
  });

  it("displays an error alert when the AI Chef endpoint returns a failure", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "validation_error",
            message: "AI Chef returned an invalid recipe format. Please try again.",
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<AiChefWorkspace />);
    await user.click(screen.getByRole("button", { name: /generate recipe/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /invalid recipe format/i,
      );
    });
  });

  it("spaces generated ingredient rows without collision and fits macro targets on 320px phones", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          recipe: {
            title: "Herbed Chickpea Skillet",
            summary: "Quick skillet.",
            cuisines: ["Mediterranean"],
            mealSlots: ["dinner"],
            dietTags: ["vegan"],
            intolerances: [],
            servings: 2,
            prepMinutes: 10,
            cookMinutes: 15,
            imageUrl: null,
            inspirationReasoning: "Matches pantry.",
            ingredients: [
              {
                name: "Extra-virgin cold-pressed olive oil",
                amount: 2,
                unit: "tbsp",
              },
            ],
            instructions: [{ stepNumber: 1, text: "Saute gently." }],
            nutritionPerServing: {
              calories: 320,
              proteinG: 12,
              carbsG: 35,
              fatG: 14,
              sugarG: 3,
              source: "usda",
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<AiChefWorkspace />);

    expect(screen.getByRole("button", { name: "Dinner" }).className).toContain(
      "min-h-11",
    );
    expect(screen.getByRole("button", { name: "vegan" }).className).toContain(
      "min-h-11",
    );

    const macroGrid = screen
      .getByLabelText(/max calories/i)
      .closest("div.grid");
    expect(macroGrid?.className).toContain("grid-cols-1");

    await user.click(screen.getByRole("button", { name: /generate recipe/i }));

    const ingName = await screen.findByText(
      "Extra-virgin cold-pressed olive oil",
    );
    const ingRow = ingName.closest("li");
    expect(ingRow?.className).toContain("gap-2");
    expect(ingName.className).toContain("min-w-0");
    const ingQty = screen.getByText("2 tbsp");
    expect(ingQty.className).toContain("shrink-0");
  });
});
