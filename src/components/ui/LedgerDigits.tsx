import * as React from "react";
import { cn } from "@/lib/utils";

export interface LedgerDigitsProps {
  value: number | string;
  unit?: string;
  className?: string;
}

/**
 * Segmented End-of-Day mahogany ledger tray with crisp parchment numeral tiles.
 */
export function LedgerDigits({
  value,
  unit = "KCAL",
  className,
}: LedgerDigitsProps) {
  const digits = String(value).split("");

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-sm border-2 border-bark bg-mahogany px-2.5 py-1.5 shadow-[inset_0_2px_0_0_rgba(255,244,212,0.14),0_2px_0_0_rgba(74,31,10,0.28)]",
        className,
      )}
    >
      {unit && (
        <span className="font-pixel text-[11px] font-bold uppercase tracking-wider text-gold">
          {unit}
        </span>
      )}
      <div
        className="inline-flex items-center gap-1"
        aria-label={`${value} ${unit}`}
      >
        {digits.map((char, index) => (
          <span
            key={`${index}-${char}`}
            className="inline-flex h-7 min-w-6 items-center justify-center rounded-sm border-2 border-bark bg-parchment-hi px-1 font-pixel text-sm font-bold text-crimson shadow-[inset_0_2px_0_0_rgba(255,255,255,0.85)]"
          >
            {char}
          </span>
        ))}
      </div>
    </div>
  );
}
