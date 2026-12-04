import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { isTrustedHttpsRequest } from "@/lib/auth/http";
import {
  createInMemoryAppBackend,
  createInMemoryStore,
  type InMemoryStore,
  type StoredRecipeImage,
} from "@/lib/backend/in-memory";
import type { AppBackend } from "@/lib/backend/port";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import { createSupabaseAppBackend } from "@/lib/backend/supabase";
import { getSupabaseConfigStatus } from "@/lib/env";
import {
  createSupabaseServerClientFromBridge,
  type CookieMutation,
} from "@/lib/supabase/server";

export const SESSION_COOKIE_NAME = "cookbook_session";
const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

declare global {
  var __cookbookInMemoryStore: InMemoryStore | undefined;
}

export function getSharedInMemoryStore(): InMemoryStore {
  if (!globalThis.__cookbookInMemoryStore) {
    globalThis.__cookbookInMemoryStore = createInMemoryStore({
      recipes: BASELINE_CATALOG_RECIPES,
    });
  }
  return globalThis.__cookbookInMemoryStore;
}

export function hasValidInMemorySession(token: string | undefined): boolean {
  if (!token) return false;
  const store = getSharedInMemoryStore();
  const userId = store.sessions.get(token);
  return Boolean(userId && store.accountsById.has(userId));
}

export function getInMemoryRecipeImage(
  userId: string,
  filename: string,
): StoredRecipeImage | null {
  if (getSupabaseConfigStatus().configured) {
    return null;
  }
  return getSharedInMemoryStore().recipeImages.get(`${userId}/${filename}`) ?? null;
}

export async function createSupabaseReaderClient() {
  const cookieStore = await safeReadCookiesStore();
  return createSupabaseServerClientFromBridge({
    getAll() {
      return cookieStore ? cookieStore.getAll() : [];
    },
  });
}

async function safeReadCookiesStore() {
  try {
    return await cookies();
  } catch {
    return null;
  }
}

function buildSessionCookieMutation(
  token: string | null,
  secure: boolean,
): CookieMutation {
  if (token) {
    return {
      name: SESSION_COOKIE_NAME,
      value: token,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure,
        maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
      },
    };
  }

  return {
    name: SESSION_COOKIE_NAME,
    value: "",
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure,
      maxAge: 0,
    },
  };
}

async function resolveRequestBackend(): Promise<AppBackend> {
  const cookieStore = await safeReadCookiesStore();

  if (getSupabaseConfigStatus().configured) {
    const supabase = createSupabaseServerClientFromBridge({
      getAll() {
        return cookieStore ? cookieStore.getAll() : [];
      },
      setAll(mutations) {
        if (!cookieStore) return;
        for (const mutation of mutations) {
          cookieStore.set(mutation.name, mutation.value, mutation.options);
        }
      },
    });
    return createSupabaseAppBackend(supabase);
  }

  let currentToken = cookieStore?.get(SESSION_COOKIE_NAME)?.value ?? null;
  const secure = process.env.VERCEL === "1";

  return createInMemoryAppBackend({
    store: getSharedInMemoryStore(),
    getSessionToken: () => currentToken,
    setSessionToken: (token) => {
      currentToken = token;
      if (!cookieStore) return;
      try {
        const mutation = buildSessionCookieMutation(token, secure);
        cookieStore.set(mutation.name, mutation.value, mutation.options);
      } catch {
        // Server Components cannot mutate response cookies during render.
      }
    },
  });
}

function forwardMethod<K extends keyof AppBackend>(
  method: K,
): AppBackend[K] {
  return (async (...args: Parameters<AppBackend[K]>) => {
    const backend = await resolveRequestBackend();
    const fn = backend[method] as (
      ...methodArgs: Parameters<AppBackend[K]>
    ) => ReturnType<AppBackend[K]>;
    return fn(...args);
  }) as AppBackend[K];
}

/**
 * Returns the request-aware AppBackend port implementation.
 * Uses Supabase SSR when configured, or the cookie-backed in-memory store otherwise.
 */
