import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const filterChipVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-sm border-2 border-bark px-2.5 py-1 font-pixel text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      active: {
        true: "bg-blueberry text-parchment-hi shadow-[inset_0_2px_0_0_rgba(255,255,255,0.25),0_2px_0_0_var(--bark)]",
        false: "bg-honey text-ink hover:bg-parchment-hi",
      },
    },
    defaultVariants: {
      active: false,
    },
  },
);

export interface FilterChipProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof filterChipVariants> {
  active?: boolean;
}

export function FilterChip({
  active = false,
  className,
  type = "button",
  ...props
}: FilterChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={cn(filterChipVariants({ active }), className)}
      {...props}
    />
  );
}
