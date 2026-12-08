import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RecipeImporter } from "@/components/cookbook/RecipeImporter";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("RecipeImporter UI", () => {
  beforeEach(() => {
    pushMock.mockReset();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("auto-switches to Paste Text on fetch_blocked, previews draft, and supports Save to Cookbook and Edit Draft", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    // 1st call: URL import returns fetch_blocked
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "fetch_blocked",
            message: "This site blocked automated recipe fetching. Paste the recipe text below instead.",
          },
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    // 2nd call: Paste text import returns draft
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          extractionMethod: "llm",
          draft: {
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
            sourceUrl: "https://blocked-blog.example.com/noodles",
            ingredients: [{ name: "Noodles", amount: 200, unit: "g" }],
            instructions: [{ stepNumber: 1, text: "Boil noodles and toss with chili oil." }],
            nutritionPerServing: {
              calories: 420,
              proteinG: 12,
              carbsG: 62,
              fatG: 14,
              sugarG: 3,
              source: "usda",
            },
          },
          nutritionMeta: { resolvedIngredients: [], unresolvedIngredients: [] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    // 3rd call: Save to Cookbook
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          recipe: { id: "imp-123", title: "Crispy Chili Noodles", source: "imported" },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<RecipeImporter />);

    fireEvent.change(screen.getByLabelText(/Recipe URL/i), {
      target: { value: "https://blocked-blog.example.com/noodles" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Import from URL/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Paste Recipe Text/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/blocked automated recipe fetching/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Paste Recipe Text/i), {
      target: { value: "Crispy Chili Noodles\n200g noodles\nBoil noodles and toss with chili oil." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Extract Recipe/i }));

    await waitFor(() => {
      expect(screen.getByText("Crispy Chili Noodles")).toBeInTheDocument();
    });
    expect(screen.getByText(/420 kcal/i)).toBeInTheDocument();

    // Test Edit Draft handoff
    fireEvent.click(screen.getByRole("button", { name: /Edit Draft/i }));
    const storedDraft = JSON.parse(
      window.sessionStorage.getItem("cookbook_import_draft") ?? "{}",
    );
    expect(storedDraft.title).toBe("Crispy Chili Noodles");
    expect(storedDraft.source).toBe("imported");
    expect(storedDraft.sourceUrl).toBe("https://blocked-blog.example.com/noodles");
    expect(pushMock).toHaveBeenCalledWith("/cookbook/new?from=import");

    // Test Save to Cookbook
    fireEvent.click(screen.getByRole("button", { name: /Save to Cookbook/i }));
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/cookbook/imp-123");
    });

    const saveCall = fetchMock.mock.calls[2];
    expect(saveCall?.[0]).toBe("/api/cookbook");
    const saveBody = JSON.parse((saveCall?.[1]?.body as string) ?? "{}");
    expect(saveBody.source).toBe("imported");
    expect(saveBody.sourceUrl).toBe("https://blocked-blog.example.com/noodles");
  });

  it("renders 44px tab/back controls and wraps long preserved source URLs with break-all", async () => {
    const longUrl =
      "https://very-long-food-blog.example.com/recipes/2026/12/super-long-slug-without-spaces-for-mobile-overflow-check";

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "fetch_blocked",
            message: "Blocked by host.",
          },
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<RecipeImporter />);

    const urlTab = screen.getByRole("tab", { name: /From URL/i });
    const textTab = screen.getByRole("tab", { name: /Paste Text/i });
    const backLink = screen.getByRole("link", { name: /Back to Cookbook/i });

    expect(urlTab.className).toContain("min-h-11");
    expect(textTab.className).toContain("min-h-11");
    expect(backLink.className).toContain("min-h-11");

    fireEvent.change(screen.getByLabelText(/Recipe URL/i), {
      target: { value: longUrl },
    });
    fireEvent.click(screen.getByRole("button", { name: /Import from URL/i }));

    const preservedUrl = await screen.findByText(longUrl);
    expect(preservedUrl.className).toContain("break-all");
  });
});
