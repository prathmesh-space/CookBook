import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/layout/AppShell";
import { PLANNED_SECTIONS } from "@/lib/navigation";

const { pushMock, replaceMock, refreshMock, pathnameState } = vi.hoisted(
  () => ({
    pushMock: vi.fn(),
    replaceMock: vi.fn(),
    refreshMock: vi.fn(),
    pathnameState: { value: "/" },
  }),
);

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameState.value,
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
    refresh: refreshMock,
  }),
}));

describe("AppShell navigation parity", () => {
  afterEach(() => {
    pathnameState.value = "/";
    pushMock.mockReset();
    replaceMock.mockReset();
    refreshMock.mockReset();
    vi.restoreAllMocks();
  });
  it("renders all planned section links in desktop navigation", () => {
    render(
      <AppShell session={null}>
        <div>Page content</div>
      </AppShell>,
    );

    const desktopNav = screen.getByRole("navigation", {
      name: /primary navigation/i,
    });

    for (const section of PLANNED_SECTIONS) {
      const link = within(desktopNav).getByRole("link", {
        name: section.label,
      });
      expect(link).toHaveAttribute("href", section.href);
    }

    const homeLink = within(desktopNav).getByRole("link", { name: "Home" });
    expect(homeLink).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("provides full navigation parity inside an accessible mobile menu", async () => {
    const user = userEvent.setup();

    render(
      <AppShell
        session={{
          user: {
            id: "user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
            avatarUrl: null,
            dietaryPreferences: [],
          },
        }}
      >
        <div>Page content</div>
      </AppShell>,
    );

    const toggleButton = screen.getByRole("button", {
      name: /toggle navigation menu/i,
    });
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("navigation", { name: /mobile navigation/i }),
    ).not.toBeInTheDocument();

    await user.click(toggleButton);

    expect(toggleButton).toHaveAttribute("aria-expanded", "true");
    const mobileNav = screen.getByRole("navigation", {
      name: /mobile navigation/i,
    });

    for (const section of PLANNED_SECTIONS) {
      const link = within(mobileNav).getByRole("link", {
        name: section.label,
      });
      expect(link).toHaveAttribute("href", section.href);
    }

    expect(screen.getByText("Chef Ada")).toBeInTheDocument();

    await user.click(within(mobileNav).getByRole("link", { name: "Catalog" }));
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
  });

  it("closes the mobile navigation menu on Escape and when clicking the brand link", async () => {
    const user = userEvent.setup();

    render(
      <AppShell session={null}>
        <div>Page content</div>
      </AppShell>,
    );

    const toggleButton = screen.getByRole("button", {
      name: /toggle navigation menu/i,
    });

    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Escape}");
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");

    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("link", { name: "CookBook" }));
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");
  });

  it("signs out cleanly from a signed-in session and navigates away from personal routes", async () => {
    const user = userEvent.setup();
    pathnameState.value = "/cookbook";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    render(
      <AppShell
        session={{
          user: {
            id: "user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
            avatarUrl: null,
            dietaryPreferences: [],
          },
        }}
      >
        <div>Page content</div>
      </AppShell>,
    );

    const profileLink = screen.getByRole("link", { name: "Chef Ada" });
    expect(profileLink).toHaveAttribute("href", "/profile");

    await user.click(screen.getByRole("button", { name: /sign out/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/auth/logout",
        expect.objectContaining({ method: "POST" }),
      );
      expect(replaceMock).toHaveBeenCalledWith("/login");
      expect(refreshMock).toHaveBeenCalled();
    });
  });

  it("surfaces an inline error and avoids redirecting if sign-out fails", async () => {
    const user = userEvent.setup();
    pathnameState.value = "/cookbook";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Server error" } }), {
        status: 500,
      }),
    );

    render(
      <AppShell
        session={{
          user: {
            id: "user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
            avatarUrl: null,
            dietaryPreferences: [],
          },
        }}
      >
        <div>Page content</div>
      </AppShell>,
    );

    await user.click(screen.getByRole("button", { name: /sign out/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /unable to sign out/i,
    );
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("renders a quick link to /u/[username] when signed in with a username", () => {
    render(
      <AppShell
        session={{
          user: {
            id: "user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
            username: "chef_ada",
            avatarUrl: null,
            dietaryPreferences: [],
          },
        }}
      >
        <div>Page content</div>
      </AppShell>,
    );

    const profileLink = screen.getByRole("link", { name: "Chef Ada" });
    expect(profileLink).toHaveAttribute("href", "/u/chef_ada");

    const publicProfileLink = screen.getByRole("link", { name: "@chef_ada" });
    expect(publicProfileLink).toHaveAttribute("href", "/u/chef_ada");
  });

  it("renders a mobile bottom navigation bar with Home, Catalog, Cookbook, Meal Planner, and More toggling full menu with Sign in or Profile", async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <AppShell session={null}>
        <div>Page content</div>
      </AppShell>,
    );

    const bottomNav = screen.getByRole("navigation", {
      name: /mobile bottom navigation/i,
    });
    expect(within(bottomNav).getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      within(bottomNav).getByRole("link", { name: "Catalog" }),
    ).toHaveAttribute("href", "/catalog");
    expect(
      within(bottomNav).getByRole("link", { name: "Cookbook" }),
    ).toHaveAttribute("href", "/cookbook");
    expect(
      within(bottomNav).getByRole("link", { name: "Meal Planner" }),
    ).toHaveAttribute("href", "/planner");

    const moreButton = within(bottomNav).getByRole("button", { name: /more/i });
    expect(moreButton).toHaveAttribute("aria-expanded", "false");
    expect(moreButton).toHaveAttribute("aria-controls", "mobile-nav-drawer");

    await user.click(moreButton);
    expect(moreButton).toHaveAttribute("aria-expanded", "true");

    const mobileNav = screen.getByRole("navigation", {
      name: /mobile navigation/i,
    });
    expect(
      within(mobileNav).getByRole("link", { name: /sign in/i }),
    ).toHaveAttribute("href", "/login");

    await user.keyboard("{Escape}");
    expect(moreButton).toHaveAttribute("aria-expanded", "false");

    rerender(
      <AppShell
        session={{
          user: {
            id: "user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
            username: "chef_ada",
            avatarUrl: null,
            dietaryPreferences: [],
          },
        }}
      >
        <div>Page content</div>
      </AppShell>,
    );

    await user.click(within(bottomNav).getByRole("button", { name: /more/i }));
    const signedInMobileNav = screen.getByRole("navigation", {
      name: /mobile navigation/i,
    });
    expect(
      within(signedInMobileNav).getByRole("link", { name: /profile/i }),
    ).toHaveAttribute("href", "/u/chef_ada");
  });
});
