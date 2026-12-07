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

async function resolveRenderCookBookApp(): Promise<CookBookApp> {
  const cookieStore = await safeReadCookiesStore();
  let persistence: PersistencePort;

  if (getSupabaseConfigStatus().configured) {
    const supabase = createSupabaseServerClientFromBridge({
      getAll() {
        return cookieStore ? cookieStore.getAll() : [];
      },
      setAll(mutations) {
        if (!cookieStore) return;
        for (const mutation of mutations) {
          try {
            cookieStore.set(mutation.name, mutation.value, mutation.options);
          } catch {
            // Server Components cannot mutate response cookies during render.
          }
        }
      },
    });
    persistence = createSupabasePersistenceAdapter(supabase);
  } else {
    let currentToken = cookieStore?.get(SESSION_COOKIE_NAME)?.value ?? null;
    const secure = process.env.VERCEL === "1";

    persistence = createInMemoryPersistenceAdapter({
      store: getSharedInMemoryStore(),
      getSessionToken: () => currentToken,
      setSessionToken: (token) => {
        currentToken = token;
        if (!cookieStore) return;
        try {
          const mutation = buildSessionCookieMutation(token, secure);
          cookieStore.set(mutation.name, mutation.value, mutation.options);
        } catch {
          // Server Components cannot mutate response cookies during render.
        }
      },
    });
  }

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
  const secure = isTrustedHttpsRequest(request);
  const pendingMutations = new Map<string, CookieMutation>();
  const pendingHeaders: Record<string, string> = {};
  const cookieStore = await safeReadCookiesStore();

  const requestCookies =
    "cookies" in request && typeof request.cookies?.getAll === "function"
      ? request.cookies.getAll()
      : cookieStore
        ? cookieStore.getAll()
        : [];

  let persistence: PersistencePort;

  if (getSupabaseConfigStatus().configured) {
    const supabase = createSupabaseServerClientFromBridge({
      getAll: () => requestCookies,
      setAll(mutations, headers) {
        for (const mutation of mutations) {
          pendingMutations.set(mutation.name, mutation);
        }
        if (headers) {
          Object.assign(pendingHeaders, headers);
        }
      },
    });
    persistence = createSupabasePersistenceAdapter(supabase);
  } else {
    let currentToken =
      requestCookies.find((c) => c.name === SESSION_COOKIE_NAME)?.value ?? null;

    persistence = createInMemoryPersistenceAdapter({
      store: getSharedInMemoryStore(),
      getSessionToken: () => currentToken,
      setSessionToken: (token) => {
        currentToken = token;
        const mutation = buildSessionCookieMutation(token, secure);
        pendingMutations.set(mutation.name, mutation);
      },
    });
  }

  const app = createCookBookApp(persistence);

  return {
    app,
    applyCookies(response: NextResponse): NextResponse {
      for (const mutation of pendingMutations.values()) {
        response.cookies.set(mutation.name, mutation.value, mutation.options);
      }
      for (const [key, value] of Object.entries(pendingHeaders)) {
        response.headers.set(key, value);
      }
      response.headers.set(
        "Cache-Control",
        "private, no-cache, no-store, must-revalidate",
      );
      return response;
    },
  };
}
