"use client";

import * as React from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Timer,
  X,
} from "lucide-react";
import type { RecipeInstruction } from "@/lib/domain/types";
import {
  extractStepTimers,
  formatTimerClock,
} from "@/lib/recipes/cooking-timers";
import {
  clampServings,
  formatCulinaryAmount,
  MAX_SERVINGS,
  MIN_SERVINGS,
  type ScaledIngredient,
} from "@/lib/recipes/scaling";
import { matchStepIngredients } from "@/lib/recipes/step-ingredients";
import { cn } from "@/lib/utils";

interface ActiveCookingTimer {
  instanceId: string;
  stepNumber: number;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  endsAtMs: number | null;
  status: "running" | "paused" | "done";
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export interface CookingModeOverlayProps {
  recipeTitle: string;
  instructions: readonly RecipeInstruction[];
  scaledIngredients: readonly ScaledIngredient[];
  targetServings: number;
  onChangeServings: (next: number) => void;
  checkedIndices: ReadonlySet<number>;
  onToggleIngredient: (index: number) => void;
  onClearChecked: () => void;
  onCookedIt?: () => Promise<boolean> | boolean | void;
  onClose: () => void;
}

let nextTimerSequence = 1;

function createTimerInstanceId(stepNumber: number, specId: string): string {
  const seq = nextTimerSequence++;
  return `${stepNumber}-${specId}-${seq}`;
}

function computeEndsAtMs(remainingSeconds: number): number {
  return Date.now() + remainingSeconds * 1000;
}

function currentTimestampMs(): number {
  return Date.now();
}

function syncTimerFromClock(
  timer: ActiveCookingTimer,
  nowMs: number,
): ActiveCookingTimer {
  if (timer.status !== "running" || timer.endsAtMs === null) {
    return timer;
  }
  const nextRemaining = Math.max(0, Math.ceil((timer.endsAtMs - nowMs) / 1000));
  return {
    ...timer,
    remainingSeconds: nextRemaining,
    status: nextRemaining === 0 ? "done" : "running",
    endsAtMs: nextRemaining === 0 ? null : timer.endsAtMs,
  };
}

function playTimerCompletionChime(): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes = [880, 1174.66];
    notes.forEach((frequency, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = ctx.currentTime + idx * 0.16;
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.18, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.3);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Ignore blocked or unavailable audio hardware.
  }
}

function useScreenWakeLock(): boolean {
  const [wakeLockActive, setWakeLockActive] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    let activeSentinel: WakeLockSentinelLike | null = null;

    const handleRelease = () => {
      activeSentinel = null;
      if (!cancelled) {
        setWakeLockActive(false);
      }
    };

    const requestLock = async () => {
      if (cancelled || activeSentinel) return;
      const nav = navigator as Navigator & {
        wakeLock?: { request?: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock?.request) return;

      try {
        const sentinel = await nav.wakeLock.request("screen");
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        activeSentinel = sentinel;
        sentinel.addEventListener?.("release", handleRelease);
        setWakeLockActive(true);
      } catch {
        if (!cancelled) {
          setWakeLockActive(false);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !activeSentinel) {
        void requestLock();
      }
    };

    void requestLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (activeSentinel) {
        activeSentinel.removeEventListener?.("release", handleRelease);
        void activeSentinel.release().catch(() => {});
        activeSentinel = null;
      }
    };
  }, []);

  return wakeLockActive;
}

interface CookingTimerStripProps {
  timers: readonly ActiveCookingTimer[];
  onTogglePause: (instanceId: string) => void;
  onAddMinute: (instanceId: string) => void;
  onReset: (instanceId: string) => void;
  onDismiss: (instanceId: string) => void;
}

