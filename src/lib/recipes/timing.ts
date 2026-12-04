/**
 * Computes total recipe duration in minutes from optional prep and cook times.
 */
export function computeTotalMinutes(
  prepMinutes: number | null | undefined,
  cookMinutes: number | null | undefined,
): number | null {
  const hasPrep = prepMinutes !== null && prepMinutes !== undefined;
  const hasCook = cookMinutes !== null && cookMinutes !== undefined;
  if (!hasPrep && !hasCook) {
    return null;
  }
  return (hasPrep ? prepMinutes : 0) + (hasCook ? cookMinutes : 0);
}

/**
 * Formats prep, cook, and total recipe durations for display, handling null values gracefully.
 */
export function formatRecipeTiming(
  prepMinutes: number | null | undefined,
  cookMinutes: number | null | undefined,
): string | null {
  const hasPrep = prepMinutes !== null && prepMinutes !== undefined;
  const hasCook = cookMinutes !== null && cookMinutes !== undefined;

  if (hasPrep && hasCook) {
    return `Prep ${prepMinutes}m · Cook ${cookMinutes}m · Total ${prepMinutes + cookMinutes}m`;
  }
  if (hasPrep) {
    return `Prep ${prepMinutes}m`;
  }
  if (hasCook) {
    return `Cook ${cookMinutes}m`;
  }
  return null;
}
