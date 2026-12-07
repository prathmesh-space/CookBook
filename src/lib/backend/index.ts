import { cookies } from "next/headers";
import {
  createInMemoryStore,
  type InMemoryStore,
  type StoredRecipeImage,
} from "@/lib/backend/in-memory-persistence";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import { getSupabaseConfigStatus } from "@/lib/env";
import { createSupabaseServerClientFromBridge } from "@/lib/supabase/server";

export const SESSION_COOKIE_NAME = "cookbook_session";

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
  let cookieStore = null;
  try {
    cookieStore = await cookies();
  } catch {
    cookieStore = null;
  }
  return createSupabaseServerClientFromBridge({
    getAll() {
      return cookieStore ? cookieStore.getAll() : [];
    },
  });
}