function CookingTimerStrip({
  timers,
  onTogglePause,
  onAddMinute,
  onReset,
  onDismiss,
}: CookingTimerStripProps) {
  if (timers.length === 0) return null;

  return (
    <section
      aria-label="Active timers"
      className="border-b-2 border-bark bg-honey/85 px-4 py-2.5 sm:px-6"
    >
      <div className="mx-auto flex max-w-4xl flex-wrap gap-2">
        {timers.map((timer) => {
          const isDone = timer.status === "done";
          const isPaused = timer.status === "paused";
          return (
            <div
              key={timer.instanceId}
              className={cn(
                "flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-sm border-2 border-bark px-3 py-2 text-sm shadow-[0_2px_0_0_rgba(74,31,10,0.16)]",
                isDone
                  ? "bg-amber/40 text-ink"
                  : "bg-parchment-hi text-ink",
              )}
            >
              <Timer className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="text-xs font-medium text-ink-muted">
                Step {timer.stepNumber} ({timer.label})
              </span>
              <span className="font-pixel text-base font-bold tabular-nums text-crimson">
                {formatTimerClock(timer.remainingSeconds)}
              </span>
              {isDone && (
                <span className="rounded-sm border border-bark bg-sage px-1.5 py-0.5 font-pixel text-[10px] font-bold uppercase text-parchment-hi">
                  Done
                </span>
              )}
              {!isDone && (
                <button
                  type="button"
                  onClick={() => onTogglePause(timer.instanceId)}
                  aria-label={isPaused ? "Resume timer" : "Pause timer"}
                  className="pixel-keycap inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-sm bg-parchment px-3 text-xs font-semibold text-ink hover:bg-honey focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-8 sm:min-w-0 sm:px-2"
                >
                  {isPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isPaused ? "Resume" : "Pause"}
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddMinute(timer.instanceId)}
                className="pixel-keycap inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm bg-parchment px-3 text-xs font-semibold text-ink hover:bg-honey focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-8 sm:min-w-0 sm:px-2"
              >
                +1m
              </button>
              <button
                type="button"
                onClick={() => onReset(timer.instanceId)}
                aria-label="Reset timer"
                className="pixel-keycap inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm bg-parchment px-2.5 text-xs font-semibold text-ink hover:bg-honey focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-8 sm:min-w-8 sm:px-2"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDismiss(timer.instanceId)}
                aria-label="Dismiss timer"
                className="pixel-keycap inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm bg-parchment px-2.5 text-xs font-semibold text-ink hover:bg-honey focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-8 sm:min-w-8 sm:px-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface CookingIngredientsDrawerProps {
  scaledIngredients: readonly ScaledIngredient[];
  targetServings: number;
  onChangeServings: (next: number) => void;
  checkedIndices: ReadonlySet<number>;
  onToggleIngredient: (index: number) => void;
  onClearChecked: () => void;
  onCloseDrawer: () => void;
}

function CookingIngredientsDrawer({
  scaledIngredients,
  targetServings,
  onChangeServings,
  checkedIndices,
  onToggleIngredient,
  onClearChecked,
  onCloseDrawer,
}: CookingIngredientsDrawerProps) {
  const drawerRef = React.useRef<HTMLElement>(null);
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  function handleDrawerKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab" || !drawerRef.current) return;
    const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="ingredients-drawer-backdrop"
        onClick={onCloseDrawer}
        className="fixed inset-0 z-10 bg-bark/45 backdrop-blur-[1px]"
      />
      <section
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Recipe ingredients"
        onKeyDown={handleDrawerKeyDown}
        className="fixed inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-l-2 border-bark bg-parchment text-ink shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b-2 border-bark bg-oak px-4 py-3 text-parchment-hi shadow-[inset_0_2px_0_0_var(--cedar),inset_0_-2px_0_0_var(--mahogany)]">
          <h2 className="font-display text-lg font-bold">
            Ingredients ({checkedIndices.size}/{scaledIngredients.length})
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close ingredients"
            className="pixel-keycap inline-flex min-h-11 items-center gap-1 rounded-sm bg-parchment-hi px-3 font-display text-xs font-bold text-ink hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-9"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Close
          </button>
        </div>

        <div className="border-b-2 border-bark/15 bg-honey/55 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="cooking-servings-input"
              className="font-display text-sm font-bold text-ink"
            >
              Servings
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Decrease servings"
                disabled={targetServings <= MIN_SERVINGS}
                onClick={() => onChangeServings(clampServings(targetServings - 1))}
                className="pixel-keycap inline-flex h-11 w-11 items-center justify-center rounded-sm bg-parchment-hi text-ink hover:bg-parchment disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-9 sm:w-9"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                id="cooking-servings-input"
                type="number"
                min={MIN_SERVINGS}
                max={MAX_SERVINGS}
                value={targetServings}
                onChange={(event) => {
                  const parsed = Number.parseInt(event.target.value, 10);
                  if (!Number.isNaN(parsed)) {
                    onChangeServings(clampServings(parsed));
                  }
                }}
                aria-label="Servings"
                className="recessed-slot min-h-11 w-16 rounded-sm text-center text-base font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-9 sm:text-sm"
              />
              <button
                type="button"
                aria-label="Increase servings"
                disabled={targetServings >= MAX_SERVINGS}
                onClick={() => onChangeServings(clampServings(targetServings + 1))}
                className="pixel-keycap inline-flex h-11 w-11 items-center justify-center rounded-sm bg-parchment-hi text-ink hover:bg-parchment disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:h-9 sm:w-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {scaledIngredients.length === 0 ? (
            <p className="text-sm text-ink-muted">No ingredients listed.</p>
          ) : (
            <ul className="space-y-2">
              {scaledIngredients.map((ingredient, index) => {
                const checked = checkedIndices.has(index);
                const amountText = [
                  formatCulinaryAmount(ingredient.scaledAmount, ingredient.unit),
                  ingredient.unit,
                ]
                  .filter(Boolean)
                  .join(" ");
                const labelText = amountText
                  ? `${amountText} ${ingredient.name}`
                  : ingredient.name;

                return (
                  <li key={`${ingredient.name}-${index}`}>
                    <label
                      className={cn(
                        "flex min-h-11 cursor-pointer items-center gap-3 rounded-sm border-2 px-3 py-2.5 text-base transition-colors",
                        checked
                          ? "border-bark/15 bg-parchment/60 text-ink-muted line-through"
                          : "border-bark/25 bg-parchment-hi text-ink hover:bg-honey/55",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleIngredient(index)}
                        className="h-4 w-4 shrink-0 rounded border-bark accent-sage"
                      />
                      <span>{labelText}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {checkedIndices.size > 0 && (
          <div className="border-t-2 border-bark/15 bg-honey/45 px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onClearChecked}
              className="inline-flex min-h-11 items-center rounded-sm px-2 text-sm font-semibold text-primary underline underline-offset-4 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-9 sm:text-xs"
            >
              Clear checked items
            </button>
          </div>
        )}
      </section>
    </>
  );
}

/**
 * Full-screen, wake-locked, one-step-at-a-time Cooking Mode overlay with inline timers
 * and shared ingredient/serving controls.
 */
export function CookingModeOverlay({
  recipeTitle,
  instructions,
  scaledIngredients,
  targetServings,
  onChangeServings,
  checkedIndices,
  onToggleIngredient,
  onClearChecked,
  onCookedIt,
  onClose,
}: CookingModeOverlayProps) {
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [isIngredientsOpen, setIsIngredientsOpen] = React.useState(false);
  const [cookStatus, setCookStatus] = React.useState<"idle" | "saving" | "logged">("idle");
  const [timers, setTimers] = React.useState<ActiveCookingTimer[]>([]);
  const touchOriginRef = React.useRef<{ x: number; y: number } | null>(null);
  const alertedIdsRef = React.useRef<Set<string>>(new Set());
  const ingredientsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const wasIngredientsOpenRef = React.useRef(false);

  React.useEffect(() => {
    if (wasIngredientsOpenRef.current && !isIngredientsOpen) {
      ingredientsTriggerRef.current?.focus();
    }
    wasIngredientsOpenRef.current = isIngredientsOpen;
  }, [isIngredientsOpen]);

  const wakeLockActive = useScreenWakeLock();

  const totalSteps = instructions.length;
  const safeIndex = Math.min(Math.max(0, currentIndex), Math.max(0, totalSteps - 1));
  const currentStep = instructions[safeIndex];
  const stepTimers = React.useMemo(
    () => (currentStep ? extractStepTimers(currentStep.text) : []),
    [currentStep],
  );
  const stepIngredients = React.useMemo(
    () =>
      currentStep
        ? matchStepIngredients(currentStep.text, scaledIngredients)
        : [],
    [currentStep, scaledIngredients],
  );

  // Lock background page scroll while Cooking Mode is mounted.
  React.useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Tick running timers and re-sync against wall-clock time on visibilitychange.
  const hasRunningTimers = timers.some((timer) => timer.status === "running");
  React.useEffect(() => {
    if (!hasRunningTimers) return;
    const syncRunning = () => {
      const nowMs = currentTimestampMs();
      setTimers((prev) => prev.map((timer) => syncTimerFromClock(timer, nowMs)));
    };
    const intervalId = window.setInterval(syncRunning, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncRunning();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [hasRunningTimers]);

  // Play completion chime once when any timer enters "done".
  React.useEffect(() => {
    let newlyFinished = false;
    for (const timer of timers) {
      if (timer.status === "done" && !alertedIdsRef.current.has(timer.instanceId)) {
        alertedIdsRef.current.add(timer.instanceId);
        newlyFinished = true;
      } else if (timer.status !== "done") {
        alertedIdsRef.current.delete(timer.instanceId);
      }
    }
    if (newlyFinished) {
      playTimerCompletionChime();
    }
  }, [timers]);

  const goPrevious = React.useCallback(() => {
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = React.useCallback(() => {
    setCurrentIndex((prev) => Math.min(totalSteps - 1, prev + 1));
  }, [totalSteps]);

  // Keyboard navigation: Escape closes drawer first, then overlay; Arrows step when outside inputs.
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (isIngredientsOpen) {
          setIsIngredientsOpen(false);
        } else {
          onClose();
        }
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT"
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrevious();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrevious, isIngredientsOpen, onClose]);

  function handleStartTimer(label: string, durationSeconds: number, specId: string) {
    const stepNumber = currentStep?.stepNumber ?? safeIndex + 1;
    const instanceId = createTimerInstanceId(stepNumber, specId);
    setTimers((prev) => [
      ...prev,
      {
        instanceId,
        stepNumber,
        label,
        totalSeconds: durationSeconds,
        remainingSeconds: durationSeconds,
        endsAtMs: computeEndsAtMs(durationSeconds),
        status: "running",
      },
    ]);
  }

  function handleTogglePause(instanceId: string) {
    const nowMs = currentTimestampMs();
    setTimers((prev) =>
      prev.map((timer) => {
        if (timer.instanceId !== instanceId || timer.status === "done") {
          return timer;
        }
        if (timer.status === "running") {
          const synced = syncTimerFromClock(timer, nowMs);
          if (synced.status === "done") return synced;
          return {
            ...synced,
            status: "paused",
            endsAtMs: null,
          };
        }
        return {
          ...timer,
          status: "running",
          endsAtMs: nowMs + timer.remainingSeconds * 1000,
        };
      }),
    );
  }

  function handleAddMinute(instanceId: string) {
    const nowMs = currentTimestampMs();
    setTimers((prev) =>
      prev.map((timer) => {
        if (timer.instanceId !== instanceId) return timer;
        const synced = syncTimerFromClock(timer, nowMs);
        const nextRemaining = synced.remainingSeconds + 60;
        const shouldRun = synced.status === "running" || synced.status === "done";
        return {
          ...synced,
          remainingSeconds: nextRemaining,
          status: shouldRun ? "running" : "paused",
          endsAtMs: shouldRun ? nowMs + nextRemaining * 1000 : null,
        };
      }),
    );
  }

  function handleResetTimer(instanceId: string) {
    setTimers((prev) =>
      prev.map((timer) =>
        timer.instanceId === instanceId
          ? {
              ...timer,
              remainingSeconds: timer.totalSeconds,
              endsAtMs: null,
              status: "paused",
            }
          : timer,
      ),
    );
  }

  function handleDismissTimer(instanceId: string) {
    setTimers((prev) => prev.filter((timer) => timer.instanceId !== instanceId));
  }

  function handleTouchStart(event: React.TouchEvent<HTMLElement>) {
    const touch = event.changedTouches[0];
    if (!touch) return;
    touchOriginRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLElement>) {
    const origin = touchOriginRef.current;
    touchOriginRef.current = null;
    const touch = event.changedTouches[0];
    if (!origin || !touch) return;

    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) {
        goNext();
      } else {
        goPrevious();
      }
    }
  }

  const isFirstStep = safeIndex === 0;
  const isLastStep = safeIndex >= totalSteps - 1;
  const progressPercent =
    totalSteps > 0 ? Math.round(((safeIndex + 1) / totalSteps) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cooking mode: ${recipeTitle}`}
      className="fixed inset-0 z-50 flex flex-col bg-parchment text-ink"
    >
      <header className="flex flex-col gap-2.5 border-b-2 border-bark bg-oak px-4 py-3 text-parchment-hi shadow-[inset_0_2px_0_0_var(--cedar),inset_0_-2px_0_0_var(--mahogany)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="pixel-keycap inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-sm bg-parchment-hi px-3 font-display text-sm font-bold text-ink hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Exit
          </button>
          <h2 className="min-w-0 flex-1 font-display text-base font-bold leading-snug text-parchment-hi line-clamp-2 sm:truncate sm:text-xl">
            {recipeTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {wakeLockActive && (
            <span className="hidden items-center gap-1 rounded-sm border border-sage-deep/60 bg-sage-tint px-2.5 py-1 text-xs font-semibold text-sage-deep sm:inline-flex">
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              Screen awake
            </span>
          )}
          {onCookedIt && (
            <button
              type="button"
              disabled={cookStatus === "saving"}
              onClick={async () => {
                setCookStatus("saving");
                try {
                  const result = await onCookedIt();
                  setCookStatus(result === false ? "idle" : "logged");
                } catch {
                  setCookStatus("idle");
                }
              }}
              aria-label="Cooked It!"
              className={cn(
                "pixel-keycap inline-flex min-h-11 items-center gap-1.5 rounded-sm px-3 font-display text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-10",
                cookStatus === "logged"
                  ? "bg-sage text-parchment-hi"
                  : "bg-amber text-ink hover:bg-amber/90",
              )}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {cookStatus === "saving"
                ? "Logging..."
                : cookStatus === "logged"
                  ? "Cooked It! · Logged"
                  : "Cooked It!"}
            </button>
          )}
          <button
            ref={ingredientsTriggerRef}
            type="button"
            aria-expanded={isIngredientsOpen}
            onClick={() => setIsIngredientsOpen((prev) => !prev)}
            className="pixel-keycap inline-flex min-h-11 items-center gap-1.5 rounded-sm bg-parchment-hi px-3 font-display text-sm font-bold text-ink hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-10"
          >
            <ListChecks className="h-4 w-4 text-primary" aria-hidden="true" />
            Ingredients ({checkedIndices.size}/{scaledIngredients.length})
          </button>
        </div>
      </header>

      <CookingTimerStrip
        timers={timers}
        onTogglePause={handleTogglePause}
        onAddMinute={handleAddMinute}
        onReset={handleResetTimer}
        onDismiss={handleDismissTimer}
      />

      <main
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex flex-1 flex-col overflow-y-auto px-5 py-8 sm:px-8"
      >
        <div className="my-auto mx-auto w-full max-w-3xl">
          <div className="relative space-y-6 rounded-sm border-2 border-bark bg-parchment-hi p-6 shadow-[0_4px_0_0_rgba(74,31,10,0.22)] sm:p-8">
            <span
              aria-hidden="true"
              className="absolute right-3.5 top-3.5 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
            />

            <div className="space-y-2 pr-6">
              <div className="flex items-center justify-between text-sm">
                <span className="font-display font-bold text-ink-muted">
                  Step {safeIndex + 1} of {totalSteps}
                </span>
                <span className="font-pixel text-xs font-bold text-primary">
                  {progressPercent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuemin={1}
                aria-valuemax={Math.max(1, totalSteps)}
                aria-valuenow={safeIndex + 1}
                className="recessed-slot h-3 w-full overflow-hidden rounded-sm"
              >
                <div
                  className="h-full bg-sage transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {currentStep && (
              <div className="space-y-5">
                <p className="text-xl font-medium leading-relaxed text-ink sm:text-2xl md:text-3xl">
                  {currentStep.text}
                </p>

                {stepIngredients.length > 0 && (
                  <div
                    role="group"
                    aria-label={`Step ${currentStep.stepNumber} ingredients`}
                    className="flex flex-wrap gap-2"
                  >
                    {stepIngredients.map((item) => (
                      <span
                        key={`${item.index}-${item.name}`}
                        className="inline-flex items-center rounded-sm border border-bark/25 bg-honey/55 px-3 py-1 text-sm font-medium text-ink"
                      >
                        {item.displayLabel}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {stepTimers.length > 0 && (
              <div className="flex flex-wrap gap-2.5 border-t-2 border-bark/15 pt-4">
                {stepTimers.map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() =>
                      handleStartTimer(spec.label, spec.durationSeconds, spec.id)
                    }
                    className="pixel-keycap inline-flex min-h-11 items-center gap-2 rounded-sm bg-amber px-4 py-2 font-display text-sm font-bold text-ink shadow-[inset_0_2px_0_0_var(--gold),0_3px_0_0_var(--bark)] hover:bg-amber/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                  >
                    <Timer className="h-4 w-4" aria-hidden="true" />
                    Start {spec.label} timer
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t-2 border-bark bg-honey/75 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
        <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isFirstStep}
            onClick={goPrevious}
            className="pixel-keycap inline-flex min-h-14 items-center justify-center gap-2 rounded-sm bg-parchment-hi px-4 font-display text-base font-bold text-ink hover:bg-parchment disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            Previous
          </button>

          {isLastStep ? (
            <button
              type="button"
              onClick={onClose}
              className="pixel-keycap inline-flex min-h-14 items-center justify-center gap-2 rounded-sm bg-sage px-4 font-display text-base font-bold text-parchment-hi shadow-[inset_0_2px_0_0_rgba(255,255,255,0.28),0_3px_0_0_var(--bark)] hover:bg-sage/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              Finish Cooking
            </button>
          ) : (
            <button
              type="button"
              onClick={goNext}
              className="pixel-keycap inline-flex min-h-14 items-center justify-center gap-2 rounded-sm bg-amber px-4 font-display text-base font-bold text-ink shadow-[inset_0_2px_0_0_var(--gold),0_3px_0_0_var(--bark)] hover:bg-amber/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              Next
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </footer>

      {isIngredientsOpen && (
        <CookingIngredientsDrawer
          scaledIngredients={scaledIngredients}
          targetServings={targetServings}
          onChangeServings={onChangeServings}
          checkedIndices={checkedIndices}
          onToggleIngredient={onToggleIngredient}
          onClearChecked={onClearChecked}
          onCloseDrawer={() => setIsIngredientsOpen(false)}
        />
      )}
    </div>
  );
}
