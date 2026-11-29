import type { AuthError, SupabaseClient, User } from "@supabase/supabase-js";
import {
  parseWithValidation,
  profileUpdateSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/auth/validation";
import type { AppBackend, BackendHealthStatus } from "@/lib/backend/port";
import { BASELINE_CATALOG_RECIPES } from "@/lib/backend/seed";
import type {
  BackendResult,
  ProfileUpdateInput,
  Recipe,
  SignInInput,
  SignUpInput,
  SignUpResult,
  UserProfile,
  UserSession,
} from "@/lib/domain/types";

interface ProfileRow {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  dietary_preferences: string[] | null;
}

function readMetadataString(
  metadata: Record<string, unknown> | undefined,
  keys: string[],
): string | null {
  if (!metadata) return null;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function resolveDisplayNameFromUser(user: User, preferred?: string): string {
  if (preferred && preferred.trim().length > 0) {
    return preferred.trim();
  }
  const fromMeta = readMetadataString(
    user.user_metadata as Record<string, unknown> | undefined,
    ["display_name", "full_name", "name"],
  );
  if (fromMeta) return fromMeta;

  const emailLocal = user.email?.split("@")[0]?.trim();
  return emailLocal || "Chef";
}

function mapProfileRow(row: ProfileRow, email: string): UserProfile {
  return {
    id: row.id,
    email,
    displayName: row.display_name?.trim() || "Chef",
    avatarUrl: row.avatar_url ?? null,
    dietaryPreferences: Array.isArray(row.dietary_preferences)
      ? [...row.dietary_preferences]
      : [],
  };
}

function isEmailTakenError(error: AuthError): boolean {
  const code = (error as { code?: string }).code;
  if (code === "user_already_exists" || code === "email_exists") {
    return true;
  }
  return /already registered|already exists/i.test(error.message);
}

async function ensureProfileForUser(
  supabase: SupabaseClient,
  user: User,
  preferredDisplayName?: string,
): Promise<BackendResult<UserProfile>> {
  const email = user.email ?? "";
  const { data: existing, error: selectError } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url, dietary_preferences")
    .eq("id", user.id)
    .maybeSingle<ProfileRow>();

  if (selectError) {
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: selectError.message || "Unable to load user profile.",
      },
    };
  }

  if (existing) {
    if (
      preferredDisplayName &&
      preferredDisplayName.trim().length > 0 &&
      existing.display_name !== preferredDisplayName.trim()
    ) {
      const { data: updated, error: updateError } = await supabase
        .from("profiles")
        .update({ display_name: preferredDisplayName.trim() })
        .eq("id", user.id)
        .select("id, display_name, avatar_url, dietary_preferences")
        .single<ProfileRow>();

      if (updateError || !updated) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message:
              updateError?.message || "Unable to synchronize profile name.",
          },
        };
      }

      return { ok: true, data: mapProfileRow(updated, email) };
    }
    return { ok: true, data: mapProfileRow(existing, email) };
  }

  const avatarUrl = readMetadataString(
    user.user_metadata as Record<string, unknown> | undefined,
    ["avatar_url", "picture"],
  );
  const displayName = resolveDisplayNameFromUser(user, preferredDisplayName);

  const { data: inserted, error: upsertError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        display_name: displayName,
        avatar_url: avatarUrl,
      },
      { onConflict: "id" },
    )
    .select("id, display_name, avatar_url, dietary_preferences")
    .single<ProfileRow>();

  if (upsertError || !inserted) {
    return {
      ok: false,
      error: {
        code: "backend_error",
        message: upsertError?.message || "Unable to initialize user profile.",
      },
    };
  }

  return { ok: true, data: mapProfileRow(inserted, email) };
}

