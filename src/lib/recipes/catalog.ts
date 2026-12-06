import type {
  CatalogFacets,
  CatalogPageResult,
  CatalogQuery,
  CatalogResultMode,
  MealSlot,
  Recipe,
} from "@/lib/domain/types";

export const DEFAULT_CATALOG_PAGE_SIZE = 6;
export const RANDOM_PICKS_COUNT = 6;
export const MAX_CATALOG_PAGE_SIZE = 24;

export type NormalizedCatalogQuery = Omit<Required<CatalogQuery>, "mode"> & {
  mode?: CatalogResultMode;
};

export const MEAL_SLOTS: readonly MealSlot[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
] as const;

export const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
};

export const CANONICAL_DIET_TAGS: readonly string[] = [
  "vegan",
  "vegetarian",
  "gluten-free",
  "dairy-free",
  "high-protein",
  "low-carb",
  "pescatarian",
] as const;

export const CANONICAL_INTOLERANCES: readonly string[] = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "seafood",
  "sesame",
  "shellfish",
  "soy",
  "tree-nut",
  "wheat",
] as const;

export function normalizeCatalogTag(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

export function formatCatalogTagLabel(tag: string): string {
  return tag
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function tokenizeSearchQuery(query: string | undefined): string[] {
  if (!query) return [];
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function normalizeCatalogQuery(
  query: CatalogQuery = {},
): NormalizedCatalogQuery {
  const diets = Array.from(
    new Set((query.diets ?? []).map(normalizeCatalogTag).filter(Boolean)),
  );
  const intolerances = Array.from(
    new Set((query.intolerances ?? []).map(normalizeCatalogTag).filter(Boolean)),
  );
  const cuisines = Array.from(
    new Set((query.cuisines ?? []).map((item) => item.trim()).filter(Boolean)),
  );
  const mealSlots = Array.from(
    new Set(
      (query.mealSlots ?? []).filter((slot): slot is MealSlot =>
        (MEAL_SLOTS as readonly string[]).includes(slot),
      ),
    ),
  );

  const rawPage = query.page ?? 1;
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const rawSize = query.pageSize ?? DEFAULT_CATALOG_PAGE_SIZE;
  const pageSize = Number.isFinite(rawSize)
    ? Math.min(MAX_CATALOG_PAGE_SIZE, Math.max(1, Math.floor(rawSize)))
    : DEFAULT_CATALOG_PAGE_SIZE;

  const mode =
    query.mode === "random_picks" || query.mode === "search"
      ? query.mode
      : undefined;

  return {
    query: query.query?.trim() ?? "",
    diets,
    intolerances,
    cuisines,
    mealSlots,
    page,
    pageSize,
    ...(mode ? { mode } : {}),
  };
}

export function isCatalogQueryEmpty(query: CatalogQuery = {}): boolean {
  const normalized = normalizeCatalogQuery(query);
  return (
    normalized.query === "" &&
    normalized.diets.length === 0 &&
    normalized.intolerances.length === 0 &&
    normalized.cuisines.length === 0 &&
    normalized.mealSlots.length === 0
  );
}

export function resolveCatalogMode(query: CatalogQuery = {}): CatalogResultMode {
  const normalized = normalizeCatalogQuery(query);
  if (normalized.mode === "search") {
    return "search";
  }
  if (isCatalogQueryEmpty(normalized) && normalized.page <= 1) {
    return "random_picks";
  }
  return "search";
}

export function sampleRandomCatalogItems<T>(
  items: readonly T[],
  count: number = RANDOM_PICKS_COUNT,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.max(0, count));
}

export function isMealSlot(value: string): value is MealSlot {
  return (MEAL_SLOTS as readonly string[]).includes(value);
}

export function extractCatalogFacets(
  recipes: readonly Recipe[],
): CatalogFacets {
  const diets = new Set<string>(CANONICAL_DIET_TAGS);
  const intolerances = new Set<string>(CANONICAL_INTOLERANCES);
  const cuisines = new Set<string>();

  for (const recipe of recipes) {
    if (!recipe.isPublic) continue;
    for (const diet of recipe.dietTags) {
      const normalized = normalizeCatalogTag(diet);
      if (normalized) diets.add(normalized);
    }
    for (const intolerance of recipe.intolerances ?? []) {
      const normalized = normalizeCatalogTag(intolerance);
      if (normalized) intolerances.add(normalized);
    }
    for (const cuisine of recipe.cuisines) {
      const trimmed = cuisine.trim();
      if (trimmed) cuisines.add(trimmed);
    }
  }

  return {
    diets: Array.from(diets).sort((a, b) => a.localeCompare(b)),
    intolerances: Array.from(intolerances).sort((a, b) => a.localeCompare(b)),
    cuisines: Array.from(cuisines).sort((a, b) => a.localeCompare(b)),
    mealSlots: [...MEAL_SLOTS],
  };
}

function buildSearchHaystack(recipe: Recipe): string {
  return [
    recipe.title,
    recipe.summary,
    recipe.authorName ?? "",
    ...recipe.cuisines,
    ...recipe.dietTags,
    ...recipe.ingredients.map((item) => item.name),
  ]
    .join(" ")
    .toLowerCase();
}

export function recipeMatchesSearchTokens(
  recipe: Recipe,
  tokens: readonly string[],
): boolean {
  if (tokens.length === 0) return true;
  const haystack = buildSearchHaystack(recipe);
  return tokens.every((token) => haystack.includes(token));
}

export function compareCatalogRecipes(a: Recipe, b: Recipe): number {
  const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  if (Number.isFinite(timeDiff) && timeDiff !== 0) {
    return timeDiff;
  }
  return a.id.localeCompare(b.id);
}

export function filterCatalogRecipes(
  recipes: readonly Recipe[],
  query: CatalogQuery = {},
): Recipe[] {
  const normalized = normalizeCatalogQuery(query);
  const tokens = tokenizeSearchQuery(normalized.query);
  const cuisineSet = new Set(normalized.cuisines.map((c) => c.toLowerCase()));
  const exclusionSet = new Set(normalized.intolerances);
  const slotSet = new Set(normalized.mealSlots);

  return recipes
    .filter((recipe) => {
      if (!recipe.isPublic) return false;

      if (!recipeMatchesSearchTokens(recipe, tokens)) {
        return false;
      }

      if (normalized.diets.length > 0) {
        const recipeDiets = new Set(recipe.dietTags.map(normalizeCatalogTag));
        if (!normalized.diets.every((diet) => recipeDiets.has(diet))) {
          return false;
        }
      }

      if (exclusionSet.size > 0) {
        const recipeIntolerances = (recipe.intolerances ?? []).map(
          normalizeCatalogTag,
        );
        if (recipeIntolerances.some((item) => exclusionSet.has(item))) {
          return false;
        }
      }

      if (cuisineSet.size > 0) {
        const hasCuisine = recipe.cuisines.some((cuisine) =>
          cuisineSet.has(cuisine.trim().toLowerCase()),
        );
        if (!hasCuisine) return false;
      }

      if (slotSet.size > 0) {
        const hasSlot = recipe.mealSlots.some((slot) => slotSet.has(slot));
        if (!hasSlot) return false;
      }

      return true;
    })
    .sort(compareCatalogRecipes);
}

export function paginateCatalogItems(
  filtered: readonly Recipe[],
  requestedPage: number,
  pageSize: number,
): { items: Recipe[]; page: number; totalCount: number; totalPages: number } {
  const totalCount = filtered.length;
  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);
  const page =
    totalPages === 0 ? 1 : Math.min(totalPages, Math.max(1, requestedPage));
  const start = (page - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    page,
    totalCount,
    totalPages,
  };
}

export function queryCatalogRecipes(
  recipes: readonly Recipe[],
  query: CatalogQuery = {},
): CatalogPageResult {
  const normalized = normalizeCatalogQuery(query);
  const publicRecipes = recipes.filter((recipe) => recipe.isPublic);
  const facets = extractCatalogFacets(publicRecipes);
  const mode = resolveCatalogMode(normalized);

  if (mode === "random_picks") {
    return {
      mode: "random_picks",
      items: sampleRandomCatalogItems(publicRecipes, RANDOM_PICKS_COUNT),
      totalCount: publicRecipes.length,
      page: 1,
      pageSize: RANDOM_PICKS_COUNT,
      totalPages: publicRecipes.length === 0 ? 0 : 1,
      facets,
    };
  }

  const filtered = filterCatalogRecipes(publicRecipes, normalized);
  const paged = paginateCatalogItems(
    filtered,
    normalized.page,
    normalized.pageSize,
  );

  return {
    mode: "search",
    items: paged.items,
    totalCount: paged.totalCount,
    page: paged.page,
    pageSize: normalized.pageSize,
    totalPages: paged.totalPages,
    facets,
  };
}

export type SearchParamsInput =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function readParamValues(input: SearchParamsInput, key: string): string[] {
  if (input instanceof URLSearchParams) {
    return input
      .getAll(key)
      .flatMap((entry) => entry.split(","))
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  const raw = input[key];
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  return list
    .flatMap((entry) => entry.split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function readSingleSearchParam(
  input: SearchParamsInput,
  key: string,
): string | undefined {
  if (input instanceof URLSearchParams) {
    return input.get(key) ?? undefined;
  }
  const raw = input[key];
  return Array.isArray(raw) ? raw[0] : raw;
}

export function parseCatalogSearchParams(
  input: SearchParamsInput,
): NormalizedCatalogQuery {
  const rawQuery = readSingleSearchParam(input, "q");
  const rawPage = Number.parseInt(readSingleSearchParam(input, "page") ?? "", 10);
  const rawSize = Number.parseInt(readSingleSearchParam(input, "pageSize") ?? "", 10);
  const rawMode = readSingleSearchParam(input, "mode");
  const mode: CatalogResultMode | undefined =
    rawMode === "random_picks" || rawMode === "search" ? rawMode : undefined;

  const diets = readParamValues(input, "diet");
  const intolerances = readParamValues(input, "exclude");
  const cuisines = readParamValues(input, "cuisine");
  const mealSlots = readParamValues(input, "slot")
    .map((slot) => slot.toLowerCase())
    .filter(isMealSlot);

  return normalizeCatalogQuery({
    query: rawQuery,
    diets,
    intolerances,
    cuisines,
    mealSlots,
    page: Number.isFinite(rawPage) ? rawPage : 1,
    pageSize: Number.isFinite(rawSize) ? rawSize : DEFAULT_CATALOG_PAGE_SIZE,
    mode,
  });
}

export function buildCatalogSearchParams(query: CatalogQuery): URLSearchParams {
  const normalized = normalizeCatalogQuery(query);
  const params = new URLSearchParams();

  if (normalized.query) {
    params.set("q", normalized.query);
  }
  for (const diet of normalized.diets) {
    params.append("diet", diet);
  }
  for (const intolerance of normalized.intolerances) {
    params.append("exclude", intolerance);
  }
  for (const cuisine of normalized.cuisines) {
    params.append("cuisine", cuisine);
  }
  for (const slot of normalized.mealSlots) {
    params.append("slot", slot);
  }
  if (normalized.page > 1) {
    params.set("page", String(normalized.page));
  }
  if (normalized.pageSize !== DEFAULT_CATALOG_PAGE_SIZE) {
    params.set("pageSize", String(normalized.pageSize));
  }

  return params;
}

/**
 * Strips private owner UUIDs, favorite flags, and any non-public fields before
 * returning public recipes to clients.
 */
export function redactPublicCatalogRecipe(recipe: Recipe): Recipe {
  return {
    id: recipe.id,
    ownerId: null,
    source: recipe.source,
    isPublic: recipe.isPublic,
    sourceRecipeId: recipe.sourceRecipeId ?? null,
    adaptedFrom: recipe.adaptedFrom
      ? { ...recipe.adaptedFrom }
      : (recipe.adaptedFrom ?? null),
    authorName: recipe.authorName ?? null,
    authorUsername: recipe.authorUsername ?? null,
    authorAvatarUrl: recipe.authorAvatarUrl ?? null,
    title: recipe.title,
    summary: recipe.summary,
    cuisines: [...recipe.cuisines],
    mealSlots: [...recipe.mealSlots],
    dietTags: [...recipe.dietTags],
    intolerances: recipe.intolerances ? [...recipe.intolerances] : [],
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes ?? null,
    imageUrl: recipe.imageUrl,
    ingredients: recipe.ingredients.map((item) => ({ ...item })),
    instructions: recipe.instructions.map((step) => ({ ...step })),
    nutritionPerServing: recipe.nutritionPerServing
      ? { ...recipe.nutritionPerServing }
      : null,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
  };
}

export function redactPublicCatalogPage(
  page: CatalogPageResult,
): CatalogPageResult {
  return {
    ...page,
    items: page.items.map(redactPublicCatalogRecipe),
  };
}

export type PaginationItem = number | "ellipsis";

/**
 * Returns a bounded list of page numbers and ellipsis markers so large catalogs
 * do not overflow pagination controls.
 */
export function getPaginationItems(
  currentPage: number,
  totalPages: number,
): PaginationItem[] {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return [];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const current = Math.min(totalPages, Math.max(1, Math.floor(currentPage)));
  if (current <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", totalPages];
  }
  if (current >= totalPages - 3) {
    return [
      1,
      "ellipsis",
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }
  return [
    1,
    "ellipsis",
    current - 1,
    current,
    current + 1,
    "ellipsis",
    totalPages,
  ];
}
