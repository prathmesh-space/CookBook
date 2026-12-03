# Cooking Mode & Culinary Fractions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a full-screen, wake-locked, one-step-at-a-time Cooking Mode with inline step timers and kitchen-friendly culinary fraction formatting across CookBook's Recipe Detail, Cooking Mode, and Grocery List views.

**Architecture:** Build two pure client-side domain helpers (`formatCulinaryAmount` in `src/lib/recipes/scaling.ts` and `extractStepTimers`/`formatTimerClock` in `src/lib/recipes/cooking-timers.ts`), a self-contained `CookingModeOverlay` React component, and wire them into `RecipeDetailView` and `GroceryListWorkspace` without changing any existing API routes, Supabase tables, or `formatScaledAmount` / `scaleIngredients` contracts.

**Tech Stack:** Next.js App Router, TypeScript, React 19, Tailwind CSS, Lucide React, Vitest + Testing Library, Playwright.

**Spec:** [2026-12-03-cooking-mode-and-culinary-fractions-design.md](../specs/2026-12-03-cooking-mode-and-culinary-fractions-design.md)

## Global Constraints

- Preserve `formatScaledAmount(amount: number)` and `scaleIngredients(...)` return shape (`{ name, unit, baseAmount, scaledAmount, formattedAmount }`) so `tests/unit/recipe-scaling.test.ts` remains intact.
- Work identically for authenticated `/cookbook/[id]` users and unauthenticated `/catalog/[id]` guests; zero DB migrations or server calls.
- Degrade gracefully (no runtime errors) when `navigator.wakeLock` or `window.AudioContext` is absent or throws.
- Disable **Start Cooking** cleanly when `recipe.instructions.length === 0`.
- Use domain terms from `CONTEXT.md` (`Recipe`, `Cookbook`, `Catalog`, `Grocery List`).

## Review Focus

- **False-positive timer parsing on temperatures or metric units:** Strings like `"Bake at 350°F"`, `"200 ml water"`, `"1 m foil"`, or `"Step 2"` must produce `[]`, while `"10-12 minutes"` uses the lower bound (`600` seconds) and `"1 hour 30 min"` sums to `5400` seconds — pinned in Task 2.
- **Fraction snapping edges & metric decimals:** Repeating thirds (`0.33` -> `"1/3"`, `1.67` -> `"1 2/3"`), near-whole carry (`0.98` -> `"1"`), off-grid spice decimals (`0.2` -> `"0.2"`), and metric units (`1.5 g` -> `"1.5"`, `0.5 kg` -> `"0.5"`) — pinned in Task 1.
- **Wake Lock & Web Audio resilience:** Missing `navigator.wakeLock`, rejected `wakeLock.request("screen")`, `visibilitychange` re-acquisition when returning to tab, and missing/throwing `AudioContext` on timer completion — pinned in Task 3.
- **Keyboard & empty-recipe safety:** `ArrowLeft`/`ArrowRight` ignored while focus is inside the Ingredients drawer servings `<input>`, `Escape` closes the Ingredients drawer before closing the overlay, and zero-instruction Recipes keep **Start Cooking** disabled — pinned in Tasks 3 and 4.
- **Shared state & body scroll cleanup:** Changing servings or toggling ingredient checkboxes inside `CookingModeOverlay` updates `RecipeDetailView` on exit, and `document.body.style.overflow` is restored on Exit/unmount — pinned in Task 4.

---

### Task 1: Add Culinary Fraction Formatter (`formatCulinaryAmount`)

**Files:**
- Modify: `src/lib/recipes/scaling.ts:40-50`
- Test: `tests/unit/recipe-scaling.test.ts`

**Interfaces:**
- Consumes: `roundToTwoDecimals`, `formatScaledAmount` from `src/lib/recipes/scaling.ts`
- Produces: `export function formatCulinaryAmount(amount: number, unit?: string): string` in `src/lib/recipes/scaling.ts`

- [ ] **Step 1: Write failing tests for `formatCulinaryAmount` in `tests/unit/recipe-scaling.test.ts`**

Add to `tests/unit/recipe-scaling.test.ts` (keep existing `describe("Recipe serving scaling", ...)` unchanged):

