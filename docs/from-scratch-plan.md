# CookBook v2 — From-Scratch Project Plan (Vercel + Supabase)

> Grounded in [codebase-audit.md](./codebase-audit.md), domain terminology in [CONTEXT.md](../CONTEXT.md), and ADRs [0001](./adr/0001-vercel-supabase-clean-slate.md)–[0004](./adr/0004-community-publishing-snapshot-copies.md).

---

## 1. Locked Product & Architecture Decisions

| Decision | Choice | Reference |
|---|---|---|
| **Hosting, DB, Auth, Storage** | Ditch Firebase completely; **Vercel + Supabase** (clean slate, zero `cookbook-666` migration) | [ADR-0001](./adr/0001-vercel-supabase-clean-slate.md) |
| **App Framework** | **Next.js (App Router + TypeScript)** | [ADR-0002](./adr/0002-nextjs-app-router.md) |
| **Discovery & Nutrition ($0)** | **Seeded Supabase Catalog + USDA FoodData Central + AI Chef** (no Spoonacular/Edamam) | [ADR-0003](./adr/0003-free-recipe-catalog-and-usda-nutrition.md) |
| **Community Publishing** | Authors can publish recipes to the **Catalog**; saving creates an **independent snapshot copy** in the saver's **Cookbook** | [ADR-0004](./adr/0004-community-publishing-snapshot-copies.md) |
| **Access Model** | Public landing & **Catalog** browsing; Auth required for personal **Cookbook**, **AI Chef**, **Meal** planning, **Grocery List**, and **Health** | [CONTEXT.md](../CONTEXT.md) |
| **Shopping Replacement** | **Meal-Plan Grocery List** (replaces deleted Cart/Order/MailBox) | [CONTEXT.md](../CONTEXT.md) |
| **AI Chef & Cover Images ($0)** | Free-tier Gemini text model returning schema-validated JSON recipes (with step-by-step instructions) + free stock food photos / user uploads to Supabase Storage | — |
| **Meal Planning & Macros** | Calendar **Meals** with **Meal Slots** (`breakfast`, `lunch`, `dinner`, `snack`) + serving multipliers + auto-computed USDA macros (with manual override) + `>= 0` **Nutrition Goals** | [CONTEXT.md](../CONTEXT.md) |
| **Visual Design** | Deferred for later — build with clean, minimal **Tailwind CSS + shadcn/ui** semantic components so styling/theme redesign swaps cleanly later | — |

---

## 2. Core User Flows

1. **Auth & Profile**: Email/password + Google OAuth via `@supabase/ssr` cookie sessions; user profile holds `displayName` and optional dietary preferences.
2. **Public Landing & Discover Catalog**: Unauthenticated visitors and signed-in users can browse/search the seeded **Catalog** + community **Published Recipes** with working diet, intolerance, cuisine, and meal-slot filters, and view full **Recipe** details.
3. **My Cookbook (Unified Private Library)**: Signed-in users manage saved snapshot copies, custom-authored recipes, and AI-generated recipes in one filterable library, toggle favorites, edit recipes, or publish/unpublish their own creations to the **Catalog**.
4. **Rich Recipe Detail & Cook Mode**: Cover photo, prep/cook time, servings scaler, checkable ingredients, step-by-step instructions, per-serving nutrition, Save/Fork copy, Schedule Meal, and Add to Grocery List.
5. **Create / Edit Recipe**: Form with step editor, cover image upload to **Supabase Storage**, ingredient search/normalization, automatic **USDA FoodData Central** macro computation, and manual macro override.
6. **AI Chef**: Server-side free-tier Gemini recipe generation using meal slot, **Cookbook** tastes, pantry ingredients, and dietary/macro constraints; outputs full validated recipes (including cooking steps) with free stock/uploaded cover photos.
7. **Calendar Meal Planner & Grocery List**: Timezone-safe local-date calendar (`YYYY-MM-DD`) supporting single-day and date-range planning across **Breakfast / Lunch / Dinner / Snack** slots from any **Cookbook** or **Catalog** recipe with serving multipliers, plus a **Grocery List** aggregated from planned dates or individual recipes with check-off and manual items.
8. **Health & Nutrition Analytics**: Dedicated `/health` route + quick Calendar drawer comparing scheduled **Meals** × serving multipliers against daily **Nutrition Goals** (`>= 0`, prefilled when editing) using cached per-recipe nutrition.

---

## 3. Target Architecture & Deep Module Seams

- **Framework & Styling**: **Next.js (App Router, TypeScript)**, **Tailwind CSS + shadcn/ui**, `lucide-react`, **Zod**, **TanStack Query**.
- **Testing**: **Vitest + Testing Library** (pure in-process modules + deep modules tested through in-memory adapters) + **Playwright** (E2E user journeys).

