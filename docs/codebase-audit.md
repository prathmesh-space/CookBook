# CookBook — Complete Codebase Audit & Feature Inventory

> Audited repository state: branch `main` at `5c022e7` (`78` files in `src/`, `functions/`, `dataconnect/`, `public/`, root configs; `0` test files).

---

## 1. Tech Stack & Dependency Audit

| Area | Current State (`package.json` / repo) | Issues & Technical Debt |
|---|---|---|
| **Runtime / Build** | `react` `^19.1.0`, `react-dom` `^19.1.0`, `react-scripts` `5.0.1` (CRA) | CRA is unmaintained and slow; React 19 paired with older CRA/Reactstrap/Modal ecosystem creates peer & tooling friction. |
| **Routing & Device** | `react-router-dom` `^7.8.2`, `react-device-detect` `^2.2.3` | Device detection freezes desktop vs. mobile layout at initial render and hides 4 main pages on mobile. |
| **Styling & UI Kits** | `bootstrap` `^5.3.8`, `react-bootstrap` `^2.10.10`, `reactstrap` `^9.2.3`, `styled-components` `^6.1.19`, `react-modal` `^3.16.3`, plus 10 CSS files | Four overlapping styling/UI systems; inconsistent `:root` palette redefinitions across CSS files; `overflow-y: hidden` on `:root` and containers clips content. |
| **Icons & Charts** | `@fortawesome/react-fontawesome`, `react-icons`, `recharts` `^3.1.2`, `@tippyjs/react` | Two separate icon libraries (`@fortawesome` used; `react-icons` imported/unused in active flows); fixed-pixel Recharts inside cramped modals. |
| **AI & External APIs** | `@google/generative-ai` `^0.24.1`, `openai` `^5.19.1`, Spoonacular `fetch` | `REACT_APP_GEMINI_API_KEY` & `REACT_APP_SPOONACULAR_API_KEY` exposed in browser bundle; `openai` unused; Spoonacular URLs with key logged to `console`. |
| **Backend / Cloud** | `firebase` `^10.12.5`, `functions/`, `dataconnect/`, `firestore.rules` | `functions/index.js` is an empty commented template; `dataconnect/` is an unused movie-review template; `@sendgrid/mail` (Node SDK) sits in frontend `package.json`. |
| **Unused / Stray Deps** | `axios`, `framer-motion`, `openai`, `@sendgrid/mail`, `is-inside-container`, `is-wsl`, `fusion-cli`, `@dataconnect/generated` | Dead weight in `package.json` and `node_modules`; `origin/django-backend` also explored an external Django proxy for Gemini. |
| **Testing** | `@testing-library/*` installed; `0` test files (`App.test.js` deleted in `3b0c384`) | Zero unit, integration, or E2E coverage anywhere in the repo. |

---

## 2. Feature-by-Feature Inventory & Verified Issues

### 2.1 App Shell, Navigation & Responsive Layout
**Files:** `src/index.js`, `src/App.jsx`, `src/pages/MainLayout.jsx`, `src/pages/MobileLayout.jsx`, `src/components/header/Header.jsx`, `src/components/header/MobileHeader.jsx`, `src/components/header/UserDropdown.jsx`, `src/css/styles.css`

**What it does today:**
- Wraps routes in `AuthProvider` and `PrivateRoutes`.
- Desktop renders a sticky header (`Home`, `Search`, `Recommendations`, `Create Recipe`, `Calendar`, `UserDropdown`) and a persistent 20%-width left sidebar (`UserDataViewer`) alongside 80%-width page content.

