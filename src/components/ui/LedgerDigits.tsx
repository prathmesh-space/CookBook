import * as React from "react";
import { cn } from "@/lib/utils";

export interface LedgerDigitsProps {
  value: number | string;
  unit?: string;
  className?: string;
}

/**
 * Segmented End-of-Day ledger numeral readout (e.g. KCAL or calorie totals).
 */
export function LedgerDigits({
  value,
  unit = "KCAL",
  className,
}: LedgerDigitsProps) {
  const digits = String(value).split("");

  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      <div className="inline-flex items-center gap-0.5" aria-label={`${value} ${unit}`}>
        {digits.map((char, index) => (
          <span
            key={`${index}-${char}`}
            className="inline-flex h-7 min-w-6 items-center justify-center rounded-sm border-2 border-bark bg-parchment-hi px-1 font-pixel text-sm font-bold text-crimson shadow-[inset_0_1px_0_0_rgba(255,255,255,0.8)]"
          >
            {char}
          </span>
        ))}
      </div>
      {unit && (
        <span className="font-pixel text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          {unit}
        </span>
      )}
    </div>
  );
}
