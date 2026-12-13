# Android App Architecture & Performance Research for CookBook

> Research baseline: CookBook Next.js 16 + React 19 + Tailwind CSS v4 + Supabase web app (`package.json`, `next.config.ts`, `src/proxy.ts`, `src/app/`, `src/lib/`), evaluated against primary official documentation from Android Developers, Chrome for Developers, Next.js, Capacitor, Expo, React Native, and Supabase.

---

## 1. CookBook Codebase Baseline & Mobile Constraints

Before choosing an Android delivery model, the current repository imposes concrete architectural facts:

| Area | Verified Repository State | Impact on Android Options |
|---|---|---|
| **Framework & UI** | Next.js `^16.4.6`, React `^19.3.1`, Tailwind CSS `^4.3.5`, `zod` `^4.6.7` (`package.json`) | Pure web UI; cannot run natively outside a browser/WebView without a native UI layer (RN/Compose). |
| **Rendering & Config** | `next.config.ts` does **not** set `output: "export"`; sets security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`). Pages such as `src/app/cookbook/page.tsx` use `export const dynamic = "force-dynamic"`. | Static bundling (e.g., Capacitor `output: "export"`) cannot run Next.js SSR pages or Route Handlers locally without refactoring the app to a pure client SPA + external API. |
| **Auth & CSRF Proxy** | `src/proxy.ts` uses `@supabase/ssr` (`^0.12.7`) cookie sessions (`createSupabaseServerClientFromBridge` in `src/lib/supabase/server.ts`) and `isSameOriginMutation` (`src/lib/auth/http.ts`), which blocks `sec-fetch-site: cross-site` and cross-origin `Origin` headers on state-changing `/api/*` requests. | Browser/TWA inherits cookie-based auth seamlessly. Native/Capacitor clients calling `/api/*` from a different origin or without browser cookies must either switch to Bearer JWT auth or adapt CORS/origin checks. |
| **Server-Only Endpoints** | `0` `"use server"` Server Actions; all mutations and server secrets live in `src/app/api/**` (`/api/ai/recommend`, `/api/nutrition/*`, `/api/cookbook/import` with SSRF protection, `/api/cookbook/image`, `/api/recipe-images/[userId]/[filename]`, `/api/auth/oauth`) plus `/auth/callback` (`src/app/auth/callback/route.ts`). | Whatever Android shell is chosen, CookBook's server endpoints (`src/app/api/**`) remain required for AI Chef, USDA nutrition, URL recipe import, and image handling. |
| **PWA Readiness** | `public/` contains only `public/images/recipes/*.svg`. There is currently **no** Web App Manifest (`src/app/manifest.ts` or `public/manifest.json`) and **no** Service Worker (`sw.js`). | TWA/Play Store distribution requires adding a valid manifest, HTTPS origin, and Service Worker offline/error handling first. |
| **Portable Domain Logic** | `src/lib/domain/types.ts`, `src/lib/recipes/scaling.ts`, `src/lib/recipes/cooking-timers.ts`, and `src/lib/grocery/aggregator.ts` are pure TypeScript modules with no DOM or `next/server` imports. | Directly reusable as-is in an Expo / React Native TypeScript app (or mirrored in Kotlin for native/KMP). |
| **Viewport Baseline** | `src/app/layout.tsx` already exports `viewportFit: "cover"` for edge-to-edge / cutout-aware mobile rendering. | Helpful starting point for TWA and WebView edge-to-edge layouts. |

---

## 2. Option A — Trusted Web Activity (TWA / Bubblewrap)

A **Trusted Web Activity** renders a hosted Progressive Web App (PWA) full-screen inside an Android app using a protocol based on Chrome Custom Tabs, with zero browser chrome (no URL bar) ([Chrome TWA Docs](https://developer.chrome.com/docs/android/trusted-web-activity/)).

### How It Works & Standardized Tooling
- **Bubblewrap (`@bubblewrap/cli`)**: Official Chrome Labs Node.js CLI (`npm i -g @bubblewrap/cli`) that reads your Web App Manifest (`bubblewrap init --manifest=https://<domain>/manifest.json`), generates a minimal Gradle Android project, and builds a signed `.apk` / `.aab` (`bubblewrap build`) ([Chrome TWA Docs](https://developer.chrome.com/docs/android/trusted-web-activity/)).
- **Digital Asset Links (DAL)**: To suppress the URL bar, Chrome verifies ownership between the Android package and web origin via `https://<domain>/.well-known/assetlinks.json` (`relation: ["delegate_permission/common.handle_all_urls"]`, `package_name`, and release signing key `sha256_cert_fingerprints`). If DAL verification fails, Chrome gracefully falls back to a standard Custom Tab with an address bar ([Chrome TWA Docs](https://developer.chrome.com/docs/android/trusted-web-activity/)).
- **Next.js App Router PWA Setup**: Next.js natively supports Web App Manifests via `src/app/manifest.ts` (`MetadataRoute.Manifest` with `display: "standalone"`, `start_url`, `icons`), while Service Worker precaching and runtime caching are typically wired via `@serwist/next` + `serwist` ([Next.js PWA Guide](https://nextjs.org/docs/app/guides/progressive-web-apps)).

### Performance, Weight & Play Store Quality Criteria
- **Lightweight Binary**: Because rendering uses the user's installed, auto-updating Chrome/browser engine instead of bundling Chromium or a JS runtime, the Android wrapper APK/AAB has a minimal native footprint and shares cookies, cache, and Web APIs (Web Push, Background Sync, Web Share, Credential Management) with Chrome ([Chrome TWA Docs](https://developer.chrome.com/docs/android/trusted-web-activity/)).
- **Play Store Quality & Offline Criteria**: Chrome enforces strict quality checks for Play Store TWAs: the app must pass DAL verification, avoid unhandled HTTP `404`/`5xx` responses on main document loads, and register a **Service Worker** that handles offline states gracefully without crashing ([Chrome TWA Docs](https://developer.chrome.com/docs/android/trusted-web-activity/)).

### Fit & Limitations for CookBook
- **Pros**: Preserves 100% of CookBook's Next.js 16 SSR (`src/app/cookbook/page.tsx`), `src/proxy.ts` cookie auth, Google OAuth (`src/app/auth/callback/route.ts`), and `/api/*` routes with zero backend rewrite. Fastest path to Google Play.
- **Cons / Constraints**: Requires an installed TWA-capable browser (Chrome is standard on Play-certified Android); native app cannot directly read DOM/`localStorage` (host communication goes via URLs/Intents); offline cooking mode (viewing saved recipes and running timers offline) requires deliberate Service Worker + client cache (e.g., IndexedDB) engineering in Next.js; `next.config.ts` `X-Frame-Options: DENY` does not block top-level TWA navigation, though `Permissions-Policy` (`camera=()`) would need adjustment if camera barcode/recipe scanning is later added.

---

## 3. Option B — Capacitor (Native WebView + Native Plugins)

**Capacitor** wraps a web bundle inside a native Android `WebView` and exposes native OS capabilities through a JS-to-Kotlin/Java plugin bridge ([Capacitor Config Docs](https://capacitorjs.com/docs/config)).

### Next.js Integration Constraints (`output: 'export'` vs `server.url`)
- **Static Export (`output: "export"`)**: Capacitor's standard production pattern bundles static web assets into `webDir` (e.g., `out/` from Next.js `output: "export"` with `images: { unoptimized: true }`). **Constraint for CookBook**: Next.js `output: "export"` disables SSR (`force-dynamic`), `src/proxy.ts`, and in-bundle `/api/*` Route Handlers. Using it would require converting all `src/app/` pages into client-rendered views and deploying `/api/*` separately—plus modifying `isSameOriginMutation` (`src/lib/auth/http.ts`) and cookie/Bearer auth so cross-origin `WebView` requests (`https://localhost` via `server.androidScheme: "https"`) are accepted.
- **Remote `server.url`**: Capacitor supports `server.url` for live reload during development ([Capacitor Config Docs](https://capacitorjs.com/docs/config)), but shipping a production store app that only wraps a remote URL is discouraged for app store distribution and still hits WebView cookie/OAuth hurdles.

### Android WebView Performance, Plugins & Deep Links
- **Startup & System UI**:
  - `@capacitor/splash-screen` integrates with the Android 12+ SplashScreen API (`launchAutoHide: false` paired with `SplashScreen.hide()` after hydration prevents white WebView flashes) ([Capacitor SplashScreen](https://capacitorjs.com/docs/apis/splash-screen)).
  - `@capacitor/status-bar` controls bar styling; note that on Android 15/16+ (API 35/36+) enforcing edge-to-edge, `overlaysWebView` and `backgroundColor` have limited or no effect and layouts must respect system insets ([Capacitor StatusBar](https://capacitorjs.com/docs/apis/status-bar)).
- **R8 / ProGuard Shrinking**: Release builds (`./gradlew bundleRelease`) can enable `minifyEnabled true` with `proguard-android-optimize.txt`, provided Capacitor bridge keep rules (`-keep class com.getcapacitor.** { *; }`, `-keep class com.capacitorjs.** { *; }`) are retained in `proguard-rules.pro` so reflection-based plugins do not crash ([Capacitor Android Docs](https://capacitorjs.com/docs/android)).
- **Deep Links & Auth**: Requires `@capacitor/app` (`App.getLaunchUrl()` and `App.addListener("appUrlOpen", ...)`) plus `AndroidManifest.xml` intent filters (`custom_url_scheme` in `strings.xml` or `android:autoVerify="true"` App Links + `assetlinks.json`) ([Capacitor Deep Links](https://capacitorjs.com/docs/guides/deep-links)).

### Fit & Limitations for CookBook
- **Assessment**: Poorer fit than TWA if keeping Next.js SSR (because `output: "export"` breaks CookBook's SSR and `src/proxy.ts` architecture), and poorer scrolling/animation smoothness than React Native or Jetpack Compose because all UI still renders inside Android `WebView` rather than native widgets.

---

## 4. Option C — React Native + Expo (Cross-Platform Native UI)

**React Native** (managed/prebuilt with **Expo**) renders genuine native Android views driven by JavaScript/TypeScript, letting CookBook reuse TypeScript domain logic while achieving native list scrolling and animations ([React Native New Architecture](https://reactnative.dev/docs/the-new-architecture/landing-page)).

### Modern Performance Stack (New Architecture + Hermes)
- **New Architecture (Fabric + TurboModules + JSI + Codegen)**: Enabled by default in modern Expo SDKs ([Expo New Architecture](https://docs.expo.dev/guides/new-architecture/)).
  - **Fabric** replaces the asynchronous JSON bridge with synchronous JSI layout/rendering and React concurrent features ([React Native New Architecture](https://reactnative.dev/docs/the-new-architecture/landing-page)).
  - **TurboModules** support lazy initialization at first call instead of eager startup loading, typed via Codegen.
- **Hermes JS Engine**: Default engine for React Native; compiles JS ahead-of-time into `.hbc` bytecode during release builds, reducing cold-start TTI, memory footprint, and APK parse overhead ([React Native Hermes](https://reactnative.dev/docs/hermes)).

### Android Build Size & Release Optimization
- **Android App Bundle (`.aab`) & ABI Splits**: Play Store submissions use `.aab` (`./gradlew bundleRelease` or `eas build --platform android`), letting Google Play serve per-device ABI APKs (`arm64-v8a`, `armeabi-v7a`, etc.) rather than shipping fat binaries; direct APK builds can alternatively use `splits.abi` ([React Native Signed APK/AAB](https://reactnative.dev/docs/signed-apk-android), [Expo Build Overview](https://docs.expo.dev/build/introduction/)).
- **R8 Code & Resource Shrinking**: In Expo, configure `expo-build-properties` in `app.json` / `app.config.ts` with `"enableMinifyInReleaseBuilds": true` and `"enableShrinkResourcesInReleaseBuilds": true` (or `def enableProguardInReleaseBuilds = true` in `android/app/build.gradle`) to strip unused Java/Kotlin bytecode and drawables; always test release builds (`eas build --profile preview`) to catch any missing keep rules for native modules ([React Native Signed APK/AAB](https://reactnative.dev/docs/signed-apk-android)).
- **EAS Build & Submit**: `eas build --platform android` and `eas submit --platform android` standardize signing keystores and automated Play Console uploads ([Expo Submit Android](https://docs.expo.dev/submit/android/)).

### Code Sharing & Supabase Integration for CookBook
- **Shared TypeScript Core**: Pure modules in `src/lib/`—including `src/lib/domain/types.ts`, `src/lib/recipes/scaling.ts`, `src/lib/recipes/cooking-timers.ts`, and `src/lib/grocery/aggregator.ts`—can move into a shared workspace package (`packages/core`) consumed by both Next.js and Expo.
- **Supabase Client & Secure Storage**: Use `@supabase/supabase-js` with `detectSessionInUrl: false`, `autoRefreshToken: true`, and `persistSession: true` ([Supabase Expo Quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native)).
  - **Important `expo-secure-store` Constraint**: `expo-secure-store` encrypts values via Android Keystore-backed `SharedPreferences` and iOS Keychain, and native platforms reject/degrade on payloads above **~2048 bytes** ([Expo SecureStore Docs](https://docs.expo.dev/versions/latest/sdk/securestore/)). Because Supabase session JSON (access + refresh JWTs + user metadata) often exceeds 2 KB, Supabase recommends a hybrid **`LargeSecureStore`** adapter that stores an AES-256 key in `expo-secure-store` and the encrypted session payload in `AsyncStorage` ([Supabase SecureStore Guide](https://supabase.com/docs/guides/auth/sessions/expo-secure-store)).
- **Server Endpoints**: Calling CookBook's `/api/ai/recommend` or `/api/nutrition/*` routes from React Native requires accepting `Authorization: Bearer <supabase_access_token>` on those Route Handlers alongside cookie auth, since native clients do not share browser SameSite cookies.

---

## 5. Option D — Native Android (Kotlin + Jetpack Compose) & Kotlin Multiplatform (KMP)

For maximum smoothness, smallest memory footprint, and first-class platform integration (e.g., background cooking-timer Foreground Services, home-screen widgets, Material 3), Google's standardized stack is **Kotlin + Jetpack Compose**—optionally paired with **Kotlin Multiplatform (KMP)** if an iOS app is planned ([Android Kotlin Multiplatform](https://developer.android.com/kotlin/multiplatform)).

### Official Android App Architecture
Google's [Guide to App Architecture](https://developer.android.com/topic/architecture) specifies a layered, **offline-first** model:
1. **UI Layer (Jetpack Compose + `ViewModel` + UDF)**: Composables render immutable UI state exposed as `StateFlow` from lifecycle-aware `ViewModel`s, while user actions flow up as events (**Unidirectional Data Flow**) ([Guide to App Architecture](https://developer.android.com/topic/architecture)).
2. **Domain Layer (Optional)**: Pure Kotlin use cases (e.g., scaling ingredients, aggregating grocery items). In KMP, these live in `commonMain` alongside Ktor networking and Room Multiplatform ([Android KMP](https://developer.android.com/kotlin/multiplatform)).
3. **Data Layer (Repository SSOT + Room)**: Repositories expose reactive `Flow`s backed by **Room** (SQLite) as the **Single Source of Truth (SSOT)**, syncing with Supabase / CookBook APIs in the background so recipes, meal plans, and grocery lists remain instant and usable offline ([Guide to App Architecture](https://developer.android.com/topic/architecture)).

### Official Android Performance & Lightweight Standards
To hit fast cold starts, minimal APK size, and 60/120 fps scrolling, Google's official performance toolchain combines:

| Standard | Mechanism & Configuration | Measurable Impact | Source |
|---|---|---|---|
| **Baseline Profiles** | Generated via Jetpack Macrobenchmark (`BaselineProfileRule`) for critical user journeys (cold startup, scrolling catalog/feed) and bundled as `baseline.prof`. ART ahead-of-time compiles Compose/app code at install time. | Eliminates JIT/interpreter cold-start latency and first-frame Compose jank. | [Create Baseline Profiles](https://developer.android.com/topic/performance/baselineprofiles/create-baseline-profiles) |
| **Startup Profiles** | Enabled via `includeInStartupProfile = true` during profile generation; instructs R8 to pack startup-critical classes tightly into the primary `classes.dex`. | Reduces disk page faults before the first frame renders. | [Create Baseline Profiles](https://developer.android.com/topic/performance/baselineprofiles/create-baseline-profiles) |
| **R8 Full Mode & Resource Shrinking** | `isMinifyEnabled = true` and `isShrinkResources = true` in release `build.gradle.kts` (R8 full mode is default in modern AGP), verified with Android Studio **APK Analyzer**. | Tree-shakes unused Compose/library bytecode, merges classes, and strips unreferenced drawables/resources. | [Enable App Optimization with R8](https://developer.android.com/topic/performance/reduce-code-size) |
| **Android App Bundle (`.aab`)** | Mandatory Google Play publishing format; defers APK assembly to Play Dynamic Delivery per ABI, density, and locale. | Minimizes user download size without manual APK splits. | [Android App Bundle](https://developer.android.com/guide/app-bundle) |
| **Compose Stability & Strong Skipping** | Use immutable/stable models (`@Immutable`, `@Stable`, or Kotlin 2.0.20+ Strong Skipping Mode); audit with **Compose Compiler Reports** and **Layout Inspector**. | Enables Compose to skip unchanged subtrees during recomposition. | [Compose Stability](https://developer.android.com/develop/ui/compose/performance/stability) |
| **`LazyColumn` `key` + `contentType`** | Pass stable unique IDs to `key` (e.g., `recipe.id`) and layout discriminators to `contentType`. | Prevents item-shift recompositions, preserves animations, and recycles slots across mixed card types. | [Jetpack Compose Docs](https://developer.android.com/develop/ui/compose) |
| **Edge-to-Edge** | `enableEdgeToEdge()` (`androidx.activity`) + `WindowInsetsCompat.Type.systemBars()` / Compose inset modifiers. | Required modern Android layout standard without legacy padding hacks. | [Compose Edge-to-Edge](https://developer.android.com/develop/ui/compose/setup/edge-to-edge) |
| **Macrobenchmark & Perfetto** | `androidx.benchmark:benchmark-macro-junit4` (`StartupTimingMetric`, `FrameTimingMetric`) on release builds + trace inspection at `ui.perfetto.dev`. | Quantifies TTID/TTFD and frame jank objectively instead of guessing. | [Macrobenchmark Overview](https://developer.android.com/topic/performance/baselineprofiles/create-baseline-profiles) |

### Supabase on Native Android (`supabase-kt`)
- Use the official `supabase-kt` client with `Auth` configured for `flowType = FlowType.PKCE`, custom `scheme` / `host`, and `supabase.handleDeeplinks(intent)` in `MainActivity.onCreate` and `onNewIntent` (`android:launchMode="singleTask"`) ([Supabase Kotlin Quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/kotlin)).

---

## 6. Supabase Mobile Auth (PKCE & Deep Linking)

Across React Native, Capacitor, and Native Android, mobile apps cannot host confidential server callbacks and must use **OAuth 2.0 PKCE** ([Supabase Native Mobile Auth / Expo](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native)):
1. **Custom Scheme / Verified App Link**: Register a custom scheme (e.g., `cookbook://auth/callback`) or HTTPS App Link (`assetlinks.json` + `android:autoVerify="true"`) in `AndroidManifest.xml` (or Expo `app.json` `"scheme"`).
2. **Supabase Allowlist**: Add the redirect URI pattern (e.g., `cookbook://**`) under **Authentication → URL Configuration → Redirect URLs** in the Supabase Dashboard ([Supabase Expo Quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/expo-react-native)).
3. **Code Exchange**: Intercept both cold-start URLs (`Linking.getInitialURL()` / `App.getLaunchUrl()` / `onCreate(intent)`) and warm intents (`Linking.addEventListener` / `appUrlOpen` / `onNewIntent`), extract `?code=...`, and exchange it on the same device instance holding the PKCE `code_verifier` (`supabase.auth.exchangeCodeForSession(code)` or `supabase.handleDeeplinks(intent)`).
4. **Offline Considerations**: CookBook's kitchen workflows (active cooking mode, ingredient scaling, step timers, grocery checklist) benefit from local persistence (Service Worker + IndexedDB for TWA; SQLite/`expo-sqlite` for RN; Room SSOT for Native Android) so users in kitchens with poor connectivity can still cook and check off groceries, syncing mutations once online.

---

## 7. Option Comparison & Recommended Path for CookBook

| Criterion | A: TWA (Bubblewrap) | B: Capacitor (WebView) | C: Expo / React Native | D: Native Kotlin + Compose |
|---|---|---|---|---|
| **Compatibility with Current Next.js 16 SSR** | **Full** (zero refactor of `src/proxy.ts` or `/api/*`) | **Low** (`output: "export"` breaks SSR & `src/proxy.ts`) | **Partial** (UI rewritten; `src/lib/` TS shared; `/api/*` needs Bearer auth) | **None** for UI/code (full Kotlin rewrite; `/api/*` needs Bearer auth) |
| **Install Size (Download)** | **Smallest** (no bundled engine or JS runtime; uses installed browser) | Small–Medium (bundles static web assets + Capacitor WebView bridge) | Medium (bundles Hermes + RN C++ runtime + `.hbc` bytecode; shrunk via R8 + AAB) | **Small–Medium** (Compose runtime + app DEX; shrunk via R8 full mode + AAB) |
| **UI Smoothness & Scroll Physics** | Browser-grade (Chrome engine) | WebView-grade (heavier JS/DOM overhead) | Native views (Fabric + Hermes) | **Best** (native Compose + Baseline Profiles) |
| **Offline Kitchen & Timers** | Good (requires SW + IndexedDB) | Good (local bundle + IndexedDB/SQLite) | Great (`expo-sqlite` + native notifications) | **Best** (Room SSOT + Foreground Service timers) |
| **Engineering Effort** | **Days** (`manifest.ts`, Serwist SW, `assetlinks.json`, Bubblewrap) | Weeks (strip SSR, rewrite auth/API bridge) | Weeks–Months (new RN UI, shared `src/lib/`) | Months (full Kotlin/Compose client) |

### Recommended Two-Stage Strategy for CookBook
1. **Immediate Production Release (Option A — PWA + TWA via Bubblewrap)**:
   - Add `src/app/manifest.ts` ([Next.js PWA Guide](https://nextjs.org/docs/app/guides/progressive-web-apps)), a Serwist Service Worker for asset precaching and graceful offline/error handling, and `public/.well-known/assetlinks.json`.
   - Package with `@bubblewrap/cli` to publish a lightweight, Play-Store-compliant Android app while keeping 100% of CookBook's Next.js 16 SSR, `src/proxy.ts` cookie auth, and `/api/*` endpoints intact.
2. **When Native Ergonomics Matter (Option C — Expo/RN, or Option D — Kotlin + Jetpack Compose)**:
   - Skip Capacitor for CookBook because `output: "export"` conflicts directly with CookBook's dynamic SSR routes and `src/proxy.ts` cookie/CSRF architecture.
   - If offline-first Room/SQLite cooking mode, background notification cooking timers, and 120 fps native scrolling become top priorities:
     - Choose **Expo (New Architecture + Hermes + R8 + `LargeSecureStore`)** if maximizing TypeScript reuse from `src/lib/` (`scaling.ts`, `cooking-timers.ts`, `aggregator.ts`, `domain/types.ts`).
     - Choose **Native Kotlin + Jetpack Compose** (with Room SSOT, Baseline/Startup Profiles, R8 full mode, `LazyColumn` `key`/`contentType`, and Macrobenchmark) if building a flagship Android-first experience with zero JS runtime overhead.
   - For either native path, add Bearer-token support (`Authorization: Bearer <jwt>`) alongside cookie auth in CookBook's `/api/*` Route Handlers so mobile clients can call AI Chef, USDA nutrition, and URL recipe import securely.
