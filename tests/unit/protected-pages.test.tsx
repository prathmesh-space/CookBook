import { describe, expect, it, vi } from "vitest";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import { queryCatalogRecipes } from "@/lib/recipes/catalog";

const {
  redirectMock,
  notFoundMock,
  getSessionMock,
  queryCatalogMock,
  getCatalogRecipeDetailMock,
  queryCookbookMock,
  getCookbookRecipeByIdMock,
} = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFoundMock: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  getSessionMock: vi.fn(),
  queryCatalogMock: vi.fn(),
  getCatalogRecipeDetailMock: vi.fn(),
  queryCookbookMock: vi.fn(),
  getCookbookRecipeByIdMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
  notFound: notFoundMock,
}));

vi.mock("@/lib/app", () => ({
  getCookBookApp: async () => ({
    getSession: getSessionMock,
    queryCatalogRecipes: queryCatalogMock,
    getCatalogRecipeDetail: getCatalogRecipeDetailMock,
    queryCookbookRecipes: queryCookbookMock,
    getCookbookRecipeById: getCookbookRecipeByIdMock,
    getRecipeNote: vi.fn().mockResolvedValue({ ok: true, data: null }),
    listCookLogs: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    getRecipeLikes: vi.fn().mockResolvedValue({
      ok: true,
      data: { recipeId: "r-1", likeCount: 0, likedByMe: false, likedBy: [] },
    }),
    listRecipeComments: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  }),
}));

vi.mock("@/lib/backend", () => ({
  getAppBackend: () => ({
    getSession: getSessionMock,
    queryCatalogRecipes: queryCatalogMock,
    queryCookbookRecipes: queryCookbookMock,
    getCookbookRecipeById: getCookbookRecipeByIdMock,
    getRecipeNote: vi.fn().mockResolvedValue({ ok: true, data: null }),
    listCookLogs: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    getRecipeLikes: vi.fn().mockResolvedValue({
      ok: true,
      data: { recipeId: "r-1", likeCount: 0, likedByMe: false, likedBy: [] },
    }),
    listRecipeComments: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  }),
}));

import CookbookPage from "@/app/cookbook/page";
import CookbookRecipeDetailPage from "@/app/cookbook/[id]/page";
import NewCookbookRecipePage from "@/app/cookbook/new/page";
import EditCookbookRecipePage from "@/app/cookbook/[id]/edit/page";
import AiChefPage from "@/app/ai-chef/page";
import PlannerPage from "@/app/planner/page";
import GroceryListPage from "@/app/grocery-list/page";
import HealthPage from "@/app/health/page";
import CatalogPage from "@/app/catalog/page";
import CatalogRecipeDetailPage from "@/app/catalog/[id]/page";

describe("Personal route server-side guards", () => {
  it("redirects unauthenticated requests from every personal route to /login with next param", async () => {
    getSessionMock.mockResolvedValue(null);

    await expect(CookbookPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fcookbook",
    );
    await expect(
      CookbookRecipeDetailPage({ params: Promise.resolve({ id: "saved-1" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fcookbook%2Fsaved-1");
    await expect(NewCookbookRecipePage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fcookbook%2Fnew",
    );
    await expect(
      EditCookbookRecipePage({ params: Promise.resolve({ id: "saved-1" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fcookbook%2Fsaved-1%2Fedit");
    await expect(AiChefPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fai-chef",
    );
    await expect(PlannerPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fplanner",
    );
    await expect(GroceryListPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fgrocery-list",
    );
    await expect(HealthPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fhealth",
    );
  });

  it("renders personal routes when authenticated and keeps catalog public", async () => {
    getSessionMock.mockResolvedValue({
      user: {
        id: "user-1",
        email: "ada@example.com",
        displayName: "Chef Ada",
        avatarUrl: null,
        dietaryPreferences: [],
      },
    });
    queryCookbookMock.mockResolvedValue({
      ok: true,
      data: {
        items: [],
        counts: { all: 0, savedCopy: 0, custom: 0, ai: 0, favorites: 0 },
      },
    });
    getCookbookRecipeByIdMock.mockResolvedValue({
      ok: true,
      data: {
        ...BASELINE_CATALOG_RECIPES[0],
        id: "saved-1",
        ownerId: "user-1",
        source: "saved_copy",
        isPublic: false,
      },
    });

    await expect(CookbookPage()).resolves.toBeTruthy();
    await expect(NewCookbookRecipePage()).resolves.toBeTruthy();
    await expect(GroceryListPage()).resolves.toBeTruthy();
    await expect(
      CookbookRecipeDetailPage({ params: Promise.resolve({ id: "saved-1" }) }),
    ).resolves.toBeTruthy();
    await expect(
      EditCookbookRecipePage({ params: Promise.resolve({ id: "saved-1" }) }),
    ).resolves.toBeTruthy();

    getCookbookRecipeByIdMock.mockResolvedValue({
      ok: false,
      error: { code: "not_found", message: "Recipe not found." },
    });
    await expect(
      CookbookRecipeDetailPage({ params: Promise.resolve({ id: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(
      EditCookbookRecipePage({ params: Promise.resolve({ id: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    getSessionMock.mockResolvedValue(null);
    queryCatalogMock.mockResolvedValue({
      ok: true,
      data: queryCatalogRecipes(BASELINE_CATALOG_RECIPES),
    });
    await expect(CatalogPage()).resolves.toBeTruthy();

    getCatalogRecipeDetailMock.mockResolvedValue({
      ok: true,
      data: {
        recipe: BASELINE_CATALOG_RECIPES[0],
        isOwner: false,
        savedRecipeId: null,
        privateNote: null,
        cookLogs: [],
        likesSummary: {
          recipeId: BASELINE_CATALOG_RECIPES[0].id,
          likeCount: 0,
          likedByMe: false,
          likedBy: [],
        },
        comments: [],
        viewer: null,
      },
    });
    await expect(
      CatalogRecipeDetailPage({
        params: Promise.resolve({ id: BASELINE_CATALOG_RECIPES[0].id }),
      }),
    ).resolves.toBeTruthy();

    getCatalogRecipeDetailMock.mockResolvedValue({
      ok: false,
      error: { code: "not_found", message: "Recipe not found." },
    });
    await expect(
      CatalogRecipeDetailPage({
        params: Promise.resolve({ id: "missing-id" }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