```text
Next.js App Router UI (thin Server & Client modules — zero SQL, zero SDK imports)
   │
   ├── Auth Session Module ─────────▶ Seam: AuthAdapter (Supabase SSR Auth | In-Memory)
   ├── Cookbook & Catalog Store ────▶ Seam: StoreAdapter (Supabase Postgres+Storage | In-Memory)
   ├── Nutrition Lookup Module ─────▶ Seam: NutritionAdapter (Vercel /api/nutrition + USDA | In-Memory)
   ├── AI Chef Module ──────────────▶ Seam: AIAdapter (Vercel /api/ai + Stock Photo | In-Memory)
   ├── Meal Planner & Macro Engine ─▶ Pure In-Process Module (local dates, slots, macro sums)
   ├── Grocery Aggregator Module ───▶ Pure In-Process Module (ingredient merging & scaling)
   └── Recipe Authoring Module ─────▶ Pure In-Process Validation & Ingredient Normalization
```

---

## 4. Target Supabase Database & Storage Design

### 4.1 Tables (`public` schema, RLS enabled on every table)

1. **`profiles`**
   - `id` `uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
   - `display_name` `text`
   - `avatar_url` `text`
   - `dietary_preferences` `text[] DEFAULT '{}'`
   - `created_at`, `updated_at` `timestamptz`

2. **`recipes`** *(holds curated catalog seeds, private cookbook recipes, and community-published recipes)*
   - `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `owner_id` `uuid REFERENCES auth.users(id) ON DELETE CASCADE` *(`NULL` for curated system seeds, user UUID for user-owned recipes)*
   - `source` `text NOT NULL CHECK (source IN ('curated', 'custom', 'ai', 'saved_copy'))`
   - `is_public` `boolean NOT NULL DEFAULT false`
   - `source_recipe_id` `uuid REFERENCES public.recipes(id) ON DELETE SET NULL` *(attribution link for snapshot copies; copying breaks dependency on future author edits/deletes)*
   - `author_name` `text` *(snapshot attribution label)*
   - `title` `text NOT NULL`
   - `summary` `text DEFAULT ''`
   - `cuisines` `text[] DEFAULT '{}'`
   - `dish_types` `text[] DEFAULT '{}'` *(e.g. `breakfast`, `lunch`, `dinner`, `snack`)*
   - `diet_tags` `text[] DEFAULT '{}'` *(e.g. `vegan`, `vegetarian`, `gluten-free`, `keto`)*
   - `servings` `integer NOT NULL DEFAULT 1`
   - `prep_minutes` `integer`
   - `image_url` `text` *(Supabase Storage URL or free stock photo URL)*
   - `ingredients` `jsonb NOT NULL DEFAULT '[]'` *(`[{ name, amount, unit, usdaFdcId? }]`)*
   - `instructions` `jsonb NOT NULL DEFAULT '[]'` *(`[{ stepNumber, text }]`)*
   - `nutrition_per_serving` `jsonb` *(`{ calories, proteinG, carbsG, fatG, sugarG, source: 'usda' | 'manual' | 'estimated' }`)*
   - `ai_metadata` `jsonb` *(`{ inspiredBy, reasoning, promptType }`)*
   - `is_favorite` `boolean NOT NULL DEFAULT false`
   - `created_at`, `updated_at` `timestamptz`

3. **`meal_plan_entries`** *(replaces nested `Plans/{date}` docs)*
   - `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id` `uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `plan_date` `date NOT NULL` *(local calendar date `YYYY-MM-DD`, never UTC-shifted)*
   - `meal_slot` `text NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner', 'snack'))`
   - `recipe_id` `uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE`
   - `servings_multiplier` `numeric(5,2) NOT NULL DEFAULT 1.0`
   - `position` `integer NOT NULL DEFAULT 0`
   - `created_at` `timestamptz`

