import { describe, expect, it, vi } from "vitest";
import {
  createFixtureCulinaryProvider,
  createGeminiRecipeGenerator,
  createPexelsStockPhotoProvider,
} from "@/lib/nutrition/providers";
import {
  aiChefRequestSchema,
  buildAiChefPrompt,
  parseAiChefModelOutput,
  resolveAiCoverImageUrl,
  FALLBACK_AI_COVER_IMAGE,
} from "@/lib/recipes/ai-chef";

describe("AI Chef prompt building, Zod validation, and cover fallback", () => {
  it("validates AI Chef request constraints and builds a structured prompt with Cookbook inspirations", () => {
    const parsed = aiChefRequestSchema.safeParse({
      mealSlot: "dinner",
      pantryIngredients: ["chickpeas", "spinach", "lemon"],
      dietTags: ["vegetarian", "high-protein"],
      macroTargets: {
        maxCalories: 550,
        minProteinG: 25,
      },
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const prompt = buildAiChefPrompt({
      request: parsed.data,
      cookbookInspirations: [
        {
          title: "Red Lentil Dahl",
          cuisines: ["Indian"],
          dietTags: ["vegan", "gluten-free"],
        },
      ],
      profileDietaryPreferences: ["nut-free"],
    });

    expect(prompt).toContain("dinner");
    expect(prompt).toContain("chickpeas, spinach, lemon");
    expect(prompt).toContain("vegetarian, high-protein");
    expect(prompt).toContain("nut-free");
    expect(prompt).toContain("maxCalories: 550");
    expect(prompt).toContain("minProteinG: 25");
    expect(prompt).toContain("Red Lentil Dahl");
    expect(prompt).toContain("inspirationReasoning");
  });

  it("parses valid JSON (including fenced JSON) and normalizes ingredients and instructions", () => {
    const raw = `\`\`\`json
{
  "title": "Lemon Chickpea Skillet",
  "summary": "A bright 20-minute dinner.",
  "cuisines": ["Mediterranean"],
  "mealSlots": ["dinner"],
  "dietTags": ["Vegetarian", "Gluten Free"],
  "servings": 2,
  "prepMinutes": 20,
  "cookMinutes": 15,
  "inspirationReasoning": "Inspired by your love of warm spiced legumes.",
  "imageSearchQuery": "lemon chickpea spinach skillet",
  "ingredients": [
    { "name": "Chickpeas", "amount": 240, "unit": "g" },
    { "name": "Spinach", "amount": 60, "unit": "g" }
  ],
  "instructions": [
    { "stepNumber": 1, "text": "Warm olive oil in a skillet." },
    { "stepNumber": 2, "text": "Saute chickpeas and spinach with lemon." }
  ]
}
\`\`\``;

    const result = parseAiChefModelOutput(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.title).toBe("Lemon Chickpea Skillet");
    expect(result.data.servings).toBe(2);
    expect(result.data.prepMinutes).toBe(20);
    expect(result.data.cookMinutes).toBe(15);
    expect(result.data.dietTags).toEqual(["vegetarian", "gluten-free"]);
    expect(result.data.instructions).toEqual([
      { stepNumber: 1, text: "Warm olive oil in a skillet." },
      { stepNumber: 2, text: "Saute chickpeas and spinach with lemon." },
    ]);
  });

  it("returns explicit validation_error for malformed JSON or missing required fields", () => {
    const badJson = parseAiChefModelOutput("{not valid json");
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.error.code).toBe("validation_error");
      expect(badJson.error.message).toMatch(/invalid recipe/i);
    }

    const missingSteps = parseAiChefModelOutput(
      JSON.stringify({
        title: "Incomplete Dish",
        servings: 2,
        ingredients: [{ name: "Oats", amount: 50, unit: "g" }],
        instructions: [],
      }),
    );
    expect(missingSteps.ok).toBe(false);
    if (!missingSteps.ok) {
      expect(missingSteps.error.code).toBe("validation_error");
    }
  });

  it("falls back to safe placeholder image when stock photo URL is missing or unsafe", () => {
    expect(resolveAiCoverImageUrl(null)).toBe(FALLBACK_AI_COVER_IMAGE);
    expect(resolveAiCoverImageUrl("javascript:alert(1)")).toBe(
      FALLBACK_AI_COVER_IMAGE,
    );
    expect(
      resolveAiCoverImageUrl("https://images.pexels.com/photos/123/food.jpeg"),
    ).toBe("https://images.pexels.com/photos/123/food.jpeg");
  });
});


describe("CulinaryProviders Gemini, stock photo, and fixture adapters", () => {
  it("calls Gemini REST API with header auth (no key in URL) and returns model text", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"title":"Fixture Dish"}' }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const generate = createGeminiRecipeGenerator({
      apiKey: "secret-gemini-key",
      fetchFn: fetchSpy,
    });

    const output = await generate("Make a dinner recipe");
    expect(output).toBe('{"title":"Fixture Dish"}');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).not.toContain("secret-gemini-key");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "secret-gemini-key",
    );
  });

  it("falls back to Vertex AI Express Mode endpoint for AQ. keys when AI Studio rejects the key", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "API key not valid" } }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: '{"title":"Vertex Dish"}' }] } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const generate = createGeminiRecipeGenerator({
      apiKey: "AQ.express-key",
      fetchFn: fetchSpy,
    });

    const output = await generate("Make a dinner recipe");
    expect(output).toBe('{"title":"Vertex Dish"}');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      "generativelanguage.googleapis.com",
    );
    expect(String(fetchSpy.mock.calls[1][0])).toContain(
      "aiplatform.googleapis.com/v1/publishers/google/models/",
    );
  });

  it("fetches stock cover photo from Pexels and returns null on empty or failed response", async () => {
    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          photos: [
            { src: { large: "https://images.pexels.com/photos/1/large.jpg" } },
          ],
        }),
        { status: 200 },
      ),
    );

    const searchOk = createPexelsStockPhotoProvider({
      apiKey: "pexels-key",
      fetchFn: okFetch,
    });
    await expect(searchOk("chickpea bowl")).resolves.toBe(
      "https://images.pexels.com/photos/1/large.jpg",
    );

    const emptyFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ photos: [] }), { status: 200 }),
    );
    const searchEmpty = createPexelsStockPhotoProvider({
      apiKey: "pexels-key",
      fetchFn: emptyFetch,
    });
    await expect(searchEmpty("unknown dish")).resolves.toBeNull();
  });

  it("fixture provider generates valid Zod-parseable AI recipes and safe cover images", async () => {
    const provider = createFixtureCulinaryProvider();
    expect(provider.generateAiRecipe).toBeDefined();
    expect(provider.searchStockPhoto).toBeDefined();

    const raw = await provider.generateAiRecipe!("Meal Slot: breakfast");
    const parsed = parseAiChefModelOutput(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.mealSlots).toContain("breakfast");
      expect(parsed.data.ingredients.length).toBeGreaterThan(0);
      expect(parsed.data.instructions.length).toBeGreaterThan(0);
    }

    const cover = await provider.searchStockPhoto!("overnight oats");
    expect(resolveAiCoverImageUrl(cover)).toMatch(/^\/images\/recipes\//);
  });
});
