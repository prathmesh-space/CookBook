import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "@/lib/domain/types";
import {
  clampServings,
  formatCulinaryAmount,
  formatScaledAmount,
  scaleIngredients,
} from "@/lib/recipes/scaling";

describe("Recipe serving scaling", () => {
  it("scales ingredient amounts proportionally and avoids floating-point artifacts", () => {
    const ingredients: RecipeIngredient[] = [
      { name: "rolled oats", amount: 1, unit: "cup" },
      { name: "plain yogurt", amount: 0.75, unit: "cup" },
      { name: "olive oil", amount: 0.1, unit: "tbsp" },
    ];

    const doubled = scaleIngredients(ingredients, 2, 4);
    expect(doubled).toEqual([
      {
        name: "rolled oats",
        unit: "cup",
        baseAmount: 1,
        scaledAmount: 2,
        formattedAmount: "2",
      },
      {
        name: "plain yogurt",
        unit: "cup",
        baseAmount: 0.75,
        scaledAmount: 1.5,
        formattedAmount: "1.5",
      },
      {
        name: "olive oil",
        unit: "tbsp",
        baseAmount: 0.1,
        scaledAmount: 0.2,
        formattedAmount: "0.2",
      },
    ]);

    const tripled = scaleIngredients(ingredients, 2, 3);
    expect(tripled[2].scaledAmount).toBe(0.15);
    expect(tripled[2].formattedAmount).toBe("0.15");

    // Originals remain untouched
    expect(ingredients[0].amount).toBe(1);
  });

  it("rounds repeating fractions cleanly for display and clamps non-positive servings", () => {
    const ingredients: RecipeIngredient[] = [
      { name: "garlic cloves", amount: 1, unit: "clove" },
    ];

    const oneThird = scaleIngredients(ingredients, 3, 1);
    expect(oneThird[0].scaledAmount).toBe(0.33);
    expect(oneThird[0].formattedAmount).toBe("0.33");

    expect(formatScaledAmount(2.0)).toBe("2");
    expect(formatScaledAmount(1.25)).toBe("1.25");
    expect(formatScaledAmount(0.5)).toBe("0.5");

    expect(clampServings(0)).toBe(1);
    expect(clampServings(-4)).toBe(1);
    expect(clampServings(NaN)).toBe(1);
    expect(clampServings(3.6)).toBe(4);
    expect(clampServings(100)).toBe(24);
  });
});

describe("Culinary fraction formatting", () => {
  it("formats standard non-metric fractions and mixed numbers", () => {
    expect(formatCulinaryAmount(0.25, "cup")).toBe("1/4");
    expect(formatCulinaryAmount(0.33, "clove")).toBe("1/3");
    expect(formatCulinaryAmount(0.5, "tsp")).toBe("1/2");
    expect(formatCulinaryAmount(0.67, "cup")).toBe("2/3");
    expect(formatCulinaryAmount(0.75, "cup")).toBe("3/4");
    expect(formatCulinaryAmount(1.5, "cup")).toBe("1 1/2");
    expect(formatCulinaryAmount(2.125, "tbsp")).toBe("2 1/8");
    expect(formatCulinaryAmount(0.98, "cup")).toBe("1");
    expect(formatCulinaryAmount(0.5, "")).toBe("1/2");
  });

  it("falls back to clean decimals for off-grid amounts and metric units", () => {
    expect(formatCulinaryAmount(0.2, "tbsp")).toBe("0.2");
    expect(formatCulinaryAmount(0.15, "tsp")).toBe("0.15");
    expect(formatCulinaryAmount(1.5, "g")).toBe("1.5");
    expect(formatCulinaryAmount(0.5, "kg")).toBe("0.5");
    expect(formatCulinaryAmount(250.25, "ml")).toBe("250.25");
    expect(formatCulinaryAmount(1.5, "L")).toBe("1.5");
    expect(formatCulinaryAmount(0, "cup")).toBe("0");
    expect(formatCulinaryAmount(NaN, "cup")).toBe("0");
  });
});
