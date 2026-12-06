import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-sm border-2 border-bark px-2 py-0.5 font-pixel text-[11px] font-bold uppercase tracking-wide transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary text-parchment-hi",
        secondary: "bg-honey text-ink",
        outline: "bg-parchment-hi text-ink",
        new: "bg-amber text-ink",
        published: "bg-sage text-parchment-hi",
        variation: "bg-blueberry text-parchment-hi",
        imported: "bg-honey text-ink",
        over: "bg-crimson text-parchment-hi",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
