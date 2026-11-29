import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/layout/AppShell";
import { PLANNED_SECTIONS } from "@/lib/navigation";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

describe("AppShell navigation parity", () => {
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
});
