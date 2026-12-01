# CookBook

A personal and community culinary application for discovering **Recipes**, curating a private **Cookbook**, generating structured dishes with **AI Chef**, scheduling **Meals** across daily **Meal Slots**, building a **Grocery List**, and tracking **Nutrition Goals**.

## Tech Stack

- **Framework:** Next.js (App Router, TypeScript)
- **Styling:** Tailwind CSS with neutral semantic UI primitives
- **Backend Seam:** `AppBackend` port with a Supabase Postgres + Storage adapter and an in-memory adapter (`src/lib/backend/`)
- **Testing:** Vitest + Testing Library (unit/contract tests) and Playwright (desktop & mobile E2E)

## Getting Started (Local Mode)

Without external credentials, CookBook runs out of the box using the in-memory `AppBackend` and fixture nutrition/AI providers:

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
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | `usda_food_cache` writes | Service role key used server-side to cache USDA foods. Never prefix with `NEXT_PUBLIC_`. |
| `USDA_FDC_API_KEY` | **Server-only** | Live USDA nutrition lookup | USDA FoodData Central API key (`api.nal.usda.gov`). Falls back to fixture foods when unset. |
| `GEMINI_API_KEY` | **Server-only** | Live AI Chef generation | Google Gemini API key (`gemini-2.5-flash`). Falls back to fixture drafts when unset. |
| `STOCK_PHOTO_API_KEY` | **Server-only** | AI Chef cover photos | Pexels API key for food stock photography. Falls back to local SVG assets when unset. |
| `APP_ORIGIN` / `ALLOWED_HOSTS` | **Server-only** (Optional) | Non-Vercel reverse proxies | Explicit origin or comma-separated hostnames trusted for `x-forwarded-host`. |

## Supabase Setup

1. Apply all SQL migrations in `supabase/migrations/` in order (`0001_profiles.sql` through `0008_security_hardening.sql`) via the Supabase CLI (`supabase db push`) or SQL Editor.
2. In **Supabase Authentication -> URL Configuration**, add your local (`http://localhost:3000/auth/callback`) and production (`https://<your-domain>/auth/callback`) redirect URLs.
3. Configure Google OAuth provider credentials in Supabase Auth if enabling **Continue with Google**.

## Vercel Deployment Checklist

1. Connect the repository in Vercel (`Framework Preset: Next.js`).
2. Add the environment variables above in **Project Settings -> Environment Variables** (ensure `SUPABASE_SERVICE_ROLE_KEY`, `USDA_FDC_API_KEY`, `GEMINI_API_KEY`, and `STOCK_PHOTO_API_KEY` are never exposed as `NEXT_PUBLIC_*`).
3. Deploy and verify `GET /api/health` returns `{ "status": "ok" }` with `"adapter": "supabase"` and `"supabase": { "configured": true }`.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts the Next.js development server |
| `npm run build` | Builds the production Next.js bundle |
| `npm run start` | Serves the production Next.js build |
| `npm run typecheck` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run lint` | Runs ESLint across the repository |
| `npm test` | Runs the Vitest unit and contract test suite |
| `npm run test:e2e` | Builds the app and runs Playwright E2E checks across desktop and mobile |
