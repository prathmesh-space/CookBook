import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/page";
import { WORKSPACE_SECTIONS } from "@/lib/navigation";

describe("Landing page", () => {
  it("renders CookBook kitchen ledger hero, search, workspace links, and Catalog picks", async () => {
    render(await HomePage());

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /cook, adapt, and plan your week in one kitchen ledger/i,
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("search", { name: /search catalog recipes/i }),
    ).toBeInTheDocument();

    for (const section of WORKSPACE_SECTIONS) {
      const links = screen.getAllByRole("link", {
        name: new RegExp(section.label, "i"),
      });
      expect(
        links.some((link) => link.getAttribute("href") === section.href),
      ).toBe(true);
    }

    expect(screen.getByText("Berry Overnight Oats")).toBeInTheDocument();
  });
});
