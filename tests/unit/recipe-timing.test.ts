import { describe, expect, it } from "vitest";
import {
  computeTotalMinutes,
  formatRecipeTiming,
} from "@/lib/recipes/timing";

describe("recipe timing helpers", () => {
  it("formats Prep, Cook, and computed Total when both durations are provided", () => {
    expect(computeTotalMinutes(15, 25)).toBe(40);
    expect(formatRecipeTiming(15, 25)).toBe("Prep 15m · Cook 25m · Total 40m");
  });

  it("handles zero durations and null cookMinutes gracefully", () => {
    expect(formatRecipeTiming(0, 20)).toBe("Prep 0m · Cook 20m · Total 20m");
    expect(formatRecipeTiming(15, 0)).toBe("Prep 15m · Cook 0m · Total 15m");
    expect(computeTotalMinutes(15, null)).toBe(15);
    expect(formatRecipeTiming(15, null)).toBe("Prep 15m");
  });

  it("handles null prepMinutes and both null gracefully", () => {
    expect(computeTotalMinutes(null, 20)).toBe(20);
    expect(formatRecipeTiming(null, 20)).toBe("Cook 20m");
    expect(computeTotalMinutes(null, null)).toBeNull();
    expect(formatRecipeTiming(null, null)).toBeNull();
  });
});
