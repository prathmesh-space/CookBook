"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export const FALLBACK_RECIPE_IMAGE = "/images/recipes/placeholder.svg";

export interface RecipeCoverImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
}

export function RecipeCoverImage({
  src,
  alt,
  className,
}: RecipeCoverImageProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const effectiveSrc =
    !src || failedSrc === src ? FALLBACK_RECIPE_IMAGE : src;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={effectiveSrc}
      alt={alt}
      loading="lazy"
      onError={() => {
        if (src) {
          setFailedSrc(src);
        }
      }}
      className={cn(
        "h-full w-full bg-muted object-cover",
        className,
      )}
    />
  );
}
