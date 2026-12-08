import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecipeAuthorForm } from "@/components/cookbook/RecipeAuthorForm";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type { Recipe } from "@/lib/domain/types";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

describe("RecipeAuthorForm", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    pushMock.mockReset();
    refreshMock.mockReset();
  });

  it("shows inline validation errors when submitting missing required fields or negative manual macros", async () => {
    const user = userEvent.setup();
    render(<RecipeAuthorForm mode="create" />);

    await user.click(screen.getByRole("button", { name: /save recipe/i }));

    expect(
      await screen.findByText(/title must be at least 2 characters/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ingredient name is required/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/step instructions cannot be empty/i),
    ).toBeInTheDocument();

    const caloriesInput = screen.getByLabelText(/calories \(kcal\)/i);
    await user.type(caloriesInput, "-50");
    await user.tab();

    expect(await screen.findByText(/must be 0 or greater/i)).toBeInTheDocument();
    expect(caloriesInput).toHaveAttribute("aria-invalid", "true");
  });

  it("supports USDA ingredient autocomplete, cover photo upload, auto-computed nutrition, manual macro override, and create submit", async () => {
    const user = userEvent.setup();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = new URL(String(input), "http://localhost");

        if (url.pathname === "/api/nutrition/search") {
          return new Response(
            JSON.stringify({
              foods: [
                {
                  fdcId: 173904,
                  description: "Oats, rolled, regular and quick, dry",
                  dataType: "SR Legacy",
                  nutrientsPer100g: {
                    calories: 379,
                    proteinG: 13.2,
                    carbsG: 67.7,
                    fatG: 6.5,
                    sugarG: 1,
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        if (url.pathname === "/api/cookbook/image" && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              imageUrl: "/api/recipe-images/user-1/cover.png",
            }),
            { status: 201, headers: { "content-type": "application/json" } },
          );
        }

        if (url.pathname === "/api/nutrition/compute" && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              nutritionPerServing: {
                calories: 190,
                proteinG: 6.6,
                carbsG: 33.9,
                fatG: 3.3,
                sugarG: 0.5,
                source: "usda",
              },
              resolvedIngredients: [
                {
                  index: 0,
                  fdcId: 173904,
                  description: "Oats, rolled, regular and quick, dry",
                },
              ],
              unresolvedIngredients: [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        if (url.pathname === "/api/cookbook" && init?.method === "POST") {
          const payload = JSON.parse(String(init.body));
          return new Response(
            JSON.stringify({
              recipe: {
                ...BASELINE_CATALOG_RECIPES[0],
                id: "custom-new-1",
                ownerId: "user-1",
                source: "custom",
                isPublic: false,
                ...payload,
              } satisfies Recipe,
            }),
            { status: 201, headers: { "content-type": "application/json" } },
          );
        }

        throw new Error(`Unexpected fetch: ${url.pathname}`);
      });

    render(<RecipeAuthorForm mode="create" />);

    await user.type(screen.getByLabelText(/^title$/i), "Warm Oat Porridge");
    await user.type(
      screen.getByLabelText(/^summary$/i),
      "Creamy morning oats cooked gently.",
    );
    await user.type(screen.getByLabelText(/cuisines/i), "American");
    await user.click(screen.getByRole("checkbox", { name: "Breakfast" }));
    await user.click(screen.getByRole("checkbox", { name: "Vegetarian" }));

    const prepInput = screen.getByLabelText(/prep time/i);
    await user.clear(prepInput);
    await user.type(prepInput, "15");

    const cookInput = screen.getByLabelText(/cook time/i);
    await user.clear(cookInput);
    await user.type(cookInput, "20");

    const servingsInput = screen.getByLabelText(/^servings$/i);
    await user.clear(servingsInput);
    await user.type(servingsInput, "2");

    // Upload cover image
    const fileInput = screen.getByLabelText(/cover photo/i);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "porridge.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(
      await screen.findByRole("status"),
    ).toHaveTextContent(/cover photo uploaded/i);

    // Search and select USDA ingredient via accessible combobox/listbox
    const ingName = screen.getByLabelText(/ingredient 1 name/i);
    await user.type(ingName, "oats");
    const option = await screen.findByRole("option", {
      name: /oats, rolled, regular and quick, dry/i,
    });
    await user.click(option);
    expect(ingName).toHaveValue("Oats, rolled, regular and quick, dry");

    const ingAmount = screen.getByLabelText(/ingredient 1 amount/i);
    await user.clear(ingAmount);
    await user.type(ingAmount, "100");
    const ingUnit = screen.getByLabelText(/ingredient 1 unit/i);
    await user.clear(ingUnit);
    await user.type(ingUnit, "g");

    // Add step
    await user.type(
      screen.getByLabelText(/^step 1$/i),
      "Simmer oats with water until creamy.",
    );

    // Compute USDA nutrition and review, then override calories manually
    await user.click(
      screen.getByRole("button", { name: /calculate usda nutrition/i }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/calories \(kcal\)/i)).toHaveValue(190);
    });
    expect(screen.getByText(/computed per-serving nutrition/i)).toBeInTheDocument();

    const calField = screen.getByLabelText(/calories \(kcal\)/i);
    await user.clear(calField);
    await user.type(calField, "215");
    expect(screen.getByText(/manual override/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /save recipe/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith(
        "/cookbook/custom-new-1?notice=created",
      );
      expect(refreshMock).toHaveBeenCalled();
    });

    const postCall = fetchSpy.mock.calls.find(
      ([u, opts]) =>
        String(u).endsWith("/api/cookbook") && opts?.method === "POST",
    );
    expect(postCall).toBeDefined();
    const sentBody = JSON.parse(String(postCall![1]?.body));
    expect(sentBody.prepMinutes).toBe(15);
    expect(sentBody.cookMinutes).toBe(20);
    expect(sentBody.ingredients[0].usdaFdcId).toBe(173904);
    expect(sentBody.imageUrl).toBe("/api/recipe-images/user-1/cover.png");
    expect(sentBody.nutritionPerServing).toEqual({
      calories: 215,
      proteinG: 6.6,
      carbsG: 33.9,
      fatG: 3.3,
      sugarG: 0.5,
      source: "manual",
    });
  });

  it("prefills existing Recipe fields in edit mode and submits PATCH /api/cookbook/[id]", async () => {
    const user = userEvent.setup();
    const existing: Recipe = {
      ...BASELINE_CATALOG_RECIPES[0],
      id: "custom-edit-1",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      title: "Original Oats",
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          recipe: { ...existing, title: "Updated Oats" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(<RecipeAuthorForm mode="edit" initialRecipe={existing} />);

    const titleInput = screen.getByLabelText(/^title$/i);
    expect(titleInput).toHaveValue("Original Oats");
    await user.clear(titleInput);
    await user.type(titleInput, "Updated Oats");

    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith(
        "/cookbook/custom-edit-1?notice=updated",
      );
    });
  });

  it("prefills variation draft in create mode and includes sourceRecipeId on POST /api/cookbook", async () => {
    const user = userEvent.setup();
    const original = BASELINE_CATALOG_RECIPES[0];
    const variationDraft: Recipe = {
      ...original,
      id: "",
      ownerId: "user-1",
      source: "custom",
      isPublic: false,
      sourceRecipeId: original.id,
      title: `${original.title} (Variation)`,
      cookMinutes: 15,
      isFavorite: false,
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            recipe: {
              ...variationDraft,
              id: "variation-created-1",
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      );

    render(<RecipeAuthorForm mode="create" initialRecipe={variationDraft} />);

    expect(screen.getByLabelText(/^title$/i)).toHaveValue(
      `${original.title} (Variation)`,
    );
    expect(screen.getByLabelText(/cook time \(minutes\)/i)).toHaveValue(15);

    await user.click(screen.getByRole("button", { name: /save recipe/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith(
        "/cookbook/variation-created-1?notice=created",
      );
    });

    const postCall = fetchSpy.mock.calls.find(
      ([u, opts]) =>
        String(u).endsWith("/api/cookbook") && opts?.method === "POST",
    );
    expect(postCall).toBeDefined();
    const sentBody = JSON.parse(String(postCall![1]?.body));
    expect(sentBody.sourceRecipeId).toBe(original.id);
    expect(sentBody.cookMinutes).toBe(15);
  });

  it("prefills imported draft from sessionStorage and preserves source=imported and sourceUrl on POST /api/cookbook", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      "cookbook_import_draft",
      JSON.stringify({
        title: "Crispy Chili Noodles",
        summary: "Spicy 15-minute noodles.",
        cuisines: ["Chinese"],
        mealSlots: ["dinner"],
        dietTags: ["vegan"],
        intolerances: [],
        servings: 2,
        prepMinutes: 5,
        cookMinutes: 10,
        imageUrl: null,
        source: "imported",
        sourceUrl: "https://blocked-blog.example.com/noodles",
        ingredients: [{ name: "Noodles", amount: 200, unit: "g" }],
        instructions: [
          { stepNumber: 1, text: "Boil noodles and toss with chili oil." },
        ],
        nutritionPerServing: {
          calories: 420,
          proteinG: 12,
          carbsG: 62,
          fatG: 14,
          sugarG: 3,
          source: "usda",
        },
      }),
    );

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            recipe: {
              ...BASELINE_CATALOG_RECIPES[0],
              id: "imported-edited-1",
              title: "Crispy Chili Noodles",
              source: "imported",
              sourceUrl: "https://blocked-blog.example.com/noodles",
              isPublic: false,
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      );

    render(<RecipeAuthorForm mode="create" />);

    expect(screen.getByLabelText(/^title$/i)).toHaveValue(
      "Crispy Chili Noodles",
    );

    await user.click(screen.getByRole("button", { name: /save recipe/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith(
        "/cookbook/imported-edited-1?notice=created",
      );
    });

    const postCall = fetchSpy.mock.calls.find(
      ([u, opts]) =>
        String(u).endsWith("/api/cookbook") && opts?.method === "POST",
    );
    expect(postCall).toBeDefined();
    const sentBody = JSON.parse(String(postCall![1]?.body));
    expect(sentBody.source).toBe("imported");
    expect(sentBody.sourceUrl).toBe("https://blocked-blog.example.com/noodles");
  });

  it("pairs Amount and Unit side-by-side on mobile, meets 44px pill targets, and keeps USDA autocomplete open during touch scroll", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          foods: [
            {
              fdcId: 170567,
              description: "Almonds, raw",
              nutrientsPer100g: {
                calories: 579,
                proteinG: 21.2,
                carbsG: 21.6,
                fatG: 49.9,
                sugarG: 4.4,
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(<RecipeAuthorForm mode="create" />);

    // Meal Slot & Diet pill targets >= 44px on mobile
    const breakfastLabel = screen
      .getByRole("checkbox", { name: "Breakfast" })
      .closest("label");
    expect(breakfastLabel?.className).toContain("min-h-11");

    const veganLabel = screen
      .getByRole("checkbox", { name: "Vegan" })
      .closest("label");
    expect(veganLabel?.className).toContain("min-h-11");

    // Ingredient row keeps Name full-width (col-span-2) and pairs Amount + Unit side-by-side (grid-cols-2)
    const nameInput = screen.getByLabelText(/ingredient 1 name/i);
    const rowGrid = nameInput.closest("li")?.firstElementChild;
    expect(rowGrid?.className).toContain("grid-cols-2");
    const nameCol = nameInput.closest("div.col-span-2");
    expect(nameCol).not.toBeNull();

    // USDA autocomplete stays open during touch scroll + input blur, then selects on tap
    await user.type(nameInput, "almond");
    const listbox = await screen.findByRole("listbox", {
      name: /usda suggestions for ingredient 1/i,
    });
    const option = screen.getByRole("option", { name: /almonds, raw/i });
    expect(option.className).toContain("min-h-11");

    fireEvent.touchStart(listbox);
    fireEvent.touchMove(listbox);
    fireEvent.blur(nameInput);
    fireEvent.touchEnd(listbox);

    // Wait past the 150ms blur timeout to verify listbox stayed open
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(
      screen.getByRole("listbox", {
        name: /usda suggestions for ingredient 1/i,
      }),
    ).toBeInTheDocument();

    await user.click(option);
    expect(nameInput).toHaveValue("Almonds, raw");
  });
});
