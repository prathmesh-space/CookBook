"use client";

import * as React from "react";
import Link from "next/link";
import { Heart, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/UserAvatar";
import type { RecipeLiker } from "@/lib/domain/types";
import {
  fetchRecipeLikesRequest,
  toggleRecipeLikeRequest,
} from "@/lib/recipes/social-client";
import { cn } from "@/lib/utils";

export interface RecipeLikesButtonProps {
  recipeId: string;
  initialLikeCount: number;
  initialLikedByMe: boolean;
  initialLikedBy?: RecipeLiker[];
  isAuthenticated: boolean;
  onAuthRequired?: (message: string) => void;
  onLikeUpdated?: (next: { likeCount: number; likedByMe: boolean }) => void;
  size?: "sm" | "default";
  showLikedBy?: boolean;
}

export function RecipeLikesButton({
  recipeId,
  initialLikeCount,
  initialLikedByMe,
  initialLikedBy,
  isAuthenticated,
  onAuthRequired,
  onLikeUpdated,
  size = "sm",
  showLikedBy = true,
}: RecipeLikesButtonProps) {
  const [likeCount, setLikeCount] = React.useState(initialLikeCount);
  const [likedByMe, setLikedByMe] = React.useState(initialLikedByMe);
  const [likedBy, setLikedBy] = React.useState<RecipeLiker[] | null>(
    initialLikedBy ?? null,
  );
  const [isPopoverOpen, setIsPopoverOpen] = React.useState(false);
  const [isLoadingLikes, setIsLoadingLikes] = React.useState(false);
  const [isMutating, setIsMutating] = React.useState(false);

  React.useEffect(() => {
    if (!isPopoverOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsPopoverOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPopoverOpen]);

  async function handleToggleLike() {
    if (!isAuthenticated) {
      onAuthRequired?.("Sign in to like recipes.");
      return;
    }

    setIsMutating(true);
    const res = await toggleRecipeLikeRequest(recipeId, likedByMe);
    setIsMutating(false);

    if (!res.ok) {
      if (res.unauthorized) {
        onAuthRequired?.("Sign in to like recipes.");
      }
      return;
    }

    setLikeCount(res.data.likeCount);
    setLikedByMe(res.data.likedByMe);
    setLikedBy(res.data.likedBy);
    onLikeUpdated?.({
      likeCount: res.data.likeCount,
      likedByMe: res.data.likedByMe,
    });
  }

  async function handleTogglePopover() {
    const nextOpen = !isPopoverOpen;
    setIsPopoverOpen(nextOpen);
    if (!nextOpen) return;

    setIsLoadingLikes(true);
    const res = await fetchRecipeLikesRequest(recipeId);
    setIsLoadingLikes(false);
    if (res.ok) {
      setLikeCount(res.data.likeCount);
      setLikedByMe(res.data.likedByMe);
      setLikedBy(res.data.likedBy);
    }
  }

  return (
    <div className="relative inline-flex items-center gap-1.5">
      <Button
        type="button"
        variant={likedByMe ? "secondary" : "outline"}
        size={size}
        aria-label={likedByMe ? "Unlike recipe" : "Like recipe"}
        aria-pressed={likedByMe}
        disabled={isMutating}
        onClick={() => void handleToggleLike()}
        className="gap-1.5"
      >
        <Heart
          className={cn(
            "h-4 w-4",
            likedByMe ? "fill-rose-500 text-rose-500" : "",
          )}
          aria-hidden="true"
        />
        <span>{likeCount}</span>
      </Button>

      {showLikedBy && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Liked by"
          aria-expanded={isPopoverOpen}
          onClick={() => void handleTogglePopover()}
          className="px-2.5 text-xs text-muted-foreground hover:text-foreground sm:min-h-8"
        >
          <Users className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          Liked by
        </Button>
      )}

      {showLikedBy && isPopoverOpen && (
        <div
          role="dialog"
          aria-label="Users who liked this recipe"
          className="rounded-lg border border-border bg-card p-3 shadow-lg max-sm:fixed max-sm:inset-x-4 max-sm:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-sm:z-50 max-sm:w-auto sm:absolute sm:left-0 sm:top-full sm:z-30 sm:mt-2 sm:w-64 sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Liked by ({likeCount})
            </span>
            <button
              type="button"
              onClick={() => setIsPopoverOpen(false)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber sm:min-h-8 sm:min-w-8"
            >
              Close
            </button>
          </div>
          {isLoadingLikes ? (
            <p className="text-xs text-muted-foreground">Loading...</p>
          ) : !likedBy || likedBy.length === 0 ? (
            <p className="text-xs text-muted-foreground">No likes yet.</p>
          ) : (
            <ul className="max-h-48 space-y-2 overflow-y-auto">
              {likedBy.map((liker) => (
                <li
                  key={liker.userId}
                  className="flex items-center gap-2 text-xs"
                >
                  {liker.username ? (
                    <Link
                      href={`/u/${liker.username}`}
                      aria-label={`View ${liker.displayName}'s profile`}
                      className="inline-flex shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                    >
                      <UserAvatar
                        src={liker.avatarUrl}
                        displayName={liker.displayName}
                        size="sm"
                      />
                    </Link>
                  ) : (
                    <UserAvatar
                      src={liker.avatarUrl}
                      displayName={liker.displayName}
                      size="sm"
                      decorative
                    />
                  )}
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-medium text-foreground">
                      {liker.displayName}
                    </span>
                    {liker.username && (
                      <>
                        {" "}
                        <Link
                          href={`/u/${liker.username}`}
                          className="text-primary underline underline-offset-2"
                        >
                          @{liker.username}
                        </Link>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
