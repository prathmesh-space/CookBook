import { z } from "zod";
import type { BackendResult } from "@/lib/domain/types";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .email("Please enter a valid email address.")
  .transform((value) => value.toLowerCase());

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters.")
  .max(60, "Display name must be 60 characters or fewer.");

export const RESERVED_USERNAMES = new Set<string>([
  "admin",
  "administrator",
  "api",
  "app",
  "auth",
  "ai-chef",
  "catalog",
  "cookbook",
  "edit",
  "feed",
  "grocery-list",
  "health",
  "help",
  "home",
  "login",
  "logout",
  "me",
  "moderator",
  "new",
  "null",
  "planner",
  "profile",
  "recipes",
  "root",
  "settings",
  "signup",
  "staff",
  "support",
  "system",
  "u",
  "undefined",
  "user",
  "users",
]);

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.trim().toLowerCase());
}

export const usernameSchema = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase())
  .refine(
    (value) => /^[a-z0-9][a-z0-9_-]{2,29}$/.test(value),
    "Username must be 3–30 characters, start with a lowercase letter or number, and use lowercase letters, numbers, underscores, or hyphens.",
  )
  .refine(
    (value) => !isReservedUsername(value),
    "That username is reserved. Please choose another.",
  );

export function isSafeAvatarUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || /[\s\u0000-\u001f]/.test(trimmed)) return false;
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("..")) return false;
    return (
      trimmed.startsWith("/api/recipe-images/") ||
      trimmed.startsWith("/images/")
    );
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const safeAvatarUrlSchema = z
  .union([z.string(), z.null()])
  .transform((value) => {
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (value) => value === null || isSafeAvatarUrl(value),
    "Avatar URL must be an uploaded image or valid http(s) web address.",
  );

const safeSocialUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (value) => value === undefined || value === null || /^https?:\/\//i.test(value),
    "Social link must use http or https.",
  )
  .refine((value) => {
    if (value === undefined || value === null) return true;
    try {
      new URL(value);
      return true;
    } catch {
      return false;
    }
  }, "Social link must be a valid web address.");

export const bioSchema = z
  .union([z.string(), z.null()])
  .transform((value) => {
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (value) => value === null || value.length <= 280,
    "Bio must be 280 characters or fewer.",
  );

export const socialLinksSchema = z.object({
  website: safeSocialUrlSchema,
  instagram: safeSocialUrlSchema,
  youtube: safeSocialUrlSchema,
  tiktok: safeSocialUrlSchema,
});

export const topRecipeIdsSchema = z
  .array(z.string().trim().min(1))
  .transform((items) => Array.from(new Set(items)))
  .refine(
    (items) => items.length <= 3,
    "You can pin at most 3 favorite recipes.",
  );

export const signUpSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
  email: emailSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
});

export const profileUpdateSchema = z.object({
  displayName: displayNameSchema.optional(),
  username: usernameSchema.optional(),
  bio: bioSchema.optional(),
  socialLinks: socialLinksSchema.optional(),
  topRecipeIds: topRecipeIdsSchema.optional(),
  avatarUrl: safeAvatarUrlSchema.optional(),
  dietaryPreferences: z
    .array(z.string().trim())
    .transform((items) => Array.from(new Set(items.filter(Boolean))))
    .optional(),
});

export const profilePatchRequestSchema = profileUpdateSchema.extend({
  profileId: z.string().trim().min(1).optional(),
});

export function flattenZodFieldErrors(
  error: z.ZodError,
): Record<string, string[]> {
  const flat: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path[0]?.toString() ?? "_form";
    if (!flat[key]) {
      flat[key] = [];
    }
    flat[key].push(issue.message);
  }
  return flat;
}

export function parseWithValidation<TOutput>(
  schema: z.ZodType<TOutput>,
  input: unknown,
  message: string,
): BackendResult<TOutput> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message,
        fieldErrors: flattenZodFieldErrors(parsed.error),
      },
    };
  }
  return { ok: true, data: parsed.data };
}
