# Cooking Mode & Culinary Fractions Design

**Date:** 2026-12-03
**Status:** Approved
**Scope:** Project 1 of 3 for CookBook's home-cook usability roadmap

## Intent & Why

CookBook targets regular people who like to cook. Today, [RecipeDetailView.tsx](../../../src/components/recipes/RecipeDetailView.tsx) renders a standard scrollable recipe page where scaled amounts appear as raw decimals (`0.75 cup`, `0.33 clove`), the phone screen locks mid-recipe, and timers require leaving the app.

Cooking Mode turns any Catalog or Cookbook recipe into a focused, hands-friendly kitchen companion — keeping the screen awake, showing one large step at a time with clickable inline timers, and displaying kitchen-readable fractions.

## Goals, Non-Goals & Anti-Goals

### Goals
- **One-step-at-a-time Cooking Mode** launched from any recipe with instructions on `/catalog/[id]` or `/cookbook/[id]`.
- **Screen Wake Lock** while Cooking Mode is open, with automatic re-acquisition when returning to the browser tab and clean release on exit.
- **Inline step timers** automatically detected from instruction text, runnable concurrently in a pinned timer bar with audio + visual completion alerts.
- **Shared ingredient state**: opening Cooking Mode preserves `targetServings` and `checkedIndices` with `RecipeDetailView`, and exposes them in a quick-toggle Ingredients drawer.
- **Kitchen-friendly fractions** (`1/4`, `1/3`, `1/2`, `2/3`, `3/4`, mixed numbers like `1 1/2`) for non-metric units across `RecipeDetailView`, `CookingModeOverlay`, and `GroceryListWorkspace`.

### Non-Goals
- No database migrations, new API routes, or server-side persistence for step progress or timers.
- No automatic metric-to-imperial unit system conversion (e.g., `g` stays `g`, `cup` stays `cup`).
- No voice recognition / hands-free speech commands.
- No changes to the existing `formatScaledAmount` function or `ScaledIngredient` return shape (preserving existing unit test contracts).

### Anti-Goals
- Cluttering the cooking view with nutrition charts, tags, author bios, or decorative badges.
- Auto-starting timers without an explicit tap from the cook.
- Throwing runtime errors or broken UI when `navigator.wakeLock` or Web Audio is unavailable (e.g., unsupported browsers, headless E2E runners).
- Forcing users to re-check ingredients or re-scale servings when entering or exiting Cooking Mode.

## Constraints

- **Shared Catalog & Cookbook usage:** Must work for both authenticated users on `/cookbook/[id]` and unauthenticated guests on `/catalog/[id]`.
- **Contract preservation:** `tests/unit/recipe-scaling.test.ts` uses strict `toEqual` assertions on `scaleIngredients(...)` (`{ name, unit, baseAmount, scaledAmount, formattedAmount }`) and asserts `formatScaledAmount(1.25) === "1.25"` and `formatScaledAmount(0.5) === "0.5"`. Those exports and return shapes must remain intact.
- **No instructions edge case:** If `recipe.instructions.length === 0`, the **Start Cooking** trigger must be disabled (with a clear accessible label) or omitted so Cooking Mode never opens to an empty screen.
- **Domain terminology:** Use `Recipe`, `Cookbook`, `Catalog`, and `Grocery List` per `CONTEXT.md`.

## Approaches Considered

1. **In-page full-screen overlay + pure client helpers (Chosen):**
   Render a `CookingModeOverlay` (`fixed inset-0 z-50`) directly inside `RecipeDetailView.tsx`, backed by pure helpers in `src/lib/recipes/scaling.ts` and `src/lib/recipes/cooking-timers.ts`.
   - *Trade-off:* Zero new routes, zero navigation latency, and effortless state sharing with `targetServings` and `checkedIndices`; timers live in React state for the session and clear on full page reload.
2. **Dedicated `/cook` routes (`/catalog/[id]/cook` & `/cookbook/[id]/cook`) (Rejected):**
   Separate App Router pages synced via `?servings=` query params and `localStorage`.
   - *Trade-off:* Survives full page reload and has a distinct URL, but duplicates two route pages and splits ingredient/serving state across storage mechanisms.
3. **Supabase-persisted cooking state (Dropped):**
   Adds schema migrations, network latency, and auth barriers for transient stove-side state.

## Architecture & Behavior Decisions

### 1. Culinary Fraction Formatting (`src/lib/recipes/scaling.ts`)
- Keep `formatScaledAmount(amount: number)` and `scaleIngredients(...)` unchanged.
- Add `formatCulinaryAmount(amount: number, unit?: string): string`:
  - **Metric units kept decimal:** `g`, `gram`, `grams`, `kg`, `kilogram`, `kilograms`, `mg`, `milligram`, `milligrams`, `ml`, `milliliter`, `milliliters`, `l`, `liter`, `liters` (case-insensitive, trimmed). These delegate to `formatScaledAmount(amount)`.
  - **All other units (and empty unit `""`) formatted as fractions when close to standard kitchen fractions:**
    - Whole integer part `whole = Math.floor(rounded)`, fractional part `frac = rounded - whole` (after rounding `amount` to 2 decimals via `roundToTwoDecimals`).
    - Match `frac` within tolerance `0.03` against standard culinary fractions: `1/8` (`0.125`), `1/4` (`0.25`), `1/3` (`0.333`), `3/8` (`0.375`), `1/2` (`0.5`), `5/8` (`0.625`), `2/3` (`0.667`), `3/4` (`0.75`), `7/8` (`0.875`), and `0` / `1` (carrying into `whole + 1` if `frac >= 0.97`).
    - If `frac` does not match any standard fraction within `0.03` (for example `0.2 tbsp` or `0.15 tbsp`), fall back to `formatScaledAmount(rounded)` rather than distorting small spice measurements.
    - Format as `"${whole} ${fraction}"` when `whole > 0`, or `"${fraction}"` when `whole === 0`. Use ASCII slash fractions (`1/2`, `3/4`) for consistent font rendering, copy-paste, and screen-reader clarity.
