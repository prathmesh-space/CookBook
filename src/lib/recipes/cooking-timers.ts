export interface StepTimerSpec {
  id: string;
  label: string;
  durationSeconds: number;
}

const DURATION_PATTERN =
  /\b(\d+)\s*(?:hours?|hrs?)\s*(?:and\s+)?(\d+)\s*(?:minutes?|mins?)\b|\b(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;

function normalizeShortUnit(rawUnit: string): {
  shortUnit: "hr" | "min" | "sec";
  multiplier: number;
} {
  const lower = rawUnit.toLowerCase();
  if (lower.startsWith("h")) {
    return { shortUnit: "hr", multiplier: 3600 };
  }
  if (lower.startsWith("m")) {
    return { shortUnit: "min", multiplier: 60 };
  }
  return { shortUnit: "sec", multiplier: 1 };
}

/**
 * Extracts explicit cooking durations from a Recipe step instruction string.
 * Range expressions (e.g. "10-12 minutes") use the lower bound so cooks check early.
 */
export function extractStepTimers(stepText: string): StepTimerSpec[] {
  if (!stepText.trim()) return [];

  const specs: StepTimerSpec[] = [];
  const seenIds = new Set<string>();

  for (const match of stepText.matchAll(DURATION_PATTERN)) {
    const [, compoundHoursRaw, compoundMinutesRaw, startRaw, endRaw, unitRaw] =
      match;

    let label: string;
    let durationSeconds: number;

    if (compoundHoursRaw !== undefined && compoundMinutesRaw !== undefined) {
      const hours = Number.parseInt(compoundHoursRaw, 10);
      const minutes = Number.parseInt(compoundMinutesRaw, 10);
      durationSeconds = hours * 3600 + minutes * 60;
      label = `${hours} hr ${minutes} min`;
    } else if (startRaw !== undefined && unitRaw !== undefined) {
      const lowerBound = Number.parseInt(startRaw, 10);
      const upperBound =
        endRaw !== undefined ? Number.parseInt(endRaw, 10) : null;
      const { shortUnit, multiplier } = normalizeShortUnit(unitRaw);
      durationSeconds = lowerBound * multiplier;
      label =
        upperBound !== null && upperBound > lowerBound
          ? `${lowerBound}-${upperBound} ${shortUnit}`
          : `${lowerBound} ${shortUnit}`;
    } else {
      continue;
    }

    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      continue;
    }

    const id = `${label.toLowerCase().replace(/\s+/g, "-")}-${durationSeconds}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    specs.push({ id, label, durationSeconds });
  }

  return specs;
}

/**
 * Formats a countdown in seconds as MM:SS (or H:MM:SS for 1+ hours).
 */
export function formatTimerClock(totalSeconds: number): string {
  const safeSeconds =
    Number.isFinite(totalSeconds) && totalSeconds > 0
      ? Math.floor(totalSeconds)
      : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
