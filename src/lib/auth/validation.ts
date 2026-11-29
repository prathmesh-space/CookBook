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

const safeAvatarUrlSchema = z
  .string()
  .trim()
  .url("Avatar URL must be a valid web address.")
  .refine(
    (value) => /^https?:\/\//i.test(value),
    "Avatar URL must use http or https.",
  );

export const signUpSchema = z.object({
  displayName: displayNameSchema,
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
  avatarUrl: safeAvatarUrlSchema.nullable().optional(),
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
