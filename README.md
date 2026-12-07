# CookBook

A personal and community culinary application for discovering **Recipes**, sharing on the community **Feed**, curating a private **Cookbook**, clipping recipes from the web, generating dishes with **AI Chef**, cooking with an interactive **Cooking Mode**, scheduling **Meals** across daily **Meal Slots**, building a **Grocery List**, and tracking **Nutrition Goals**.

## Features

- **Home, Catalog & Social Feed (`/`, `/catalog`, `/feed`)**:
  - Dual-mode Home spread featuring a **Today's Meals** command center with live serving scaling alongside curated picks.
  - **Catalog** with random daily picks (**Shuffle Picks**) and multi-facet filtering by search query, diet, cuisine, and **Meal Slot**.
  - Community **Feed** of **Published Recipes** with newest/popular sorting, likes, comments, creator profile links, and context-aware sharing.
- **Private Cookbook, Variations & Clipper (`/cookbook`, `/cookbook/new`, `/cookbook/import`)**:
  - Author custom Recipes, save independent snapshot copies from the Catalog or Feed, or duplicate any public Recipe as a **Variation** with automatic `Adapted from` attribution.
  - Import **Imported Recipes** from a URL (with SSRF protection) or pasted text—kept private unless adapted into a Variation.
  - Upload cover images and maintain owner-only **Private Notes** and chronological **Cook Logs** (*Cooked It!*).
- **Interactive Cooking Mode & Print View (`/cookbook/[id]`, `/catalog/[id]`)**:
  - Full-screen step-by-step **Cooking Mode** with screen wake lock, culinary fraction scaling, inline step-matched ingredient chips, and automatic countdown timers parsed from step instructions.
  - Clean print layout for physical kitchen copies.
- **AI Chef (`/ai-chef`)**:
  - Generate structured Recipes tailored to your **Meal Slot**, pantry ingredients, and dietary constraints via Google Gemini (with deterministic fixture fallback when no API key is configured).
- **Meal Planner, Grocery List & Health (`/planner`, `/grocery-list`, `/health`)**:
  - Schedule **Meals** on local calendar dates across `Breakfast`, `Lunch`, `Dinner`, and `Snack` **Meal Slots**.
  - Aggregate scaled ingredients from scheduled Meals or individual Recipes into a checkable **Grocery List** alongside manual items.
  - Set daily **Nutrition Goals** (calories, protein, carbs, fat, sugar) and compare scheduled Meals against targets using USDA FoodData Central or fixture nutrition data.
- **Creator Profiles (`/profile`, `/u/[username]`)**:
  - Public creator pages with unique `@username` handles, avatar uploads, bio, social links, **Top 3** pinned favorite public Recipes, and Published Recipes.

## Architecture & Tech Stack

- **Framework:** Next.js 16 (App Router, TypeScript) & React 19
- **Styling:** Tailwind CSS v4 with a Pastoral Ledger aesthetic and custom pixel-art section icons
- **Application & Persistence Seam:** `CookBookApp` (`src/lib/app/`) enforces domain rules—session access, publishing, Variation attribution, atomic Top 3 pinning, and Grocery List aggregation—above the `PersistencePort` seam (`src/lib/backend/persistence-port.ts`), implemented by both a Supabase Postgres + Storage adapter and an in-memory adapter. See [CONTEXT.md](CONTEXT.md) for canonical domain terminology.
- **Testing:** Vitest + Testing Library (unit & contract tests) and Playwright (desktop & mobile E2E)

## Getting Started (Local Mode)

Without external credentials, CookBook runs out of the box using the in-memory persistence adapter and fixture nutrition/AI providers:

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Run the development server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) and verify readiness at `/api/health`.

## Environment Variables (Supabase, USDA, Gemini, Stock Photos)

Copy `.env.example` to `.env.local` for local connected development, or configure these in **Vercel Project Settings -> Environment Variables** for production:

| Variable | Scope | Required for | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase Auth, DB & Storage | Your Supabase project URL (`https://<ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase Auth, DB & Storage | Your Supabase anonymous/publishable key. |
| `NEXT_PUBLIC_SITE_URL` | Public (Optional) | OAuth redirects | Canonical app origin (e.g. `https://your-app.vercel.app`). |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | `usda_food_cache` writes & seed scripts | Service role key used server-side to cache USDA foods and run seed scripts. Never prefix with `NEXT_PUBLIC_`. |
| `USDA_FDC_API_KEY` | **Server-only** | Live USDA nutrition lookup | USDA FoodData Central API key (`api.nal.usda.gov`). Falls back to fixture foods when unset. |
| `GEMINI_API_KEY` | **Server-only** | Live AI Chef generation | Google Gemini API key (`gemini-2.5-flash`). Falls back to fixture drafts when unset. |
| `STOCK_PHOTO_API_KEY` | **Server-only** | AI Chef cover photos | Pexels API key for food stock photography. Falls back to local SVG assets when unset. |
| `APP_ORIGIN` / `ALLOWED_HOSTS` | **Server-only** (Optional) | Non-Vercel reverse proxies | Explicit origin or comma-separated hostnames trusted for `x-forwarded-host`. |

## Supabase Setup

1. Apply all SQL migrations in `supabase/migrations/` in order (`0001_profiles.sql` through `0019_atomic_top_recipes_rpc.sql`) via the Supabase CLI (`supabase db push`) or the SQL Editor.
2. In **Supabase Authentication -> URL Configuration**, add your local (`http://localhost:3000/auth/callback`) and production (`https://<your-domain>/auth/callback`) redirect URLs.
3. Configure Google OAuth provider credentials in Supabase Auth if enabling **Continue with Google**.
4. *(Optional)* Populate the public catalog or community feed using the `npm run seed:*` scripts with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` configured in `.env.local`.

## Vercel Deployment Checklist

1. Connect the repository in Vercel (`Framework Preset: Next.js`).
2. Add the environment variables above in **Project Settings -> Environment Variables** (ensure `SUPABASE_SERVICE_ROLE_KEY`, `USDA_FDC_API_KEY`, `GEMINI_API_KEY`, and `STOCK_PHOTO_API_KEY` are never exposed as `NEXT_PUBLIC_*`).
3. Deploy and verify `GET /api/health` returns `"status": "ok"` with `"backend": { "status": "ready", "adapter": "supabase", ... }` and `"supabase": { "configured": true }`.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts the Next.js development server |
| `npm run build` | Builds the production Next.js bundle |
| `npm run start` | Serves the production Next.js build |
| `npm run typecheck` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run lint` | Runs ESLint across the repository |
| `npm test` | Runs the Vitest unit and contract test suite |
| `npm run test:watch` | Runs Vitest in watch mode |
| `npm run test:e2e` | Runs Playwright E2E checks across desktop and mobile |
| `npm run seed:catalog` | Seeds curated catalog recipes from TheMealDB into Supabase |
| `npm run seed:indian` | Seeds Indian catalog recipes into Supabase |
| `npm run seed:bulk` | Bulk-seeds recipes from Food.com datasets into Supabase |
| `npm run seed:feed` | Seeds sample community chef profiles, published recipes, likes, and comments |