- **Call sites:** Use `formatCulinaryAmount(ingredient.scaledAmount, ingredient.unit)` in `RecipeDetailView.tsx`, `CookingModeOverlay.tsx`, and `formatCulinaryAmount(item.amount, item.unit)` in `GroceryListWorkspace.tsx`.

### 2. Step Timer Extraction & Multi-Timer State (`src/lib/recipes/cooking-timers.ts`)
- Pure parser `extractStepTimers(stepText: string): StepTimerSpec[]` returning `{ id: string; label: string; durationSeconds: number }`:
  - Matches explicit duration phrases (case-insensitive):
    - Compound durations: e.g. `1 hour 30 minutes`, `1 hr 15 min` -> total seconds.
    - Simple durations: `N` followed by `hours|hour|hrs|hr|h`, `minutes|minute|mins|min|m` (word boundary so `"m"` does not match `"ml"` or `"mm"` — specifically restrict standalone abbreviations to `hr|hrs|min|mins|sec|secs|hours|hour|minutes|minute|seconds|second` to avoid false positives), `seconds|second|secs|sec`.
    - Ranges: e.g. `10-12 minutes`, `10–12 min`, `10 to 12 minutes` -> `durationSeconds` uses the **lower bound** (so the cook checks before burning) and `label` preserves the range (e.g., `"10-12 min"`).
  - Deduplicates identical `(label, durationSeconds)` occurrences within the same step.
- **Active timer behavior (in `CookingModeOverlay`):**
  - Clicking a step timer pill starts a countdown instance `{ instanceId, stepNumber, label, totalSeconds, remainingSeconds, status: "running" | "paused" | "done" }`.
  - Multiple timers can run concurrently (e.g., Step 1 rice + Step 3 sauce).
  - Each timer in the pinned timer strip supports **Pause / Resume**, **+1m** quick extension, **Reset**, and **Dismiss**.
  - When `remainingSeconds` hits `0`, status flips to `"done"`, displays a prominent completion badge/highlight in the timer bar, and triggers a gentle Web Audio API chime wrapped in `try/catch` (no-op if `AudioContext` is blocked or unavailable).

### 3. Cooking Mode Overlay (`src/components/recipes/CookingModeOverlay.tsx`) & Integration (`RecipeDetailView.tsx`)
- **Entry & Exit:**
  - Add a primary/prominent **Start Cooking** button in `RecipeDetailView.tsx`'s header action bar (alongside Save/Edit/Grocery actions). Disabled when `sortedInstructions.length === 0`.
  - Clicking **Start Cooking** opens `CookingModeOverlay` at Step 1 (`currentStepIndex = 0`) and locks background document scroll (`overflow: hidden` on `document.body` while mounted, restored on unmount).
  - Closing via the **Exit** button, **Finish** button on the final step, or pressing `Escape` closes the overlay without losing `targetServings` or `checkedIndices`.
- **Wake Lock (`navigator.wakeLock`):**
  - Request `navigator.wakeLock?.request("screen")` when `CookingModeOverlay` mounts.
  - Listen for `document` `visibilitychange`: if the document becomes `"visible"` while Cooking Mode is open and no active sentinel is held, re-request the wake lock.
  - Release the sentinel on unmount/exit and fail silently in unsupported environments. Show a subtle `"Screen awake"` indicator in the top bar only when an active sentinel is held.
- **Layout & Navigation (Option A — One Step at a Time):**
  - High-contrast dark surface (`bg-slate-950 text-slate-50`) for readability and reduced glare in the kitchen.
  - **Top bar:** Exit button, truncated Recipe title, optional `"Screen awake"` badge, and `"Ingredients (checked/total)"` button.
  - **Pinned timer strip:** Rendered below the top bar whenever at least one active/paused/completed timer exists.
  - **Main stage:** `Step {N} of {Total}` indicator + thin progress bar, large instruction copy (`text-xl sm:text-2xl md:text-3xl leading-relaxed`), and clickable `"Start {label} timer"` pills for any durations detected in the current step.
  - **Ingredients drawer:** Toggled from the top bar; displays the Recipe's serving stepper (`-` / `+`) and scaled ingredient checklist formatted with `formatCulinaryAmount`, mutating the same `targetServings` and `checkedIndices` state as `RecipeDetailView`.
  - **Bottom thumb bar:** Full-width split `Previous` (disabled on Step 1) and `Next` (or `Finish Cooking` on the final step) buttons sized for messy-hand tapping (`min-h-14`). Also support `ArrowLeft` / `ArrowRight` keyboard navigation (ignored when focus is inside an input) and horizontal swipe gestures on the main stage.

## Left to the Builder

- Exact Tailwind utility classes, responsive drawer presentation (side panel on desktop vs. bottom/full sheet on mobile), and SVG/Lucide icon choices.
- Exact Web Audio API tone sequence/duration for timer completion.
- Swipe distance/velocity threshold tuning so vertical scrolling on long steps isn't hijacked.
- Unit test coverage in `tests/unit/` (covering `formatCulinaryAmount`, `extractStepTimers`, and `CookingModeOverlay` step/timer/ingredients interactions) and Playwright E2E coverage in `tests/e2e/` verifying mobile & desktop Cooking Mode flow.
