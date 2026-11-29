import { describe, expect, it, vi } from "vitest";

const { redirectMock, getSessionMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  getSessionMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/backend", () => ({
  getAppBackend: () => ({
    getSession: getSessionMock,
  }),
}));

import CookbookPage from "@/app/cookbook/page";
import AiChefPage from "@/app/ai-chef/page";
import PlannerPage from "@/app/planner/page";
import GroceryListPage from "@/app/grocery-list/page";
import HealthPage from "@/app/health/page";
import CatalogPage from "@/app/catalog/page";

describe("Personal route server-side guards", () => {
  it("redirects unauthenticated requests from every personal route to /login with next param", async () => {
    getSessionMock.mockResolvedValue(null);

    await expect(CookbookPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?next=%2Fcookbook",
    );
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

    await expect(CookbookPage()).resolves.toBeTruthy();

    getSessionMock.mockResolvedValue(null);
    expect(CatalogPage()).toBeTruthy();
  });
});
