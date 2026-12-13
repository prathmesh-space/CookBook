import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { cache } from "react";
import { createCookBookApp, type CookBookApp } from "@/lib/app/cookbook-app";
import { isTrustedHttpsRequest } from "@/lib/auth/http";
import { getSharedInMemoryStore, SESSION_COOKIE_NAME } from "@/lib/backend";
import { createInMemoryPersistenceAdapter } from "@/lib/backend/in-memory-persistence";
import type { PersistencePort } from "@/lib/backend/persistence-port";
import { createSupabasePersistenceAdapter } from "@/lib/backend/supabase-persistence";
import { getSupabaseConfigStatus } from "@/lib/env";
import {
  createSupabaseServerClientFromBearer,
  createSupabaseServerClientFromBridge,
  type CookieMutation,
} from "@/lib/supabase/server";

const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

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

interface ResolvePersistencePortOptions {
  getAll: () => Array<{ name: string; value: string }>;
  setSupabaseCookies: (
    mutations: CookieMutation[],
    headers?: Record<string, string>,
  ) => void;
  setInMemoryCookie: (mutation: CookieMutation) => void;
  secure: boolean;
  hasAuthorization?: boolean;
  bearerToken?: string | null;
}

function parseAuthorizationBearer(request: Request): {
  hasAuthorization: boolean;
  bearerToken: string | null;
} {
  const raw = request.headers.get("authorization");
  if (raw === null) {
    return { hasAuthorization: false, bearerToken: null };
  }
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(raw);
  return {
    hasAuthorization: true,
    bearerToken: match ? match[1] : null,
  };
}

function resolvePersistencePort({
  getAll,
  setSupabaseCookies,
  setInMemoryCookie,
  secure,
  hasAuthorization = false,
  bearerToken = null,
}: ResolvePersistencePortOptions): PersistencePort {
  if (getSupabaseConfigStatus().configured) {
    if (hasAuthorization) {
      if (bearerToken) {
        const supabase = createSupabaseServerClientFromBearer(bearerToken);
        return createSupabasePersistenceAdapter(supabase, {
          accessToken: bearerToken,
        });
      }
      const anonSupabase = createSupabaseServerClientFromBridge({
        getAll: () => [],
      });
      return createSupabasePersistenceAdapter(anonSupabase);
    }

    const supabase = createSupabaseServerClientFromBridge({
      getAll,
      setAll: setSupabaseCookies,
    });
    return createSupabasePersistenceAdapter(supabase);
  }

  let currentToken = hasAuthorization
    ? bearerToken
    : (getAll().find((c) => c.name === SESSION_COOKIE_NAME)?.value ?? null);

  return createInMemoryPersistenceAdapter({
    store: getSharedInMemoryStore(),
    getSessionToken: () => currentToken,
    setSessionToken: (token) => {
      currentToken = token;
      if (!hasAuthorization) {
        setInMemoryCookie(buildSessionCookieMutation(token, secure));
      }
    },
  });
}

function applyRenderCookieMutation(
  cookieStore: Awaited<ReturnType<typeof safeReadCookiesStore>>,
  mutation: CookieMutation,
) {
  if (!cookieStore) return;
  try {
    cookieStore.set(mutation.name, mutation.value, mutation.options);
  } catch {
    // Server Components cannot mutate response cookies during render.
  }
}

async function resolveRenderCookBookApp(): Promise<CookBookApp> {
  const cookieStore = await safeReadCookiesStore();
  const persistence = resolvePersistencePort({
    getAll: () => (cookieStore ? cookieStore.getAll() : []),
    setSupabaseCookies: (mutations) => {
      for (const mutation of mutations) {
        applyRenderCookieMutation(cookieStore, mutation);
      }
    },
    setInMemoryCookie: (mutation) => {
      applyRenderCookieMutation(cookieStore, mutation);
    },
    secure: process.env.VERCEL === "1",
  });

  return createCookBookApp(persistence);
}

/**
 * Returns a per-request memoized CookBookApp for Next.js Server Components.
 * Resolves PersistencePort at most once per HTTP request.
 */
export const getCookBookApp: () => Promise<CookBookApp> =
  typeof cache === "function"
    ? cache(resolveRenderCookBookApp)
    : resolveRenderCookBookApp;

export interface CookBookRouteContext {
  app: CookBookApp;
  applyCookies(response: NextResponse): NextResponse;
}

/**
 * Creates a Route Handler CookBookApp context that resolves PersistencePort
 * once per request and captures session cookie updates to apply to NextResponse.
 */
export async function createCookBookRouteContext(
  request: NextRequest | Request,
): Promise<CookBookRouteContext> {
  const pendingMutations = new Map<string, CookieMutation>();
  const pendingHeaders: Record<string, string> = {};
  const { hasAuthorization, bearerToken } = parseAuthorizationBearer(request);
  const cookieStore = hasAuthorization ? null : await safeReadCookiesStore();

  const requestCookies = hasAuthorization
    ? []
    : "cookies" in request && typeof request.cookies?.getAll === "function"
      ? request.cookies.getAll()
      : cookieStore
        ? cookieStore.getAll()
        : [];

  const persistence = resolvePersistencePort({
    getAll: () => requestCookies,
    setSupabaseCookies: (mutations, headers) => {
      if (hasAuthorization) return;
      for (const mutation of mutations) {
        pendingMutations.set(mutation.name, mutation);
      }
      if (headers) {
        Object.assign(pendingHeaders, headers);
      }
    },
    setInMemoryCookie: (mutation) => {
      if (hasAuthorization) return;
      pendingMutations.set(mutation.name, mutation);
    },
    secure: isTrustedHttpsRequest(request),
    hasAuthorization,
    bearerToken,
  });

  const app = createCookBookApp(persistence);

  return {
    app,
    applyCookies(response: NextResponse): NextResponse {
      if (!hasAuthorization) {
        for (const mutation of pendingMutations.values()) {
          response.cookies.set(mutation.name, mutation.value, mutation.options);
        }
        for (const [key, value] of Object.entries(pendingHeaders)) {
          response.headers.set(key, value);
        }
      }
      response.headers.set(
        "Cache-Control",
        "private, no-cache, no-store, must-revalidate",
      );
      return response;
    },
  };
}