**Bugs & shortcomings:**
1. **Duplicate `/` route (`src/App.jsx` lines 38–53):** `<Route path="/">` is declared twice (first with `MainLayout`, second with `Layout`).
2. **Mobile lockout (`src/App.jsx` lines 54–90):** `{!isMobile && (...)}` completely removes `/search`, `/recommendations`, `/create-recipe`, and `/calendar` on mobile devices; `/calendar` ignores `Layout` and forces `MainLayout`.
3. **Empty mobile shell:** `MobileHeader.jsx` has no nav links (only `CookBook` + `UserDropdown`) and an unused `FirestoreListener`; `MobileLayout.jsx` renders an empty `<div id="header-logo" to="/">` and an empty `.mobile-footer`.
4. **Dead Cart subscription in `Header.jsx`:** Subscribes to `Users/${user.uid}/Cart`, populates `cartItems` state (plus unused `modalOpen`), and renders nothing.
5. **Broken scrolling & palette mismatch:** `styles.css` sets `:root { overflow-y: hidden; }` and re-themes variables to warm terracotta/cream (`#faf7f2`, `#c96a4c`), whereas feature CSS files (`calendarStyle.css`, `create-recipe.css`, `health.css`, `recommendations.css`, `nutritionModalStyle.css`) still redefine cool blue/teal (`#669bb7ff`, `#f0f9f9`) and `LoginSignUp.css` uses cyan (`rgb(202, 250, 255)`).
6. **Stray public/template files:** `public/index copy.html`, Firebase default `public/404.html`, CRA default `public/manifest.json`, `src/App.css`, `src/index.css`.

---

### 2.2 Authentication & Onboarding
**Files:** `src/utils/AuthContext.js`, `src/utils/PrivateRoutes.js`, `src/pages/Login.jsx`, `src/pages/SignUp.jsx`, `src/css/LoginSignUp.css`

**What it does today:**
- Provides Google OAuth sign-in (`Login.jsx`), email/password registration (`SignUp.jsx`), and session tracking (`AuthContext.js`).

**Bugs & shortcomings:**
1. **Split auth architecture:** `AuthContext.js` exposes `loginUser`, `registerUser`, `signInWithGoogle`, and `logoutUser`, yet both `Login.jsx` and `SignUp.jsx` bypass `AuthContext` and call `getAuth()` directly.
2. **Missing email login UI:** `Login.jsx` implements `checkInput` for email/password sign-in, but the JSX renders **only** the "Log In with Google" button and has no link to `/signup`.
3. **Broken `SignUp.jsx` flow:**
   - Reads name via `document.getElementById("isName").value` instead of `userName` state.
   - Calls `updateProfile(auth.currentUser, ...)` unconditionally after `.catch(...)`, so failed registrations still attempt profile updates and hard-redirect via `document.location.href = "/"`.
   - Creates a vestigial `Users/{uid}` document containing `{ recipeID: [""] }` that nothing else reads.
4. **Silent auth errors & full-app unmount:** `AuthContext.js` logs errors to `console.error` without surfacing messages to the UI, and toggles a global `loading` flag that replaces the entire app tree with `<p>Loading...</p>`.
5. **External CDN dependency & layout issues:** `Login.jsx` and `LoginSignUp.css` hotlink brand imagery from `cdn.builder.io`; `.LogIn`/`.SignUp` have fixed `298px × 451px` boxes while inputs are `300px` wide; `Login.jsx` adds `loginPage` class and background color to `document.body` without cleaning up on unmount; `UserDropdown.jsx` reads `user.displayName` without null-safety.

---

### 2.3 Home / Landing Page
**Files:** `src/pages/Home.jsx`, `src/assets/cookbook-bg.png`

**What it does today:**
- Displays 4 navigation cards (`Search`, `Recommendations`, `Create Recipe`, `Calendar`) over `cookbook-bg.png`.

