import { z } from "zod";
import type {
  BackendResult,
  MealSlot,
  NutritionPerServing,
  Recipe,
  RecipeAuthorInput,
  RecipeIngredient,
  RecipeInstruction,
  UploadRecipeImageInput,
} from "@/lib/domain/types";
import { MEAL_SLOTS, normalizeCatalogTag } from "@/lib/recipes/catalog";
import {
  MAX_SERVINGS,
  MIN_SERVINGS,
  roundToOneDecimal,
} from "@/lib/recipes/scaling";

export const MAX_RECIPE_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RECIPE_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type ValidatedRecipeAuthorInput = {
  title: string;
  summary: string;
  cuisines: string[];
  mealSlots: MealSlot[];
  dietTags: string[];
  intolerances: string[];
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  imageUrl: string | null;
  sourceRecipeId?: string | null;
  sourceUrl: string | null;
  ingredients: RecipeIngredient[];
  instructions: RecipeInstruction[];
  nutritionPerServing: NutritionPerServing | null;
};

function dedupeStringsCaseInsensitive(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function dedupeNormalizedTags(values: readonly string[]): string[] {
  return Array.from(
    new Set(values.map(normalizeCatalogTag).filter(Boolean)),
  );
}

export function isSafeHttpUrl(value: string): boolean {
  if (/[\s\u0000-\u001f]/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isSafeRecipeImageUrl(value: string): boolean {
  if (/[\s\u0000-\u001f]/.test(value)) return false;
  if (value.startsWith("/")) {
    if (value.startsWith("//") || value.includes("..")) return false;
    return (
      value.startsWith("/images/recipes/") ||
      value.startsWith("/api/recipe-images/")
    );
  }
  return isSafeHttpUrl(value);
}

export const MAX_MACRO_VALUE = 50000;

const macroValueSchema = z
  .number({ error: "Enter a valid number." })
  .finite("Enter a valid number.")
  .min(0, "Must be 0 or greater.")
  .max(MAX_MACRO_VALUE, "Value is unreasonably large.")
  .transform(roundToOneDecimal);

export const nutritionPerServingSchema = z.object({
  calories: macroValueSchema,
  proteinG: macroValueSchema,
  carbsG: macroValueSchema,
  fatG: macroValueSchema,
  sugarG: macroValueSchema,
  source: z.enum(["usda", "manual", "estimated"]).default("manual"),
});

export const recipeIngredientSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ingredient name is required.")
    .max(120, "Ingredient name must be 120 characters or fewer."),
  amount: z
    .number({ error: "Enter a valid amount." })
    .finite("Enter a valid amount.")
    .positive("Amount must be greater than 0.")
    .max(100000, "Amount is unreasonably large."),
  unit: z
    .string()
    .trim()
    .max(40, "Unit must be 40 characters or fewer.")
    .default(""),
  usdaFdcId: z.number().int().positive().optional(),
});

const recipeInstructionInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Step instructions cannot be empty.")
    .max(1000, "Each step must be 1000 characters or fewer."),
});

const safeRecipeImageUrlSchema = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .refine(
    (value) => value === null || isSafeRecipeImageUrl(value),
    "Cover image URL must be an uploaded image or valid http(s) URL.",
  );

const safeRecipeSourceUrlSchema = z
  .string()
  .trim()
  .max(2048, "Source URL must be 2048 characters or fewer.")
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .refine(
    (value) => value === null || isSafeHttpUrl(value),
    "Source URL must be a valid http(s) URL.",
  );

export const recipeAuthorSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Title must be at least 2 characters.")
    .max(120, "Title must be 120 characters or fewer."),
  summary: z
    .string()
    .trim()
    .max(500, "Summary must be 500 characters or fewer.")
    .default(""),
  cuisines: z
    .array(z.string().trim().max(50, "Cuisine name is too long."))
    .default([])
    .transform(dedupeStringsCaseInsensitive),
  mealSlots: z
    .array(z.enum(MEAL_SLOTS))
    .default([])
    .transform((slots) => Array.from(new Set(slots))),
  dietTags: z
    .array(z.string().trim().max(50, "Diet tag is too long."))
    .default([])
    .transform(dedupeNormalizedTags),
  intolerances: z
    .array(z.string().trim().max(50, "Intolerance tag is too long."))
    .default([])
    .transform(dedupeNormalizedTags),
  servings: z
    .number({ error: "Servings must be a whole number." })
    .int("Servings must be a whole number.")
    .min(MIN_SERVINGS, `Servings must be at least ${MIN_SERVINGS}.`)
    .max(MAX_SERVINGS, `Servings cannot exceed ${MAX_SERVINGS}.`),
  prepMinutes: z
    .number({ error: "Prep time must be a whole number." })
    .int("Prep time must be a whole number.")
    .min(0, "Prep time cannot be negative.")
    .max(1440, "Prep time cannot exceed 1440 minutes.")
    .nullable()
    .default(null),
  cookMinutes: z
    .number({ error: "Cook time must be a whole number." })
    .int("Cook time must be a whole number.")
    .min(0, "Cook time cannot be negative.")
    .max(1440, "Cook time cannot exceed 1440 minutes.")
    .nullable()
    .default(null),
  imageUrl: safeRecipeImageUrlSchema.optional().default(null),
  sourceRecipeId: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  sourceUrl: safeRecipeSourceUrlSchema.optional().default(null),
  ingredients: z
    .array(recipeIngredientSchema)
    .min(1, "Add at least one ingredient.")
    .max(100, "Maximum of 100 ingredients allowed."),
  instructions: z
    .array(recipeInstructionInputSchema)
    .min(1, "Add at least one cooking step.")
    .max(100, "Maximum of 100 steps allowed.")
    .transform((steps): RecipeInstruction[] =>
      steps.map((step, index) => ({
        stepNumber: index + 1,
        text: step.text,
      })),
    ),
  nutritionPerServing: nutritionPerServingSchema.nullable().optional().default(null),
});

