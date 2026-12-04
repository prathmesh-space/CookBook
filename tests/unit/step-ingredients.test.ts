import { describe, expect, it } from "vitest";
import { scaleIngredients } from "@/lib/recipes/scaling";
import { matchStepIngredients } from "@/lib/recipes/step-ingredients";

describe("matchStepIngredients", () => {
  it("matches scaled ingredients to step text deterministically using culinary formatting", () => {
    const scaled = scaleIngredients(
      [
        { name: "rolled oats", amount: 1, unit: "cup" },
        { name: "plain yogurt", amount: 0.75, unit: "cup" },
        { name: "mixed berries", amount: 1, unit: "cup" },
        { name: "chia seeds", amount: 2, unit: "tbsp" },
      ],
      2,
      1,
    );

    const step1 = matchStepIngredients(
      "Whisk rolled oats, plain yogurt, and chia seeds in a bowl.",
      scaled,
    );

    expect(step1).toEqual([
      {
        index: 0,
        name: "rolled oats",
        amountLabel: "1/2 cup",
        displayLabel: "1/2 cup · rolled oats",
      },
      {
        index: 1,
        name: "plain yogurt",
        amountLabel: "3/8 cup",
        displayLabel: "3/8 cup · plain yogurt",
      },
      {
        index: 3,
        name: "chia seeds",
        amountLabel: "1 tbsp",
        displayLabel: "1 tbsp · chia seeds",
      },
    ]);
  });

  it("handles prep descriptors, plurals, and multi-word ingredients without false positives", () => {
    const scaled = scaleIngredients(
      [
        { name: "extra-virgin olive oil", amount: 2, unit: "tbsp" },
        { name: "sesame oil", amount: 1, unit: "tsp" },
        { name: "garlic powder", amount: 1, unit: "tsp" },
        { name: "fresh garlic cloves", amount: 3, unit: "" },
        { name: "red bell pepper, diced", amount: 1, unit: "" },
        { name: "cherry tomatoes", amount: 200, unit: "g" },
      ],
      2,
      4,
    );

    const matched = matchStepIngredients(
      "Heat olive oil in a pan. Add the bell pepper, tomato, and minced garlic clove; cook olive oil and garlic gently.",
      scaled,
    );

    expect(matched.map((item) => item.name)).toEqual([
      "extra-virgin olive oil",
      "fresh garlic cloves",
      "red bell pepper, diced",
      "cherry tomatoes",
    ]);
    expect(matched[0]?.displayLabel).toBe("4 tbsp · extra-virgin olive oil");
    expect(matched[3]?.displayLabel).toBe("400 g · cherry tomatoes");
  });

  it("returns an empty array when step text is empty or matches no ingredients", () => {
    const scaled = scaleIngredients(
      [{ name: "rolled oats", amount: 1, unit: "cup" }],
      1,
      1,
    );

    expect(matchStepIngredients("", scaled)).toEqual([]);
    expect(matchStepIngredients("Preheat oven to 180C.", scaled)).toEqual([]);
  });
});
