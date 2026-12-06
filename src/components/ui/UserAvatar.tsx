"use client";

import * as React from "react";
import { isSafeAvatarUrl } from "@/lib/auth/validation";
import { cn } from "@/lib/utils";

export type UserAvatarSize = "xs" | "sm" | "md" | "lg";

export interface UserAvatarProps {
  src: string | null | undefined;
  displayName: string;
  size?: UserAvatarSize;
  decorative?: boolean;
  alt?: string;
  className?: string;
}

const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: "h-5 w-5 rounded-sm border border-bark text-[10px]",
  sm: "h-6 w-6 rounded-sm border border-bark text-[11px]",
  md: "h-8 w-8 rounded-sm border-2 border-bark text-xs",
  lg: "h-20 w-20 rounded-sm border-2 border-bark text-2xl shadow-sm",
};

export function getAvatarInitials(name: string, singleChar = false): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (singleChar) return parts[0].slice(0, 1).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function UserAvatar({
  src,
  displayName,
  size = "sm",
  decorative = false,
  alt,
  className,
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const safeSrc = isSafeAvatarUrl(src) && failedSrc !== src ? src.trim() : null;
  const initials = getAvatarInitials(displayName, size !== "lg");

  if (safeSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeSrc}
        alt={decorative ? "" : (alt ?? displayName)}
        onError={() => setFailedSrc(src ?? null)}
        className={cn(
          "shrink-0 bg-parchment-hi object-cover",
          SIZE_CLASSES[size],
          className,
        )}
      />
    );
  }

  return (
    <span
      aria-hidden={decorative ? "true" : undefined}
      aria-label={decorative ? undefined : (alt ?? displayName)}
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-honey font-bold text-ink",
        size === "lg" ? "bg-parchment-hi font-display" : "font-pixel",
        SIZE_CLASSES[size],
        className,
      )}
    >
      {initials}
    </span>
  );
}
