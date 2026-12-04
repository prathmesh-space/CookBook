import { describe, expect, it } from "vitest";
import {
  MAX_RECIPE_IMAGE_BYTES,
  parseRecipeAuthorDraft,
  parseRecipeAuthorInput,
  validateRecipeImageUpload,
} from "@/lib/recipes/authoring";

describe("Recipe authoring validation and normalization", () => {
  it("normalizes a complete custom Recipe payload with sequential steps and deduplicated tags", () => {
    const result = parseRecipeAuthorInput({
      title: "  Herbed Lemon Chickpea Pasta  ",
      summary: "  Bright weeknight pasta with roasted chickpeas.  ",
      cuisines: ["  Mediterranean ", "mediterranean", "Italian"],
      mealSlots: ["dinner", "lunch", "dinner"],
      dietTags: ["Vegetarian", "High Protein", "vegetarian"],
      intolerances: ["Gluten", "gluten"],
      servings: 4,
      prepMinutes: 25,
      cookMinutes: 15,
      imageUrl: "/api/recipe-images/user-1/cover.png",
      sourceUrl: null,
      ingredients: [
        { name: "  chickpeas  ", amount: 2, unit: " cups ", usdaFdcId: 173757 },
        { name: "olive oil", amount: 1.5, unit: "tbsp" },
      ],
      instructions: [
        { stepNumber: 9, text: "  Roast chickpeas with olive oil.  " },
        { stepNumber: 2, text: "Toss with warm pasta and lemon." },
      ],
      nutritionPerServing: {
        calories: 420,
        proteinG: 16.5,
        carbsG: 58,
        fatG: 12,
        sugarG: 4,
        source: "manual",
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data).toEqual({
      title: "Herbed Lemon Chickpea Pasta",
      summary: "Bright weeknight pasta with roasted chickpeas.",
      cuisines: ["Mediterranean", "Italian"],
      mealSlots: ["dinner", "lunch"],
      dietTags: ["vegetarian", "high-protein"],
      intolerances: ["gluten"],
      servings: 4,
      prepMinutes: 25,
      cookMinutes: 15,
      imageUrl: "/api/recipe-images/user-1/cover.png",
      sourceUrl: null,
      ingredients: [
        { name: "chickpeas", amount: 2, unit: "cups", usdaFdcId: 173757 },
        { name: "olive oil", amount: 1.5, unit: "tbsp" },
      ],
      instructions: [
        { stepNumber: 1, text: "Roast chickpeas with olive oil." },
        { stepNumber: 2, text: "Toss with warm pasta and lemon." },
      ],
      nutritionPerServing: {
        calories: 420,
        proteinG: 16.5,
        carbsG: 58,
        fatG: 12,
        sugarG: 4,
        source: "manual",
      },
    });
  });

  it("rejects invalid servings, negative prep time, empty ingredients/steps, unsafe image URLs, and negative macros with per-path field errors", () => {
    const draft = parseRecipeAuthorDraft({
      title: "A",
      summary: "",
      cuisines: [],
      mealSlots: [],
      dietTags: [],
      intolerances: [],
      servings: 0,
      prepMinutes: -5,
      cookMinutes: 1500,
      imageUrl: "javascript:alert(1)",
      ingredients: [{ name: "  ", amount: 0, unit: "cup" }],
      instructions: [{ stepNumber: 1, text: "   " }],
      nutritionPerServing: {
        calories: -10,
        proteinG: 10,
        carbsG: -1,
        fatG: 5,
        sugarG: 2,
        source: "manual",
      },
    });

    expect(draft.ok).toBe(false);
    if (draft.ok) return;

    expect(draft.fieldErrors["title"]).toBeDefined();
    expect(draft.fieldErrors["servings"]).toBeDefined();
    expect(draft.fieldErrors["prepMinutes"]).toBeDefined();
    expect(draft.fieldErrors["cookMinutes"]).toBeDefined();
    expect(draft.fieldErrors["imageUrl"]).toBeDefined();
    expect(draft.fieldErrors["ingredients.0.name"]).toBeDefined();
    expect(draft.fieldErrors["ingredients.0.amount"]).toBeDefined();
    expect(draft.fieldErrors["instructions.0.text"]).toBeDefined();
    expect(draft.fieldErrors["nutritionPerServing.calories"]).toBeDefined();
    expect(draft.fieldErrors["nutritionPerServing.carbsG"]).toBeDefined();
  });

  it("validates recipe cover image MIME types, magic bytes, and size limits", () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const validPng = validateRecipeImageUpload({
      fileName: "Cover Photo.PNG",
      contentType: "image/png",
      bytes: pngHeader,
    });
    expect(validPng).toEqual({
      ok: true,
      data: {
        contentType: "image/png",
        extension: "png",
        bytes: pngHeader,
      },
    });

    const spoofedSvg = validateRecipeImageUpload({
      fileName: "evil.png",
      contentType: "image/png",
      bytes: new TextEncoder().encode("<svg onload=alert(1)></svg>"),
    });
    expect(spoofedSvg).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });

    const oversized = validateRecipeImageUpload({
      fileName: "huge.jpg",
      contentType: "image/jpeg",
      bytes: new Uint8Array(MAX_RECIPE_IMAGE_BYTES + 1),
    });
    expect(oversized).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });
  });
});
