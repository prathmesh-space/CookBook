import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedBrowser } from "@/components/feed/FeedBrowser";
import { RecipeCommentsPanel } from "@/components/recipes/RecipeCommentsPanel";
import { RecipeLikesButton } from "@/components/recipes/RecipeLikesButton";
import { RecipeShareButton } from "@/components/recipes/RecipeShareButton";
import type {
  FeedPageResult,
  Recipe,
  RecipeComment,
} from "@/lib/domain/types";

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "recipe-1",
    ownerId: null,
    source: "custom",
    isPublic: true,
    authorName: "Chef Alice",
    title: "Crispy Chili Tofu",
    summary: "Pan-seared tofu with garlic chili crisp.",
    cuisines: ["Asian"],
    mealSlots: ["dinner"],
    dietTags: ["vegan"],
    intolerances: [],
    servings: 2,
    prepMinutes: 15,
    cookMinutes: 15,
    imageUrl: null,
    ingredients: [{ name: "Tofu", amount: 14, unit: "oz" }],
    instructions: [{ stepNumber: 1, text: "Sear tofu until golden." }],
    nutritionPerServing: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("Feed, Likes, Comments, and Share UI", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders FeedBrowser with Newest/Most Liked sort, @username link, simple duration, and Like toggle", async () => {
    const user = userEvent.setup();
    const initialFeed: FeedPageResult = {
      sort: "newest",
      page: 1,
      pageSize: 12,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          recipe: makeRecipe(),
          creator: {
            username: "chef_alice",
            displayName: "Chef Alice",
            avatarUrl: "https://example.com/alice.png",
          },
          likeCount: 3,
          likedByMe: false,
          commentCount: 2,
        },
      ],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/feed?sort=most_liked")) {
        return new Response(
          JSON.stringify({
            ...initialFeed,
            sort: "most_liked",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/recipes/recipe-1/likes")) {
        return new Response(
          JSON.stringify({
            recipeId: "recipe-1",
            likeCount: 4,
            likedByMe: true,
            likedBy: [
              {
                userId: "u-2",
                username: "chef_bob",
                displayName: "Chef Bob",
                avatarUrl: null,
                createdAt: "2026-12-02T10:00:00.000Z",
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("Not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<FeedBrowser initialFeed={initialFeed} isAuthenticated={true} />);

    expect(screen.getByText("Crispy Chili Tofu")).toBeInTheDocument();
    expect(screen.getByText("30 minutes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /liked by/i })).not.toBeInTheDocument();
    const creatorLink = screen.getByRole("link", { name: "@chef_alice" });
    expect(creatorLink).toHaveAttribute("href", "/u/chef_alice");
    const avatarLink = screen.getByRole("link", {
      name: "View Chef Alice's profile",
    });
    expect(avatarLink).toHaveAttribute("href", "/u/chef_alice");
    expect(
      within(avatarLink).getByRole("img", { name: "Chef Alice" }),
    ).toHaveAttribute("src", "https://example.com/alice.png");

    // Toggle Like
    await user.click(screen.getByRole("button", { name: /like recipe/i }));
    await waitFor(() => {
      expect(screen.getByText("4")).toBeInTheDocument();
    });

    // Switch sort to Most Liked
    await user.click(screen.getByRole("button", { name: /most liked/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/feed?sort=most_liked"),
        expect.anything(),
      );
    });
  });

  it("renders RecipeLikesButton Liked by popover when showLikedBy is enabled", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          recipeId: "recipe-1",
          likeCount: 1,
          likedByMe: true,
          likedBy: [
            {
              userId: "u-2",
              username: "chef_bob",
              displayName: "Chef Bob",
              avatarUrl: null,
              createdAt: "2026-12-02T10:00:00.000Z",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RecipeLikesButton
        recipeId="recipe-1"
        initialLikeCount={1}
        initialLikedByMe={true}
        isAuthenticated={true}
      />,
    );

    await user.click(screen.getByRole("button", { name: /liked by/i }));
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /@chef_bob/i })).toHaveAttribute(
        "href",
        "/u/chef_bob",
      );
    });
  });

  it("handles context-aware Share across public, private custom, and private saved_copy recipes", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const onPublishedMock = vi.fn();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          recipe: makeRecipe({ id: "priv-custom", isPublic: true }),
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    // 1. Public recipe -> copies link directly
    const { rerender } = render(
      <RecipeShareButton
        recipe={makeRecipe({ id: "pub-1", isPublic: true })}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^share$/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenLastCalledWith(
        expect.stringContaining("/catalog/pub-1"),
      );
    });

    // 2. Private custom recipe -> opens choice prompt
    rerender(
      <RecipeShareButton
        recipe={makeRecipe({
          id: "priv-custom",
          source: "custom",
          isPublic: false,
        })}
        onPublished={onPublishedMock}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^share$/i }));
    expect(
      screen.getByRole("button", { name: /publish to feed & copy link/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /copy recipe text \(keep private\)/i }),
    ).toBeInTheDocument();

    // Copy Recipe Text (Keep Private)
    await user.click(
      screen.getByRole("button", { name: /copy recipe text \(keep private\)/i }),
    );
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenLastCalledWith(
        expect.stringContaining("Crispy Chili Tofu"),
      );
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Reopen & Publish to Feed & Copy Link
    await user.click(screen.getByRole("button", { name: /^share$/i }));
    await user.click(
      screen.getByRole("button", { name: /publish to feed & copy link/i }),
    );
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/cookbook/priv-custom",
        expect.objectContaining({ method: "PATCH" }),
      );
      expect(onPublishedMock).toHaveBeenCalled();
    });

    // 3. Private saved_copy -> copies text + original catalog link without publish prompt
    rerender(
      <RecipeShareButton
        recipe={makeRecipe({
          id: "saved-1",
          source: "saved_copy",
          sourceRecipeId: "orig-99",
          isPublic: false,
        })}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^share$/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenLastCalledWith(
        expect.stringContaining("/catalog/orig-99"),
      );
    });
  });

  it("renders RecipeCommentsPanel and supports posting, editing, and owner moderation delete", async () => {
    const user = userEvent.setup();
    const initialComments: RecipeComment[] = [
      {
        id: "c-1",
        recipeId: "recipe-1",
        userId: "user-other",
        username: "other_cook",
        displayName: "Other Cook",
        avatarUrl: "https://example.com/other.png",
        body: "Great crunch!",
        createdAt: "2026-12-01T12:00:00.000Z",
        updatedAt: "2026-12-01T12:00:00.000Z",
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/comments") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            comment: {
              id: "c-2",
              recipeId: "recipe-1",
              userId: "user-owner",
              username: "recipe_owner",
              displayName: "Owner",
              avatarUrl: null,
              body: "Thanks for trying it!",
              createdAt: "2026-12-01T13:00:00.000Z",
              updatedAt: "2026-12-01T13:00:00.000Z",
            },
          }),
          { status: 201 },
        );
      }
      if (url.endsWith("/comments/c-1") && init?.method === "DELETE") {
        return new Response(JSON.stringify({ deleted: true }), { status: 200 });
      }
      return new Response("Not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RecipeCommentsPanel
        recipeId="recipe-1"
        initialComments={initialComments}
        isAuthenticated={true}
        currentUserId="user-owner"
        currentUsername="recipe_owner"
        isRecipeOwner={true}
        signInHref="/login"
      />,
    );

    expect(screen.getByText("Great crunch!")).toBeInTheDocument();
    const commenterAvatarLink = screen.getByRole("link", {
      name: "View Other Cook's profile",
    });
    expect(commenterAvatarLink).toHaveAttribute("href", "/u/other_cook");
    expect(
      within(commenterAvatarLink).getByRole("img", { name: "Other Cook" }),
    ).toHaveAttribute("src", "https://example.com/other.png");

    // Post new comment
    await user.type(
      screen.getByLabelText(/add a comment/i),
      "Thanks for trying it!",
    );
    await user.click(screen.getByRole("button", { name: /post comment/i }));
    await waitFor(() => {
      expect(screen.getByText("Thanks for trying it!")).toBeInTheDocument();
    });

    // Recipe owner moderates (deletes) other_cook's comment
    const firstCommentItem = screen.getByText("Great crunch!").closest("li");
    expect(firstCommentItem).not.toBeNull();
    await user.click(
      within(firstCommentItem!).getByRole("button", { name: /delete/i }),
    );
    await waitFor(() => {
      expect(screen.queryByText("Great crunch!")).not.toBeInTheDocument();
    });
  });

  it("wraps Feed creator bylines and action bars cleanly for narrow mobile viewports", () => {
    const initialFeed: FeedPageResult = {
      sort: "newest",
      page: 1,
      pageSize: 12,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          recipe: makeRecipe(),
          creator: {
            username: "very_long_home_cook_username_example",
            displayName: "Very Long Home Cook Display Name",
            avatarUrl: null,
          },
          likeCount: 12,
          likedByMe: false,
          commentCount: 5,
        },
      ],
    };

    render(<FeedBrowser initialFeed={initialFeed} isAuthenticated={true} />);

    const usernameLink = screen.getByRole("link", {
      name: "@very_long_home_cook_username_example",
    });
    expect(usernameLink.className).toContain("break-all");
    expect(usernameLink.closest("span")?.parentElement?.className).toContain(
      "flex-wrap",
    );
  });

  it("opens RecipeLikesButton popover with an accessible Close button and dismisses on Close or Escape", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            recipeId: "recipe-1",
            likeCount: 1,
            likedByMe: false,
            likedBy: [
              {
                userId: "u-2",
                username: "chef_bob",
                displayName: "Chef Bob",
                avatarUrl: null,
                createdAt: "2026-12-02T10:00:00.000Z",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    render(
      <RecipeLikesButton
        recipeId="recipe-1"
        initialLikeCount={1}
        initialLikedByMe={false}
        isAuthenticated={true}
      />,
    );

    await user.click(screen.getByRole("button", { name: /liked by/i }));
    const dialog = await screen.findByRole("dialog", {
      name: /users who liked this recipe/i,
    });
    expect(within(dialog).getByText("Chef Bob")).toBeInTheDocument();

    const closeBtn = within(dialog).getByRole("button", { name: /close/i });
    expect(closeBtn.className).toMatch(/min-h-11/);

    await user.click(closeBtn);
    expect(
      screen.queryByRole("dialog", { name: /users who liked this recipe/i }),
    ).not.toBeInTheDocument();

    // Re-open and dismiss with Escape
    await user.click(screen.getByRole("button", { name: /liked by/i }));
    expect(
      await screen.findByRole("dialog", { name: /users who liked this recipe/i }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: /users who liked this recipe/i }),
    ).not.toBeInTheDocument();
  });
});
