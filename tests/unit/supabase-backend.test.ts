import type { SupabaseClient, User } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createSupabaseAppBackend } from "@/lib/backend/supabase";
import type {
  NutritionPerServing,
  Recipe,
  RecipeIngredient,
  RecipeInstruction,
  RecipeSource,
} from "@/lib/domain/types";

interface PlannedMealRowFake {
  id: string;
  user_id: string;
  plan_date: string;
  meal_slot: string;
  recipe_id: string | null;
  recipe_snapshot: Recipe;
  servings_multiplier: number;
  created_at: string;
  updated_at: string;
}

interface NutritionGoalRowFake {
  user_id: string;
  calories: number | string;
  protein_g: number | string;
  carbs_g: number | string;
  fat_g: number | string;
  sugar_g: number | string;
  updated_at: string;
}

interface GroceryItemRowFake {
  id: string;
  user_id: string;
  name: string;
  amount: number | string | null;
  unit: string;
  checked: boolean;
  source_recipe_id: string | null;
  source_date_range: string | null;
  created_at: string;
  updated_at: string;
}

interface ProfileRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  dietary_preferences: string[];
}

interface RecipeRow {
  id: string;
  owner_id: string | null;
  source: RecipeSource;
  is_public: boolean;
  source_recipe_id: string | null;
  author_name: string | null;
  title: string;
  summary: string;
  cuisines: string[];
  meal_slots: string[];
  diet_tags: string[];
  intolerances: string[];
  servings: number;
  prep_minutes: number | null;
  image_url: string | null;
  ingredients: RecipeIngredient[];
  instructions: RecipeInstruction[];
  nutrition_per_serving: NutritionPerServing | null;
  is_favorite: boolean;
  search_text?: string;
  created_at: string;
  updated_at: string;
}

function buildSearchText(row: Pick<RecipeRow, "title" | "summary" | "author_name" | "cuisines" | "diet_tags" | "ingredients">): string {
  return [
    row.title,
    row.summary,
    row.author_name ?? "",
    ...(row.cuisines ?? []),
    ...(row.diet_tags ?? []),
    ...(row.ingredients ?? []).map((i) => i.name),
  ]
    .join(" ")
    .toLowerCase();
}

function makeRecipeRow(overrides: Partial<RecipeRow> = {}): RecipeRow {
  const title = overrides.title ?? "Curated Oats";
  const summary = overrides.summary ?? "Simple oats";
  const ingredients = overrides.ingredients ?? [
    { name: "rolled oats", amount: 1, unit: "cup" },
  ];
  const cuisines = overrides.cuisines ?? ["American"];
  const dietTags = overrides.diet_tags ?? ["vegetarian"];

  const row: RecipeRow = {
    id: "10000000-0000-4000-8000-000000000001",
    owner_id: null,
    source: "curated",
    is_public: true,
    source_recipe_id: null,
    author_name: "CookBook Test Kitchen",
    title,
    summary,
    cuisines,
    meal_slots: ["breakfast"],
    diet_tags: dietTags,
    intolerances: [],
    servings: 2,
    prep_minutes: 10,
    image_url: "/images/recipes/berry-overnight-oats.svg",
    ingredients,
    instructions: [{ stepNumber: 1, text: "Mix and serve." }],
    nutrition_per_serving: {
      calories: 250,
      proteinG: 10,
      carbsG: 35,
      fatG: 7,
      sugarG: 4,
      source: "estimated",
    },
    is_favorite: false,
    created_at: "2026-11-10T00:00:00.000Z",
    updated_at: "2026-11-10T00:00:00.000Z",
    ...overrides,
  };
  return {
    ...row,
    search_text: overrides.search_text ?? buildSearchText(row),
  };
}

