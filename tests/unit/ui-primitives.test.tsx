import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/FilterChip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

describe("Shared UI primitives mobile ergonomics", () => {
  it("renders Button with 44px mobile touch targets, safe wrapping, and visible ghost rest-state affordance", () => {
    render(
      <div>
        <Button>Save my very long recipe title</Button>
        <Button size="sm">Compact</Button>
        <Button size="icon" aria-label="Close">
          X
        </Button>
        <Button variant="ghost">Ghost action</Button>
      </div>,
    );

    const primary = screen.getByRole("button", {
      name: "Save my very long recipe title",
    });
    expect(primary.className).toContain("min-h-11");
    expect(primary.className).not.toContain("whitespace-nowrap");

    const compact = screen.getByRole("button", { name: "Compact" });
    expect(compact.className).toContain("min-h-11");

    const icon = screen.getByRole("button", { name: "Close" });
    expect(icon.className).toContain("h-11");
    expect(icon.className).toContain("w-11");

    const ghost = screen.getByRole("button", { name: "Ghost action" });
    expect(ghost.className).not.toContain("border-transparent");
  });

  it("renders FilterChip with 44px mobile touch target and aria-pressed", () => {
    render(<FilterChip active>Gluten-Free & Dairy-Free</FilterChip>);

    const chip = screen.getByRole("button", {
      name: "Gluten-Free & Dairy-Free",
    });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip.className).toContain("min-h-11");
  });

  it("renders Input, Select, and Textarea at 16px on mobile (text-base sm:text-sm) with 44px touch targets", () => {
    render(
      <div>
        <Input aria-label="Search recipes" type="search" />
        <Input aria-label="Servings" type="number" />
        <Input aria-label="Plan date" type="date" />
        <Select aria-label="Cuisine">
          <option value="">All</option>
          <option value="Italian">Italian</option>
        </Select>
        <Textarea aria-label="Recipe notes" />
      </div>,
    );

    for (const label of [
      "Search recipes",
      "Servings",
      "Plan date",
      "Cuisine",
      "Recipe notes",
    ]) {
      const control = screen.getByLabelText(label);
      expect(control.className).toContain("text-base");
      expect(control.className).toContain("sm:text-sm");
      expect(control.className).toContain("min-h-11");
    }
  });
});
