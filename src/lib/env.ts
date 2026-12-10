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

export function getSupabaseServiceRoleKey(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return key || null;
}

export function getUsdaFdcApiKey(): string | null {
  const key = process.env.USDA_FDC_API_KEY?.trim();
  return key || null;
}

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key || null;
}

export function getStockPhotoApiKey(): string | null {
  const key = process.env.STOCK_PHOTO_API_KEY?.trim();
  return key || null;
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

export interface AndroidAssetLinksConfig {
  packageName: string;
  sha256CertFingerprints: string[];
}

const DEFAULT_ANDROID_PACKAGE_NAME = "com.cookbook.app";

export function getAndroidAssetLinksConfig(): AndroidAssetLinksConfig {
  const packageName =
    process.env.ANDROID_APP_PACKAGE_NAME?.trim() || DEFAULT_ANDROID_PACKAGE_NAME;
  const rawFingerprints = process.env.ANDROID_APP_SHA256_FINGERPRINTS ?? "";
  const sha256CertFingerprints = rawFingerprints
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

  return {
    packageName,
    sha256CertFingerprints,
  };
}
