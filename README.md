# CookBook

A personal and community culinary application for discovering **Recipes**, curating a private **Cookbook**, generating structured dishes with **AI Chef**, scheduling **Meals** across daily **Meal Slots**, building a **Grocery List**, and tracking **Nutrition Goals**.

## Tech Stack

- **Framework:** Next.js (App Router, TypeScript)
- **Styling:** Tailwind CSS with neutral semantic UI primitives
- **Backend Seam:** `AppBackend` port with an in-memory adapter (`src/lib/backend/`) and Supabase configuration baseline (`.env.example`)
- **Testing:** Vitest + Testing Library (unit/contract tests) and Playwright (desktop & mobile E2E)

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables (optional for local baseline)**

   Copy `.env.example` to `.env.local` and fill in your Supabase public credentials when connecting a Supabase project:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_ANON_KEY=
   ```

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). Check service readiness at `/api/health`.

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
