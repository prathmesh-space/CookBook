export interface SupabaseConfigStatus {
  configured: boolean;
}

export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

function isValidHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function getSupabasePublicEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!isValidHttpUrl(url) || !anonKey) {
    return null;
  }

  return {
    url: url!,
    anonKey,
  };
}

/**
 * Checks whether baseline Supabase public configuration env vars are present and valid
 * without exposing credential values.
 */
export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  return {
    configured: getSupabasePublicEnv() !== null,
  };
}
