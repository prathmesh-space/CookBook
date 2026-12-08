import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileSettingsForm } from "@/components/auth/ProfileSettingsForm";
import { PublicProfileView } from "@/components/profile/PublicProfileView";
import type { PublicProfile, Recipe, UserProfile } from "@/lib/domain/types";

const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: refreshMock,
    push: vi.fn(),
  }),
}));

function makePublicRecipe(id: string, title: string): Recipe {
  return {
    id,
    ownerId: null,
    source: "custom",
    isPublic: true,
    authorName: "Chef Ada",
    title,
    summary: `Summary for ${title}`,
    cuisines: ["Italian"],
    mealSlots: ["dinner"],
    dietTags: ["vegetarian"],
    intolerances: [],
    servings: 2,
    prepMinutes: 25,
    imageUrl: null,
    ingredients: [{ name: "pasta", amount: 200, unit: "g" }],
    instructions: [{ stepNumber: 1, text: "Cook pasta." }],
    nutritionPerServing: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("ProfileSettingsForm & PublicProfileView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    refreshMock.mockReset();
  });

  it("prompts OAuth users without a username to claim @username and submits profile + Top 3 updates", async () => {
    const user = userEvent.setup();
    const initialProfile: UserProfile = {
      id: "user-oauth",
      email: "oauth@example.com",
      displayName: "OAuth Chef",
      username: null,
      bio: null,
      socialLinks: {},
      topRecipeIds: [],
      avatarUrl: null,
      dietaryPreferences: ["vegetarian"],
    };

    const availableRecipes = [
      makePublicRecipe("pub-1", "Lemon Pasta"),
      makePublicRecipe("pub-2", "Garlic Focaccia"),
    ];

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          profile: {
            ...initialProfile,
            username: "oauth_chef",
            bio: "Weeknight pasta lover.",
            socialLinks: { website: "https://oauthchef.example.com" },
            topRecipeIds: ["pub-1"],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <ProfileSettingsForm
        initialProfile={initialProfile}
        availablePublicRecipes={availableRecipes}
      />,
    );

    expect(
      screen.getByText(/choose a @username/i),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/username/i), "oauth_chef");
    await user.type(screen.getByLabelText(/bio/i), "Weeknight pasta lover.");
    await user.type(
      screen.getByLabelText(/website/i),
      "https://oauthchef.example.com",
    );
    await user.click(screen.getByRole("button", { name: /pin lemon pasta/i }));
    await user.click(screen.getByRole("button", { name: /save profile/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/profile",
        expect.objectContaining({
          method: "PATCH",
        }),
      );
      expect(screen.getByRole("status")).toHaveTextContent(/profile updated/i);
    });
  });

  it("renders Letterboxd-style PublicProfileView with avatar, @username, bio, social links, stats, Top 3, and Published Recipes", () => {
    const publicProfile: PublicProfile = {
      id: "user-1",
      username: "chef_ada",
      displayName: "Chef Ada",
      avatarUrl: null,
      bio: "Baking sourdough and seasonal tarts.",
      socialLinks: {
        website: "https://ada.example.com",
        instagram: "https://instagram.com/chef_ada",
        youtube: null,
        tiktok: null,
      },
      stats: {
        publishedRecipesCount: 2,
        likesReceivedCount: 0,
      },
      topRecipes: [makePublicRecipe("top-1", "Sourdough Boule")],
      publishedRecipes: [
        makePublicRecipe("pub-1", "Sourdough Boule"),
        makePublicRecipe("pub-2", "Pear Galette"),
      ],
    };

    render(<PublicProfileView profile={publicProfile} isOwner />);

    expect(screen.getByText("Chef Ada")).toBeInTheDocument();
    expect(screen.getByText("@chef_ada")).toBeInTheDocument();
    expect(
      screen.getByText("Baking sourdough and seasonal tarts."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("2 recipes published · 0 likes received"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /website/i })).toHaveAttribute(
      "href",
      "https://ada.example.com",
    );
    expect(screen.getByRole("link", { name: /instagram/i })).toHaveAttribute(
      "href",
      "https://instagram.com/chef_ada",
    );
    expect(screen.getByText("Favourites")).toBeInTheDocument();
    expect(screen.getByText("Published Recipes")).toBeInTheDocument();
    expect(screen.getAllByText("Sourdough Boule").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Pear Galette")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /edit profile/i })).toHaveAttribute(
      "href",
      "/profile",
    );

    // Mobile ergonomics: 44px touch target on social links, wrappable @username, and visible card affordance
    const websiteLink = screen.getByRole("link", { name: /website/i });
    expect(websiteLink.className).toContain("min-h-11");
    expect(screen.getByText("@chef_ada").className).toContain("break-all");
    expect(screen.getAllByText(/view recipe/i).length).toBeGreaterThanOrEqual(1);
  });

  it("uploads a profile picture in ProfileSettingsForm and renders local uploaded avatars in PublicProfileView", async () => {
    const user = userEvent.setup();
    const initialProfile: UserProfile = {
      id: "user-1",
      email: "ada@example.com",
      displayName: "Chef Ada",
      username: "chef_ada",
      bio: null,
      socialLinks: {},
      topRecipeIds: [],
      avatarUrl: null,
      dietaryPreferences: [],
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            avatarUrl: "/api/recipe-images/user-1/avatar.png",
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            profile: {
              ...initialProfile,
              avatarUrl: "/api/recipe-images/user-1/avatar.png",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    render(<ProfileSettingsForm initialProfile={initialProfile} />);

    const fileInput = screen.getByLabelText(/profile picture file/i);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "avatar.png", {
      type: "image/png",
    });
    await user.upload(fileInput, pngFile);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/profile/avatar",
        expect.objectContaining({ method: "POST" }),
      );
      expect(
        screen.getByRole("img", { name: /chef ada profile picture/i }),
      ).toHaveAttribute("src", "/api/recipe-images/user-1/avatar.png");
    });

    await user.click(screen.getByRole("button", { name: /save profile/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenLastCalledWith(
        "/api/profile",
        expect.objectContaining({
          method: "PATCH",
          body: expect.stringContaining("/api/recipe-images/user-1/avatar.png"),
        }),
      );
    });

    render(
      <PublicProfileView
        profile={{
          id: "user-1",
          username: "chef_ada",
          displayName: "Chef Ada",
          avatarUrl: "/api/recipe-images/user-1/avatar.png",
          bio: null,
          socialLinks: {},
          stats: { publishedRecipesCount: 0, likesReceivedCount: 0 },
          topRecipes: [],
          publishedRecipes: [],
        }}
      />,
    );

    expect(
      screen.getByRole("img", { name: "Chef Ada avatar" }),
    ).toHaveAttribute("src", "/api/recipe-images/user-1/avatar.png");
  });

  it("applies mobile keyboard hints, 16px bio textarea, wrapping Top 3 pin buttons, and full-width Save button on ProfileSettingsForm", () => {
    const initialProfile: UserProfile = {
      id: "user-1",
      email: "ada@example.com",
      displayName: "Chef Ada",
      username: "chef_ada",
      bio: "Testing bio",
      socialLinks: {},
      topRecipeIds: [],
      avatarUrl: null,
      dietaryPreferences: [],
    };
    const availableRecipes = [
      makePublicRecipe(
        "pub-long",
        "Extra Long Roasted Butternut Squash & Sage Risotto Recipe",
      ),
    ];

    render(
      <ProfileSettingsForm
        initialProfile={initialProfile}
        availablePublicRecipes={availableRecipes}
      />,
    );

    const emailInput = screen.getByLabelText(/email/i);
    expect(emailInput).toHaveAttribute("inputmode", "email");
    expect(emailInput).toHaveAttribute("autocapitalize", "none");
    expect(emailInput).toHaveAttribute("spellcheck", "false");

    const usernameInput = screen.getByLabelText(/username/i);
    expect(usernameInput).toHaveAttribute("autocapitalize", "none");
    expect(usernameInput).toHaveAttribute("spellcheck", "false");

    for (const label of [/or paste image url/i, /website/i, /instagram/i, /youtube/i, /tiktok/i]) {
      const urlInput = screen.getByLabelText(label);
      expect(urlInput).toHaveAttribute("inputmode", "url");
      expect(urlInput).toHaveAttribute("autocapitalize", "none");
      expect(urlInput).toHaveAttribute("spellcheck", "false");
    }

    const bioTextarea = screen.getByLabelText(/bio/i);
    expect(bioTextarea.className).toContain("text-base");

    const pinBtn = screen.getByRole("button", {
      name: /pin extra long roasted butternut squash/i,
    });
    expect(pinBtn.className).toContain("whitespace-normal");

    const saveBtn = screen.getByRole("button", { name: /save profile/i });
    expect(saveBtn.className).toContain("w-full");
  });
});
