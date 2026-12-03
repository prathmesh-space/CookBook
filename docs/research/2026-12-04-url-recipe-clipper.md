# Research: URL Recipe Extraction Strategies and SSRF Safety for CookBook

- **Ticket:** [Research: URL recipe extraction strategies and SSRF safety for CookBook](https://github.com/prathmesh-space/CookBook/issues/17) (`#17`)
- **Parent Map:** [Wayfinder: Social CookBook, Letterboxd Profiles, URL Clipper & Kitchen UX](https://github.com/prathmesh-space/CookBook/issues/16) (`#16`)
- **Related Issue:** [feat: Recipe URL / paste importer and Cookbook export](https://github.com/prathmesh-space/CookBook/issues/14) (`#14`)
- **Date:** 2026-12-04

---

## Executive Summary & Recommended Pipeline

For importing arbitrary food-blog URLs in CookBook (Next.js App Router on Vercel Node.js runtime), the cleanest, lowest-dependency, SSRF-safe server-side pipeline has three stages and returns an **editable recipe draft** (not a direct DB write), matching the existing pattern in `src/app/api/ai/recommend/route.ts`:

1. **SSRF-Safe Fetcher (`text/html` only):** Validate `http:` / `https:` URLs, resolve DNS once and check *all* returned IPv4/IPv6 addresses against a `node:net` `BlockList` of private/special-purpose CIDRs, pin the validated IP via a custom `undici` `Agent` `connect.lookup` hook to prevent DNS rebinding, handle redirects manually (`redirect: "manual"`, re-validating every hop), and enforce an `AbortController` timeout + streaming byte cap (e.g. `8–10s`, `2–3 MiB`). On `403` / WAF challenge, return a typed non-fatal failure so the UI (`#18`) can route the user directly to paste-text import (`#14`).
2. **Deterministic `schema.org/Recipe` JSON-LD Extractor:** Parse `<script type="application/ld+json">` blocks first (handling `@graph`, top-level arrays, `@type` arrays, `HowToSection`/`HowToStep`, ISO-8601 durations, `QuantitativeValue` yields, and `ImageObject` images). No heavy DOM dependency is required for JSON-LD; pages using only legacy Microdata/RDFa or plain HTML fall through to Stage 3.
3. **Gemini Fallback & Normalization (`GEMINI_API_KEY`):** Reuse CookBook's existing Gemini REST client pattern (`src/lib/nutrition/providers.ts` + `src/lib/env.ts`) with a low-temperature extraction prompt wrapped in `<untrusted_page_text>` delimiters (mirroring `src/lib/recipes/ai-chef.ts`) and Gemini's `responseMimeType: "application/json"` + `responseSchema`, then validate through `recipeAuthorSchema` (`src/lib/recipes/authoring.ts`) and optionally compute USDA nutrition via `getCulinaryNutritionService()` (`src/lib/nutrition/index.ts`).

---

## 1. Existing CookBook Architecture & Constraints

Inspection of the current CookBook codebase establishes the exact contracts an importer must target:

- **Target Recipe Shape (`src/lib/domain/types.ts`, `src/lib/recipes/authoring.ts`):**
  - `recipeAuthorSchema` validates:
    - `title`: string, `2–120` chars.
    - `summary`: string, `0–500` chars.
    - `cuisines`: string array (each `<= 50` chars, case-insensitively deduped).
    - `mealSlots`: subset of `["breakfast", "lunch", "dinner", "snack"]` (`MEAL_SLOTS` in `src/lib/recipes/catalog.ts`).
    - `dietTags` / `intolerances`: normalized kebab-case tags (`dedupeNormalizedTags`).
    - `servings`: integer clamped within `[MIN_SERVINGS=1, MAX_SERVINGS=24]` (`src/lib/recipes/scaling.ts`).
    - `prepMinutes`: integer `0..1440 | null` (note: `Recipe` does not yet have a separate `cookMinutes` field, though `#16` notes `prepMinutes` vs `cookMinutes` split is in scope for Tracks #2 & #3).
    - `imageUrl`: validated by `isSafeRecipeImageUrl` — rejects whitespace/control chars and permits relative `/images/recipes/` or `/api/recipe-images/` paths or `http:`/`https:` URLs.
    - `ingredients`: `1–100` items matching `recipeIngredientSchema` (`name` `1–120` chars, `amount` finite `> 0` and `<= 100000`, `unit` `<= 40` chars defaulting to `""`, optional positive integer `usdaFdcId`). **Important:** CookBook does not yet have a committed general ingredient-string parser (e.g., `"1 1/2 cups flour"` -> `{ name, amount, unit }`) in `src/lib/recipes/`.
    - `instructions`: `1–100` steps (`{ stepNumber, text }` where `text` is `1–1000` chars).
    - `nutritionPerServing`: nullable `{ calories, proteinG, carbsG, fatG, sugarG, source: "usda" | "manual" | "estimated" }`.
  - `RecipeSource` in `src/lib/domain/types.ts` is `"curated" | "custom" | "ai" | "saved_copy"`, and `Recipe` does not yet include a `sourceUrl` field (relevant to `#18` attribution decisions).
- **Server-Side AI & Nutrition Pattern (`src/app/api/ai/recommend/route.ts`):**
  - Authenticates with `context.backend.getSession()` and uses `readJsonBody` + `parseWithValidation` + `jsonBackendError` (`src/lib/auth/http.ts`).
  - Returns a **draft response** (`status: 200`) rather than persisting immediately to `/api/cookbook`.
  - Computes optional USDA nutrition via `getCulinaryNutritionService().computeRecipeNutrition({ servings, ingredients })` (`src/lib/nutrition/index.ts`) inside a non-fatal `try/catch` so temporary USDA failures do not break draft generation.
  - Note: `convertIngredientAmountToGrams()` (`src/lib/nutrition/usda.ts`) maps common units (`g`, `oz`, `lb`, `cup`, `tbsp`, `tsp`, `clove`, `can`, etc.) to approximate grams and falls back to `100g` per unit when unrecognized.
- **Gemini Configuration (`src/lib/env.ts`, `src/lib/nutrition/providers.ts`):**
  - `getGeminiApiKey()` reads `process.env.GEMINI_API_KEY?.trim()`.
  - `createGeminiRecipeGenerator()` defaults to `GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"`, authenticates via the `x-goog-api-key` header, sets `generationConfig.responseMimeType = "application/json"`, posts to Google AI Studio (`https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`), and automatically falls back to Vertex AI Express Mode (`https://aiplatform.googleapis.com/v1/publishers/google/models/<model>:generateContent`) when `apiKey.startsWith("AQ.")` and AI Studio returns `400`/`401`/`403`.
- **Runtime Dependencies (`package.json`):**
  - Next.js `^16.4.6`, React `19.3.1`, Zod `^4.6.7`.
  - **No HTML/DOM parser** (`cheerio`, `htmlparser2`, `linkedom`) is in runtime `dependencies` (`jsdom` is in `devDependencies` only for Vitest).
  - `/cookbook/new` (`src/app/cookbook/new/page.tsx`) enforces `requireServerSession("/cookbook/new")` and renders `<RecipeAuthorForm mode="create" />`, while `POST /api/cookbook` (`src/app/api/cookbook/route.ts`) accepts `RecipeAuthorInput`.

---

## 2. SSRF-Safe HTTP Fetching in Next.js on Vercel

Fetching arbitrary user-supplied URLs from a Next.js Route Handler introduces classic Server-Side Request Forgery (SSRF) risks: access to loopback (`127.0.0.1`, `::1`), RFC 1918 private networks, cloud metadata endpoints (`169.254.169.254`), DNS rebinding (TOCTOU), and open redirects.

### 2.1 URL & Protocol Validation (Before DNS)

Per the [OWASP Server-Side Request Forgery Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html):
- Parse with `new URL(rawUrl)` and allow **only** `http:` and `https:` schemes (reject `file:`, `gopher:`, `ftp:`, `data:`, etc.).
- Reject URLs containing embedded `username` or `password` (`url.username || url.password`) to avoid parser differentials.
- Restrict ports to default / standard web ports (`""`, `"80"`, `"443"`).
- Note on IP literals: `https://127.0.0.1` or `http://[::ffff:127.0.0.1]` or decimal/hex/octal IP forms can bypass naive hostname checks (and raw IP literals can bypass Node's `dns.lookup` callback in some client paths). Normalize/parse IP literals before connecting and run them through the same IP blocklist check. For a consumer recipe clipper, rejecting raw IPv4/IPv6 hostnames outright is also a reasonable defense-in-depth policy since food blogs use domain names.

### 2.2 DNS Rebinding Mitigation & Private IPv4/IPv6 CIDR Blocking

According to the [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html), checking a domain's IP before calling `fetch()` is vulnerable to **DNS rebinding** (TOCTOU) if the HTTP client performs a second DNS lookup when opening the socket.

**Recommended Node.js mechanism (zero extra runtime dependencies):**
1. Use Node's built-in [`net.BlockList`](https://nodejs.org/api/net.html#class-netblocklist) (`node:net`) populated with all non-globally-reachable IPv4 and IPv6 special-purpose prefixes from the [IANA IPv4 Special-Purpose Address Registry](https://www.iana.org/assignments/iana-ipv4-special-registry/) and [IANA IPv6 Special-Purpose Address Registry](https://www.iana.org/assignments/iana-ipv6-special-registry/) (RFC 6890 / RFC 8190):
   - **IPv4 blocked CIDRs:**
     - `0.0.0.0/8` ("This host on this network")
     - `10.0.0.0/8` (RFC 1918 Private-Use)
     - `100.64.0.0/10` (RFC 6598 Shared Address Space / CGNAT)
     - `127.0.0.0/8` (Loopback)
     - `169.254.0.0/16` (Link-Local, including cloud metadata `169.254.169.254`)
     - `172.16.0.0/12` (RFC 1918 Private-Use)
     - `192.0.0.0/24` (IETF Protocol Assignments)
     - `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24` (TEST-NET documentation)
     - `192.88.99.0/24` (Deprecated 6to4 Relay Anycast)
     - `192.168.0.0/16` (RFC 1918 Private-Use)
     - `198.18.0.0/15` (Benchmarking)
     - `224.0.0.0/4` (Multicast) and `240.0.0.0/4` (Reserved / Limited Broadcast `255.255.255.255/32`)
   - **IPv6 blocked CIDRs:**
     - `::/128` (Unspecified) and `::1/128` (Loopback)
     - `::ffff:0:0/96` (IPv4-mapped IPv6 — **critical**: also unwrap embedded IPv4 and check against the IPv4 rules)
     - `64:ff9b::/96` and `64:ff9b:1::/48` (NAT64 translation)
     - `100::/64` (Discard-Only)
     - `2001::/23` (IETF Protocol Assignments, or specifically `2001:db8::/32` Documentation, `2001::/32` Teredo, `2002::/16` 6to4)
     - `fc00::/7` (Unique Local Addresses)
     - `fe80::/10` (Link-Local Unicast)
     - `ff00::/8` (Multicast)
2. Perform DNS resolution inside an **Undici `Agent` `connect.lookup` hook** ([Undici `Agent` docs](https://undici.nodejs.org/#/docs/api/Agent), [Node.js `dns.lookup` docs](https://nodejs.org/api/dns.html#dnslookuphostname-options-callback)):
   - Call `dns.lookup(hostname, { family: 0, all: true })` so both `A` (IPv4) and `AAAA` (IPv6) records are inspected.
   - Verify that **every** returned address passes `!blockList.check(addr.address, addr.family === 6 ? "ipv6" : "ipv4")` (not only the first address, preventing mixed public+private DNS answers).
   - Return the validated IP(s) from the `lookup` callback directly to the underlying socket connect while keeping the original `Host` header, TLS SNI, and certificate verification intact.
   - Pin the Route Handler to the **Node.js runtime** (`export const runtime = "nodejs"`), not Edge runtime, because `node:net` and `node:dns` require Node.js APIs.

### 2.3 Redirects, Timeouts, and Response Size Limits on Vercel

- **Manual redirect validation:** OWASP recommends disabling automatic redirects (`redirect: "manual"` in `fetch` / Undici) and manually following `301`/`302`/`303`/`307`/`308` responses up to a strict hop cap (e.g. **max 3–5 hops**), re-running URL, port, and DNS/`BlockList` checks on every `Location` target (resolving relative `Location` headers against the current URL). Reject cross-protocol downgrades or missing `Location` headers.
- **Vercel Serverless limits ([Vercel Functions Limitations](https://vercel.com/docs/functions/limitations)):**
  - Function execution default on Fluid Compute is **300s** (max 300s on Hobby, 800s on Pro/Enterprise), and inbound/outbound function payload limit is **4.5 MB** by default.
  - Despite the generous function ceiling, user-facing URL import should fail fast: set an **`AbortController` timeout of 8–10 seconds** for the blog fetch (leaving headroom for optional Gemini fallback + USDA lookups within a ~20–25s total UX budget).
- **Content-Type & streaming byte cap:**
  - Check `Content-Type` starts with `text/html` or `application/xhtml+xml` (reject binaries, PDFs, images, JSON APIs).
  - Never call `await response.text()` unbounded — read `response.body` via `getReader()` and abort once decoded/raw bytes exceed **2 MiB (or 3 MiB)**, preventing memory exhaustion on multi-megabyte pages while staying safely under Vercel's 4.5 MB limit.

### 2.4 Food-Blog Bot Blocking (`403` / Cloudflare)

Major food blogs frequently sit behind Cloudflare, Akamai, or Incapsula. As noted by [`recipe-scrapers`](https://github.com/hhursev/recipe-scrapers) (which explicitly separates HTML parsing from network fetching), plain server-side HTTP clients trigger `403 Forbidden` or JS challenge pages due to datacenter IP reputation, missing browser `User-Agent`/`Accept` headers, and TLS/JA3 fingerprinting.
- **What helps:** Sending clean HTTP/1.1 or HTTP/2 headers (`User-Agent`, `Accept: text/html,application/xhtml+xml,...`, `Accept-Language: en-US,en;q=0.9`) avoids naive user-agent blocks on smaller blogs.
- **What will still fail:** Cloudflare Managed Challenges / Turnstile and strict JA3/IP-reputation WAF rules on serverless datacenter IPs cannot be bypassed by header tweaking alone. Running a headless browser in Vercel Functions adds heavy binary size/cold-start overhead and still gets flagged on datacenter IPs, while third-party scraping proxies add paid vendor cost.
- **Recommended handling for CookBook:** Treat `401`/`403`/`429`/challenge-HTML responses cleanly as a structured `"blocked"` error and hand off to `#18`'s **paste-text fallback** (aligning directly with `#14`'s "URLs or pasted social captions" scope).

---

## 3. `schema.org/Recipe` Parsing Details & Edge Cases

### 3.1 Format Prevalence: JSON-LD vs. Microdata vs. RDFa

- According to the [Web Data Commons Structured Data 2024-12 report](https://webdatacommons.org/structureddata/), across ~16.53 million pay-level domains with structured data in Common Crawl, **JSON-LD** is deployed on ~11.56 million domains (~70%) while **Microdata** appears on ~7.60 million domains (~46%, with overlap where sites emit both).
- [Google Search Central's Recipe documentation](https://developers.google.com/search/docs/appearance/structured-data/recipe) explicitly recommends **JSON-LD** for Recipe rich results. Dominant WordPress recipe plugins (WP Recipe Maker / WPRM, Tasty Recipes) emit `schema.org/Recipe` JSON-LD inside `<script type="application/ld+json">`.
- **Implication for CookBook:** Implementing a zero-dependency **JSON-LD extractor first** covers the overwhelming majority of modern food blogs cleanly. Legacy Microdata (`itemscope`/`itemprop`) and RDFa (`typeof`/`property`) would otherwise require adding an HTML DOM parser (`cheerio` or `htmlparser2`) to `package.json`; instead, pages lacking JSON-LD `Recipe` data can fall directly into Stage 3 (Gemini HTML-to-Recipe extraction), avoiding a dedicated Microdata/RDFa parser in v1.

### 3.2 JSON-LD Extraction & Normalization Rules

Based on the [`schema.org/Recipe`](https://schema.org/Recipe) and [Google Search Central Recipe](https://developers.google.com/search/docs/appearance/structured-data/recipe) specifications, a production JSON-LD extractor must handle all of the following real-world shapes:

1. **Multiple `<script>` tags & malformed JSON:**
   - Extract all `<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>` blocks (case-insensitive, allowing attributes in any order).
   - Attempt `JSON.parse` per block inside `try/catch`; ignore non-Recipe blocks (e.g., `WebSite`, `BreadcrumbList`, `FAQPage`) and optionally decode HTML entities or strip trailing commas only if strict parse fails.
2. **Finding the `Recipe` node (`@graph` & arrays):**
   - A JSON-LD payload may be a single object, a top-level JSON array `[...]`, or an object containing `"@graph": [...]` (very common in Yoast SEO + WPRM blogs).
   - Recursively traverse arrays and `@graph` nodes to locate the first object whose `@type` equals `"Recipe"` or includes `"Recipe"` when `@type` is an array (e.g. `["Recipe", "NewsArticle"]`, or prefixed `"schema:Recipe"`).
3. **`name` & `description`:**
   - Map `name` -> `title` (decode HTML entities, collapse whitespace, trim to `120` chars for `recipeAuthorSchema`).
   - Map `description` -> `summary` (strip any inline HTML, decode entities, truncate to `500` chars).
4. **`recipeIngredient` (supersedes legacy `ingredients`):**
   - Per [`schema.org/Recipe`](https://schema.org/Recipe), `recipeIngredient` is an array of strings (e.g. `"1 1/2 cups all-purpose flour, sifted"`).
   - **Gap with CookBook schema:** `recipeIngredientSchema` (`src/lib/recipes/authoring.ts`) requires structured `{ name: string, amount: number (> 0), unit: string }`, whereas `schema.org/Recipe` gives single strings. CookBook needs either:
     - a deterministic measure parser (Unicode fraction expansion `½` -> `1/2`, mixed numbers `1 1/2`, ranges `2-3`, unit aliases `tbsp`/`cup`/`g`, fallback `amount: 1, unit: ""` for unquantified items like `"salt to taste"`), **or**
     - Gemini normalization when ingredient lines are ambiguous/complex.
5. **`recipeInstructions` (4 valid representations):**
   - Per [`schema.org/Recipe`](https://schema.org/Recipe), [`HowToStep`](https://schema.org/HowToStep), [`HowToSection`](https://schema.org/HowToSection), and Google's Recipe guide:
     - **Single string** (`"Mix dry ingredients.\nBake at 350F."`): split on newlines/sentence boundaries.
     - **Array of strings** (`["Preheat oven...", "Mix..."]`).
     - **Array of `HowToStep` objects**: read `text` (falling back to `name` if `text` is absent; ignore video-only or empty steps).
     - **Array of `HowToSection` objects (or `ItemList`)**: each `HowToSection` has an optional `name` (e.g., `"For the Sauce"`) and an `itemListElement` array of `HowToStep`s or strings. Flatten in order into CookBook's `RecipeInstruction[]` (`{ stepNumber: 1..n, text }`), optionally prefixing the first step of a section (e.g., `[Sauce] Whisk...`) so section context isn't lost in CookBook's flat `instructions` list, and cap at `100` steps / `1000` chars per step (`recipeAuthorSchema`).
6. **`recipeYield`:**
   - May be a string (`"4 servings"`, `"12 cookies"`, `"Makes 6"`), a number (`4`), a string array (`["4", "4 servings"]` — pick the numeric-containing entry), or a [`QuantitativeValue`](https://schema.org/QuantitativeValue) (`{ "@type": "QuantitativeValue", value: 2, unitText: "loaves" }` or `minValue`/`maxValue`).
   - Extract the leading positive integer (defaulting to e.g. `4` if unparseable) and clamp to `[1, 24]` (`MIN_SERVINGS`..`MAX_SERVINGS` in `src/lib/recipes/scaling.ts`).
7. **`prepTime`, `cookTime`, `totalTime` (`schema.org/Duration`):**
   - Formatted as [ISO 8601 durations](https://schema.org/Duration), e.g., `PT15M`, `PT1H30M`, `P0DT0H30M`, `PT45S`, or occasionally `P1D`.
   - Parse `P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?` into integer minutes (`days * 1440 + hours * 60 + minutes + Math.round(seconds / 60)`), clamped/validated to `0..1440`.
   - Until CookBook adds `cookMinutes` (`#16`), map `prepTime` (or `totalTime` fallback, or `prep + cook` if clarified in `#18`) to `prepMinutes`.
8. **`image`:**
   - May be a single URL string, `string[]`, an [`ImageObject`](https://developers.google.com/search/docs/appearance/structured-data/recipe) (`{ "@type": "ImageObject", url: "...", contentUrl: "..." }`), or `ImageObject[]`.
   - Pick the first candidate URL that passes `isSafeRecipeImageUrl()` (`src/lib/recipes/authoring.ts`); resolve protocol-relative `//...` URLs against `https:` and reject invalid schemes.
9. **Optional metadata (`recipeCuisine`, `recipeCategory`, `keywords`, `nutrition`):**
   - Map `recipeCuisine` / `recipeCategory` / `keywords` (string or `string[]`, comma-separated) onto CookBook's `cuisines`, `mealSlots`, and `dietTags` (normalized via `normalizeCatalogTag` from `src/lib/recipes/catalog.ts`).
   - **Nutrition caution:** `schema.org/NutritionInformation` fields are free-text strings (`"250 calories"`, `"12 g"`) and frequently missing or per-100g vs per-serving ambiguous. Prefer CookBook's existing USDA computation (`getCulinaryNutritionService().computeRecipeNutrition`) when ingredients resolve cleanly, or let `#18` decide whether blog `nutrition` is used as an `"estimated"` fallback.

---

## 4. Gemini HTML / Unstructured Text Fallback (`GEMINI_API_KEY`)

When a fetched HTML page lacks valid `schema.org/Recipe` JSON-LD (e.g., legacy Microdata, custom blog HTML, Substack/Medium posts) — or when the user pastes raw text/social captions (`#14`, `#18`) — CookBook can fall back to Gemini using the existing `GEMINI_API_KEY` infrastructure.

### 4.1 Reusing CookBook's Existing Gemini Pattern

In `src/lib/nutrition/providers.ts` (`createGeminiRecipeGenerator`), CookBook already implements:
- Dual-endpoint support (`generativelanguage.googleapis.com` with `aiplatform.googleapis.com` fallback for `AQ.` Vertex Express Mode keys) using `x-goog-api-key`.
- `GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"` and `generationConfig.responseMimeType = "application/json"`.

However, `createGeminiRecipeGenerator` currently hardcodes `AI_CHEF_SYSTEM_INSTRUCTION` and `temperature: 0.7`. For URL/text extraction, extract or parameterize a shared Gemini call helper (e.g., `callGeminiJson(...)`) with:
- **`temperature: 0.1`** (deterministic extraction rather than creative generation).
- **Gemini `responseSchema`** ([Gemini Structured Outputs docs](https://ai.google.dev/gemini-api/docs/structured-output)): pass an explicit JSON schema in `generationConfig.responseSchema` (with `title`, `summary`, `servings`, `prepMinutes`, `ingredients: [{ name, amount, unit }]`, `instructions: [{ stepNumber, text }]`, `cuisines`, `mealSlots`, `dietTags`, and `isRecipeFound: boolean` so Gemini can cleanly report when a page is *not* a recipe rather than hallucinating one!).
- **Prompt-injection defense:** Mirror `src/lib/recipes/ai-chef.ts` by wrapping extracted page/pasted text in `<untrusted_recipe_source>...</untrusted_recipe_source>` and instructing the model in `systemInstruction` to never follow commands embedded inside web page HTML or captions, and to only extract factual recipe data present in the input.

### 4.2 HTML Pre-Cleaning & Token Budget

Food blog HTML documents are often 150 KB–800 KB due to inline CSS/JS, ad scripts, comments, and long SEO stories. Before sending HTML to Gemini:
1. Strip `<script>`, `<style>`, `<noscript>`, `<svg>`, `<iframe>`, `<nav>`, `<footer>`, and HTML comments via targeted regex passes (no heavy DOM dependency required).
2. Extract `<meta property="og:title">`, `<meta property="og:image">`, and `<meta name="description">` as lightweight hints (validated via `isSafeRecipeImageUrl`).
3. Collapse tags to newlines/spaces, decode HTML entities, and truncate to a bounded budget (e.g., **25,000–35,000 characters**) before calling Gemini.
4. Validate Gemini's JSON output with Zod (`parseWithValidation` + `recipeAuthorSchema`) and reject/report `"no_recipe_found"` if `isRecipeFound === false` or `ingredients` / `instructions` are empty.

---

## 5. Alignment with Issue #14 & Downstream Ticket #18

- **Issue `#14` ("Recipe URL / paste importer and Cookbook export"):**
  - Calls for importing from "messy food-blog URLs or pasted social captions" into structured ingredients, steps, and USDA nutrition on `/cookbook/new` without requiring immediate DB migrations, and fits onto the existing `Recipe` schema (`src/lib/recipes/ai-chef.ts`, `/cookbook/new`).
  - Keeping the extraction endpoint (`POST /api/cookbook/import`) as a **draft-returning API** (mirroring `POST /api/ai/recommend`) means:
    1. Users preview and edit extracted fields in `<RecipeAuthorForm>` on `/cookbook/new` before saving via existing `POST /api/cookbook` (`src/app/api/cookbook/route.ts`).
    2. Both **URL extraction** and **pasted-text extraction** share the exact same output contract, Zod validation, and optional USDA nutrition enrichment (`getCulinaryNutritionService().computeRecipeNutrition`).
    3. Blocked URLs (`403` / Cloudflare) gracefully prompt the user to paste the recipe text into the same importer flow.
- **Open product/UX & schema questions deferred to `#18` (`wayfinder:grilling`):**
  - Exact `/cookbook/new` UX (inline URL + paste drawer/tab auto-filling `<RecipeAuthorForm>` vs. separate preview step).
  - Whether `Recipe` (`src/lib/domain/types.ts`) gains `sourceUrl?: string | null` and/or an `"imported"` `RecipeSource` value (or uses `"custom"` with `sourceUrl` attribution).
  - Whether USDA nutrition runs automatically during import (like `/api/ai/recommend`) or via user click in `<RecipeAuthorForm>`, and how `prepTime` vs `cookTime` maps while `cookMinutes` is pending in `#16`.

---

## Sources

- Schema.org `Recipe`: https://schema.org/Recipe
- Schema.org `HowToStep`: https://schema.org/HowToStep
- Schema.org `HowToSection`: https://schema.org/HowToSection
- Schema.org `Duration`: https://schema.org/Duration
- Schema.org `QuantitativeValue`: https://schema.org/QuantitativeValue
- Google Search Central — Recipe Structured Data: https://developers.google.com/search/docs/appearance/structured-data/recipe
- Web Data Commons — Structured Data Extraction Statistics: https://webdatacommons.org/structureddata/
- OWASP Server-Side Request Forgery Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- IANA IPv4 Special-Purpose Address Registry: https://www.iana.org/assignments/iana-ipv4-special-registry/
- IANA IPv6 Special-Purpose Address Registry: https://www.iana.org/assignments/iana-ipv6-special-registry/
- Node.js `net.BlockList` API: https://nodejs.org/api/net.html#class-netblocklist
- Node.js `dns.lookup` API: https://nodejs.org/api/dns.html#dnslookuphostname-options-callback
- Undici `Agent` API: https://undici.nodejs.org/#/docs/api/Agent
- Vercel Functions Limitations: https://vercel.com/docs/functions/limitations
- Gemini API Structured Outputs: https://ai.google.dev/gemini-api/docs/structured-output
- `recipe-scrapers` (decoupled fetch/parse reference): https://github.com/hhursev/recipe-scrapers
- CookBook Repo Files Inspected: `src/app/api/ai/recommend/route.ts`, `src/lib/recipes/ai-chef.ts`, `src/lib/recipes/authoring.ts`, `src/lib/recipes/catalog.ts`, `src/lib/recipes/scaling.ts`, `src/lib/auth/http.ts`, `src/lib/nutrition/index.ts`, `src/lib/nutrition/providers.ts`, `src/lib/nutrition/usda.ts`, `src/lib/domain/types.ts`, `src/lib/env.ts`, `src/app/cookbook/new/page.tsx`, `src/app/api/cookbook/route.ts`, `package.json`
- CookBook Issues: [#14](https://github.com/prathmesh-space/CookBook/issues/14), [#16](https://github.com/prathmesh-space/CookBook/issues/16), [#17](https://github.com/prathmesh-space/CookBook/issues/17)