export function getAppBackend(): AppBackend {
  return {
    checkHealth: forwardMethod("checkHealth"),
    getSession: forwardMethod("getSession"),
    signUpWithEmail: forwardMethod("signUpWithEmail"),
    signInWithEmail: forwardMethod("signInWithEmail"),
    startGoogleOAuth: forwardMethod("startGoogleOAuth"),
    exchangeOAuthCode: forwardMethod("exchangeOAuthCode"),
    signOut: forwardMethod("signOut"),
    getProfile: forwardMethod("getProfile"),
    updateProfile: forwardMethod("updateProfile"),
    getPublicProfileByUsername: forwardMethod("getPublicProfileByUsername"),
    pinTopRecipe: forwardMethod("pinTopRecipe"),
    unpinTopRecipe: forwardMethod("unpinTopRecipe"),
    listCatalogRecipes: forwardMethod("listCatalogRecipes"),
    queryCatalogRecipes: forwardMethod("queryCatalogRecipes"),
    getCatalogRecipeById: forwardMethod("getCatalogRecipeById"),
    queryCookbookRecipes: forwardMethod("queryCookbookRecipes"),
    getCookbookRecipeById: forwardMethod("getCookbookRecipeById"),
    getVariationDraft: forwardMethod("getVariationDraft"),
    saveRecipeToCookbook: forwardMethod("saveRecipeToCookbook"),
    createCustomRecipe: forwardMethod("createCustomRecipe"),
    createAiRecipe: forwardMethod("createAiRecipe"),
    createImportedRecipe: forwardMethod("createImportedRecipe"),
    updateCookbookRecipe: forwardMethod("updateCookbookRecipe"),
    uploadRecipeImage: forwardMethod("uploadRecipeImage"),
    setRecipeFavorite: forwardMethod("setRecipeFavorite"),
    setRecipePublished: forwardMethod("setRecipePublished"),
    deleteCookbookRecipe: forwardMethod("deleteCookbookRecipe"),
    listPlannedMeals: forwardMethod("listPlannedMeals"),
    scheduleMeal: forwardMethod("scheduleMeal"),
    updatePlannedMeal: forwardMethod("updatePlannedMeal"),
    removePlannedMeal: forwardMethod("removePlannedMeal"),
    getNutritionGoal: forwardMethod("getNutritionGoal"),
    upsertNutritionGoal: forwardMethod("upsertNutritionGoal"),
    listGroceryItems: forwardMethod("listGroceryItems"),
    addManualGroceryItem: forwardMethod("addManualGroceryItem"),
    addRecipeToGroceryList: forwardMethod("addRecipeToGroceryList"),
    addMealPlanToGroceryList: forwardMethod("addMealPlanToGroceryList"),
    setGroceryItemChecked: forwardMethod("setGroceryItemChecked"),
    deleteGroceryItem: forwardMethod("deleteGroceryItem"),
    clearCheckedGroceryItems: forwardMethod("clearCheckedGroceryItems"),
    getRecipeNote: forwardMethod("getRecipeNote"),
    upsertRecipeNote: forwardMethod("upsertRecipeNote"),
    deleteRecipeNote: forwardMethod("deleteRecipeNote"),
    listCookLogs: forwardMethod("listCookLogs"),
    createCookLog: forwardMethod("createCookLog"),
    updateCookLog: forwardMethod("updateCookLog"),
    deleteCookLog: forwardMethod("deleteCookLog"),
    queryFeedRecipes: forwardMethod("queryFeedRecipes"),
    getRecipeLikes: forwardMethod("getRecipeLikes"),
    likeRecipe: forwardMethod("likeRecipe"),
    unlikeRecipe: forwardMethod("unlikeRecipe"),
    listRecipeComments: forwardMethod("listRecipeComments"),
    createRecipeComment: forwardMethod("createRecipeComment"),
    updateRecipeComment: forwardMethod("updateRecipeComment"),
    deleteRecipeComment: forwardMethod("deleteRecipeComment"),
  };
}

export interface RouteBackendContext {
  backend: AppBackend;
  applyCookies(response: NextResponse): NextResponse;
}

/**
 * Creates a Route Handler AppBackend context that captures session cookie updates
 * and applies them (along with no-store headers) to the outgoing NextResponse.
 */
export async function createRouteAppBackend(
  request: NextRequest | Request,
): Promise<RouteBackendContext> {
  const secure = isTrustedHttpsRequest(request);
  const pendingMutations = new Map<string, CookieMutation>();
  const pendingHeaders: Record<string, string> = {};
  const cookieStore = await safeReadCookiesStore();

  const readRequestCookies = () => {
    if ("cookies" in request && typeof request.cookies?.getAll === "function") {
      return request.cookies.getAll();
    }
    return cookieStore ? cookieStore.getAll() : [];
  };

  let backend: AppBackend;

  if (getSupabaseConfigStatus().configured) {
    const supabase = createSupabaseServerClientFromBridge({
      getAll: readRequestCookies,
      setAll(mutations, headers) {
        for (const mutation of mutations) {
          pendingMutations.set(mutation.name, mutation);
        }
        if (headers) {
          Object.assign(pendingHeaders, headers);
        }
      },
    });
    backend = createSupabaseAppBackend(supabase);
  } else {
    const existing =
      readRequestCookies().find((c) => c.name === SESSION_COOKIE_NAME)
        ?.value ?? null;
    let currentToken = existing;

    backend = createInMemoryAppBackend({
      store: getSharedInMemoryStore(),
      getSessionToken: () => currentToken,
      setSessionToken: (token) => {
        currentToken = token;
        const mutation = buildSessionCookieMutation(token, secure);
        pendingMutations.set(mutation.name, mutation);
      },
    });
  }

  return {
    backend,
    applyCookies(response: NextResponse): NextResponse {
      for (const mutation of pendingMutations.values()) {
        response.cookies.set(mutation.name, mutation.value, mutation.options);
      }
      for (const [key, value] of Object.entries(pendingHeaders)) {
        response.headers.set(key, value);
      }
      response.headers.set(
        "Cache-Control",
        "private, no-cache, no-store, must-revalidate",
      );
      return response;
    },
  };
}
