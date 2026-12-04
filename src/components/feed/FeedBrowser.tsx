"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, Flame, MessageSquare, Sparkles, Users } from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { RecipeLikesButton } from "@/components/recipes/RecipeLikesButton";
import { RecipeShareButton } from "@/components/recipes/RecipeShareButton";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { FeedPageResult, FeedSort } from "@/lib/domain/types";
import { MEAL_SLOT_LABELS } from "@/lib/recipes/catalog";
import { fetchFeedRequest } from "@/lib/recipes/social-client";
import { formatRecipeTiming } from "@/lib/recipes/timing";

export interface FeedBrowserProps {
  initialFeed: FeedPageResult;
  isAuthenticated: boolean;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="group"
          aria-label="Sort feed"
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-1"
        >
          <Button
            type="button"
            size="sm"
            variant={sort === "newest" ? "default" : "ghost"}
            aria-pressed={sort === "newest"}
            disabled={isLoading}
            onClick={() => void loadFeed("newest", 1)}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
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
            <Flame className="h-4 w-4" aria-hidden="true" />
            Most Liked
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          {feed.totalCount}{" "}
          {feed.totalCount === 1 ? "community recipe" : "community recipes"}
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "success" ? "status" : "alert"}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/60 px-4 py-2.5 text-sm"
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
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <h2 className="text-lg font-semibold">
              No community recipes on the Feed yet
            </h2>
            <p className="text-sm text-muted-foreground">
              Publish a custom or AI-generated recipe from your Cookbook to share
              it with the community.
            </p>
            <Link
              href="/cookbook"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Go to Cookbook
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {feed.items.map((item) => {
            const { recipe, creator } = item;
            const timing = formatRecipeTiming(
              recipe.prepMinutes,
              recipe.cookMinutes,
            );

            return (
              <Card key={recipe.id} className="flex flex-col overflow-hidden">
                <Link
                  href={`/catalog/${recipe.id}`}
                  className="block aspect-[16/10] overflow-hidden bg-muted"
                >
                  <RecipeCoverImage src={recipe.imageUrl} alt={recipe.title} />
                </Link>

                <CardHeader className="space-y-2 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      by{" "}
                      {creator.username ? (
                        <Link
                          href={`/u/${creator.username}`}
                          className="font-medium text-primary underline underline-offset-2"
                        >
                          @{creator.username}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">
                          {creator.displayName}
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {recipe.mealSlots.slice(0, 2).map((slot) => (
                        <Badge key={slot} variant="secondary">
                          {MEAL_SLOT_LABELS[slot]}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <h2 className="text-lg font-semibold leading-snug">
                    <Link
                      href={`/catalog/${recipe.id}`}
                      className="hover:text-primary hover:underline underline-offset-4"
                    >
                      {recipe.title}
                    </Link>
                  </h2>
                </CardHeader>

                <CardContent className="flex-1 space-y-3 pb-4">
                  {recipe.summary && (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {recipe.summary}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {timing && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {timing}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {recipe.servings}{" "}
                      {recipe.servings === 1 ? "serving" : "servings"}
                    </span>
                  </div>
                </CardContent>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-6 py-3">
                  <div className="flex items-center gap-2">
                    <RecipeLikesButton
                      recipeId={recipe.id}
                      initialLikeCount={item.likeCount}
                      initialLikedByMe={item.likedByMe}
                      isAuthenticated={isAuthenticated}
                      onAuthRequired={(message) =>
                        setFeedback({ kind: "auth", message })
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
                      <MessageSquare
                        className="h-4 w-4"
                        aria-hidden="true"
                      />
                      {item.commentCount}
                    </Link>
                  </div>
                  <RecipeShareButton
                    recipe={recipe}
                    size="sm"
                    onNotify={(message) =>
                      setFeedback({ kind: "success", message })
                    }
                    onError={(message) =>
                      setFeedback({ kind: "error", message })
                    }
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {feed.totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading || feed.page <= 1}
            onClick={() => void loadFeed(sort, feed.page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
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
        </div>
      )}
    </div>
  );
}
