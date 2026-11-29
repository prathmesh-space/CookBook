# Rebuild on Next.js App Router with TypeScript

The existing Create React App (`react-scripts`) setup is unmaintained, freezes mobile/desktop routing at render time, and lacks a server seam for Spoonacular and AI calls. We will rebuild using Next.js App Router with TypeScript on Vercel rather than migrating to a Vite SPA with standalone serverless functions. App Router gives us native Route Handlers, server-side route protection via `@supabase/ssr`, and unified layouts in one codebase, at the cost of enforcing Server/Client Component boundaries.
