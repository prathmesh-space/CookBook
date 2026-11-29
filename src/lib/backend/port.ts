import type {
  BackendHealthStatus,
  Recipe,
  UserSession,
} from "@/lib/domain/types";

/**
 * High-level persistence and session boundary for CookBook.
 * UI modules depend on this port rather than concrete database or auth SDKs.
 */
export interface AppBackend {
  checkHealth(): Promise<BackendHealthStatus>;
  getSession(): Promise<UserSession | null>;
  listCatalogRecipes(): Promise<Recipe[]>;
  getRecipeById(id: string): Promise<Recipe | null>;
}
