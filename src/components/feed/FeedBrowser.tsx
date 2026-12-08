"use client";

import * as React from "react";
import Link from "next/link";
import {
  Clock,
  MessageSquare,
  Plus,
  Users,
} from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { RecipeLikesButton } from "@/components/recipes/RecipeLikesButton";
import { RecipeShareButton } from "@/components/recipes/RecipeShareButton";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/UserAvatar";
import type {
  FeedCreatorSummary,
  FeedPageResult,
  FeedRecipeItem,
  FeedSort,
} from "@/lib/domain/types";
import { fetchFeedRequest } from "@/lib/recipes/social-client";
import { computeTotalMinutes } from "@/lib/recipes/timing";
import { cn } from "@/lib/utils";

export interface FeedBrowserProps {
  initialFeed: FeedPageResult;
  isAuthenticated: boolean;
}

function CreatorByline({ creator }: { creator: FeedCreatorSummary }) {
  const profileHref = creator.username ? `/u/${creator.username}` : null;

  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs text-ink-muted">
      {profileHref ? (
        <Link
          href={profileHref}
          aria-label={`View ${creator.displayName}'s profile`}
          className="inline-flex shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
        >
          <UserAvatar
            src={creator.avatarUrl}
            displayName={creator.displayName}
            size="sm"
          />
        </Link>
      ) : (
        <UserAvatar
          src={creator.avatarUrl}
          displayName={creator.displayName}
          size="sm"
          decorative
        />
      )}
      <span className="min-w-0 break-words">
        by{" "}
        {profileHref ? (
          <Link
            href={profileHref}
            className="break-all font-semibold text-primary underline decoration-bark/40 underline-offset-2 hover:decoration-primary"
          >
            @{creator.username}
          </Link>
        ) : (
          <span className="break-words font-semibold text-ink">
            {creator.displayName}
          </span>
        )}
      </span>
    </span>
  );
}

function RecipeMetaChips({
  totalMinutes,
  servings,
}: {
  totalMinutes: number | null;
  servings: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
      {totalMinutes !== null && (
        <span className="inline-flex items-center gap-1.5 rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {totalMinutes} {totalMinutes === 1 ? "minute" : "minutes"}
        </span>
      )}
      <span className="inline-flex items-center gap-1.5 rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
        <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        {servings} {servings === 1 ? "serving" : "servings"}
      </span>
    </div>
  );
}

function RecipeActionBar({
  item,
  isAuthenticated,
  onFeedback,
  className,
}: {
  item: FeedRecipeItem;
  isAuthenticated: boolean;
  onFeedback: (next: {
    kind: "auth" | "error" | "success";
    message: string;
  }) => void;
  className?: string;
}) {
  const { recipe } = item;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <RecipeLikesButton
          recipeId={recipe.id}
          initialLikeCount={item.likeCount}
          initialLikedByMe={item.likedByMe}
          isAuthenticated={isAuthenticated}
          showLikedBy={false}
          onAuthRequired={(message) =>
            onFeedback({ kind: "auth", message })
          }
        />
        <Link
          href={`/catalog/${recipe.id}#comments`}
          aria-label={`${item.commentCount} comments`}
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
          })}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span>{item.commentCount}</span>
        </Link>
      </div>
      <RecipeShareButton
        recipe={recipe}
        size="sm"
        onNotify={(message) => onFeedback({ kind: "success", message })}
        onError={(message) => onFeedback({ kind: "error", message })}
      />
    </div>
  );
}

function FeaturedFeedSheet({
  item,
  isAuthenticated,
  onFeedback,
}: {
  item: FeedRecipeItem;
  isAuthenticated: boolean;
  onFeedback: (next: {
    kind: "auth" | "error" | "success";
    message: string;
  }) => void;
}) {
  const { recipe, creator } = item;
  const totalMinutes = computeTotalMinutes(
    recipe.prepMinutes,
    recipe.cookMinutes,
  );

  return (
    <Card
      surface="pinned"
      className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-[1.2fr_1fr] lg:gap-6"
    >
      <span
        aria-hidden="true"
        className="absolute right-3 top-3 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
      />

      <Link
        href={`/catalog/${recipe.id}`}
        className="group relative block aspect-[16/10] overflow-hidden rounded-sm border-2 border-bark bg-sand-slot lg:aspect-auto lg:min-h-[290px]"
      >
        <RecipeCoverImage
          src={recipe.imageUrl}
          alt={recipe.title}
          className="transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </Link>

      <div className="flex flex-col justify-between gap-4 pr-2">
        <div className="space-y-3">
          <h2 className="font-display text-2xl font-bold leading-tight text-ink sm:text-3xl pr-5">
            <Link
              href={`/catalog/${recipe.id}`}
              className="hover:text-primary hover:underline underline-offset-4"
            >
              {recipe.title}
            </Link>
          </h2>

          <CreatorByline creator={creator} />

          {recipe.summary && (
            <p className="max-w-[60ch] text-sm leading-relaxed text-ink-muted">
              {recipe.summary}
            </p>
          )}

          <RecipeMetaChips totalMinutes={totalMinutes} servings={recipe.servings} />
        </div>

        <RecipeActionBar
          item={item}
          isAuthenticated={isAuthenticated}
          onFeedback={onFeedback}
          className="border-t-2 border-bark/15 pt-4"
        />
      </div>
    </Card>
  );
}

