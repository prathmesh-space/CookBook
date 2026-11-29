import type { SupabaseClient, User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createSupabaseAppBackend } from "@/lib/backend/supabase";

interface ProfileRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  dietary_preferences: string[];
}

function createFakeSupabaseClient(initial: {
  user?: User | null;
  profiles?: ProfileRow[];
  healthError?: { message: string } | null;
  profileReadError?: { message: string } | null;
} = {}) {
  let currentUser: User | null = initial.user ?? null;
  const profiles = new Map<string, ProfileRow>();
  for (const row of initial.profiles ?? []) {
    profiles.set(row.id, structuredClone(row));
  }

  const fakeClient = {
    auth: {
      async getUser() {
        return {
          data: { user: currentUser },
          error: null,
        };
      },
      async signUp({
        email,
        options,
      }: {
        email: string;
        password: string;
        options?: { data?: Record<string, unknown> };
      }) {
        const alreadyExists = Array.from(profiles.values()).some(
          (p) => p.id === "existing-id" && email === "taken@example.com",
        );
        if (alreadyExists || email === "taken@example.com") {
          return {
            data: { user: null, session: null },
            error: {
              message: "User already registered",
              code: "user_already_exists",
              status: 422,
            },
          };
        }
        const createdUser = {
          id: "supa-user-1",
          email,
          user_metadata: options?.data ?? {},
        } as unknown as User;
        currentUser = createdUser;
        return {
          data: {
            user: createdUser,
            session: { access_token: "token", user: createdUser },
          },
          error: null,
        };
      },
      async signInWithPassword({
        email,
        password,
      }: {
        email: string;
        password: string;
      }) {
        if (email !== "ada@example.com" || password !== "correct-pass-1") {
          return {
            data: { user: null, session: null },
            error: { message: "Invalid login credentials", status: 400 },
          };
        }
        const user = {
          id: "supa-user-1",
          email,
          user_metadata: { display_name: "Chef Ada" },
        } as unknown as User;
        currentUser = user;
        return {
          data: { user, session: { access_token: "token", user } },
          error: null,
        };
      },
      async signInWithOAuth({
        options,
      }: {
        provider: "google";
        options?: { redirectTo?: string };
      }) {
        return {
          data: {
            provider: "google",
            url: `https://accounts.google.com/o/oauth2/v2/auth?redirect_to=${encodeURIComponent(
              options?.redirectTo ?? "",
            )}`,
          },
          error: null,
        };
      },
      async exchangeCodeForSession(code: string) {
        if (code !== "good-oauth-code") {
          return {
            data: { user: null, session: null },
            error: { message: "Invalid auth code", status: 400 },
          };
        }
        const oauthUser = {
          id: "oauth-user-99",
          email: "grace@example.com",
          user_metadata: {
            full_name: "Grace Hopper",
            avatar_url: "https://example.com/grace.jpg",
          },
        } as unknown as User;
        currentUser = oauthUser;
        return {
          data: {
            user: oauthUser,
            session: { access_token: "oauth-token", user: oauthUser },
          },
          error: null,
        };
      },
      async signOut() {
        currentUser = null;
        return { error: null };
      },
    },
    from(table: string) {
      if (table !== "profiles") {
        throw new Error(`Unexpected table ${table}`);
      }
      return {
        select(_cols?: string, opts?: { head?: boolean; count?: string }) {
          if (opts?.head) {
            return Promise.resolve({
              error: initial.healthError ?? null,
              count: profiles.size,
            });
          }
          return {
            eq(col: string, val: string) {
              return {
                async maybeSingle() {
                  if (initial.profileReadError) {
                    return { data: null, error: initial.profileReadError };
                  }
                  if (!currentUser || col !== "id" || val !== currentUser.id) {
                    return { data: null, error: null };
                  }
                  const row = profiles.get(val) ?? null;
                  return { data: row ? structuredClone(row) : null, error: null };
                },
              };
            },
          };
        },
        upsert(payload: Partial<ProfileRow> & { id: string }) {
          const existing = profiles.get(payload.id);
          const merged: ProfileRow = {
            id: payload.id,
            display_name: payload.display_name ?? existing?.display_name ?? "",
            avatar_url:
              payload.avatar_url !== undefined
                ? payload.avatar_url
                : (existing?.avatar_url ?? null),
            dietary_preferences:
              payload.dietary_preferences ??
              existing?.dietary_preferences ??
              [],
          };
          profiles.set(payload.id, merged);
          return {
            select() {
              return {
                async single() {
                  return { data: structuredClone(merged), error: null };
                },
              };
            },
          };
        },
        update(patch: Partial<ProfileRow>) {
          return {
            eq(_col: string, val: string) {
              return {
                select() {
                  return {
                    async single() {
                      if (!currentUser || val !== currentUser.id) {
                        return {
                          data: null,
                          error: { message: "RLS violation" },
                        };
                      }
                      const existing = profiles.get(val);
                      if (!existing) {
                        return { data: null, error: { message: "Not found" } };
                      }
                      const updated: ProfileRow = {
                        ...existing,
                        ...patch,
                      };
                      profiles.set(val, updated);
                      return { data: structuredClone(updated), error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  return {
    client: fakeClient as unknown as SupabaseClient,
    profiles,
  };
}

describe("SupabaseAppBackend", () => {
  it("reports ready health status when profiles query succeeds and degraded on DB failure", async () => {
    const healthy = createFakeSupabaseClient();
    const backend = createSupabaseAppBackend(healthy.client);
    expect(await backend.checkHealth()).toEqual({
      status: "ready",
      adapter: "supabase",
      catalogCount: expect.any(Number),
    });

    const broken = createFakeSupabaseClient({
      healthError: { message: "relation public.profiles does not exist" },
    });
    const brokenBackend = createSupabaseAppBackend(broken.client);
    expect(await brokenBackend.checkHealth()).toMatchObject({
      status: "degraded",
      adapter: "supabase",
    });
  });

  it("bootstraps profile display_name on sign-up and maps duplicate emails cleanly", async () => {
    const { client, profiles } = createFakeSupabaseClient();
    const backend = createSupabaseAppBackend(client);

    const signUp = await backend.signUpWithEmail({
      displayName: "Chef Ada",
      email: "ada@example.com",
      password: "secure-password-1",
    });

    expect(signUp).toMatchObject({
      ok: true,
      data: {
        requiresEmailConfirmation: false,
        session: {
          user: {
            id: "supa-user-1",
            email: "ada@example.com",
            displayName: "Chef Ada",
          },
        },
      },
    });
    expect(profiles.get("supa-user-1")?.display_name).toBe("Chef Ada");

    const duplicate = await backend.signUpWithEmail({
      displayName: "Other",
      email: "taken@example.com",
      password: "secure-password-1",
    });
    expect(duplicate).toMatchObject({
      ok: false,
      error: { code: "email_taken" },
    });
  });

  it("handles invalid credentials, Google OAuth code exchange, and owner isolation", async () => {
    const { client } = createFakeSupabaseClient({
      profiles: [
        {
          id: "other-user",
          display_name: "Chef Bob",
          avatar_url: null,
          dietary_preferences: [],
        },
      ],
    });
    const backend = createSupabaseAppBackend(client);

    const badLogin = await backend.signInWithEmail({
      email: "ada@example.com",
      password: "wrong",
    });
    expect(badLogin).toMatchObject({
      ok: false,
      error: { code: "invalid_credentials" },
    });

    const oauthStart = await backend.startGoogleOAuth({
      redirectTo: "http://localhost:3000/auth/callback",
    });
    expect(oauthStart.ok).toBe(true);

    const exchanged = await backend.exchangeOAuthCode("good-oauth-code");
    expect(exchanged).toMatchObject({
      ok: true,
      data: {
        user: {
          id: "oauth-user-99",
          email: "grace@example.com",
          displayName: "Grace Hopper",
          avatarUrl: "https://example.com/grace.jpg",
        },
      },
    });

    const forbiddenRead = await backend.getProfile("other-user");
    expect(forbiddenRead).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });

    const forbiddenUpdate = await backend.updateProfile({
      profileId: "other-user",
      displayName: "Hacked",
    });
    expect(forbiddenUpdate).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });

  it("propagates database errors instead of fabricating fallback profiles", async () => {
    const { client } = createFakeSupabaseClient({
      user: {
        id: "supa-user-1",
        email: "ada@example.com",
        user_metadata: { display_name: "Chef Ada" },
      } as unknown as User,
      profileReadError: { message: "permission denied for table profiles" },
    });
    const backend = createSupabaseAppBackend(client);

    const result = await backend.getProfile();
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "backend_error",
        message: "permission denied for table profiles",
      },
    });
  });
});
