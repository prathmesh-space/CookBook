import { createInMemoryAppBackend } from "@/lib/backend/in-memory";
import type { AppBackend } from "@/lib/backend/port";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";

let defaultBackend: AppBackend | null = null;

/**
 * Returns the active AppBackend port implementation.
 * Uses the in-memory baseline adapter until Supabase persistence adapters are wired.
 */
export function getAppBackend(): AppBackend {
  if (!defaultBackend) {
    defaultBackend = createInMemoryAppBackend({
      recipes: BASELINE_CATALOG_RECIPES,
    });
  }
  return defaultBackend;
}