```ts
describe("Culinary fraction formatting", () => {
  it("formats standard non-metric fractions and mixed numbers", () => {
    expect(formatCulinaryAmount(0.25, "cup")).toBe("1/4");
    expect(formatCulinaryAmount(0.33, "clove")).toBe("1/3");
    expect(formatCulinaryAmount(0.5, "tsp")).toBe("1/2");
    expect(formatCulinaryAmount(0.67, "cup")).toBe("2/3");
    expect(formatCulinaryAmount(0.75, "cup")).toBe("3/4");
    expect(formatCulinaryAmount(1.5, "cup")).toBe("1 1/2");
    expect(formatCulinaryAmount(2.125, "tbsp")).toBe("2 1/8");
    expect(formatCulinaryAmount(0.98, "cup")).toBe("1");
    expect(formatCulinaryAmount(0.5, "")).toBe("1/2");
  });

  it("falls back to clean decimals for off-grid amounts and metric units", () => {
    expect(formatCulinaryAmount(0.2, "tbsp")).toBe("0.2");
    expect(formatCulinaryAmount(0.15, "tsp")).toBe("0.15");
    expect(formatCulinaryAmount(1.5, "g")).toBe("1.5");
    expect(formatCulinaryAmount(0.5, "kg")).toBe("0.5");
    expect(formatCulinaryAmount(250.25, "ml")).toBe("250.25");
    expect(formatCulinaryAmount(1.5, "L")).toBe("1.5");
    expect(formatCulinaryAmount(0, "cup")).toBe("0");
    expect(formatCulinaryAmount(NaN, "cup")).toBe("0");
  });
});
```

- [ ] **Step 2: Run unit test to verify it fails**

Run: `npx vitest run tests/unit/recipe-scaling.test.ts`
Expected: FAIL because `formatCulinaryAmount` is not exported from `@/lib/recipes/scaling`.

- [ ] **Step 3: Implement `formatCulinaryAmount(amount: number, unit = ""): string` in `src/lib/recipes/scaling.ts`**

- Keep `formatScaledAmount` and `scaleIngredients` unchanged.
- Define `METRIC_DECIMAL_UNITS = new Set(["g", "gram", "grams", "kg", "kilogram", "kilograms", "mg", "milligram", "milligrams", "ml", "milliliter", "milliliters", "l", "liter", "liters"])`.
- Normalize `unit.trim().replace(/\.+$/, "").toLowerCase()`. If in `METRIC_DECIMAL_UNITS`, return `formatScaledAmount(amount)`.
- Round `amount` via `roundToTwoDecimals(amount)`. If `rounded <= 0`, return `"0"`.
- Let `whole = Math.floor(rounded)` and `frac = rounded - whole`.
- If `whole > 0 && frac < 0.03`, return `String(whole)`. If `frac >= 0.97`, return `String(whole + 1)`.
- Compare `frac` against `[ [1/8, "1/8"], [1/4, "1/4"], [1/3, "1/3"], [3/8, "3/8"], [1/2, "1/2"], [5/8, "5/8"], [2/3, "2/3"], [3/4, "3/4"], [7/8, "7/8"] ]` picking the closest fraction with `Math.abs(frac - value) <= 0.03`.
- If matched, return `whole > 0 ? `${whole} ${label}` : label`; otherwise return `formatScaledAmount(rounded)`.

- [ ] **Step 4: Run unit test to verify it passes**

