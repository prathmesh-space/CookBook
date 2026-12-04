import { z } from "zod";
import type { CookLog } from "@/lib/domain/types";

export const MAX_KITCHEN_NOTE_LENGTH = 2000;
export const MAX_COOK_LOG_NOTE_LENGTH = 1000;

export const upsertRecipeNoteSchema = z.object({
  note: z
    .string()
    .trim()
    .max(
      MAX_KITCHEN_NOTE_LENGTH,
      `Private note must be at most ${MAX_KITCHEN_NOTE_LENGTH} characters.`,
    ),
});

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "Provide a valid date/time for cookedAt.",
  });

export const createCookLogSchema = z.object({
  cookedAt: isoDateTimeSchema.optional(),
  note: z
    .string()
    .trim()
    .max(
      MAX_COOK_LOG_NOTE_LENGTH,
      `Cook log note must be at most ${MAX_COOK_LOG_NOTE_LENGTH} characters.`,
    )
    .optional(),
});

export const updateCookLogSchema = z
  .object({
    cookedAt: isoDateTimeSchema.optional(),
    note: z
      .string()
      .trim()
      .max(
        MAX_COOK_LOG_NOTE_LENGTH,
        `Cook log note must be at most ${MAX_COOK_LOG_NOTE_LENGTH} characters.`,
      )
      .optional(),
  })
  .refine(
    (data) => data.cookedAt !== undefined || data.note !== undefined,
    { message: "Provide cookedAt or note to update." },
  );

export function formatCookedAtDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

export function formatCookLogSummary(logs: readonly CookLog[]): string {
  if (logs.length === 0) {
    return "Not cooked yet";
  }
  const countLabel =
    logs.length === 1 ? "Cooked 1 time" : `Cooked ${logs.length} times`;
  const latest = logs[0];
  return `${countLabel} · Last cooked ${formatCookedAtDate(latest.cookedAt)}`;
}