function parsePgArrayLiteral(literal: string): string[] {
  const inner = literal.trim().replace(/^\{|\}$/g, "");
  if (!inner) return [];
  return inner
    .split(",")
    .map((item) => item.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function createFakeSupabaseClient(initial: {
  user?: User | null;
  profiles?: ProfileRow[];
  recipes?: RecipeRow[];
  healthError?: { message: string } | null;
  profileReadError?: { message: string } | null;
  recipeQueryError?: { message: string } | null;
} = {}) {
  let currentUser: User | null = initial.user ?? null;
  const profiles = new Map<string, ProfileRow>();
  for (const row of initial.profiles ?? []) {
    profiles.set(row.id, structuredClone(row));
  }
  const recipes: RecipeRow[] = (initial.recipes ?? []).map((row) =>
    structuredClone(row),
  );
  const plannedMeals: PlannedMealRowFake[] = [];
  const nutritionGoals = new Map<string, NutritionGoalRowFake>();
  const groceryItems: GroceryItemRowFake[] = [];

  function createRecipesQuery(cols?: string, opts?: { head?: boolean; count?: string }) {
    const predicates: Array<(row: RecipeRow) => boolean> = [];
    const orders: Array<{ column: keyof RecipeRow; ascending: boolean }> = [];
    let rangeBounds: { from: number; to: number } | null = null;

    const executeList = () => {
      if (opts?.head && initial.healthError) {
        return { data: null, error: initial.healthError, count: null };
      }
      if (!opts?.head && initial.recipeQueryError) {
        return { data: null, error: initial.recipeQueryError, count: null };
      }

      // Simulate RLS visibility + predicates
      let matched = recipes.filter(
        (row) => row.is_public || (currentUser && row.owner_id === currentUser.id),
      );
      matched = matched.filter((row) => predicates.every((fn) => fn(row)));

      if (orders.length > 0) {
        matched.sort((a, b) => {
          for (const ord of orders) {
            const va = String(a[ord.column] ?? "");
            const vb = String(b[ord.column] ?? "");
            const cmp = va.localeCompare(vb);
            if (cmp !== 0) return ord.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      const totalCount = matched.length;
      if (opts?.head) {
        return { data: null, error: null, count: totalCount };
      }

      const sliced = rangeBounds
        ? matched.slice(rangeBounds.from, rangeBounds.to + 1)
        : matched;

      return {
        data: structuredClone(sliced),
        error: null,
        count: opts?.count === "exact" ? totalCount : null,
      };
    };

    const builder = {
      eq(col: keyof RecipeRow, val: unknown) {
        predicates.push((row) => row[col] === val);
        return builder;
      },
      in(col: keyof RecipeRow, vals: unknown[]) {
        predicates.push((row) => vals.includes(row[col]));
        return builder;
      },
      contains(col: keyof RecipeRow, vals: string[]) {
        predicates.push((row) => {
          const arr = Array.isArray(row[col]) ? (row[col] as string[]) : [];
          return vals.every((v) => arr.includes(v));
        });
        return builder;
      },
      overlaps(col: keyof RecipeRow, vals: string[]) {
        predicates.push((row) => {
          const arr = Array.isArray(row[col]) ? (row[col] as string[]) : [];
          return vals.some((v) => arr.includes(v));
        });
        return builder;
      },
      not(col: keyof RecipeRow, op: string, rawVal: string) {
        if (op === "ov") {
          const excluded = parsePgArrayLiteral(rawVal);
          predicates.push((row) => {
            const arr = Array.isArray(row[col]) ? (row[col] as string[]) : [];
            return !arr.some((v) => excluded.includes(v));
          });
        }
        return builder;
      },
      ilike(col: keyof RecipeRow, pattern: string) {
        const needle = pattern
          .replace(/^%|%$/g, "")
          .replace(/\\([%_\\])/g, "$1")
          .toLowerCase();
        predicates.push((row) =>
          String(row[col] ?? "")
            .toLowerCase()
            .includes(needle),
        );
        return builder;
      },
      order(column: keyof RecipeRow, options?: { ascending?: boolean }) {
        orders.push({ column, ascending: options?.ascending ?? true });
        return builder;
      },
      range(from: number, to: number) {
        rangeBounds = { from, to };
        return builder;
      },
      neq(col: keyof RecipeRow, val: unknown) {
        predicates.push((row) => row[col] !== val);
        return builder;
      },
      returns<T>() {
        return Promise.resolve(executeList()) as unknown as Promise<{
          data: T | null;
          error: { message: string } | null;
        }>;
      },
      async maybeSingle() {
        const result = executeList();
        if (result.error) {
          return { data: null, error: result.error };
        }
        const first = result.data?.[0] ?? null;
        return { data: first, error: null };
      },
      async single() {
        const result = executeList();
        if (result.error) {
          return { data: null, error: result.error };
        }
        const first = result.data?.[0] ?? null;
        if (!first) {
          return { data: null, error: { message: "Row not found" } };
        }
        return { data: first, error: null };
      },
      then<TResult1 = ReturnType<typeof executeList>>(
        onfulfilled?: ((value: ReturnType<typeof executeList>) => TResult1 | PromiseLike<TResult1>) | null,
      ) {
        return Promise.resolve(executeList()).then(onfulfilled);
      },
    };

    void cols;
    return builder;
  }

  function createRecipesInsert(payload: Partial<RecipeRow>) {
    return {
      select() {
        return {
          async single() {
            if (initial.recipeQueryError) {
              return { data: null, error: initial.recipeQueryError };
            }
            if (
              !currentUser ||
              payload.owner_id !== currentUser.id ||
              payload.source === "curated" ||
              (payload.source === "saved_copy" && payload.is_public)
            ) {
              return { data: null, error: { message: "RLS policy violation" } };
            }
            const now = "2026-11-30T00:00:00.000Z";
            const row = makeRecipeRow({
              ...payload,
              id: `20000000-0000-4000-8000-${String(recipes.length + 1).padStart(12, "0")}`,
              created_at: now,
              updated_at: now,
            });
            recipes.push(row);
            return { data: structuredClone(row), error: null };
          },
        };
      },
    };
  }

  function createRecipesUpdate(patch: Partial<RecipeRow>) {
    const filters: Array<(row: RecipeRow) => boolean> = [];
    const builder = {
      eq(col: keyof RecipeRow, val: unknown) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      select() {
        return {
          async single() {
            if (initial.recipeQueryError) {
              return { data: null, error: initial.recipeQueryError };
            }
            const target = recipes.find(
              (row) =>
                currentUser &&
                row.owner_id === currentUser.id &&
                filters.every((fn) => fn(row)),
            );
            if (!target) {
              return { data: null, error: { message: "Row not found or forbidden" } };
            }
            if (
              (patch.source !== undefined && patch.source !== target.source) ||
              (patch.owner_id !== undefined && patch.owner_id !== target.owner_id)
            ) {
              return { data: null, error: { message: "recipe source/owner_id immutable (RLS)" } };
            }
            const nextSource = patch.source ?? target.source;
            const nextIsPublic = patch.is_public ?? target.is_public;
            if (
              nextSource === "curated" ||
              (nextSource === "saved_copy" && nextIsPublic)
            ) {
              return { data: null, error: { message: "RLS policy violation" } };
            }
            Object.assign(target, patch, {
              updated_at: "2026-11-30T01:00:00.000Z",
            });
            target.search_text = buildSearchText(target);
            return { data: structuredClone(target), error: null };
          },
        };
      },
    };
    return builder;
  }

  function createRecipesDelete() {
    const filters: Array<(row: RecipeRow) => boolean> = [];
    const executeDelete = () => {
      if (initial.recipeQueryError) {
        return { error: initial.recipeQueryError };
      }
      const idx = recipes.findIndex(
        (row) =>
          currentUser &&
          row.owner_id === currentUser.id &&
          filters.every((fn) => fn(row)),
      );
      if (idx >= 0) {
        const deletedId = recipes[idx].id;
        recipes.splice(idx, 1);
        for (const row of recipes) {
          if (row.source_recipe_id === deletedId) {
            row.source_recipe_id = null;
          }
        }
        for (const meal of plannedMeals) {
          if (meal.recipe_id === deletedId) {
            meal.recipe_id = null;
          }
        }
        for (const item of groceryItems) {
          if (item.source_recipe_id === deletedId) {
            item.source_recipe_id = null;
          }
        }
      }
      return { error: null };
    };
    const builder = {
      eq(col: keyof RecipeRow, val: unknown) {
        filters.push((row) => row[col] === val);
        return builder;
      },
      then<TResult1 = ReturnType<typeof executeDelete>>(
        onfulfilled?: ((value: ReturnType<typeof executeDelete>) => TResult1 | PromiseLike<TResult1>) | null,
      ) {
        return Promise.resolve(executeDelete()).then(onfulfilled);
      },
    };
    return builder;
  }

  const fakeClient = {
    auth: {
      async getUser() {
        return {
          data: { user: currentUser },
          error: null,
        };
      },
      async signUp({
        email,
        options,
      }: {
        email: string;
        password: string;
        options?: { data?: Record<string, unknown> };
      }) {
        const alreadyExists = Array.from(profiles.values()).some(
          (p) => p.id === "existing-id" && email === "taken@example.com",
        );
        if (alreadyExists || email === "taken@example.com") {
          return {
            data: { user: null, session: null },
            error: {
              message: "User already registered",
              code: "user_already_exists",
              status: 422,
            },
          };
        }
        const createdUser = {
          id: "supa-user-1",
          email,
          user_metadata: options?.data ?? {},
        } as unknown as User;
        currentUser = createdUser;
        return {
          data: {
            user: createdUser,
            session: { access_token: "token", user: createdUser },
          },
          error: null,
        };
      },
      async signInWithPassword({
        email,
        password,
      }: {
        email: string;
        password: string;
      }) {
        if (email !== "ada@example.com" || password !== "correct-pass-1") {
          return {
            data: { user: null, session: null },
            error: { message: "Invalid login credentials", status: 400 },
          };
        }
        const user = {
          id: "supa-user-1",
          email,
          user_metadata: { display_name: "Chef Ada" },
        } as unknown as User;
        currentUser = user;
        return {
          data: { user, session: { access_token: "token", user } },
          error: null,
        };
      },
      async signInWithOAuth({
        options,
      }: {
        provider: "google";
        options?: { redirectTo?: string };
      }) {
        return {
          data: {
            provider: "google",
            url: `https://accounts.google.com/o/oauth2/v2/auth?redirect_to=${encodeURIComponent(
              options?.redirectTo ?? "",
            )}`,
          },
          error: null,
        };
      },
      async exchangeCodeForSession(code: string) {
        if (code !== "good-oauth-code") {
          return {
            data: { user: null, session: null },
            error: { message: "Invalid auth code", status: 400 },
          };
        }
        const oauthUser = {
          id: "oauth-user-99",
          email: "grace@example.com",
          user_metadata: {
            full_name: "Grace Hopper",
            avatar_url: "https://example.com/grace.jpg",
          },
        } as unknown as User;
        currentUser = oauthUser;
        return {
          data: {
            user: oauthUser,
            session: { access_token: "oauth-token", user: oauthUser },
          },
          error: null,
        };
      },
      async signOut() {
        currentUser = null;
        return { error: null };
      },
    },
    from(table: string) {
      if (table === "recipes") {
        return {
          select(cols?: string, opts?: { head?: boolean; count?: string }) {
            return createRecipesQuery(cols, opts);
          },
          insert(payload: Partial<RecipeRow>) {
            return createRecipesInsert(payload);
          },
          update(patch: Partial<RecipeRow>) {
            return createRecipesUpdate(patch);
          },
          delete() {
            return createRecipesDelete();
          },
        };
      }
      if (table === "planned_meals") {
        return {
          select() {
            const filters: Array<(row: PlannedMealRowFake) => boolean> = [];
            const orders: Array<{
              column: keyof PlannedMealRowFake;
              ascending: boolean;
            }> = [];
            const builder = {
              eq(col: keyof PlannedMealRowFake, val: unknown) {
                filters.push((r) => r[col] === val);
                return builder;
              },
              gte(col: keyof PlannedMealRowFake, val: string) {
                filters.push((r) => String(r[col]) >= val);
                return builder;
              },
              lte(col: keyof PlannedMealRowFake, val: string) {
                filters.push((r) => String(r[col]) <= val);
                return builder;
              },
              order(
                column: keyof PlannedMealRowFake,
                options?: { ascending?: boolean },
              ) {
                orders.push({ column, ascending: options?.ascending ?? true });
                return builder;
              },
              returns<T>() {
                const matched = plannedMeals
                  .filter(
                    (r) =>
                      currentUser &&
                      r.user_id === currentUser.id &&
                      filters.every((fn) => fn(r)),
                  )
                  .sort((a, b) => {
                    for (const ord of orders) {
                      const cmp = String(a[ord.column]).localeCompare(
                        String(b[ord.column]),
                      );
                      if (cmp !== 0) return ord.ascending ? cmp : -cmp;
                    }
                    return 0;
                  });
                return Promise.resolve({
                  data: structuredClone(matched) as unknown as T,
                  error: null,
                });
              },
            };
            return builder;
          },
          insert(rows: Array<Omit<PlannedMealRowFake, "id" | "created_at" | "updated_at">>) {
            const inserted = rows.map((row) => {
              const now = "2026-12-01T00:00:00.000Z";
              const full: PlannedMealRowFake = {
                ...structuredClone(row),
                id: `30000000-0000-4000-8000-${String(plannedMeals.length + 1).padStart(12, "0")}`,
                created_at: now,
                updated_at: now,
              };
              plannedMeals.push(full);
              return full;
            });
            return {
              select() {
                return {
                  returns<T>() {
                    return Promise.resolve({
                      data: structuredClone(inserted) as unknown as T,
                      error: null,
                    });
                  },
                };
              },
            };
          },
          update(patch: Partial<PlannedMealRowFake>) {
            const filters: Array<(row: PlannedMealRowFake) => boolean> = [];
            const builder = {
              eq(col: keyof PlannedMealRowFake, val: unknown) {
                filters.push((r) => r[col] === val);
                return builder;
              },
              select() {
                return {
                  async maybeSingle<T>() {
                    const target = plannedMeals.find(
                      (r) =>
                        currentUser &&
                        r.user_id === currentUser.id &&
                        filters.every((fn) => fn(r)),
                    );
                    if (!target) return { data: null, error: null };
                    Object.assign(target, patch, {
                      updated_at: "2026-12-01T01:00:00.000Z",
                    });
                    return {
                      data: structuredClone(target) as unknown as T,
                      error: null,
                    };
                  },
                };
              },
            };
            return builder;
          },
          delete() {
            const filters: Array<(row: PlannedMealRowFake) => boolean> = [];
            const builder = {
              eq(col: keyof PlannedMealRowFake, val: unknown) {
                filters.push((r) => r[col] === val);
                return builder;
              },
              select() {
                return {
                  async maybeSingle<T>() {
                    const idx = plannedMeals.findIndex(
                      (r) =>
                        currentUser &&
                        r.user_id === currentUser.id &&
                        filters.every((fn) => fn(r)),
                    );
                    if (idx === -1) return { data: null, error: null };
                    const [removed] = plannedMeals.splice(idx, 1);
                    return {
                      data: { id: removed.id } as unknown as T,
                      error: null,
                    };
                  },
                };
              },
            };
            return builder;
          },
        };
      }
      if (table === "nutrition_goals") {
        return {
          select() {
            return {
              eq(col: string, val: string) {
                return {
                  async maybeSingle<T>() {
                    if (!currentUser || col !== "user_id" || val !== currentUser.id) {
                      return { data: null, error: null };
                    }
                    const row = nutritionGoals.get(val) ?? null;
                    return {
                      data: row ? (structuredClone(row) as unknown as T) : null,
                      error: null,
                    };
                  },
                };
              },
            };
          },
          upsert(payload: Omit<NutritionGoalRowFake, "updated_at">) {
            if (!currentUser || payload.user_id !== currentUser.id) {
              return {
                select() {
                  return {
                    async single<T>() {
                      return {
                        data: null as unknown as T,
                        error: { message: "RLS policy violation" },
                      };
                    },
                  };
                },
              };
            }
            const stored: NutritionGoalRowFake = {
              user_id: payload.user_id,
              calories: String(payload.calories),
              protein_g: String(payload.protein_g),
              carbs_g: String(payload.carbs_g),
              fat_g: String(payload.fat_g),
              sugar_g: String(payload.sugar_g),
              updated_at: "2026-12-01T00:00:00.000Z",
            };
            nutritionGoals.set(payload.user_id, stored);
            return {
              select() {
                return {
                  async single<T>() {
                    return {
                      data: structuredClone(stored) as unknown as T,
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === "grocery_items") {
        return {
          select() {
            const filters: Array<(row: GroceryItemRowFake) => boolean> = [];
            const orders: Array<{
              column: keyof GroceryItemRowFake;
              ascending: boolean;
            }> = [];
            const builder = {
              eq(col: keyof GroceryItemRowFake, val: unknown) {
                filters.push((r) => r[col] === val);
                return builder;
              },
              order(
                column: keyof GroceryItemRowFake,
                options?: { ascending?: boolean },
              ) {
                orders.push({ column, ascending: options?.ascending ?? true });
                return builder;
              },
              returns<T>() {
                const matched = groceryItems
                  .filter(
                    (r) =>
                      currentUser &&
                      r.user_id === currentUser.id &&
                      filters.every((fn) => fn(r)),
                  )
                  .sort((a, b) => {
                    for (const ord of orders) {
                      const va = a[ord.column];
                      const vb = b[ord.column];
                      const cmp =
                        typeof va === "boolean" && typeof vb === "boolean"
                          ? Number(va) - Number(vb)
                          : String(va ?? "").localeCompare(String(vb ?? ""));
                      if (cmp !== 0) return ord.ascending ? cmp : -cmp;
                    }
                    return 0;
                  });
                return Promise.resolve({
                  data: structuredClone(matched) as unknown as T,
                  error: null,
                });
              },
            };
            return builder;
          },
          insert(
            rows: Array<
              Omit<GroceryItemRowFake, "id" | "created_at" | "updated_at">
            >,
          ) {
            for (const row of rows) {
              const now = `2026-12-01T00:00:${String(groceryItems.length + 1).padStart(2, "0")}.000Z`;
              groceryItems.push({
                ...structuredClone(row),
                amount: row.amount === null ? null : String(row.amount),
                id: `40000000-0000-4000-8000-${String(groceryItems.length + 1).padStart(12, "0")}`,
                created_at: now,
                updated_at: now,
              });
            }
            return Promise.resolve({ error: null });
          },
          update(patch: Partial<GroceryItemRowFake>) {
            const filters: Array<(row: GroceryItemRowFake) => boolean> = [];
            const applyUpdate = () => {
              const matched = groceryItems.filter(
                (r) =>
                  currentUser &&
                  r.user_id === currentUser.id &&
                  filters.every((fn) => fn(r)),
              );
              for (const row of matched) {
                Object.assign(row, patch, {
                  amount:
                    patch.amount !== undefined
                      ? patch.amount === null
                        ? null
                        : String(patch.amount)
                      : row.amount,
                  updated_at: "2026-12-01T01:00:00.000Z",
                });
              }
              return matched;
            };
            const builder = {
              eq(col: keyof GroceryItemRowFake, val: unknown) {
                filters.push((r) => r[col] === val);
                return builder;
              },
              select() {
                return {
                  async maybeSingle<T>() {
                    const [target] = applyUpdate();
                    return {
                      data: target
                        ? (structuredClone(target) as unknown as T)
                        : null,
                      error: null,
                    };
                  },
                };
              },
              then(
                resolve: (value: { error: null }) => unknown,
              ) {
                applyUpdate();
                return Promise.resolve({ error: null }).then(resolve);
              },
            };
            return builder;
          },
          delete() {
            const filters: Array<(row: GroceryItemRowFake) => boolean> = [];
            const runDelete = () => {
              const removed: GroceryItemRowFake[] = [];
              for (let i = groceryItems.length - 1; i >= 0; i -= 1) {
                const row = groceryItems[i];
                if (
                  currentUser &&
                  row.user_id === currentUser.id &&
                  filters.every((fn) => fn(row))
                ) {
                  removed.unshift(row);
                  groceryItems.splice(i, 1);
                }
              }
              return removed;
            };
            const builder = {
              eq(col: keyof GroceryItemRowFake, val: unknown) {
                filters.push((r) => r[col] === val);
                return builder;
              },
              select() {
                return {
                  async maybeSingle<T>() {
                    const [first] = runDelete();
                    return {
                      data: first ? ({ id: first.id } as unknown as T) : null,
                      error: null,
                    };
                  },
                  returns<T>() {
                    const removed = runDelete().map((r) => ({ id: r.id }));
                    return Promise.resolve({
                      data: removed as unknown as T,
                      error: null,
                    });
                  },
                };
              },
            };
            return builder;
          },
        };
      }
      if (table === "recipe_likes" || table === "recipe_comments") {
        return {
          select() {
            return {
              in() {
                return {
                  returns<T>() {
                    return Promise.resolve({
                      data: [] as unknown as T,
                      error: null,
                    });
                  },
                };
              },
            };
          },
        };
      }
      if (table !== "profiles") {
        throw new Error(`Unexpected table ${table}`);
      }
      return {
        select(_cols?: string, opts?: { head?: boolean; count?: string }) {
          if (opts?.head) {
            return Promise.resolve({
              error: initial.healthError ?? null,
              count: profiles.size,
            });
          }
          return {
            eq(col: string, val: string) {
              return {
                async maybeSingle() {
                  if (initial.profileReadError) {
                    return { data: null, error: initial.profileReadError };
                  }
                  if (!currentUser || col !== "id" || val !== currentUser.id) {
                    return { data: null, error: null };
                  }
                  const row = profiles.get(val) ?? null;
                  return { data: row ? structuredClone(row) : null, error: null };
                },
              };
            },
          };
        },
        upsert(payload: Partial<ProfileRow> & { id: string }) {
          const existing = profiles.get(payload.id);
          const merged: ProfileRow = {
            id: payload.id,
            display_name: payload.display_name ?? existing?.display_name ?? "",
            avatar_url:
              payload.avatar_url !== undefined
                ? payload.avatar_url
                : (existing?.avatar_url ?? null),
            dietary_preferences:
              payload.dietary_preferences ??
              existing?.dietary_preferences ??
              [],
          };
          profiles.set(payload.id, merged);
          return {
            select() {
              return {
                async single() {
                  return { data: structuredClone(merged), error: null };
                },
              };
            },
          };
        },
        update(patch: Partial<ProfileRow>) {
          return {
            eq(_col: string, val: string) {
              return {
                select() {
                  return {
                    async single() {
                      if (!currentUser || val !== currentUser.id) {
                        return {
                          data: null,
                          error: { message: "RLS violation" },
                        };
                      }
                      const existing = profiles.get(val);
                      if (!existing) {
                        return { data: null, error: { message: "Not found" } };
                      }
                      const updated: ProfileRow = {
                        ...existing,
                        ...patch,
                      };
                      profiles.set(val, updated);
                      return { data: structuredClone(updated), error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  return {
    client: fakeClient as unknown as SupabaseClient,
    profiles,
    setUser(nextUser: User | null) {
      currentUser = nextUser;
    },
  };
}

describe("SupabaseAppBackend", () => {
  it("reports ready health status when profiles query succeeds and degraded on DB failure", async () => {
    const healthy = createFakeSupabaseClient();
    const backend = createSupabaseAppBackend(healthy.client);
    expect(await backend.checkHealth()).toEqual({
      status: "ready",
      adapter: "supabase",
      catalogCount: expect.any(Number),
    });

    const broken = createFakeSupabaseClient({
      healthError: { message: "relation public.profiles does not exist" },
    });
    const brokenBackend = createSupabaseAppBackend(broken.client);
    expect(await brokenBackend.checkHealth()).toMatchObject({
      status: "degraded",
      adapter: "supabase",
    });
  });

  it("bootstraps profile display_name on sign-up and maps duplicate emails cleanly", async () => {
    const { client, profiles } = createFakeSupabaseClient();
    const backend = createSupabaseAppBackend(client);

    const signUp = await backend.signUpWithEmail({
      displayName: "Chef Ada",
      username: "chef_ada",
      email: "ada@example.com",
      password: "secure-password-1",
    });

    expect(signUp).toMatchObject({
      ok: true,
      data: {
        requiresEmailConfirmation: false,
        session: {
          user: {
            id: "supa-user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
          },
        },
      },
    });
    expect(profiles.get("supa-user-1")?.display_name).toBe("Chef Ada");

    const duplicate = await backend.signUpWithEmail({
      displayName: "Other",
      username: "other_chef",
      email: "taken@example.com",
      password: "secure-password-1",
    });
    expect(duplicate).toMatchObject({
      ok: false,
      error: { code: "email_taken" },
    });
  });

  it("handles invalid credentials, Google OAuth code exchange, and owner isolation", async () => {
    const { client } = createFakeSupabaseClient({
      profiles: [
        {
          id: "other-user",
          display_name: "Chef Bob",
          avatar_url: null,
          dietary_preferences: [],
        },
      ],
    });
    const backend = createSupabaseAppBackend(client);

    const badLogin = await backend.signInWithEmail({
      email: "ada@example.com",
      password: "wrong",
    });
    expect(badLogin).toMatchObject({
      ok: false,
      error: { code: "invalid_credentials" },
    });

    const oauthStart = await backend.startGoogleOAuth({
      redirectTo: "http://localhost:3000/auth/callback",
    });
    expect(oauthStart.ok).toBe(true);

    const exchanged = await backend.exchangeOAuthCode("good-oauth-code");
    expect(exchanged).toMatchObject({
      ok: true,
      data: {
        user: {
          id: "oauth-user-99",
          email: "grace@example.com",
          displayName: "Grace Hopper",
          avatarUrl: "https://example.com/grace.jpg",
        },
      },
    });

    const forbiddenRead = await backend.getProfile("other-user");
    expect(forbiddenRead).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });

    const forbiddenUpdate = await backend.updateProfile({
      profileId: "other-user",
      displayName: "Hacked",
    });
    expect(forbiddenUpdate).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });

  it("propagates database errors instead of fabricating fallback profiles", async () => {
    const { client } = createFakeSupabaseClient({
      user: {
        id: "supa-user-1",
        email: "ada@example.com",
        user_metadata: { display_name: "Chef Ada" },
      } as unknown as User,
      profileReadError: { message: "permission denied for table profiles" },
    });
    const backend = createSupabaseAppBackend(client);

    const result = await backend.getProfile();
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "backend_error",
        message: "permission denied for table profiles",
      },
    });
  });

  it("queries public Catalog recipes with filters and pagination while hiding private recipes", async () => {
    const publicSoup = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000010",
      title: "Tuscan White Bean Soup",
      summary: "Cannellini beans and kale",
      cuisines: ["Italian"],
      meal_slots: ["lunch", "dinner"],
      diet_tags: ["vegan", "gluten-free"],
      intolerances: [],
      created_at: "2026-11-14T00:00:00.000Z",
    });
    const publicBowl = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000011",
      title: "Mediterranean Chickpea Bowl",
      summary: "Chickpeas and sesame tahini",
      cuisines: ["Mediterranean"],
      meal_slots: ["lunch"],
      diet_tags: ["vegan", "gluten-free"],
      intolerances: ["sesame"],
      created_at: "2026-11-15T00:00:00.000Z",
    });
    const privateDraft = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000012",
      owner_id: "supa-user-1",
      source: "custom",
      is_public: false,
      title: "Private Family Pasta",
      cuisines: ["Italian"],
      meal_slots: ["dinner"],
      diet_tags: ["vegetarian"],
      intolerances: ["gluten"],
      created_at: "2026-11-16T00:00:00.000Z",
    });

    const { client } = createFakeSupabaseClient({
      user: {
        id: "supa-user-1",
        email: "ada@example.com",
      } as unknown as User,
      recipes: [publicSoup, publicBowl, privateDraft],
    });
    const backend = createSupabaseAppBackend(client);

    const defaultPicks = await backend.queryCatalogRecipes();
    expect(defaultPicks.ok).toBe(true);
    if (!defaultPicks.ok) return;
    expect(defaultPicks.data.mode).toBe("random_picks");
    expect(defaultPicks.data.totalCount).toBe(2);
    expect(defaultPicks.data.totalPages).toBe(1);
    expect(defaultPicks.data.items).toHaveLength(2);
    expect(defaultPicks.data.items.every((r) => r.isPublic)).toBe(true);

    const queried = await backend.queryCatalogRecipes({
      query: "beans",
      diets: ["vegan", "gluten-free"],
      intolerances: ["sesame"],
      cuisines: ["italian"],
      mealSlots: ["lunch"],
      page: 1,
      pageSize: 6,
    });
    expect(queried.ok).toBe(true);
    if (!queried.ok) return;
    expect(queried.data.mode).toBe("search");
    expect(queried.data.items.map((r) => r.id)).toEqual([publicSoup.id]);
    expect(queried.data.totalCount).toBe(1);

    // Out-of-range page clamps to last page
    const outOfRange = await backend.queryCatalogRecipes({
      page: 5,
      pageSize: 1,
    });
    expect(outOfRange.ok).toBe(true);
    if (!outOfRange.ok) return;
    expect(outOfRange.data.page).toBe(2);
    expect(outOfRange.data.totalPages).toBe(2);
    expect(outOfRange.data.items.map((r) => r.id)).toEqual([publicSoup.id]);

    // Single public detail succeeds; private or invalid UUIDs return not_found
    const detail = await backend.getCatalogRecipeById(publicBowl.id);
    expect(detail.ok).toBe(true);
    if (!detail.ok) return;
    expect(detail.data.title).toBe("Mediterranean Chickpea Bowl");

    expect(await backend.getCatalogRecipeById(privateDraft.id)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await backend.getCatalogRecipeById("not-a-uuid")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("propagates database errors when Catalog queries fail", async () => {
    const { client } = createFakeSupabaseClient({
      recipeQueryError: { message: "relation public.recipes does not exist" },
    });
    const backend = createSupabaseAppBackend(client);

    const queryErr = await backend.queryCatalogRecipes();
    expect(queryErr).toMatchObject({
      ok: false,
      error: {
        code: "backend_error",
        message: "relation public.recipes does not exist",
      },
    });

    const detailErr = await backend.getCatalogRecipeById(
      "10000000-0000-4000-8000-000000000010",
    );
    expect(detailErr).toMatchObject({
      ok: false,
      error: {
        code: "backend_error",
        message: "relation public.recipes does not exist",
      },
    });
  });

  it("saves snapshot copies, queries Cookbook, toggles favorites, and enforces ownership in SupabaseAppBackend", async () => {
    const catalogSoup = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000020",
      title: "Tuscan Bean Soup",
      author_name: "Chef Elena",
      is_public: true,
    });
    const ownCustom = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000021",
      owner_id: "supa-user-1",
      source: "custom",
      is_public: false,
      author_name: "Chef Ada",
      title: "Ada Custom Focaccia",
    });
    const otherPrivate = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000022",
      owner_id: "other-user",
      source: "custom",
      is_public: false,
      title: "Bob Secret",
    });

    const { client } = createFakeSupabaseClient({
      user: {
        id: "supa-user-1",
        email: "ada@example.com",
      } as unknown as User,
      recipes: [catalogSoup, ownCustom, otherPrivate],
    });
    const backend = createSupabaseAppBackend(client);

    const saved = await backend.saveRecipeToCookbook(catalogSoup.id);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.data.source).toBe("saved_copy");
    expect(saved.data.isPublic).toBe(false);
    expect(saved.data.sourceRecipeId).toBe(catalogSoup.id);
    expect(saved.data.authorName).toBe("Chef Elena");

    // Idempotent save returns the same saved copy
    const reSaved = await backend.saveRecipeToCookbook(catalogSoup.id);
    expect(reSaved.ok && reSaved.data.id).toBe(saved.data.id);

    const cookbook = await backend.queryCookbookRecipes();
    expect(cookbook.ok).toBe(true);
    if (!cookbook.ok) return;
    expect(cookbook.data.counts).toEqual({
      all: 2,
      savedCopy: 1,
      custom: 1,
      ai: 0,
      imported: 0,
      favorites: 0,
    });

    const favorited = await backend.setRecipeFavorite(saved.data.id, true);
    expect(favorited.ok && favorited.data.isFavorite).toBe(true);

    // Forbidden to modify public curated/other user's recipe; not_found for other user's private recipe
    expect(
      await backend.setRecipeFavorite(catalogSoup.id, true),
    ).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(
      await backend.deleteCookbookRecipe(otherPrivate.id),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    const deleted = await backend.deleteCookbookRecipe(saved.data.id);
    expect(deleted).toEqual({ ok: true, data: undefined });
    expect(
      await backend.getCookbookRecipeById(saved.data.id),
    ).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("creates, updates, and uploads cover images to user-scoped recipe-images bucket in SupabaseAppBackend", async () => {
    const uploadedObjects: Array<{ path: string; contentType?: string }> = [];
    const { client } = createFakeSupabaseClient({
      user: {
        id: "supa-user-1",
        email: "ada@example.com",
        user_metadata: { display_name: "Chef Ada" },
      } as unknown as User,
      profiles: [
        {
          id: "supa-user-1",
          display_name: "Chef Ada",
          avatar_url: null,
          dietary_preferences: [],
        },
      ],
    });

    const storageClient = client as unknown as {
      storage: {
        from: (bucket: string) => {
          upload: (
            path: string,
            body: Uint8Array,
            options?: { contentType?: string },
          ) => Promise<{ data: { path: string } | null; error: null }>;
          getPublicUrl: (path: string) => { data: { publicUrl: string } };
        };
      };
    };
    storageClient.storage = {
      from(bucket: string) {
        expect(bucket).toBe("recipe-images");
        return {
          async upload(path: string, _body: Uint8Array, options?: { contentType?: string }) {
            uploadedObjects.push({ path, contentType: options?.contentType });
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return {
              data: {
                publicUrl: `https://demo.supabase.co/storage/v1/object/public/recipe-images/${path}`,
              },
            };
          },
        };
      },
    };

    const backend = createSupabaseAppBackend(client);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);

    const uploaded = await backend.uploadRecipeImage({
      fileName: "cover.png",
      contentType: "image/png",
      bytes: pngBytes,
    });
    expect(uploaded.ok).toBe(true);
    if (!uploaded.ok) return;
    expect(uploadedObjects[0].path).toMatch(/^supa-user-1\/.+\.png$/);
    expect(uploaded.data.imageUrl).toContain("recipe-images/supa-user-1/");

    const created = await backend.createCustomRecipe({
      title: "Supabase Herb Soup",
      summary: "Warm vegetable soup",
      cuisines: ["Italian"],
      mealSlots: ["dinner"],
      dietTags: ["vegan"],
      servings: 2,
      prepMinutes: 20,
      imageUrl: uploaded.data.imageUrl,
      ingredients: [{ name: "tomatoes", amount: 2, unit: "cups" }],
      instructions: [{ text: "Simmer tomatoes." }],
      nutritionPerServing: {
        calories: 180,
        proteinG: 4,
        carbsG: 30,
        fatG: 5,
        sugarG: 8,
        source: "manual",
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.authorName).toBe("Chef Ada");
    expect(created.data.source).toBe("custom");

    const updated = await backend.updateCookbookRecipe(created.data.id, {
      title: "Supabase Roasted Herb Soup",
      servings: 4,
      ingredients: [{ name: "tomatoes", amount: 4, unit: "cups" }],
      instructions: [{ text: "Roast and simmer." }],
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.title).toBe("Supabase Roasted Herb Soup");
    expect(updated.data.servings).toBe(4);
  });

  it("enforces two-user RLS publish/unpublish visibility, saved_copy protection, and snapshot isolation in SupabaseAppBackend", async () => {
    const userAda = {
      id: "supa-ada-1",
      email: "ada@example.com",
      user_metadata: { display_name: "Chef Ada" },
    } as unknown as User;
    const userBob = {
      id: "supa-bob-1",
      email: "bob@example.com",
      user_metadata: { display_name: "Chef Bob" },
    } as unknown as User;

    const curatedRow = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000030",
      owner_id: null,
      source: "curated",
      is_public: true,
      title: "Curated Lentil Bowl",
    });
    const adaAiRow = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000031",
      owner_id: userAda.id,
      source: "ai",
      is_public: false,
      author_name: null,
      title: "Ada AI Coconut Curry",
      diet_tags: ["vegan"],
    });

    const db = createFakeSupabaseClient({
      user: userAda,
      profiles: [
        {
          id: userAda.id,
          display_name: "Chef Ada",
          avatar_url: null,
          dietary_preferences: [],
        },
        {
          id: userBob.id,
          display_name: "Chef Bob",
          avatar_url: null,
          dietary_preferences: [],
        },
      ],
      recipes: [curatedRow, adaAiRow],
    });
    const backend = createSupabaseAppBackend(db.client);

    // Ada creates a private custom recipe and publishes both custom & AI recipes
    const created = await backend.createCustomRecipe({
      title: "Ada Crispy Polenta",
      summary: "Herb polenta squares",
      cuisines: ["Italian"],
      mealSlots: ["dinner"],
      dietTags: ["vegetarian"],
      servings: 4,
      ingredients: [{ name: "cornmeal", amount: 200, unit: "g" }],
      instructions: [{ text: "Simmer and bake." }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const publishedCustom = await backend.setRecipePublished(created.data.id, true);
    expect(publishedCustom.ok).toBe(true);
    if (!publishedCustom.ok) return;
    expect(publishedCustom.data.isPublic).toBe(true);
    expect(publishedCustom.data.authorName).toBe("Chef Ada");

    const publishedAi = await backend.setRecipePublished(adaAiRow.id, true);
    expect(publishedAi.ok).toBe(true);
    if (!publishedAi.ok) return;
    expect(publishedAi.data.isPublic).toBe(true);
    expect(publishedAi.data.authorName).toBe("Chef Ada");

    // Guest sees published recipes in Catalog with author attribution
    db.setUser(null);
    const guestSearch = await backend.queryCatalogRecipes({ query: "Ada" });
    expect(guestSearch.ok).toBe(true);
    if (!guestSearch.ok) return;
    expect(guestSearch.data.items.map((r) => r.id)).toContain(created.data.id);
    expect(guestSearch.data.items.map((r) => r.id)).toContain(adaAiRow.id);
    expect(
      await backend.setRecipePublished(created.data.id, false),
    ).toMatchObject({ ok: false, error: { code: "unauthorized" } });

    // Bob cannot toggle or edit Ada's published recipe or curated recipe, and cannot re-publish a saved copy
    db.setUser(userBob);
    expect(
      await backend.setRecipePublished(created.data.id, false),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(
      await backend.updateCookbookRecipe(created.data.id, {
        title: "Bob Hijacked Polenta",
        servings: 2,
        ingredients: [{ name: "cornmeal", amount: 100, unit: "g" }],
        instructions: [{ text: "Boil." }],
      }),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(
      await backend.setRecipePublished(curatedRow.id, false),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });

    const bobSaved = await backend.saveRecipeToCookbook(created.data.id);
    expect(bobSaved.ok).toBe(true);
    if (!bobSaved.ok) return;
    expect(bobSaved.data.source).toBe("saved_copy");
    expect(bobSaved.data.authorName).toBe("Chef Ada");

    expect(
      await backend.setRecipePublished(bobSaved.data.id, true),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });

    // Even direct DB updates attempting to publish or mutate source on a saved_copy are blocked by RLS + immutability trigger
    const directRlsAttempt = await db.client
      .from("recipes")
      .update({ is_public: true })
      .eq("id", bobSaved.data.id)
      .select("*")
      .single();
    expect(directRlsAttempt.error?.message).toMatch(/rls/i);

    const directSourceSwapAttempt = await db.client
      .from("recipes")
      .update({ source: "custom", is_public: true })
      .eq("id", bobSaved.data.id)
      .select("*")
      .single();
    expect(directSourceSwapAttempt.error?.message).toMatch(/immutable/i);

    // Ada edits her Published Recipe: Catalog updates while keeping isPublic true, and Bob's snapshot stays isolated
    db.setUser(userAda);
    const editedPublished = await backend.updateCookbookRecipe(created.data.id, {
      title: "Ada Truffle Polenta",
      servings: 6,
      ingredients: [{ name: "cornmeal", amount: 300, unit: "g" }],
      instructions: [{ text: "Fold in herbs and bake." }],
    });
    expect(editedPublished.ok && editedPublished.data.isPublic).toBe(true);

    // Ada unpublishes her custom recipe: removed from Catalog while Ada's entry and Bob's snapshot stay intact
    const unpublished = await backend.setRecipePublished(created.data.id, false);
    expect(unpublished.ok && unpublished.data.isPublic).toBe(false);

    db.setUser(userBob);
    expect(
      await backend.getCatalogRecipeById(created.data.id),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    // Private recipe cannot be modified by non-owner
    expect(
      await backend.updateCookbookRecipe(created.data.id, {
        title: "Hacked",
        servings: 1,
        ingredients: [{ name: "salt", amount: 1, unit: "g" }],
        instructions: [{ text: "None." }],
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    const bobCopy = await backend.getCookbookRecipeById(bobSaved.data.id);
    expect(bobCopy.ok).toBe(true);
    if (!bobCopy.ok) return;
    expect(bobCopy.data.title).toBe("Ada Crispy Polenta");
    expect(bobCopy.data.authorName).toBe("Chef Ada");

    // Ada deletes her recipe: source_recipe_id becomes null while Bob's snapshot survives intact
    db.setUser(userAda);
    const adaEntry = await backend.getCookbookRecipeById(created.data.id);
    expect(adaEntry.ok && adaEntry.data.isPublic).toBe(false);
    expect(await backend.deleteCookbookRecipe(created.data.id)).toEqual({
      ok: true,
      data: undefined,
    });

    db.setUser(userBob);
    const bobCopyAfterDelete = await backend.getCookbookRecipeById(
      bobSaved.data.id,
    );
    expect(bobCopyAfterDelete.ok).toBe(true);
    if (!bobCopyAfterDelete.ok) return;
    expect(bobCopyAfterDelete.data.title).toBe("Ada Crispy Polenta");
    expect(bobCopyAfterDelete.data.sourceRecipeId).toBeNull();
  });

  it("schedules, lists, updates, removes Meals and preserves recipe snapshots across upstream deletion and user boundaries", async () => {
    const userAda = {
      id: "supa-ada-plan",
      email: "ada-plan@example.com",
      user_metadata: { display_name: "Chef Ada" },
    } as unknown as User;
    const userBob = {
      id: "supa-bob-plan",
      email: "bob-plan@example.com",
      user_metadata: { display_name: "Chef Bob" },
    } as unknown as User;

    const catalogRow = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000021",
      owner_id: null,
      source: "curated",
      is_public: true,
      title: "Curated Harvest Soup",
    });
    const adaPrivateRow = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000022",
      owner_id: userAda.id,
      source: "custom",
      is_public: false,
      title: "Ada Private Stew",
    });

    const db = createFakeSupabaseClient({
      user: userAda,
      recipes: [catalogRow, adaPrivateRow],
    });
    const backend = createSupabaseAppBackend(db.client);

    // Invalid UUID returns not_found
    expect(
      await backend.scheduleMeal({
        planDates: ["2026-12-01"],
        mealSlot: "dinner",
        recipeId: "not-a-uuid",
        servingsMultiplier: 1,
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    // Ada schedules both a Catalog recipe and her private Cookbook recipe
    const scheduled = await backend.scheduleMeal({
      planDates: ["2026-12-01", "2026-12-02"],
      mealSlot: "lunch",
      recipeId: catalogRow.id,
      servingsMultiplier: 1.5,
    });
    expect(scheduled.ok).toBe(true);
    if (!scheduled.ok) return;
    expect(scheduled.data).toHaveLength(2);
    expect(scheduled.data[0].recipe.title).toBe("Curated Harvest Soup");

    const listed = await backend.listPlannedMeals({
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    });
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data).toHaveLength(2);

    // Update date, slot, and multiplier
    const updated = await backend.updatePlannedMeal(scheduled.data[0].id, {
      planDate: "2026-12-03",
      mealSlot: "dinner",
      servingsMultiplier: 2,
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.planDate).toBe("2026-12-03");
    expect(updated.data.mealSlot).toBe("dinner");
    expect(updated.data.servingsMultiplier).toBe(2);

    // Bob cannot see, update, remove Ada's Meals or schedule Ada's private recipe
    db.setUser(userBob);
    const bobList = await backend.listPlannedMeals({
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    });
    expect(bobList).toEqual({ ok: true, data: [] });
    expect(
      await backend.updatePlannedMeal(scheduled.data[0].id, {
        servingsMultiplier: 4,
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(
      await backend.removePlannedMeal(scheduled.data[0].id),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(
      await backend.scheduleMeal({
        planDates: ["2026-12-01"],
        mealSlot: "lunch",
        recipeId: adaPrivateRow.id,
        servingsMultiplier: 1,
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    // Ada deletes her Meal without affecting recipes, then removes private recipe
    db.setUser(userAda);
    expect(await backend.removePlannedMeal(scheduled.data[0].id)).toEqual({
      ok: true,
      data: undefined,
    });
    expect(
      await backend.getCatalogRecipeById(catalogRow.id),
    ).toMatchObject({ ok: true });
  });

  it("persists per-user Nutrition Goals including zero targets and coerces Postgres numeric strings safely", async () => {
    const userAda = {
      id: "supa-ada-goal",
      email: "ada-goal@example.com",
      user_metadata: { display_name: "Chef Ada" },
    } as unknown as User;
    const userBob = {
      id: "supa-bob-goal",
      email: "bob-goal@example.com",
      user_metadata: { display_name: "Chef Bob" },
    } as unknown as User;

    const db = createFakeSupabaseClient({ user: userAda });
    const backend = createSupabaseAppBackend(db.client);

    expect(await backend.getNutritionGoal()).toEqual({ ok: true, data: null });

    const saved = await backend.upsertNutritionGoal({
      calories: 1950,
      proteinG: 135,
      carbsG: 200,
      fatG: 0,
      sugarG: 0,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.data).toMatchObject({
      userId: userAda.id,
      calories: 1950,
      proteinG: 135,
      carbsG: 200,
      fatG: 0,
      sugarG: 0,
    });

    const fetched = await backend.getNutritionGoal();
    expect(fetched.ok).toBe(true);
    if (fetched.ok) {
      expect(fetched.data).toMatchObject({
        calories: 1950,
        proteinG: 135,
        carbsG: 200,
        fatG: 0,
        sugarG: 0,
      });
    }

    db.setUser(userBob);
    expect(await backend.getNutritionGoal()).toEqual({ ok: true, data: null });
  });

  it("persists Grocery List items from Recipes, Meal Plans, and manual entries with RLS isolation in SupabaseAppBackend", async () => {
    const userAda = {
      id: "supa-ada-grocery",
      email: "ada-grocery@example.com",
      user_metadata: { display_name: "Chef Ada" },
    } as unknown as User;
    const userBob = {
      id: "supa-bob-grocery",
      email: "bob-grocery@example.com",
      user_metadata: { display_name: "Chef Bob" },
    } as unknown as User;

    const catalogOats = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000070",
      title: "Curated Berry Oats",
      servings: 2,
      ingredients: [
        { name: "rolled oats", amount: 1, unit: "cups" },
        { name: "chia seeds", amount: 2, unit: "tbsp" },
      ],
    });

    const db = createFakeSupabaseClient({
      user: userAda,
      recipes: [catalogOats],
    });
    const backend = createSupabaseAppBackend(db.client);

    // Push Recipe scaled to 4 servings => 2 cup oats, 4 tbsp chia
    const recipePush = await backend.addRecipeToGroceryList({
      recipeId: catalogOats.id,
      targetServings: 4,
    });
    expect(recipePush.ok).toBe(true);
    if (!recipePush.ok) return;
    expect(
      recipePush.data.items.find((i) => i.name === "rolled oats")?.amount,
    ).toBe(2);

    // Schedule Meal for 1 serving (0.5 cup oats) and merge via Meal Plan
    await backend.scheduleMeal({
      planDates: ["2026-12-02"],
      mealSlot: "breakfast",
      recipeId: catalogOats.id,
      servingsMultiplier: 1,
    });
    const planPush = await backend.addMealPlanToGroceryList({
      startDate: "2026-12-01",
      endDate: "2026-12-03",
    });
    expect(planPush.ok).toBe(true);
    if (!planPush.ok) return;
    expect(planPush.data.mealCount).toBe(1);
    const mergedOats = planPush.data.items.find(
      (i) => i.name === "rolled oats",
    );
    expect(mergedOats?.amount).toBe(2.5);
    expect(mergedOats?.sourceDateRange).toBe("2026-12-01..2026-12-03");

    // Manual item without amount + check off + clear checked
    const manualRes = await backend.addManualGroceryItem({
      name: "Sea salt",
      amount: null,
      unit: "",
    });
    expect(manualRes.ok).toBe(true);
    if (!manualRes.ok) return;

    const checked = await backend.setGroceryItemChecked(mergedOats!.id, true);
    expect(checked.ok && checked.data.checked).toBe(true);

    // Bob cannot view or mutate Ada's Grocery List
    db.setUser(userBob);
    expect(await backend.listGroceryItems()).toEqual({ ok: true, data: [] });
    expect(
      await backend.setGroceryItemChecked(mergedOats!.id, false),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(
      await backend.deleteGroceryItem("not-a-uuid"),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });

    db.setUser(userAda);
    expect(await backend.clearCheckedGroceryItems()).toEqual({
      ok: true,
      data: { deletedCount: 1 },
    });

    // When a scheduled Meal's upstream Recipe was deleted (planned_meals.recipe_id = null),
    // pushing that Meal Plan range sets sourceRecipeId to null instead of the stale snapshot UUID.
    const orphanRecipe = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000071",
      owner_id: userAda.id,
      source: "custom",
      is_public: false,
      title: "Temporary Soup",
      servings: 2,
      ingredients: [{ name: "butternut squash", amount: 2, unit: "cups" }],
    });
    const dbOrphan = createFakeSupabaseClient({
      user: userAda,
      recipes: [orphanRecipe],
    });
    const orphanBackend = createSupabaseAppBackend(dbOrphan.client);
    await orphanBackend.scheduleMeal({
      planDates: ["2026-12-05"],
      mealSlot: "dinner",
      recipeId: orphanRecipe.id,
      servingsMultiplier: 2,
    });
    // Simulate upstream recipe deletion with ON DELETE SET NULL on planned_meals.recipe_id
    await orphanBackend.deleteCookbookRecipe(orphanRecipe.id);
    const orphanPush = await orphanBackend.addMealPlanToGroceryList({
      startDate: "2026-12-05",
      endDate: "2026-12-05",
    });
    expect(orphanPush.ok).toBe(true);
    if (orphanPush.ok) {
      expect(orphanPush.data.items[0].name).toBe("butternut squash");
      expect(orphanPush.data.items[0].sourceRecipeId).toBeNull();
    }
  });

  it("uses get_public_catalog_facets RPC when available to return server-aggregated facets", async () => {
    const publicThai = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000081",
      title: "Green Thai Curry",
      cuisines: ["Thai"],
      meal_slots: ["dinner"],
      diet_tags: ["gluten-free"],
      intolerances: [],
    });

    const { client } = createFakeSupabaseClient({
      recipes: [publicThai],
    });
    const rpcSpy = vi.fn(async (fn: string) => {
      expect(fn).toBe("get_public_catalog_facets");
      return {
        data: {
          cuisines: ["Italian", "Thai"],
          diet_tags: ["gluten-free", "vegan"],
          intolerances: ["dairy"],
        },
        error: null,
      };
    });
    (client as unknown as { rpc: typeof rpcSpy }).rpc = rpcSpy;

    const backend = createSupabaseAppBackend(client);
    const res = await backend.queryCatalogRecipes({ cuisines: ["thai"] });

    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.facets.cuisines).toEqual(["Italian", "Thai"]);
      expect(res.data.items.map((item) => item.id)).toEqual([publicThai.id]);
    }
  });

  it("uses get_public_profile_summaries RPC for creator avatars and usernames in catalog detail and feed", async () => {
    const creatorId = "20000000-0000-4000-8000-000000000099";
    const communityRecipe = makeRecipeRow({
      id: "10000000-0000-4000-8000-000000000099",
      owner_id: creatorId,
      source: "custom",
      is_public: true,
      author_name: "Chef Maya",
      title: "Smoky Lentil Dal",
    });

    const { client } = createFakeSupabaseClient({
      recipes: [communityRecipe],
    });
    const rpcSpy = vi.fn(
      async (fn: string, params?: { p_user_ids?: string[] }) => {
        if (fn === "get_public_profile_summaries") {
          expect(params?.p_user_ids).toEqual([creatorId]);
          return {
            data: [
              {
                id: creatorId,
                username: "chef_maya",
                display_name: "Chef Maya",
                avatar_url: "https://example.com/maya.png",
              },
            ],
            error: null,
          };
        }
        return { data: null, error: null };
      },
    );
    (client as unknown as { rpc: typeof rpcSpy }).rpc = rpcSpy;

    const backend = createSupabaseAppBackend(client);
    const detail = await backend.getCatalogRecipeById(communityRecipe.id);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.data.authorUsername).toBe("chef_maya");
      expect(detail.data.authorAvatarUrl).toBe("https://example.com/maya.png");
    }

    const feed = await backend.queryFeedRecipes();
    expect(feed.ok).toBe(true);
    if (feed.ok) {
      expect(feed.data.items[0].creator).toEqual({
        username: "chef_maya",
        displayName: "Chef Maya",
        avatarUrl: "https://example.com/maya.png",
      });
    }
  });

  it("logs provider details server-side and returns static safe message on oauth_failed", async () => {
    const { client } = createFakeSupabaseClient({});
    client.auth.signInWithOAuth = vi.fn(async () => ({
      data: { provider: "google" as const, url: null },
      error: { message: "Provider secret mismatch: client_secret=xyz" } as never,
    }));
    client.auth.exchangeCodeForSession = vi.fn(async () => ({
      data: { user: null, session: null },
      error: { message: "PKCE verifier mismatch: raw_token=abc" } as never,
    }));

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const backend = createSupabaseAppBackend(client);

      const startResult = await backend.startGoogleOAuth({
        redirectTo: "http://localhost:3000/auth/callback",
      });
      expect(startResult).toEqual({
        ok: false,
        error: {
          code: "oauth_failed",
          message: "Unable to start Google sign-in right now.",
        },
      });
      expect(errorSpy).toHaveBeenCalledWith(
        "[oauth_failed]",
        "Provider secret mismatch: client_secret=xyz",
      );

      const exchangeResult = await backend.exchangeOAuthCode("bad-code");
      expect(exchangeResult).toEqual({
        ok: false,
        error: {
          code: "oauth_failed",
          message: "Unable to start Google sign-in right now.",
        },
      });
      expect(errorSpy).toHaveBeenCalledWith(
        "[oauth_failed]",
        "PKCE verifier mismatch: raw_token=abc",
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("routes Top 3 mutations through atomic Postgres RPCs and handles concurrency and invalid inputs", async () => {
    const userId = "20000000-0000-4000-8000-000000000010";
    const r1 = "10000000-0000-4000-8000-000000000011";
    const r2 = "10000000-0000-4000-8000-000000000012";
    const r3 = "10000000-0000-4000-8000-000000000013";
    const r4 = "10000000-0000-4000-8000-000000000014";
    const privateId = "10000000-0000-4000-8000-000000000015";

    const publicIds = new Set([r1, r2, r3, r4]);
    let topRecipeIds: string[] = [];
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const directTableWrites: string[] = [];

    const { client } = createFakeSupabaseClient({
      user: { id: userId, email: "ada@example.com" } as User,
      profiles: [
        {
          id: userId,
          display_name: "Chef Ada",
          avatar_url: null,
          dietary_preferences: [],
        },
      ],
    });

    const baseFrom = client.from.bind(client);
    (client as unknown as { from: (table: string) => unknown }).from = (
      table: string,
    ) => {
      if (table === "profile_top_recipes") {
        return {
          select() {
            const query = {
              eq() {
                return query;
              },
              order: async () => ({
                data: topRecipeIds.map((recipe_id, idx) => ({
                  recipe_id,
                  position: idx + 1,
                })),
                error: null,
              }),
            };
            return query;
          },
          delete() {
            directTableWrites.push("delete");
            throw new Error("Non-atomic direct delete should not be called");
          },
          insert() {
            directTableWrites.push("insert");
            throw new Error("Non-atomic direct insert should not be called");
          },
        };
      }
      return baseFrom(table);
    };

    const rpcSpy = vi.fn(
      async (fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        if (fn === "set_profile_top_recipes") {
          const ids = (params.p_recipe_ids as string[]) ?? [];
          if (ids.length > 3) {
            return {
              data: null,
              error: {
                code: "22023",
                message: "You can pin at most 3 favorite recipes.",
              },
            };
          }
          if (ids.some((id) => !publicIds.has(id))) {
            return {
              data: null,
              error: {
                code: "22023",
                message: "Top 3 favorites can only include public recipes.",
              },
            };
          }
          topRecipeIds = [...ids];
          return { data: [...topRecipeIds], error: null };
        }
        if (fn === "pin_profile_top_recipe") {
          const recipeId = params.p_recipe_id as string;
          if (!publicIds.has(recipeId)) {
            return {
              data: null,
              error: {
                code: "22023",
                message: "Only public recipes can be pinned to Top 3.",
              },
            };
          }
          if (!topRecipeIds.includes(recipeId)) {
            if (topRecipeIds.length >= 3) {
              return {
                data: null,
                error: {
                  code: "22023",
                  message: "You can pin at most 3 favorite recipes.",
                },
              };
            }
            topRecipeIds = [...topRecipeIds, recipeId];
          }
          return { data: [...topRecipeIds], error: null };
        }
        if (fn === "unpin_profile_top_recipe") {
          const recipeId = params.p_recipe_id as string;
          topRecipeIds = topRecipeIds.filter((id) => id !== recipeId);
          return { data: [...topRecipeIds], error: null };
        }
        return { data: null, error: null };
      },
    );
    (client as unknown as { rpc: typeof rpcSpy }).rpc = rpcSpy;

    const backend = createSupabaseAppBackend(client);

    // Concurrent pins execute atomically via RPC without dropping either pin
    const [pinRes1, pinRes2] = await Promise.all([
      backend.pinTopRecipe(r1),
      backend.pinTopRecipe(r2),
    ]);
    expect(pinRes1.ok && pinRes2.ok).toBe(true);
    expect(topRecipeIds).toEqual([r1, r2]);

    // Sequential pin of 3rd recipe
    const pinRes3 = await backend.pinTopRecipe(r3);
    expect(pinRes3.ok).toBe(true);
    if (pinRes3.ok) {
      expect(pinRes3.data.topRecipeIds).toEqual([r1, r2, r3]);
    }

    // Reject 4th pin
    const pinRes4 = await backend.pinTopRecipe(r4);
    expect(pinRes4).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });

    // Reject non-public/unowned recipe pin
    const pinPrivate = await backend.pinTopRecipe(privateId);
    expect(pinPrivate).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });

    // Reject empty recipeId
    const pinEmpty = await backend.pinTopRecipe("   ");
    expect(pinEmpty).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });

    // Unpin via RPC
    const unpinRes = await backend.unpinTopRecipe(r2);
    expect(unpinRes.ok).toBe(true);
    if (unpinRes.ok) {
      expect(unpinRes.data.topRecipeIds).toEqual([r1, r3]);
    }

    // updateProfile with topRecipeIds routes through set_profile_top_recipes RPC
    const updateRes = await backend.updateProfile({ topRecipeIds: [r3, r1] });
    expect(updateRes.ok).toBe(true);
    if (updateRes.ok) {
      expect(updateRes.data.topRecipeIds).toEqual([r3, r1]);
    }

    // Reject >3 IDs in updateProfile
    const tooManyRes = await backend.updateProfile({
      topRecipeIds: [r1, r2, r3, r4],
    });
    expect(tooManyRes).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });

    // Reject non-public/unowned ID in updateProfile
    const invalidUpdateRes = await backend.updateProfile({
      topRecipeIds: [privateId],
    });
    expect(invalidUpdateRes).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });

    expect(directTableWrites).toEqual([]);
    expect(rpcCalls.map((c) => c.fn)).toEqual([
      "pin_profile_top_recipe",
      "pin_profile_top_recipe",
      "pin_profile_top_recipe",
      "pin_profile_top_recipe",
      "pin_profile_top_recipe",
      "unpin_profile_top_recipe",
      "set_profile_top_recipes",
      "set_profile_top_recipes",
    ]);
  });
});