**Bugs & shortcomings:**
1. Uses `<a href="/...">` instead of React Router `<Link>`, causing full browser reloads and re-initializing auth/listeners on every card click.
2. Static marketing-style grid rather than a useful personal cooking dashboard (e.g., today's planned meals, quick search bar, recent recipes, daily macro progress).

---

### 2.4 Recipe Search & Discovery (Spoonacular)
**Files:** `src/pages/search/Search.jsx`, `src/pages/search/components/SearchBox.jsx`, `src/pages/search/components/SearchBoxFilter.jsx`, `src/utils/MealDataManager.js`, `src/components/meal-card/MealCard.jsx`

**What it does today:**
- Fetches a random "Meal of the Day" on mount (`getRandomMeal()`) with a "Discover a Meal!" refresh button.
- Searches Spoonacular `/recipes/complexSearch` (`number: 20`) with infinite scroll pagination (`react-infinite-scroll-component`).
- Allows viewing recipe details in a modal and saving recipes to `Users/{uid}/SavedRecipes`.

**Bugs & shortcomings:**
1. **Unwired filter UI (`SearchBox.jsx` & `SearchBoxFilter.jsx`):** `SearchBox.jsx` maintains 3 state maps (`dietFilterOptions`, `intoleranceFilterOptions` with typo `"Diary"`, `mealTypes`) and imports `SearchBoxFilter.jsx`, but **never renders it** and never passes filter params to `MealDataManager`. `SearchBoxFilter.jsx` also mutates the `filterOptions` prop directly.
2. **Fragile search state & pagination (`Search.jsx`):**
   - Uses magic sentinel strings (`"initial page load"`, `"yayspin! :D this string doesn't mean anything"`) for loading states.
   - Checks `searchResults.length >= numResults` *before* React updates `searchResults`, then calls `setNumResults(false)` (changing a count into a boolean).
   - Uses array `index` as `MealCard` React `key`, causing stale `isSavedClicked` state across new searches.
3. **Exposed key & per-render instantiation:** `MealDataManager` is re-instantiated inside render/effects (`Search.jsx`, `SearchBox.jsx`, `Health.jsx`), puts `REACT_APP_SPOONACULAR_API_KEY` in client query strings, and logs the full URL with the key to the console.
4. **Unused endpoint & weak card UX:** `MealDataManager.searchIngredients` is implemented but unused; `MealCard` always starts `isSavedClicked` as `false` (no saved-status check against existing saved recipes), mutates `meal.isSaved = true`, and gives no confirmation/unsave toggle or direct "Add to Calendar" action.

---

### 2.5 Saved, Custom & AI-Generated Collections + Recipe Details Modal
**Files:** `src/components/side-container/UserDataViewer.jsx`, `SavedMeals.jsx`, `CustomMeals.jsx`, `GeneratedMeals.jsx`, `EmptyCollectionMessage.jsx`, `src/components/RecipeDetails.jsx`

**What it does today:**
- Sidebar drawer toggling between `Custom`, `Saved`, and `GPT` recipe lists.
- Clicking any recipe opens `RecipeDetails` modal (sanitized summary via `DOMPurify` + ingredient list).

**Bugs & shortcomings:**
1. **Three copy-pasted collection modules:** `SavedMeals.jsx` (149 lines), `CustomMeals.jsx` (151 lines), and `GeneratedMeals.jsx` (167 lines) duplicate identical subscription, save, unsave, and `RecipeDetails` wiring.
2. **Initial ghost item bug:** `SavedMeals.jsx` and `CustomMeals.jsx` initialize `useState([""])`, creating a blank clickable list item when empty before Firestore returns.
3. **Dead Cart workflow resurrected in sidebar:** All three collection modules render "Add to Cart" buttons writing to `Users/${user.uid}/Cart/`, even though Cart (`src/components/cart/`) and Order History (`src/pages/order-history/`) were deleted in commit `087a832`.
4. **Firestore listener memory leaks:** `FirestoreListener` (`new FirestoreListener()` inside render!) returns `undefined` from `subscribeToCollection`, so `return unsubscribeFrom...` in `useEffect` never unsubscribes on unmount or `user` change.
5. **Incomplete `RecipeDetails` modal:** Only shows `summary` (restricted to `<b>` and `<a>` tags) and `ingredients` — ignores `instructions`, `image`, `cuisine`, `dishType`, `servings`, and `inspirationReasoning`; ignores the `toggle` prop passed by callers (preventing backdrop/ESC close); leaks `cartClick`/`saveData` parameters inside `buttonOptions`.

---

### 2.6 AI Recipe Recommendations & Image Generation
**Files:** `src/pages/recommendations/Recommendations.jsx`, `components/GPT.jsx`, `components/GptResponseRenderer.jsx`, `components/GeneratedMealCard.jsx`, `components/GeneratedRecipeItem.jsx`, `src/utils/gemini.js`, `functions/index.js`

**What it does today:**
- Lets user choose `Breakfast`, `Lunch`, or `Dinner`, fetches their `SavedRecipes` names, prompts Gemini (`gemini-1.5-flash`) for 4 inspired JSON recipes with reasoning, lets user save generated recipes (`Users/{uid}/generatedRecipes`), and attempts per-card AI food image generation.

**Bugs & shortcomings:**
1. **Broken AI image generation:** `GeneratedMealCard.jsx` calls `imageModel.generateImages(...)` on `genAI.getGenerativeModel({ model: "imagen-3.0" })` — `@google/generative-ai` `GenerativeModel` does not implement `generateImages`! Even if it succeeded, the generated base64 image is never persisted when clicking "Save" (`saveGPTResponse` only spreads `recipe`).
2. **Broken converter & unguarded prompt inputs (`GPT.jsx`):**
   - Calls `FirestoreService.getAllDocuments(collectionPath, "recipes")` (plural) while `FirebaseService.js` switches on `"recipe"` (singular), bypassing `recipeConverter`.
   - Clicking "Generate Recipe" without picking a meal type or with zero saved recipes sends a malformed prompt (`Generate exactly 4  recipes inspired by these saved recipes: `).
3. **Fragile regex & JSON parsing (`GPT.jsx`):**
   - Extracts JSON via `indexOf("{")` / `lastIndexOf("}")` + `JSON.parse` (no schema validation).
   - Ingredient regex `/(\d+(?:\.\d+)?)\s*(\w+)?\s*(.+)/` mis-parses unitless items like `"3 eggs"` as `{ amount: 3, unit: "egg", name: "s" }`, and fails on fractions (`"1/2 cup"`) or ranges (`"1-2 tbsp"`).
4. **Duplicated Gemini clients & stale copy:** Three files initialize `GoogleGenerativeAI` independently (`GPT.jsx` with `gemini-1.5-flash`, `GeneratedMealCard.jsx` with `imagen-3.0`, dead `gemini.js` with `gemini-pro`); UI heading still says `"Generate Recipes from ChatGPT"`; `GeneratedRecipeItem.jsx` is dead code; `#gpt-response-container` has `overflow-y: hidden` clipping long result grids.

---

### 2.7 Custom Recipe Authoring
**Files:** `src/pages/create-recipe/CreateRecipes.jsx`, `RecipeBox.jsx`, `IngredientBox.jsx`, `IngredientRow.jsx`, `MappedInputFieldsForm.jsx`, `CheeserSearchComponent.jsx`, `src/customObjects/IngredientMap.js`

**What it does today:**
- Searches a local 2,223-line Spoonacular ingredient ID map (`IngredientMap.js`) after typing 3+ chars and adds clicked ingredients.
- Collects recipe fields (`cuisine`, `dishType`, `name`, `servings`, `summary`) + ingredient rows (`amount`, `name`, `unit`), validates inputs, and saves to `Users/{uid}/CustomRecipes`.

**Bugs & shortcomings:**
1. **Missing instructions & image support:** Hardcodes `instructions: []` and `image: ""` — users cannot enter cooking steps or upload a photo for custom recipes.
2. **Post-submit state corruption (`CreateRecipes.jsx` lines 170–176):** After saving, resets `ingredients` without an `id` field, breaking React `key={ingredient.id}` and `removeIngredient(ingredient.id)` on subsequent edits.
3. **Duplicate DOM IDs (`MappedInputFieldsForm.jsx`):** Every `IngredientRow` renders inputs with `id="amount"`, `id="name"`, `id="unit"`, breaking label-to-input association and accessibility.
4. **Cross-feature coupling & minor UI bugs:** `MappedInputFieldsForm.jsx` lives inside `create-recipe/components/` but is imported by `health/components/MacroGoalForm.jsx`; `RecipeBox.jsx` placeholder for `Dish Type` says `"Select unit"`; `CheeserSearchComponent` scans a 2,223-line static bundle map per render while `MealDataManager.searchIngredients` sits unused; validation relies on `window.alert()`.

---

### 2.8 Meal Calendar & Planner
**Files:** `src/pages/calendar/Calendar.jsx`, `MealForm.jsx`, `NutritionModal.jsx`, `calendarStyle.css`, `nutritionModalStyle.css`

**What it does today:**
- Displays a monthly `react-calendar` with meal count badges per day.
- Supports single-day clicks and desktop Shift+Click date ranges.
- Lists planned meals per day with Details/Remove buttons, Add Meal modal (`MealForm.jsx`), and Nutrition Report modal (`NutritionModal.jsx`).

**Bugs & shortcomings:**
1. **Unimported `<Cart />` crash (`Calendar.jsx` line 364):** References deleted `Cart` component without importing it (referencing dead `orderMeals` / `cartItems` state).
2. **Broken "Details" modal unsave (`Calendar.jsx` lines 176–206):** `selectedMeal` is `{ recipe, autoAddToCart, addToCartTime }`, yet `buttonOptions` passes `String(selectedMeal.id)` (`"undefined"`) to delete from `SavedRecipes`!
3. **Mutating plans & wrong Firestore args (`Calendar.jsx` lines 82–140):** `addPlan` mutates `existingPlan.meals.push(meal)` in place without calling `setPlans`, passes an ignored 4th arg `"plan"` to `FirestoreService.updateDocument` (which only accepts 3 args), and calls `FirestoreService.deleteDocument` with an extra unused 3rd arg.
4. **Timezone date-shift bug:** Uses `date.toISOString().split("T")[0]` everywhere — in non-UTC timezones, local midnight dates shift backward/forward by 1 day when converted to UTC.
5. **Limited meal picking:** `MealForm.jsx` only loads `SavedRecipes` (ignoring `CustomRecipes` and `generatedRecipes`) and lacks meal slots (Breakfast / Lunch / Dinner / Snack) or servings scaling; `MealForm` also misses `Alt` text, hardcodes `"false"`/`"1"` cart fields, and uses an uncleaned `FirestoreListener` pattern.
6. **Touch-hostile range selection:** Shift+Click doesn't work on mobile/trackpad-less devices.

---

### 2.9 Health Goals & Macro Analytics
**Files:** `src/pages/health/Health.jsx`, `DisplayGoals.jsx`, `MacroGoalForm.jsx`, `DisplayRecipeMacros.jsx`, `health.css`, `macroGoals.css`

**What it does today:**
- Lets users enter/edit daily macro goals (`calories`, `protein`, `carbs`, `fat`, `sugar`) with hover tooltips.
- On clicking "Show Results", fetches nutrition for planned recipes and renders Recharts `PieChart` (macro breakdown) and `BarChart` (planned totals vs. `goal * selectedDates`).

**Bugs & shortcomings:**
1. **No standalone route:** `Health` is unreachable directly via navigation — only embedded inside `Calendar` → `NutritionModal`.
2. **Broken for custom & AI recipes:** Queries Spoonacular `nutritionWidget.json` by `recipe.id`; custom (`c-...`) and AI (`gpt-...`) recipes fail lookup silently and contribute `0` macros!
3. **Listener cleanup crash risk & duplicate subscriptions:** Both `Health.jsx` and `DisplayGoals.jsx` subscribe independently to `Users/${user.uid}/Health/${user.uid}.HealthGoals` and call `firestoreListener.unsubscribe()` in `useEffect` cleanup (`FirestoreListener` defines `stopListening()`, while `this.unsubscribe` starts as `null`).
4. **N+1 sequential network calls & sugar NaN bug:** Loops `await mealDataManager.fetchRecipeDetails(recipe.id)` one by one without caching; when `sugar` returns `"N/A"`, string addition corrupts `totalMacros.sugar`.
5. **Editing & styling flaws:** `MacroGoalForm.jsx` doesn't pre-populate current goals when editing and forbids `0` values; `DisplayRecipeMacros.jsx` is an empty stub; `health.css` defines `#health-header { width: 2500px; }` and `nutritionModalStyle.css` forces `#nutrition-modal { width: 30% !important; }` around `500px`-wide Recharts charts.

---

### 2.10 Firestore Data Layer & Security Rules
**Files:** `src/firebase/firebaseConfig.js`, `FirebaseService.js`, `FirebaseConverter.js`, `FirestoreListener.js`, `src/customObjects/*.js`, `firestore.rules`, `firestore.indexes.json`

**Bugs & shortcomings:**
1. **Shallow pass-throughs & broken converters:** `FirebaseService.js` instantiates `new FirebaseConverter()` on every call; `"ingredient"` maps to nonexistent `firebaseConverter.ingredientsConverter`; `orderConverter` is dead code; `objectConverter.fromFirestore` spreads `Object.values(data)` positionally into constructors (fragile if Firestore field order differs!).
2. **Raw path leakage:** Every UI caller manually builds string paths (`Users/${user.uid}/SavedRecipes/`, `Users/${user.uid}/Health/${user.uid}.HealthGoals`, mixed casing `SavedRecipes` vs `generatedRecipes`).
3. **Permissive shared collection rule (`firestore.rules` lines 17–21):** `/Recipes/{recipeId}` allows any authenticated user to update or delete any document (`allow update, delete: if request.auth != null;`).

---

## 3. Master List of Improvements for the Rebuild

| Category | Improvements |
|---|---|
| **Platform & Infra** | Replace Firebase (`Hosting`, `Auth`, `Firestore`, `Functions`, `Data Connect`) with **Vercel** (hosting + serverless API endpoints) and **Supabase** (`Auth`, `Postgres + RLS`, `Storage`). Upgrade off CRA `react-scripts` to **Vite + React + TypeScript** (or **Next.js App Router**). |
| **Security** | Move Gemini & Spoonacular keys exclusively to Vercel server endpoints; enforce strict Postgres RLS (`auth.uid() = user_id`) on all user tables; validate external/AI payloads with Zod; configure proper CSP & sanitize rich HTML. |
| **Architecture** | Replace `FirebaseService` / `FirebaseConverter` / `FirestoreListener` + 3 duplicated sidebar clones with **deep domain modules** behind clean **adapter seams** (`AuthSession`, `CookbookStore`, `RecipeCatalog`, `MealPlanner`, `NutritionEngine`, `AIChef`). Remove all dead code (`dataconnect/`, `functions/`, `Cart`, `gemini.js`, `GeneratedRecipeItem.jsx`, `DisplayRecipeMacros.jsx`). |
| **Visual Design & UX** | Replace 4 competing styling libraries + mismatched CSS palettes with one cohesive design system (e.g., **Tailwind CSS + shadcn/ui**); mobile-first responsive navigation + drawer/sheet; replace `window.alert()` with toast notifications & inline validation; clean typography, real loading skeletons, empty states, and error boundaries. |
| **Core Features** | Unified **My Cookbook** (Saved + Custom + AI-generated in one filterable library with tags/favorites); **Rich Recipe Detail & Cook Mode** (photo, prep/cook time, servings scaler, step-by-step instructions, checkable ingredients, per-serving macros); **Custom Recipe Builder** with step editor, photo upload to Supabase Storage, and optional macro/ingredient nutrition estimation; **Working Search Filters** (diet, intolerance, cuisine, meal type, time); **Calendar Meal Planner** with local date handling, meal slots (Breakfast/Lunch/Dinner/Snack), drag/quick-add from *all* recipe sources, and auto-generated **Grocery List** (optional clean replacement for dead Cart); **Dedicated Health & Nutrition Dashboard** with cached recipe nutrition, per-day/range macro tracking, and editable goals. |
| **AI Upgrade** | Structured JSON schema output from Gemini (no brittle regex/brace slicing), automatic ingredient parsing, persisted recipe instructions + stored AI images in Supabase Storage, dietary-goal-aware recommendations ("fit my remaining macros today" / "use ingredients in my fridge"), and rate limiting. |
| **Quality & Testing** | Add **Vitest + Testing Library** testing deep module interfaces via in-memory adapters + pure in-process planner/macro logic, plus **Playwright** smoke tests for critical user journeys. |