function flattenNestedZodErrors(error: z.ZodError): Record<string, string[]> {
  const flat: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    if (!flat[key]) {
      flat[key] = [];
    }
    flat[key].push(issue.message);
  }
  return flat;
}

export function formatVariationTitle(originalTitle: string): string {
  const suffix = " (Variation)";
  const maxBaseLength = 120 - suffix.length;
  const trimmed = originalTitle.trim();
  const base =
    trimmed.length > maxBaseLength
      ? trimmed.slice(0, maxBaseLength).trimEnd()
      : trimmed;
  return `${base}${suffix}`;
}

export function buildVariationDraftRecipe(
  source: Recipe,
  ownerId: string,
  authorName: string,
): Recipe {
  const now = new Date().toISOString();
  return {
    id: "",
    ownerId,
    source: "custom",
    isPublic: false,
    sourceRecipeId: source.id,
    adaptedFrom: source.isPublic ? { id: source.id, title: source.title } : null,
    authorName,
    title: formatVariationTitle(source.title),
    summary: source.summary,
    cuisines: [...source.cuisines],
    mealSlots: [...source.mealSlots],
    dietTags: [...source.dietTags],
    intolerances: source.intolerances ? [...source.intolerances] : [],
    servings: source.servings,
    prepMinutes: source.prepMinutes,
    cookMinutes: source.cookMinutes ?? null,
    imageUrl: source.imageUrl,
    ingredients: source.ingredients.map((item) => ({ ...item })),
    instructions: source.instructions.map((step) => ({ ...step })),
    nutritionPerServing: source.nutritionPerServing
      ? { ...source.nutritionPerServing }
      : null,
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function validateMacroFieldText(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return "Must be 0 or greater.";
  }
  if (parsed > MAX_MACRO_VALUE) {
    return "Value is unreasonably large.";
  }
  return null;
}

export function parseRecipeAuthorInput(
  input: unknown,
): BackendResult<ValidatedRecipeAuthorInput> {
  const parsed = recipeAuthorSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message: "Please fix the highlighted Recipe fields.",
        fieldErrors: flattenNestedZodErrors(parsed.error),
      },
    };
  }
  return { ok: true, data: parsed.data };
}

export function parseRecipeAuthorDraft(
  input: RecipeAuthorInput | unknown,
):
  | { ok: true; data: ValidatedRecipeAuthorInput }
  | { ok: false; fieldErrors: Record<string, string>; message: string } {
  const parsed = parseRecipeAuthorInput(input);
  if (!parsed.ok) {
    const fieldErrors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(parsed.error.fieldErrors ?? {})) {
      if (messages[0]) fieldErrors[key] = messages[0];
    }
    return {
      ok: false,
      fieldErrors,
      message: parsed.error.message,
    };
  }
  return { ok: true, data: parsed.data };
}

function hasMagicBytes(
  bytes: Uint8Array,
  type: (typeof ALLOWED_RECIPE_IMAGE_MIME_TYPES)[number],
): boolean {
  if (type === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (type === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (type === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

const MIME_TO_EXTENSION: Record<
  (typeof ALLOWED_RECIPE_IMAGE_MIME_TYPES)[number],
  string
> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function validateRecipeImageUpload(
  input: UploadRecipeImageInput,
): BackendResult<{
  contentType: (typeof ALLOWED_RECIPE_IMAGE_MIME_TYPES)[number];
  extension: string;
  bytes: Uint8Array;
}> {
  const rawType = input.contentType.trim().toLowerCase();
  const normalizedType =
    rawType === "image/jpg" ? "image/jpeg" : rawType;

  if (
    !(ALLOWED_RECIPE_IMAGE_MIME_TYPES as readonly string[]).includes(
      normalizedType,
    )
  ) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message: "Cover photo must be a JPEG, PNG, or WebP image.",
      },
    };
  }

  const typedMime =
    normalizedType as (typeof ALLOWED_RECIPE_IMAGE_MIME_TYPES)[number];

  if (!input.bytes || input.bytes.byteLength === 0) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message: "Selected image file is empty.",
      },
    };
  }

  if (input.bytes.byteLength > MAX_RECIPE_IMAGE_BYTES) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message: "Cover photo must be 5 MB or smaller.",
      },
    };
  }

  if (!hasMagicBytes(input.bytes, typedMime)) {
    return {
      ok: false,
      error: {
        code: "validation_error",
        message: "Uploaded file contents do not match a valid JPEG, PNG, or WebP image.",
      },
    };
  }

  return {
    ok: true,
    data: {
      contentType: typedMime,
      extension: MIME_TO_EXTENSION[typedMime],
      bytes: input.bytes,
    },
  };
}