Run: `npx vitest run tests/unit/recipe-scaling.test.ts`
Expected: PASS (all existing and new tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/recipes/scaling.ts tests/unit/recipe-scaling.test.ts
git commit -m "feat(recipes): add culinary fraction formatting helper"
```

---

### Task 2: Add Step Timer Extraction & Clock Formatter (`cooking-timers.ts`)

**Files:**
- Create: `src/lib/recipes/cooking-timers.ts`
- Test: `tests/unit/cooking-timers.test.ts`

**Interfaces:**
- Produces:
  - `export interface StepTimerSpec { id: string; label: string; durationSeconds: number; }`
  - `export function extractStepTimers(stepText: string): StepTimerSpec[]`
  - `export function formatTimerClock(totalSeconds: number): string`

- [ ] **Step 1: Write failing tests in `tests/unit/cooking-timers.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import {
  extractStepTimers,
  formatTimerClock,
} from "@/lib/recipes/cooking-timers";

describe("extractStepTimers", () => {
  it("extracts single, compound, and range durations using lower bound for ranges", () => {
    expect(extractStepTimers("Simmer gently for 15 minutes until thickened.")).toEqual([
      { id: "15-min-900", label: "15 min", durationSeconds: 900 },
    ]);

    expect(extractStepTimers("Roast for 1 hour 30 min, then rest 45 seconds.")).toEqual([
      { id: "1-hr-30-min-5400", label: "1 hr 30 min", durationSeconds: 5400 },
      { id: "45-sec-45", label: "45 sec", durationSeconds: 45 },
    ]);

    expect(extractStepTimers("Bake for 10-12 minutes or 2 to 3 hrs.")).toEqual([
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
});

describe("formatTimerClock", () => {
  it("formats MM:SS and H:MM:SS cleanly and clamps negatives to 00:00", () => {
    expect(formatTimerClock(0)).toBe("00:00");
    expect(formatTimerClock(-5)).toBe("00:00");
    expect(formatTimerClock(65)).toBe("01:05");
    expect(formatTimerClock(3661)).toBe("1:01:01");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/cooking-timers.test.ts`
Expected: FAIL because `@/lib/recipes/cooking-timers` does not exist.

- [ ] **Step 3: Implement `src/lib/recipes/cooking-timers.ts`**

- Implement `extractStepTimers(stepText: string): StepTimerSpec[]`:
  - First match compound `(\d+)\s*(?:hours?|hrs?)\s*(?:and\s+)?(\d+)\s*(?:minutes?|mins?)` (case-insensitive, word boundaries) -> `durationSeconds = hours * 3600 + mins * 60`, `label = "${hours} hr ${mins} min"`, masking matched ranges or scanning non-overlapping spans so inner parts aren't double-matched.
  - Then match remaining single or range tokens: `(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b`.
  - Normalize unit display (`hr` / `min` / `sec`), compute `durationSeconds` from the first number (`lowerBound * multiplier`), build `label` (`"${a}-${b} ${unitShort}"` for ranges, `"${a} ${unitShort}"` for single values) and deterministic `id` (`${label.toLowerCase().replace(/\s+/g, "-")}-${durationSeconds}`).
  - Deduplicate by `id` preserving first-seen order; ignore zero-second matches.
- Implement `formatTimerClock(totalSeconds: number): string`:
  - Clamp non-finite / negative values to `0`, floor integer seconds, return `H:MM:SS` when `hours > 0`, otherwise `MM:SS` zero-padded.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/cooking-timers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/recipes/cooking-timers.ts tests/unit/cooking-timers.test.ts
git commit -m "feat(recipes): add step timer extraction and clock formatter"
```

---

### Task 3: Build `CookingModeOverlay` Component

**Files:**
- Create: `src/components/recipes/CookingModeOverlay.tsx`
- Test: `tests/unit/cooking-mode-overlay.test.tsx`

**Interfaces:**
- Consumes:
  - `RecipeInstruction` from `src/lib/domain/types.ts`
  - `ScaledIngredient`, `MAX_SERVINGS`, `MIN_SERVINGS`, `clampServings`, `formatCulinaryAmount` from `src/lib/recipes/scaling.ts`
  - `extractStepTimers`, `formatTimerClock` from `src/lib/recipes/cooking-timers.ts`
- Produces:
  - `export interface CookingModeOverlayProps { recipeTitle: string; instructions: readonly RecipeInstruction[]; scaledIngredients: readonly ScaledIngredient[]; targetServings: number; onChangeServings: (next: number) => void; checkedIndices: ReadonlySet<number>; onToggleIngredient: (index: number) => void; onClearChecked: () => void; onClose: () => void; }`
  - `export function CookingModeOverlay(props: CookingModeOverlayProps)`

- [ ] **Step 1: Write failing tests in `tests/unit/cooking-mode-overlay.test.tsx`**

Cover these scenarios using Vitest + Testing Library + `vi.useFakeTimers()` where helpful (always restore timers in `afterEach`):
1. **Step navigation & finish:** Renders Step 1 of 3 (`"Boil salted water."`), `Previous` disabled on Step 1; clicking `Next` moves to Step 2; clicking `Finish Cooking` on Step 3 calls `onClose`.
2. **Detected timers & concurrency:** Step text `"Simmer for 1 min and rest 10 sec"` renders `"Start 1 min timer"` and `"Start 10 sec timer"` buttons; clicking starts countdowns in the pinned timer strip; advancing `10s` transitions the 10s timer to `"Done"` without crashing when `window.AudioContext` is undefined; supports Pause/Resume, `+1m`, Reset, and Dismiss.
3. **Wake Lock lifecycle & resilience:** Calls `navigator.wakeLock.request("screen")` on mount and displays `"Screen awake"`; re-acquires after `visibilitychange` when `document.visibilityState === "visible"`; releases sentinel on unmount; renders cleanly without throwing when `navigator.wakeLock` is absent or rejects.
4. **Ingredients drawer & keyboard/escape safety:** Toggling `"Ingredients (1/2)"` opens the drawer showing `formatCulinaryAmount` outputs and shared checkboxes/servings controls; `ArrowRight` advances step when focus is NOT in an `<input>`, and is ignored when focus is inside the servings `<input>`; `Escape` closes an open Ingredients drawer first, and a second `Escape` calls `onClose`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/cooking-mode-overlay.test.tsx`
Expected: FAIL because `@/components/recipes/CookingModeOverlay` does not exist.

- [ ] **Step 3: Implement `src/components/recipes/CookingModeOverlay.tsx`**

Key structure (keep helpers small and single-purpose):
- Root dialog container: `role="dialog"`, `aria-modal="true"`, `aria-label="Cooking mode: ${recipeTitle}"`, `fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-50`.
- Body scroll lock: `useEffect` sets `document.body.style.overflow = "hidden"` and restores prior value on unmount.
- Wake lock hook/effect: requests `navigator.wakeLock?.request("screen")`, tracks `wakeLockActive` state, listens to `document` `visibilitychange` to re-request if `visibilityState === "visible"` and sentinel was released, calls `sentinel.release().catch(() => {})` on unmount, catches any errors silently.
- Timer interval & audio chime: single `1000ms` `setInterval` while any timer has `status === "running"`, decrementing `remainingSeconds` and playing a short `try/catch`-guarded Web Audio oscillator chime when any timer transitions to `"done"`.
- Keyboard handler: `Escape` closes Ingredients drawer if open, else calls `onClose()`; `ArrowLeft`/`ArrowRight` step back/forward unless `document.activeElement` is `INPUT` / `TEXTAREA` / `SELECT`.
- Touch swipe on main stage: record `touchStartX`/`touchStartY`; on `touchEnd`, navigate only when `Math.abs(dx) >= 50` and `Math.abs(dx) > Math.abs(dy) * 1.5`.
- Top bar: **Exit** button, truncated `recipeTitle`, conditional `"Screen awake"` badge (`wakeLockActive`), and **`Ingredients (${checkedIndices.size}/${scaledIngredients.length})`** button.
- Pinned timer bar (shown when `timers.length > 0`): renders each timer's step label, `formatTimerClock(remainingSeconds)`, `"Done"` status badge, **Pause/Resume**, **+1m**, **Reset**, and **Dismiss** buttons.
- Main stage: `Step ${currentIndex + 1} of ${instructions.length}`, progress bar (`role="progressbar"`), large step text (`text-xl sm:text-2xl md:text-3xl leading-relaxed`), and `"Start ${spec.label} timer"` buttons for `extractStepTimers(currentStep.text)`.
- Ingredients drawer: slide-over panel with servings stepper (`onChangeServings(clampServings(...))`), `formatCulinaryAmount(ing.scaledAmount, ing.unit)` labels, checkboxes calling `onToggleIngredient(index)`, and `Clear checked items` when `checkedIndices.size > 0`.
- Bottom thumb bar: `min-h-14` `Previous` and `Next` (or `Finish Cooking` on last step) buttons.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/cooking-mode-overlay.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/recipes/CookingModeOverlay.tsx tests/unit/cooking-mode-overlay.test.tsx
git commit -m "feat(recipes): add full-screen CookingModeOverlay with wake lock and timers"
```

---

### Task 4: Wire Cooking Mode & Culinary Fractions into `RecipeDetailView` and `GroceryListWorkspace`

**Files:**
- Modify: `src/components/recipes/RecipeDetailView.tsx:54-60, 260-462, 578-610`
- Modify: `src/components/grocery/GroceryListWorkspace.tsx:40-55`
- Modify: `tests/unit/recipe-detail-view.test.tsx:58-90` (update `1.5 cup` -> `1 1/2 cup` and add Cooking Mode integration tests)
- Modify: `tests/unit/grocery-list-workspace.test.tsx` (add fractional amount assertion)

**Interfaces:**
- Consumes: `CookingModeOverlay` (`src/components/recipes/CookingModeOverlay.tsx`), `formatCulinaryAmount` (`src/lib/recipes/scaling.ts`)

- [ ] **Step 1: Update & add failing unit tests in `tests/unit/recipe-detail-view.test.tsx` and `tests/unit/grocery-list-workspace.test.tsx`**

1. In `tests/unit/recipe-detail-view.test.tsx` line 71, update `/1\.5 cup plain yogurt/i` to `/1 1\/2 cup plain yogurt/i`.
2. Add tests in `tests/unit/recipe-detail-view.test.tsx`:
   - `"launches Cooking Mode, shares servings and checked ingredients with the detail view, and disables Start Cooking when instructions are empty"`:
     - Opens Cooking Mode via `Start Cooking` button, toggles ingredient in Ingredients drawer + increases servings, exits Cooking Mode, and asserts updated servings and checked count are reflected in `RecipeDetailView` and `document.body.style.overflow` is empty.
     - Renders a Recipe with `instructions: []` and asserts `Start Cooking` button is disabled.
3. In `tests/unit/grocery-list-workspace.test.tsx`, add a test verifying fractional non-metric Grocery items render as kitchen fractions (`0.75 cup` -> `"3/4 cup"`, `1.5 tbsp` -> `"1 1/2 tbsp"`) while metric items stay decimal (`150.5 g` -> `"150.5 g"`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/recipe-detail-view.test.tsx tests/unit/grocery-list-workspace.test.tsx`
Expected: FAIL (missing `Start Cooking` button, `1.5 cup` still decimal).

- [ ] **Step 3: Wire `CookingModeOverlay` and `formatCulinaryAmount` into `RecipeDetailView.tsx` and `GroceryListWorkspace.tsx`**

1. In `src/components/recipes/RecipeDetailView.tsx`:
   - Import `Play` (or `ChefHat` / `Flame`) from `lucide-react`, `formatCulinaryAmount` from `@/lib/recipes/scaling`, and `CookingModeOverlay` from `@/components/recipes/CookingModeOverlay`.
   - Add `const [isCookingMode, setIsCookingMode] = React.useState(false);`.
   - Add **Start Cooking** `<Button type="button" disabled={sortedInstructions.length === 0} onClick={() => setIsCookingMode(true)}>` in the header action bar.
   - Replace `ingredient.formattedAmount` with `formatCulinaryAmount(ingredient.scaledAmount, ingredient.unit)` in the ingredient list rendering.
   - Conditionally render `<CookingModeOverlay ... />` when `isCookingMode` and `sortedInstructions.length > 0`, passing `recipeTitle={recipe.title}`, `instructions={sortedInstructions}`, `scaledIngredients`, `targetServings`, `onChangeServings={setTargetServings}`, `checkedIndices`, `onToggleIngredient={toggleIngredient}`, `onClearChecked={() => setCheckedIndices(new Set())}`, `onClose={() => setIsCookingMode(false)}`.
2. In `src/components/grocery/GroceryListWorkspace.tsx`:
   - Import `formatCulinaryAmount` instead of `formatScaledAmount` from `@/lib/recipes/scaling`.
   - In `formatGroceryItemLabel`, use `formatCulinaryAmount(item.amount, item.unit)`.

- [ ] **Step 4: Run unit tests to verify they pass**

Run: `npx vitest run tests/unit/recipe-detail-view.test.tsx tests/unit/grocery-list-workspace.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/recipes/RecipeDetailView.tsx src/components/grocery/GroceryListWorkspace.tsx tests/unit/recipe-detail-view.test.tsx tests/unit/grocery-list-workspace.test.tsx
git commit -m "feat(recipes): wire Cooking Mode and culinary fractions into RecipeDetailView and GroceryList"
```

---

### Task 5: Update & Expand Playwright E2E Tests and Run Full Verification

**Files:**
- Modify: `tests/e2e/catalog.spec.ts:100-116`
- Modify: `tests/e2e/grocery-list.spec.ts:69-73`

- [ ] **Step 1: Update E2E assertions and add Cooking Mode E2E flow**

1. In `tests/e2e/catalog.spec.ts`:
   - Update line 102 from `/1\.5 cup plain yogurt/i` to `/1 1\/2 cup plain yogurt/i`.
   - After checking `rolled oats`, click `Start Cooking`, verify `dialog` (`Cooking mode: Berry Overnight Oats`) is visible with `Step 1 of`, click `Next`, start a detected timer if present or open `Ingredients` drawer and verify `rolled oats` checkbox is already checked, then exit Cooking Mode (`Exit` or `Finish Cooking`) and verify zero horizontal overflow and `errors === []`.
2. In `tests/e2e/grocery-list.spec.ts`:
   - Update line 71 from `/2\.5 cup rolled oats/i` to `/2 1\/2 cup rolled oats/i`.

- [ ] **Step 2: Run full typecheck, lint, unit tests, and E2E suite**

Run:
- `npm run typecheck` -> Expected: 0 errors
- `npm run lint` -> Expected: 0 errors
- `npm test` -> Expected: all Vitest suites PASS
- `npm run test:e2e` -> Expected: all Playwright desktop & mobile projects PASS

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/catalog.spec.ts tests/e2e/grocery-list.spec.ts
git commit -m "test(e2e): verify Cooking Mode flow and culinary fraction display"
```
