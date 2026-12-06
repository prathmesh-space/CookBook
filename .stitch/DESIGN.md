---
name: "CookBook — Pastoral Ledger"
description: "Authentic Stardew Valley farmhouse ledger design system synthesized from Foundations 01A, Foundations 01B, and Components 02A: stepped oak bevels, buttercream parchment layers, Pixelify Sans + Silkscreen + Plus Jakarta Sans typography, segmented End-of-Day ledger numerals, and tactile pixel controls."
---

# Design System: CookBook — Pastoral Ledger

## 1. Visual Theme & Atmosphere

**CookBook — Pastoral Ledger** is a warm, tactile, nostalgic culinary workspace grounded in cozy farming-sim ledger craft and handwritten farmhouse recipe books. The entire interface sits inside a 3-layer **Stepped Oak Bevel** picture-frame border over a warm **Meadow Canvas Mat** (`#D6C191`), pairing **Buttercream Parchment** (`#FCE7B2`) sheets with crisp pixel typography, recessed slot wells, and clean, scannable kitchen ergonomics.

## 2. Color Palette & Roles

```yaml
colors:
  light:
    background: "#D6C191"
    on_background: "#3E1A08"
    surface: "#FCE7B2"
    surface_container_lowest: "#FFF4D4"
    surface_container_low: "#FCE7B2"
    surface_container: "#F6D79A"
    surface_container_high: "#E2B572"
    surface_container_highest: "#CFA05E"
    on_surface: "#3E1A08"
    on_surface_variant: "#7A421A"
    primary: "#B86624"
    on_primary: "#FFF4D4"
    primary_container: "#F4A925"
    on_primary_container: "#3E1A08"
    secondary: "#3EA332"
    on_secondary: "#FFF4D4"
    secondary_container: "#E3EED4"
    on_secondary_container: "#246B1E"
    tertiary: "#3B7CC4"
    on_tertiary: "#FFF4D4"
    tertiary_container: "#FBE5B0"
    on_tertiary_container: "#3E1A08"
    outline: "#4A1F0A"
    outline_variant: "#8F5122"
    inverse_surface: "#4A1F0A"
    inverse_on_surface: "#FFF4D4"
    error: "#A82419"
    on_error: "#FFF4D4"
```

### 01 · Wood & Parchment Surfaces
- **Buttercream Parchment (`#FCE7B2` · `surface-parchment`)**: Primary ledger sheet background.
- **Parchment Highlight (`#FFF4D4`)**: Elevated recipe cards, active workspace tab, and pinned notes.
- **Warm Honey Paper (`#F6D79A` · `surface-warm`)**: Filter panels, secondary card wells, and imported badges.
- **Recessed Sand Slot (`#E2B572` · `surface-inset`)**: Sunken search inputs, slot wells, and slider tracks.
- **Sunlit Cedar Bevel (`#DC9142` · `secondary-cedar`)**: Top/left wood bevel highlight.
- **Warm Oak Plank (`#B86624` · `secondary-oak`)**: Top wooden shelf navigation bar and outer wood frame body.
- **Roasted Mahogany Shadow (`#6F2E0E`)**: Bottom/right wood bevel shadow and recessed well inner top/left lip.
- **Espresso Bark Ink (`#4A1F0A` · `border-bark`)**: Crisp `2px–3px` structural outlines, dark walnut hover tooltips, and primary borders.
- **Meadow Canvas Mat (`#D6C191`)**: Outer backdrop framing the wood-beveled ledger.

