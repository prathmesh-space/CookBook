import type { Recipe, UserSession } from "@/lib/domain/types";

export interface BackendHealthStatus {
  status: "ready" | "degraded";
  adapter: "in-memory" | "supabase";
  catalogCount: number;
}

/**
 * High-level persistence and session boundary for CookBook.
 * UI modules depend on this port rather than concrete database or auth SDKs.
 */
export interface AppBackend {
  checkHealth(): Promise<BackendHealthStatus>;
  getSession(): Promise<UserSession | null>;
  listCatalogRecipes(): Promise<Recipe[]>;
}
