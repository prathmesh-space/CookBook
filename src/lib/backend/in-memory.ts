import type { AppBackend, BackendHealthStatus } from "@/lib/backend/port";
import type { Recipe, UserSession } from "@/lib/domain/types";

export interface InMemoryBackendSeed {
  session?: UserSession | null;
  recipes?: Recipe[];
}

function cloneSession(session: UserSession | null): UserSession | null {
  if (!session) return null;
  return structuredClone(session);
}

/**
 * Creates an isolated in-memory AppBackend adapter for tests and local baseline execution.
 */
export function createInMemoryAppBackend(
  seed: InMemoryBackendSeed = {},
): AppBackend {
  const session = cloneSession(seed.session ?? null);
  const recipes = structuredClone(seed.recipes ?? []);

  return {
    async checkHealth(): Promise<BackendHealthStatus> {
      const catalogCount = recipes.filter((recipe) => recipe.isPublic).length;
      return {
        status: "ready",
        adapter: "in-memory",
        catalogCount,
      };
    },
    async getSession(): Promise<UserSession | null> {
      return cloneSession(session);
    },
    async listCatalogRecipes(): Promise<Recipe[]> {
      return structuredClone(recipes.filter((recipe) => recipe.isPublic));
    },
  };
}
