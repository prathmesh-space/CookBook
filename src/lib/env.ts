export interface SupabaseConfigStatus {
  configured: boolean;
}

/**
 * Checks whether baseline Supabase public configuration env vars are present
 * without exposing credential values.
 */
export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  return {
    configured: Boolean(url && anonKey),
  };
}