export function createSupabaseAppBackend(supabase: SupabaseClient): AppBackend {
  async function getAuthenticatedUser(): Promise<User | null> {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return null;
    }
    return data.user;
  }

  async function requireOwnedProfile(
    targetProfileId: string | undefined,
    actionDescription: string,
  ): Promise<BackendResult<{ user: User; profile: UserProfile }>> {
    const user = await getAuthenticatedUser();
    if (!user) {
      return {
        ok: false,
        error: {
          code: "unauthorized",
          message: `Sign in to ${actionDescription}.`,
        },
      };
    }

    if (targetProfileId && targetProfileId !== user.id) {
      return {
        ok: false,
        error: {
          code: "forbidden",
          message: `You can only ${actionDescription.replace("your ", "your own ")}.`,
        },
      };
    }

    const profileResult = await ensureProfileForUser(supabase, user);
    if (!profileResult.ok) return profileResult;

    return { ok: true, data: { user, profile: profileResult.data } };
  }

  return {
    async checkHealth(): Promise<BackendHealthStatus> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          supabase.from("profiles").select("id", { head: true, count: "exact" }),
          new Promise<{ error: { message: string } }>((resolve) => {
            timer = setTimeout(
              () => resolve({ error: { message: "Health check timed out" } }),
              2500,
            );
          }),
        ]);

        return {
          status: result.error ? "degraded" : "ready",
          adapter: "supabase",
          catalogCount: BASELINE_CATALOG_RECIPES.length,
        };
      } catch {
        return {
          status: "degraded",
          adapter: "supabase",
          catalogCount: BASELINE_CATALOG_RECIPES.length,
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },

    async getSession(): Promise<UserSession | null> {
      const user = await getAuthenticatedUser();
      if (!user) return null;
      const profileResult = await ensureProfileForUser(supabase, user);
      if (!profileResult.ok) return null;
      return { user: profileResult.data };
    },

    async signUpWithEmail(
      input: SignUpInput,
    ): Promise<BackendResult<SignUpResult>> {
      const parsed = parseWithValidation(
        signUpSchema,
        input,
        "Please check the highlighted sign-up fields.",
      );
      if (!parsed.ok) return parsed;

      const { displayName, email, password } = parsed.data;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName,
          },
        },
      });

      if (error) {
        if (isEmailTakenError(error)) {
          return {
            ok: false,
            error: {
              code: "email_taken",
              message: "An account with this email already exists.",
            },
          };
        }
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to create your account right now.",
          },
        };
      }

      if (!data.user) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: "Account creation did not return a user record.",
          },
        };
      }

      if (!data.session) {
        return {
          ok: true,
          data: {
            session: null,
            requiresEmailConfirmation: true,
          },
        };
      }

      const profileResult = await ensureProfileForUser(
        supabase,
        data.user,
        displayName,
      );
      if (!profileResult.ok) return profileResult;

      return {
        ok: true,
        data: {
          session: { user: profileResult.data },
          requiresEmailConfirmation: false,
        },
      };
    },

    async signInWithEmail(
      input: SignInInput,
    ): Promise<BackendResult<UserSession>> {
      const parsed = parseWithValidation(
        signInSchema,
        input,
        "Please enter a valid email and password.",
      );
      if (!parsed.ok) return parsed;

      const { email, password } = parsed.data;
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.user) {
        return {
          ok: false,
          error: {
            code: "invalid_credentials",
            message: "Invalid email or password.",
          },
        };
      }

      const profileResult = await ensureProfileForUser(supabase, data.user);
      if (!profileResult.ok) return profileResult;

      return {
        ok: true,
        data: { user: profileResult.data },
      };
    },

    async startGoogleOAuth({
      redirectTo,
    }): Promise<BackendResult<{ url: string }>> {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });

      if (error || !data?.url) {
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message:
              error?.message || "Unable to start Google sign-in right now.",
          },
        };
      }

      return {
        ok: true,
        data: { url: data.url },
      };
    },

    async exchangeOAuthCode(code: string): Promise<BackendResult<UserSession>> {
      const trimmed = code.trim();
      if (!trimmed) {
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message: "Missing OAuth authorization code.",
          },
        };
      }

      const { data, error } = await supabase.auth.exchangeCodeForSession(trimmed);
      if (error || !data.user) {
        return {
          ok: false,
          error: {
            code: "oauth_failed",
            message:
              error?.message ||
              "Unable to verify Google sign-in. Please try again.",
          },
        };
      }

      const profileResult = await ensureProfileForUser(supabase, data.user);
      if (!profileResult.ok) return profileResult;

      return {
        ok: true,
        data: { user: profileResult.data },
      };
    },

    async signOut(): Promise<BackendResult<void>> {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error.message || "Unable to sign out right now.",
          },
        };
      }
      return { ok: true, data: undefined };
    },

    async getProfile(profileId?: string): Promise<BackendResult<UserProfile>> {
      const owned = await requireOwnedProfile(profileId, "view your profile");
      if (!owned.ok) return owned;
      return { ok: true, data: owned.data.profile };
    },

    async updateProfile(
      input: ProfileUpdateInput & { profileId?: string },
    ): Promise<BackendResult<UserProfile>> {
      const owned = await requireOwnedProfile(
        input.profileId,
        "update your profile",
      );
      if (!owned.ok) return owned;

      const parsed = parseWithValidation(
        profileUpdateSchema,
        {
          displayName: input.displayName,
          avatarUrl: input.avatarUrl,
          dietaryPreferences: input.dietaryPreferences,
        },
        "Please check your profile details.",
      );
      if (!parsed.ok) return parsed;

      const patch: Partial<ProfileRow> = {};
      if (parsed.data.displayName !== undefined) {
        patch.display_name = parsed.data.displayName;
      }
      if (parsed.data.avatarUrl !== undefined) {
        patch.avatar_url = parsed.data.avatarUrl;
      }
      if (parsed.data.dietaryPreferences !== undefined) {
        patch.dietary_preferences = parsed.data.dietaryPreferences;
      }

      if (Object.keys(patch).length === 0) {
        return { ok: true, data: owned.data.profile };
      }

      const { data: updated, error } = await supabase
        .from("profiles")
        .update(patch)
        .eq("id", owned.data.user.id)
        .select("id, display_name, avatar_url, dietary_preferences")
        .single<ProfileRow>();

      if (error || !updated) {
        return {
          ok: false,
          error: {
            code: "backend_error",
            message: error?.message || "Unable to update your profile.",
          },
        };
      }

      return {
        ok: true,
        data: mapProfileRow(updated, owned.data.user.email ?? ""),
      };
    },

    async listCatalogRecipes(): Promise<Recipe[]> {
      return structuredClone(BASELINE_CATALOG_RECIPES);
    },
  };
}