4. **`nutrition_goals`** *(replaces `Health/{uid}.HealthGoals`)*
   - `user_id` `uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
   - `calories` `integer NOT NULL CHECK (calories >= 0)`
   - `protein_g` `integer NOT NULL CHECK (protein_g >= 0)`
   - `carbs_g` `integer NOT NULL CHECK (carbs_g >= 0)`
   - `fat_g` `integer NOT NULL CHECK (fat_g >= 0)`
   - `sugar_g` `integer NOT NULL CHECK (sugar_g >= 0)`
   - `updated_at` `timestamptz`

5. **`grocery_items`** *(replaces deleted `Cart` / `Order`)*
   - `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `user_id` `uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
   - `name` `text NOT NULL`
   - `amount` `numeric(10,2)`
   - `unit` `text DEFAULT ''`
   - `checked` `boolean NOT NULL DEFAULT false`
   - `source_recipe_id` `uuid REFERENCES public.recipes(id) ON DELETE SET NULL`
   - `source_date_range` `text`
   - `created_at` `timestamptz`

6. **`usda_food_cache`** *(server-side cache for USDA FoodData Central responses)*
   - `fdc_id` `integer PRIMARY KEY`
   - `description` `text NOT NULL`
   - `nutrients_per_100g` `jsonb NOT NULL`
   - `cached_at` `timestamptz NOT NULL DEFAULT now()`

### 4.2 Row-Level Security & Storage
- **`recipes` RLS**:
  - `SELECT`: `is_public = true OR auth.uid() = owner_id`
  - `INSERT` / `UPDATE` / `DELETE`: `auth.uid() = owner_id`
- **`profiles`**, **`meal_plan_entries`**, **`nutrition_goals`**, **`grocery_items` RLS**: `auth.uid() = user_id` for all operations (`profiles.id = auth.uid()`).
- **`usda_food_cache`**: readable by authenticated users / written via server route using service role.
- **Storage bucket `recipe-images`**: user-scoped upload path `{user_id}/{recipe_id}.webp` enforced via storage RLS `(storage.foldername(name))[1] = auth.uid()::text`.

---

## 5. Vercel Server Seam (`/app/api/*`)

All secrets (`GEMINI_API_KEY`, `USDA_FDC_API_KEY`, `STOCK_PHOTO_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) live exclusively in Vercel server env vars:

1. `GET /api/nutrition/search?q=...` — Searches USDA FoodData Central foods/ingredients (with Postgres cache).
2. `POST /api/nutrition/compute` — Takes recipe ingredients + servings, resolves USDA macros, returns normalized per-serving nutrition.
3. `POST /api/ai/recommend` — Authenticated route; builds structured prompt from Cookbook + pantry + dietary/macro constraints, calls free-tier Gemini text model, validates output with Zod, attaches free stock cover URL, returns complete recipe drafts.
4. `GET /api/health` — Sanity check for deployment & env configuration.

---

## 6. Phased Implementation Roadmap

### Phase 0 — Repo Reset & Tooling
- Run `/setup-matt-pocock-skills` if tracking via GitHub Issues or `.scratch/`.
- Clean out CRA + Firebase (`firebase`, `functions/`, `dataconnect/`, `src/dataconnect-generated/`, `firebase.json`, `.firebaserc`, `firestore.*`, `.firebase/`), unused npm deps (`@sendgrid/mail`, `openai`, `bootstrap`, `reactstrap`, `react-bootstrap`, `styled-components`, `is-wsl`, `fusion-cli`), and stray `public/` files.
- Initialize clean **Next.js (App Router + TypeScript)** + Tailwind CSS + shadcn/ui + Zod + TanStack Query + Vitest + Playwright.

### Phase 1 — Supabase Schema, Auth & Responsive Shell
- Create Supabase SQL migrations (tables, indexes, full-text search index on `recipes`, RLS policies, `recipe-images` Storage bucket, auth profile trigger).
- Seed initial curated **Catalog** recipes (`source = 'curated', is_public = true`).
- Implement **Auth Session** module (`@supabase/ssr` + Email/Password + Google OAuth) and minimal responsive **App Shell** (full desktop/mobile parity, easy to restyle later).

### Phase 2 — Catalog Discovery & My Cookbook
- Implement **Cookbook & Catalog Store** module behind `StoreAdapter` (Supabase adapter + in-memory test adapter).
- Build public `/` + **Catalog** discovery with full-text & tag filtering (`diet_tags`, `dish_types`, `cuisines`).
- Build **My Cookbook** (Saved copies, Custom, AI, Favorites), **Snapshot Copy on Save**, **Publish / Unpublish** toggle, and **Recipe Detail & Cook Mode** (servings scaler, instructions, macros).

### Phase 3 — Custom Authoring & USDA Nutrition Engine
- Implement `/api/nutrition/search`, `/api/nutrition/compute`, and **Recipe Authoring** module.
- Build Create/Edit Recipe workflow with step-by-step instructions editor, Storage image upload, USDA macro calculation, and manual macro override.

### Phase 4 — AI Chef ($0 Free Tier)
- Implement `/api/ai/recommend` with Zod schema validation + free stock cover lookup.
- Build **AI Chef** UI with meal slot, pantry ingredients, dietary/macro inputs, Save to Cookbook, and quick Schedule to Planner.

### Phase 5 — Calendar Meal Planner, Grocery List & Health Analytics
- Implement pure **in-process Meal Planner & Macro Engine** and **Grocery Aggregator** with thorough Vitest tests.
- Build Calendar planner (`Meal Slots`, serving multipliers, desktop + touch date ranges), **Grocery List** generator/checklist, and dedicated `/health` macro analytics page (`>= 0` goals, prefilled edit form).

### Phase 6 — Visual Redesign Pass, Security Audit & Launch
- Run dedicated UI/design polish (`/prototype` if exploring layouts) over the uncoupled semantic components.
- Run `/audit-codebase` across Next.js Route Handlers, RLS policies, auth redirects, and HTML/Markdown sanitization.
- Run Playwright E2E suite and deploy cleanly to Vercel.