function FeedRecipeCard({
  item,
  isAuthenticated,
  onFeedback,
}: {
  item: FeedRecipeItem;
  isAuthenticated: boolean;
  onFeedback: (next: {
    kind: "auth" | "error" | "success";
    message: string;
  }) => void;
}) {
  const { recipe, creator } = item;
  const totalMinutes = computeTotalMinutes(
    recipe.prepMinutes,
    recipe.cookMinutes,
  );

  return (
    <Card surface="default" className="flex flex-col justify-between">
      <div className="space-y-3.5 p-4 pb-4">
        <Link
          href={`/catalog/${recipe.id}`}
          className="group block aspect-[16/10] overflow-hidden rounded-sm border-2 border-bark bg-sand-slot"
        >
          <RecipeCoverImage
            src={recipe.imageUrl}
            alt={recipe.title}
            className="transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </Link>

        <CreatorByline creator={creator} />

        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-bold leading-snug text-ink">
            <Link
              href={`/catalog/${recipe.id}`}
              className="hover:text-primary hover:underline underline-offset-4"
            >
              {recipe.title}
            </Link>
          </h2>
          {recipe.summary && (
            <p className="line-clamp-2 max-w-[65ch] text-sm leading-relaxed text-ink-muted">
              {recipe.summary}
            </p>
          )}
        </div>

        <RecipeMetaChips totalMinutes={totalMinutes} servings={recipe.servings} />
      </div>

      <RecipeActionBar
        item={item}
        isAuthenticated={isAuthenticated}
        onFeedback={onFeedback}
        className="border-t-2 border-bark/20 bg-honey/55 px-4 py-3"
      />
    </Card>
  );
}

export function FeedBrowser({
  initialFeed,
  isAuthenticated,
}: FeedBrowserProps) {
  const [feed, setFeed] = React.useState<FeedPageResult>(initialFeed);
  const [sort, setSort] = React.useState<FeedSort>(initialFeed.sort);
  const [isLoading, setIsLoading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    kind: "auth" | "error" | "success";
    message: string;
  } | null>(null);

  async function loadFeed(nextSort: FeedSort, page = 1) {
    setSort(nextSort);
    setIsLoading(true);
    setFeedback(null);
    const res = await fetchFeedRequest(nextSort, page);
    setIsLoading(false);

    if (!res.ok) {
      setFeedback({ kind: "error", message: res.message });
      return;
    }

    setFeed(res.data);
  }

  const showFeaturedLead = feed.page === 1 && feed.items.length > 0;
  const leadItem = showFeaturedLead ? feed.items[0] : null;
  const gridItems = showFeaturedLead ? feed.items.slice(1) : feed.items;

  return (
    <div className="space-y-6">
      <header className="oak-bevel rounded-sm p-4 text-parchment-hi sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
              Community Tasting Board
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
              Dishes published by home cooks across CookBook. Browse what
              neighbors are cooking, see who liked each dish, and join the
              comments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Sort feed"
              className="recessed-slot inline-flex items-center gap-1 rounded-sm p-1"
            >
              <Button
                type="button"
                size="sm"
                variant={sort === "newest" ? "default" : "ghost"}
                aria-pressed={sort === "newest"}
                disabled={isLoading}
                onClick={() => void loadFeed("newest", 1)}
              >
                Newest
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sort === "most_liked" ? "default" : "ghost"}
                aria-pressed={sort === "most_liked"}
                disabled={isLoading}
                onClick={() => void loadFeed("most_liked", 1)}
              >
                Most Liked
              </Button>
            </div>

            <Link
              href={isAuthenticated ? "/cookbook" : "/login?next=/cookbook"}
              className={buttonVariants({ variant: "sage", size: "sm" })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Share a recipe
            </Link>
          </div>
        </div>
      </header>

      {feedback && (
        <div
          role={feedback.kind === "success" ? "status" : "alert"}
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark px-4 py-3 text-sm font-medium text-ink shadow-[0_2px_0_0_rgba(74,31,10,0.16)]",
            feedback.kind === "success" ? "bg-sage-tint" : "bg-honey",
          )}
        >
          <span>{feedback.message}</span>
          {feedback.kind === "auth" && (
            <Link
              href="/login?next=/feed"
              className={buttonVariants({ size: "sm" })}
            >
              Sign in
            </Link>
          )}
        </div>
      )}

      {feed.items.length === 0 ? (
        <Card surface="pinned" className="px-6 py-12 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <h2 className="font-display text-2xl font-bold text-ink">
              No community recipes on the Feed yet
            </h2>
            <p className="text-sm leading-relaxed text-ink-muted">
              Publish a custom or AI-generated recipe from your Cookbook to
              pin the first dish on the board.
            </p>
            <div className="pt-1">
              <Link
                href="/cookbook"
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                Go to Cookbook
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {leadItem && (
            <FeaturedFeedSheet
              item={leadItem}
              isAuthenticated={isAuthenticated}
              onFeedback={setFeedback}
            />
          )}

          {gridItems.length > 0 && (
            <div className="grid gap-6 md:grid-cols-2">
              {gridItems.map((item) => (
                <FeedRecipeCard
                  key={item.recipe.id}
                  item={item}
                  isAuthenticated={isAuthenticated}
                  onFeedback={setFeedback}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {feed.totalPages > 1 && (
        <nav
          aria-label="Feed pagination"
          className="flex flex-wrap items-center justify-center gap-3 pt-2"
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading || feed.page <= 1}
            onClick={() => void loadFeed(sort, feed.page - 1)}
          >
            Previous
          </Button>
          <span className="rounded-sm border-2 border-bark bg-parchment-hi px-3 py-1 font-pixel text-xs font-bold text-ink">
            Page {feed.page} of {feed.totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading || feed.page >= feed.totalPages}
            onClick={() => void loadFeed(sort, feed.page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