### 02 · Valley Accents & Ink Hierarchy
- **Sunburst Amber (`#F4A925` · `primary-amber`)**: Primary CTAs (`Save Recipe`, `Search`), `NEW!` badges, and active tab lips.
- **Meadow Sage (`#3EA332` · `accent-sage`)**: `"Cooked It!"`, `PUBLISHED` badges, checked ingredient boxes, and calorie progress bars.
- **Harvest Crimson (`#A82419` · `accent-crimson`)**: Segmented `KCAL` ledger numerals, `+8G OVER` / `+120 OVER` alerts, `[X]` close buttons, and berry cork pins.
- **Blueberry Slot (`#3B7CC4` · `accent-sky`)**: Active meal-slot chips (`Dinner`), `VARIATION` badges.
- **Valley Sky (`#2998E8` · `bg-valley`)**: Secondary sky accent.
- **XP Star Gold (`#FFD046` · `accent-gold`)**: Top/left keycap highlights on amber buttons and star accents.

## 3. Typography & Ledger Numerals (Foundations 01B)

- **Display Hero (`36px` / `42px` · `Pixelify Sans` 700)**: Page titles (`Farmer's Cookbook`, `Catalog`).
- **Scroll Banner (`28px` / `34px` · `Pixelify Sans` 700)**: Curled scroll ribbon headers.
- **Section Title (`20px` / `26px` · `Pixelify Sans` 700)**: Major section headings.
- **Card Heading (`16px` / `20px` · `Pixelify Sans` 600)**: Recipe card titles (`Blueberry Tart Variation`).
- **Recipe Body (`15px` / `22px` · `Plus Jakarta Sans` 400)**: Clean, fast-scanning descriptions and ingredient/step copy.
- **Badge & Meta (`12px` / `14px` · `Silkscreen` 700)**: Uppercase micro tags (`NEW! · 25 MIN · 320 KCAL · DINNER`) and segmented End-of-Day `KCAL` digit boxes.

*(Note: In Stitch theme tokens where `Pixelify Sans` is not a built-in enum, `SPACE_MONO` is used as the theme fallback while generated HTML loads `Pixelify Sans`, `Silkscreen`, and `Plus Jakarta Sans` from Google Fonts.)*

## 4. Signature Surface Grammar & Components (01A & 02A)

- **Stepped Oak Bevel**: 3-layer pixel wood trim (`3px` `#4A1F0A` bark outline, `4px` `#B86624` oak shell with `#DC9142` top/left highlight and `#6F2E0E` bottom/right shadow, `2px` `#4A1F0A` inner stroke).
- **Curled Scroll Ribbon**: Top title cap overlapping wood modals.
- **Pinned Cork Note**: `#FFF4D4` cream sheet with crimson berry pins for callouts and notices.
- **Recessed Slot & Plaque**: Inverted bevel `#E2B572` slot well paired with `#4A1F0A` dark walnut hover plaques.
- **Top Wooden Shelf Navigation**: `#B86624` shelf bar with `[Pot] CookBook` plaque, 8 workspace tabs (`Home`, `Catalog`, `Feed`, `Cookbook`, `AI Chef`, `Meal Planner`, `Grocery List`, `Health` — active tab elevated in `#FFF4D4`), `@farmer_adi` chip, and `[X]` crimson button.
- **Stepped Pixel Buttons & Square Controls**: `4px` bottom keycap lip; `Save Recipe` (`#F4A925`), `Cooked It!` (`#3EA332`), `Adapt Variation` (`#FFF4D4`), `Disabled` (`#E2B572`), plus square `[X]`, `[OK]`, `[<] Servings [>]`, and grid/list/`?` controls.
- **Inputs, Chips & Sliders**: Recessed search bar with `USDA + LOCAL` micro tag; meal-slot chips (`Breakfast`, `Lunch`, `Dinner` active `#3B7CC4`, `Snack`); `16px` square checkboxes; green goal progress slider with crimson readout.
- **Badges & Toasts**: `NEW!` (amber), `PUBLISHED` (sage), `VARIATION` (blueberry), `IMPORTED` (warm honey), `+120 OVER` (crimson); dark walnut hover tooltips; cream toast bar with `[OK]` action.
- **Shape & Roundness**: Crisp soft-pixelated corners (`2px–4px` border radius, `ROUND_FOUR`).
