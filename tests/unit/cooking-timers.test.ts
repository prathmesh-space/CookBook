import { describe, expect, it } from "vitest";
import {
  extractStepTimers,
  formatTimerClock,
} from "@/lib/recipes/cooking-timers";

describe("extractStepTimers", () => {
  it("extracts single, compound, and range durations using lower bound for ranges", () => {
    expect(
      extractStepTimers("Simmer gently for 15 minutes until thickened."),
    ).toEqual([{ id: "15-min-900", label: "15 min", durationSeconds: 900 }]);

    expect(
      extractStepTimers("Roast for 1 hour 30 min, then rest 45 seconds."),
    ).toEqual([
      { id: "1-hr-30-min-5400", label: "1 hr 30 min", durationSeconds: 5400 },
      { id: "45-sec-45", label: "45 sec", durationSeconds: 45 },
    ]);

    expect(
      extractStepTimers("Bake for 10-12 minutes or 2 to 3 hrs."),
    ).toEqual([
      { id: "10-12-min-600", label: "10-12 min", durationSeconds: 600 },
      { id: "2-3-hr-7200", label: "2-3 hr", durationSeconds: 7200 },
    ]);
  });

  it("ignores temperatures, metric units, and step numbers, and deduplicates identical durations", () => {
    expect(
      extractStepTimers("Step 2: Preheat to 350°F, add 200 ml broth and 1 m foil."),
    ).toEqual([]);

    expect(
      extractStepTimers("Cook 5 min per side (about 5 minutes total)."),
    ).toEqual([{ id: "5-min-300", label: "5 min", durationSeconds: 300 }]);
  });

  it("handles decimal and fractional durations accurately without mis-parsing trailing digits", () => {
    expect(extractStepTimers("Simmer for 1.5 hours.")).toEqual([
      { id: "1.5-hr-5400", label: "1.5 hr", durationSeconds: 5400 },
    ]);
    expect(extractStepTimers("Cook for 2.5 minutes.")).toEqual([
      { id: "2.5-min-150", label: "2.5 min", durationSeconds: 150 },
    ]);
    expect(extractStepTimers("Marinate for 1/2 hour.")).toEqual([
      { id: "1/2-hr-1800", label: "1/2 hr", durationSeconds: 1800 },
    ]);
    expect(extractStepTimers("Braise for 1 1/2 hours.")).toEqual([
      { id: "1-1/2-hr-5400", label: "1 1/2 hr", durationSeconds: 5400 },
    ]);
  });
});

describe("formatTimerClock", () => {
  it("formats MM:SS and H:MM:SS cleanly and clamps negatives to 00:00", () => {
    expect(formatTimerClock(0)).toBe("00:00");
    expect(formatTimerClock(-5)).toBe("00:00");
    expect(formatTimerClock(65)).toBe("01:05");
    expect(formatTimerClock(3661)).toBe("1:01:01");
  });
});
