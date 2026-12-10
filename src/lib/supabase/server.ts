import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "@/lib/env";

export interface CookieValue {
  name: string;
  value: string;
}

export interface CookieMutation {
  name: string;
  value: string;
  options?: CookieOptions;
}

export interface ServerCookieBridge {
  getAll(): Promise<CookieValue[]> | CookieValue[];
  setAll?(cookies: CookieMutation[], headers?: Record<string, string>): void;
}

export function createSupabaseServerClientFromBridge(
  bridge: ServerCookieBridge,
): SupabaseClient {
  const env = getSupabasePublicEnv();
  if (!env) {
    throw new Error(
      "Supabase environment variables are not configured.",
    );
  }

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      async getAll() {
        return bridge.getAll();
      },
      setAll(cookiesToSet, headers) {
        if (!bridge.setAll) return;
        try {
          bridge.setAll(cookiesToSet, headers);
        } catch {
          // Server Components cannot mutate response cookies during render;
          // proxy.ts handles transparent token refreshes on incoming requests.
        }
      },
    },
  });
}

export function createSupabaseServerClientFromBearer(
  accessToken: string,
): SupabaseClient {
  const env = getSupabasePublicEnv();
  if (!env) {
    throw new Error(
      "Supabase environment variables are not configured.",
    );
  }

  return createClient(env.url, env.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
