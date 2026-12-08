import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-sm font-display text-sm font-semibold tracking-tight text-center leading-snug transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "pixel-keycap bg-amber text-ink shadow-[inset_0_2px_0_0_var(--gold),0_3px_0_0_var(--bark)] hover:bg-amber/90",
        amber:
          "pixel-keycap bg-amber text-ink shadow-[inset_0_2px_0_0_var(--gold),0_3px_0_0_var(--bark)] hover:bg-amber/90",
        sage:
          "pixel-keycap bg-sage text-parchment-hi shadow-[inset_0_2px_0_0_rgba(255,255,255,0.28),0_3px_0_0_var(--bark)] hover:bg-sage/90",
        crimson:
          "pixel-keycap bg-crimson text-parchment-hi shadow-[inset_0_2px_0_0_rgba(255,255,255,0.2),0_3px_0_0_var(--bark)] hover:bg-crimson/90",
        secondary:
          "pixel-keycap bg-honey text-ink hover:bg-parchment-hi",
        outline:
          "pixel-keycap bg-parchment-hi text-ink hover:bg-parchment",
        parchment:
          "pixel-keycap bg-parchment-hi text-ink hover:bg-parchment",
        ghost:
          "border border-bark/25 bg-parchment-hi/40 text-ink hover:border-bark/45 hover:bg-parchment-hi/80",
      },
      size: {
        default: "min-h-11 px-4 py-2 sm:min-h-10",
        sm: "min-h-11 px-3 py-2 text-xs sm:min-h-9 sm:py-1.5",
        lg: "min-h-11 px-6 py-2.5 text-base",
        icon: "h-11 w-11 shrink-0 sm:h-10 sm:w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  ),
);
Button.displayName = "Button";
