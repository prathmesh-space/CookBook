"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Clock,
  Copy,
  Globe,
  Heart,
  Minus,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCcw,
  ShoppingBasket,
  Trash2,
  Users,
} from "lucide-react";
import { CookingModeOverlay } from "@/components/recipes/CookingModeOverlay";
import { PrivateKitchenLogPanel } from "@/components/recipes/PrivateKitchenLogPanel";
import { RecipeCommentsPanel } from "@/components/recipes/RecipeCommentsPanel";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { RecipeLikesButton } from "@/components/recipes/RecipeLikesButton";
import { RecipeShareButton } from "@/components/recipes/RecipeShareButton";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/ui/UserAvatar";
import {
  createToastId,
  type ToastNotification,
  ToastRegion,
} from "@/components/ui/toast";
import { buildLoginRedirectUrl } from "@/lib/auth/routes";
import type {
  CookLog,
  Recipe,
  RecipeComment,
  RecipeLikesSummary,
  RecipeNote,
} from "@/lib/domain/types";
import { addRecipeToGroceryListRequest } from "@/lib/grocery/grocery-client";
import { createCookLogRequest } from "@/lib/recipes/kitchen-log-client";
import {
  formatCatalogTagLabel,
  MEAL_SLOT_LABELS,
} from "@/lib/recipes/catalog";
import {
  canPublishRecipeSource,
  formatPublishStatusMessage,
  getCatalogAttributionLabel,
  getRecipeSourceLabel,
} from "@/lib/recipes/cookbook";
import {
  feedbackFromFailure,
  type RecipeApiResult,
  type RecipeFeedback,
  removeCookbookRecipeRequest,
  setCookbookFavoriteRequest,
  setCookbookPublishedRequest,
  toggleCatalogSaveRequest,
} from "@/lib/recipes/cookbook-client";
import {
  clampServings,
  formatCulinaryAmount,
  MAX_SERVINGS,
  MIN_SERVINGS,
  scaleIngredients,
} from "@/lib/recipes/scaling";
import { formatRecipeTiming } from "@/lib/recipes/timing";
import { matchStepIngredients } from "@/lib/recipes/step-ingredients";
import { cn } from "@/lib/utils";

export interface RecipeDetailViewProps {
  recipe: Recipe;
  backHref?: string;
  backLabel?: string;
  mode?: "catalog" | "cookbook";
  isAuthenticated?: boolean;
  initialSavedRecipeId?: string | null;
  initialNotice?: string | null;
  initialPrivateNote?: RecipeNote | null;
  initialCookLogs?: CookLog[];
  initialLikesSummary?: RecipeLikesSummary | null;
  initialComments?: RecipeComment[];
  currentUserId?: string | null;
  currentUsername?: string | null;
  isRecipeOwner?: boolean;
}

export function RecipeDetailView({
  recipe,
  backHref = "/catalog",
  backLabel = "Back to Catalog",
  mode = "catalog",
  isAuthenticated = false,
  initialSavedRecipeId = null,
  initialNotice = null,
  initialPrivateNote = null,
  initialCookLogs = [],
  initialLikesSummary = null,
  initialComments = [],
  currentUserId = null,
  currentUsername = null,
  isRecipeOwner = false,
}: RecipeDetailViewProps) {
  const router = useRouter();
  const baseServings = clampServings(recipe.servings);
  const [targetServings, setTargetServings] = React.useState<number>(baseServings);
  const [checkedIndices, setCheckedIndices] = React.useState<Set<number>>(
    () => new Set(),
  );
  const [savedRecipeId, setSavedRecipeId] = React.useState<string | null>(
    initialSavedRecipeId,
  );
  const [isFavorite, setIsFavorite] = React.useState<boolean>(
    Boolean(recipe.isFavorite),
  );
  const [isPublic, setIsPublic] = React.useState<boolean>(
    Boolean(recipe.isPublic),
  );
  const [authorName, setAuthorName] = React.useState<string | null>(
    recipe.authorName ?? null,
  );
  const [isMutating, setIsMutating] = React.useState(false);
  const [isCookingMode, setIsCookingMode] = React.useState(false);
  const [isPastHero, setIsPastHero] = React.useState(false);
  const heroRef = React.useRef<HTMLElement>(null);
  const [privateNote, setPrivateNote] = React.useState<RecipeNote | null>(
    initialPrivateNote,
  );
  const [cookLogs, setCookLogs] = React.useState<CookLog[]>(initialCookLogs);
  const [feedback, setFeedback] = React.useState<RecipeFeedback | null>(null);
  const [toasts, setToasts] = React.useState<ToastNotification[]>(() =>
    initialNotice
      ? [{ id: createToastId(), kind: "success", message: initialNotice }]
      : [],
  );

  const scaledIngredients = React.useMemo(
    () => scaleIngredients(recipe.ingredients, baseServings, targetServings),
    [recipe.ingredients, baseServings, targetServings],
  );

  const sortedInstructions = React.useMemo(
    () => [...recipe.instructions].sort((a, b) => a.stepNumber - b.stepNumber),
    [recipe.instructions],
  );

  React.useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl || sortedInstructions.length === 0) {
      setIsPastHero(false);
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsPastHero(
          !entry.isIntersecting && entry.boundingClientRect.bottom <= 0,
        );
      },
      { threshold: 0 },
    );
    observer.observe(heroEl);
    return () => observer.disconnect();
  }, [sortedInstructions.length]);

  const checkedCount = checkedIndices.size;
  const isScaled = targetServings !== baseServings;

  function toggleIngredient(index: number) {
    setCheckedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  function handleServingsInputChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const parsed = Number.parseInt(event.target.value, 10);
    if (Number.isNaN(parsed)) return;
    setTargetServings(clampServings(parsed));
  }

  const nutrition = recipe.nutritionPerServing;
  const sourceLabel = getRecipeSourceLabel({ ...recipe, isPublic });
  const canPublish = canPublishRecipeSource(recipe.source);
  const currentPath =
    mode === "cookbook" ? `/cookbook/${recipe.id}` : `/catalog/${recipe.id}`;
  const signInHref = buildLoginRedirectUrl(currentPath);

  function requireSignedIn(actionMessage: string): boolean {
    if (isAuthenticated) return true;
    setFeedback({ kind: "auth", message: actionMessage });
    return false;
  }

  function pushSuccessToast(message: string) {
    setToasts((prev) => [
      ...prev,
      { id: createToastId(), kind: "success", message },
    ]);
  }

  async function handleQuickCookedIt(): Promise<boolean> {
    if (!requireSignedIn("Sign in to log cooking.")) {
      setIsCookingMode(false);
      return false;
    }

    const result = await createCookLogRequest(recipe.id);
    if (!result.ok) {
      setFeedback(feedbackFromFailure(result));
      if (result.unauthorized) {
        setIsCookingMode(false);
      }
      return false;
    }

    setCookLogs((prev) => [result.data.log, ...prev]);
    pushSuccessToast("Logged to your Cook Log!");
    return true;
  }

  async function handleToggleCatalogSave() {
    if (!requireSignedIn("Sign in to save recipes to your Cookbook.")) return;

    setIsMutating(true);
    setFeedback(null);

    const outcome = await toggleCatalogSaveRequest(recipe, savedRecipeId);
    setIsMutating(false);
    setFeedback(outcome.feedback);
    if (outcome.ok) {
      setSavedRecipeId(outcome.nextSavedId);
    }
  }

  async function runDetailMutation<T>(
    authPrompt: string,
    mutate: () => Promise<RecipeApiResult<T>>,
    onSuccess: (data: T) => void,
  ) {
    if (!requireSignedIn(authPrompt)) return;

    setIsMutating(true);
    setFeedback(null);

    const res = await mutate();
    setIsMutating(false);
    if (!res.ok) {
      setFeedback(feedbackFromFailure(res));
      return;
    }

    onSuccess(res.data);
  }

  function handleToggleFavorite() {
    const nextFavorite = !isFavorite;
    return runDetailMutation(
      "Sign in to update favorite recipes.",
      () => setCookbookFavoriteRequest(recipe.id, nextFavorite),
      (data) => {
        setIsFavorite(Boolean(data.recipe.isFavorite));
        setFeedback({
          kind: "success",
          message: nextFavorite
            ? `Favorited "${recipe.title}".`
            : `Removed "${recipe.title}" from favorites.`,
        });
      },
    );
  }

  function handleTogglePublished() {
    const nextPublic = !isPublic;
    return runDetailMutation(
      "Sign in to publish recipes to the Catalog.",
      () => setCookbookPublishedRequest(recipe.id, nextPublic),
      (data) => {
        const updatedPublic = Boolean(data.recipe.isPublic);
        setIsPublic(updatedPublic);
        if (data.recipe.authorName) {
          setAuthorName(data.recipe.authorName);
        }
        setFeedback({
          kind: "success",
          message: formatPublishStatusMessage(recipe.title, updatedPublic),
        });
      },
    );
  }

  async function handlePinToTop3() {
    if (!requireSignedIn("Sign in to pin recipes to your Top 3 favorites.")) {
      return;
    }

    setIsMutating(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/profile/top-recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipeId: recipe.id }),
      });
      const body = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setFeedback({
          kind: "error",
          message: body.error?.message || "Unable to pin recipe to Top 3.",
        });
        return;
      }
      setFeedback({
        kind: "success",
        message: `Pinned "${recipe.title}" to your Top 3 favorites.`,
        actionHref: "/profile",
        actionLabel: "Manage Top 3",
      });
    } catch {
      setFeedback({
        kind: "error",
        message: "Unable to pin recipe to Top 3 right now.",
      });
    } finally {
      setIsMutating(false);
    }
  }

  async function handleRemoveFromCookbook() {
    if (!requireSignedIn("Sign in to remove recipes from your Cookbook.")) {
      return;
    }

    setIsMutating(true);
    setFeedback(null);

    const res = await removeCookbookRecipeRequest(recipe.id);
    if (!res.ok) {
      setIsMutating(false);
      setFeedback(feedbackFromFailure(res));
      return;
    }

    router.push("/cookbook");
    router.refresh();
  }

  function handleAddToGroceryList() {
    return runDetailMutation(
      "Sign in to add ingredients to your Grocery List.",
      () =>
        addRecipeToGroceryListRequest({
          recipeId: recipe.id,
          targetServings,
        }),
      () => {
        const count = recipe.ingredients.length;
        setFeedback({
          kind: "success",
          message: `Added ${count} ingredient${count === 1 ? "" : "s"} (${targetServings} ${targetServings === 1 ? "serving" : "servings"}) to your Grocery List.`,
          actionHref: "/grocery-list",
          actionLabel: "View Grocery List",
        });
      },
    );
  }

  return (
    <article className="space-y-8">
      <div className="print:hidden">
        <Link
          href={backHref}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </Link>
      </div>

      <header
        ref={heroRef}
        className="rounded-sm border-2 border-bark bg-parchment-hi p-5 shadow-[0_4px_0_0_rgba(74,31,10,0.2)] sm:p-6"
      >
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-start">
          <div className="aspect-[16/10] overflow-hidden rounded-sm border-2 border-bark bg-sand-slot">
            <RecipeCoverImage src={recipe.imageUrl} alt={recipe.title} />
          </div>

          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-sm border border-bark/30 bg-honey/70 px-2 py-0.5 font-medium text-ink">
                {sourceLabel}
              </span>
              {recipe.mealSlots.map((slot) => (
                <span
                  key={slot}
                  className="rounded-sm border border-bark/25 bg-parchment px-2 py-0.5 font-medium text-ink-muted"
                >
                  {MEAL_SLOT_LABELS[slot]}
                </span>
              ))}
              {recipe.cuisines.map((cuisine) => (
                <span
                  key={cuisine}
                  className="rounded-sm border border-bark/25 bg-parchment px-2 py-0.5 font-medium text-ink-muted"
                >
                  {cuisine}
                </span>
              ))}
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                {recipe.title}
              </h1>

              {recipe.summary && (
                <p className="max-w-[60ch] text-sm leading-relaxed text-ink-muted sm:text-base">
                  {recipe.summary}
                </p>
              )}
            </div>

            <dl className="flex flex-wrap gap-x-5 gap-y-2 border-y-2 border-bark/15 py-3 text-sm text-ink-muted">
              <div className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <dt className="sr-only">Recipe timing</dt>
                <dd className="font-medium text-ink">
                  {formatRecipeTiming(recipe.prepMinutes, recipe.cookMinutes) ??
                    "Time not listed"}
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <dt className="sr-only">Base servings</dt>
                <dd className="font-medium text-ink">
                  Base recipe: {baseServings}{" "}
                  {baseServings === 1 ? "serving" : "servings"}
                </dd>
              </div>
              {(authorName ||
                recipe.authorUsername ||
                recipe.authorAvatarUrl ||
                isPublic ||
                mode === "catalog") && (() => {
                const authorHref =
                  recipe.authorUsername &&
                  (isPublic ||
                    mode === "catalog" ||
                    recipe.source !== "saved_copy")
                    ? `/u/${recipe.authorUsername}`
                    : null;
                const authorDisplay =
                  authorName?.trim() ||
                  (recipe.authorUsername
                    ? `@${recipe.authorUsername}`
                    : "Community Chef");

                return (
                  <div>
                    <dt className="sr-only">Author</dt>
                    <dd className="flex flex-wrap items-center gap-2">
                      {recipe.source !== "curated" &&
                        (recipe.authorAvatarUrl || recipe.authorUsername) &&
                        (authorHref ? (
                          <Link
                            href={authorHref}
                            aria-label={`View ${authorDisplay}'s profile`}
                            className="inline-flex shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                          >
                            <UserAvatar
                              src={recipe.authorAvatarUrl}
                              displayName={authorDisplay}
                              size="sm"
                            />
                          </Link>
                        ) : (
                          <UserAvatar
                            src={recipe.authorAvatarUrl}
                            displayName={authorDisplay}
                            size="sm"
                            decorative
                          />
                        ))}
                      {authorHref ? (
                        <>
                          {authorName?.trim() ? (
                            <span>
                              By{" "}
                              <Link
                                href={authorHref}
                                className="font-semibold text-ink hover:text-primary hover:underline underline-offset-4"
                              >
                                {authorName.trim()}
                              </Link>
                            </span>
                          ) : (
                            <span>By Community Chef</span>
                          )}
                          <Link
                            href={authorHref}
                            className="font-semibold text-primary underline decoration-bark/40 underline-offset-4 hover:decoration-primary"
                          >
                            @{recipe.authorUsername}
                          </Link>
                        </>
                      ) : (
                        <span>
                          {getCatalogAttributionLabel({
                            source: recipe.source,
                            authorName,
                          })}
                        </span>
                      )}
                    </dd>
                  </div>
                );
              })()}
              {recipe.adaptedFrom && (
                <div>
                  <dt className="sr-only">Source attribution</dt>
                  <dd>
                    Adapted from{" "}
                    <Link
                      href={`/catalog/${recipe.adaptedFrom.id}`}
                      className="font-semibold text-ink underline underline-offset-4 hover:text-primary"
                    >
                      {recipe.adaptedFrom.title}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>

            {(recipe.dietTags.length > 0 ||
              (recipe.intolerances && recipe.intolerances.length > 0)) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                {recipe.dietTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink-muted">
                      Diets:
                    </span>
                    {recipe.dietTags.map((diet) => (
                      <span
                        key={diet}
                        className="rounded-sm border border-sage-deep/35 bg-sage-tint px-2 py-0.5 font-medium text-sage-deep"
                      >
                        {formatCatalogTagLabel(diet)}
                      </span>
                    ))}
                  </div>
                )}
                {recipe.intolerances && recipe.intolerances.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-ink-muted">
                      Contains:
                    </span>
                    {recipe.intolerances.map((allergen) => (
                      <span
                        key={allergen}
                        className="rounded-sm border border-bark/25 bg-honey/60 px-2 py-0.5 font-medium text-ink"
                      >
                        {formatCatalogTagLabel(allergen)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2.5 pt-1 print:hidden">
              {/* Primary Kitchen Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="sage"
                  disabled={sortedInstructions.length === 0}
                  onClick={() => setIsCookingMode(true)}
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Start Cooking
                </Button>

                {mode === "catalog" ? (
                  <>
                    <Button
                      type="button"
                      variant={savedRecipeId ? "secondary" : "default"}
                      aria-pressed={Boolean(savedRecipeId)}
                      disabled={isMutating}
                      onClick={() => void handleToggleCatalogSave()}
                    >
                      {savedRecipeId ? (
                        <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-4 w-4" aria-hidden="true" />
                      )}
                      {isMutating
                        ? "Updating..."
                        : savedRecipeId
                          ? "Saved in Cookbook"
                          : "Save to Cookbook"}
                    </Button>
                    {savedRecipeId && (
                      <Link
                        href={`/cookbook/${savedRecipeId}`}
                        className={buttonVariants({ variant: "outline" })}
                      >
                        View in Cookbook
                      </Link>
                    )}
                  </>
                ) : (
                  <>
                    <Link
                      href={`/cookbook/${recipe.id}/edit`}
                      className={buttonVariants({ variant: "default" })}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit Recipe
                    </Link>
                    {canPublish && (
                      <>
                        <Button
                          type="button"
                          variant={isPublic ? "secondary" : "outline"}
                          aria-pressed={isPublic}
                          disabled={isMutating}
                          onClick={() => void handleTogglePublished()}
                        >
                          <Globe className="h-4 w-4" aria-hidden="true" />
                          {isPublic
                            ? "Unpublish from Catalog"
                            : "Publish to Catalog"}
                        </Button>
                        {isPublic && (
                          <Link
                            href={`/catalog/${recipe.id}`}
                            className={buttonVariants({ variant: "outline" })}
                          >
                            View in Catalog
                          </Link>
                        )}
                      </>
                    )}
                  </>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  disabled={isMutating || recipe.ingredients.length === 0}
                  onClick={() => void handleAddToGroceryList()}
                >
                  <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                  Add to Grocery List
                </Button>
              </div>

              {/* Secondary Utility & Social Actions */}
              <div className="flex flex-wrap items-center gap-2 border-t border-bark/15 pt-2.5">
                {mode === "catalog" && isPublic && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isMutating}
                    onClick={() => void handlePinToTop3()}
                  >
                    Pin to Top 3
                  </Button>
                )}
                {mode === "cookbook" && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant={isFavorite ? "secondary" : "outline"}
                      aria-pressed={isFavorite}
                      disabled={isMutating}
                      onClick={() => void handleToggleFavorite()}
                    >
                      <Heart
                        className={
                          isFavorite ? "h-4 w-4 fill-crimson text-crimson" : "h-4 w-4"
                        }
                        aria-hidden="true"
                      />
                      {isFavorite ? "Favorited" : "Add to favorites"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isMutating}
                      onClick={() => void handleRemoveFromCookbook()}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Remove from Cookbook
                    </Button>
                  </>
                )}
                <Link
                  href={`/cookbook/new?variationOf=${encodeURIComponent(recipe.id)}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Duplicate as Variation
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => window.print()}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print
                </Button>
                <RecipeShareButton
                  recipe={{ ...recipe, isPublic }}
                  size="sm"
                  onPublished={(updated) => {
                    setIsPublic(Boolean(updated.isPublic));
                    if (updated.authorName) {
                      setAuthorName(updated.authorName);
                    }
                    pushSuccessToast("Published to Feed and copied link!");
                  }}
                  onNotify={pushSuccessToast}
                  onError={(message) => setFeedback({ kind: "error", message })}
                />
                {isPublic && (
                  <RecipeLikesButton
                    recipeId={recipe.id}
                    initialLikeCount={initialLikesSummary?.likeCount ?? 0}
                    initialLikedByMe={initialLikesSummary?.likedByMe ?? false}
                    initialLikedBy={initialLikesSummary?.likedBy}
                    isAuthenticated={isAuthenticated}
                    onAuthRequired={(message) =>
                      setFeedback({ kind: "auth", message })
                    }
                  />
                )}
              </div>
            </div>

            {feedback && feedback.kind !== "success" && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark bg-honey px-3.5 py-2.5 text-sm font-medium text-ink print:hidden"
              >
                <span>{feedback.message}</span>
                {feedback.kind === "auth" && (
                  <Link
                    href={signInHref}
                    className={buttonVariants({ size: "sm" })}
                  >
                    Sign in
                  </Link>
                )}
              </div>
            )}

            {feedback && feedback.kind === "success" && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-sm border-2 border-bark bg-sage-tint px-3.5 py-2.5 text-sm font-medium text-ink print:hidden"
              >
                <span>{feedback.message}</span>
                {feedback.actionHref && feedback.actionLabel && (
                  <Link
                    href={feedback.actionHref}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    {feedback.actionLabel}
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.35fr]">
        <div className="space-y-6">
          <Card surface="parchment">
            <CardHeader className="space-y-3 border-b-2 border-bark/15 bg-honey/45 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold leading-tight tracking-tight text-ink">
                  Ingredients
                </h2>
                <span className="text-xs font-medium text-ink-muted print:hidden">
                  {checkedCount} of {scaledIngredients.length} checked
                </span>
              </div>

              <p className="hidden text-sm font-medium text-ink-muted print:block">
                Printing for {targetServings}{" "}
                {targetServings === 1 ? "serving" : "servings"}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border-2 border-bark/25 bg-parchment-hi p-3 print:hidden">
                <Label
                  htmlFor="recipe-servings-input"
                  className="text-sm font-medium"
                >
                  Servings
                </Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 sm:h-9 sm:w-9"
                    aria-label="Decrease servings"
                    disabled={targetServings <= MIN_SERVINGS}
                    onClick={() =>
                      setTargetServings((prev) => clampServings(prev - 1))
                    }
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Input
                    id="recipe-servings-input"
                    type="number"
                    min={MIN_SERVINGS}
                    max={MAX_SERVINGS}
                    value={targetServings}
                    onChange={handleServingsInputChange}
                    aria-label="Servings"
                    className="w-16 text-center sm:min-h-9 sm:h-9"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-11 w-11 sm:h-9 sm:w-9"
                    aria-label="Increase servings"
                    disabled={targetServings >= MAX_SERVINGS}
                    onClick={() =>
                      setTargetServings((prev) => clampServings(prev + 1))
                    }
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  {isScaled && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="px-2.5 text-xs"
                      onClick={() => setTargetServings(baseServings)}
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reset
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-3 pt-4">
              {scaledIngredients.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  No ingredients listed for this Recipe.
                </p>
              ) : (
                <ul className="divide-y divide-bark/10">
                  {scaledIngredients.map((ingredient, index) => {
                    const checked = checkedIndices.has(index);
                    const amountText = [
                      formatCulinaryAmount(
                        ingredient.scaledAmount,
                        ingredient.unit,
                      ),
                      ingredient.unit,
                    ]
                      .filter(Boolean)
                      .join(" ");
                    const labelText = amountText
                      ? `${amountText} ${ingredient.name}`
                      : ingredient.name;

                    return (
                      <li key={`${ingredient.name}-${index}`}>
                        <label
                          className={cn(
                            "flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 py-2 text-sm transition-colors hover:bg-honey/40 sm:min-h-0",
                            checked ? "text-ink-muted line-through" : "text-ink",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleIngredient(index)}
                            className="mt-0.5 h-4 w-4 rounded border-bark accent-sage print:hidden"
                          />
                          <span>{labelText}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}

              {checkedCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="print:hidden"
                  onClick={() => setCheckedIndices(new Set())}
                >
                  Clear checked items
                </Button>
              )}
            </CardContent>
          </Card>

          <section aria-labelledby="nutrition-heading">
            <Card surface="parchment">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b-2 border-bark/15 bg-honey/45 pb-3">
                <h2
                  id="nutrition-heading"
                  className="font-display text-xl font-bold leading-tight tracking-tight text-ink"
                >
                  Nutrition per serving
                </h2>
                {nutrition && (
                  <Badge variant="outline" className="uppercase">
                    {nutrition.source}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="pt-4">
                {nutrition ? (
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-sm border-2 border-bark/25 bg-parchment-hi p-3">
                      <dt className="text-xs font-medium text-ink-muted">Calories</dt>
                      <dd className="font-display text-lg font-bold text-ink">
                        {nutrition.calories} kcal
                      </dd>
                    </div>
                    <div className="rounded-sm border-2 border-bark/25 bg-parchment-hi p-3">
                      <dt className="text-xs font-medium text-ink-muted">Protein</dt>
                      <dd className="font-display text-lg font-bold text-ink">
                        {nutrition.proteinG}g
                      </dd>
                    </div>
                    <div className="rounded-sm border-2 border-bark/25 bg-parchment-hi p-3">
                      <dt className="text-xs font-medium text-ink-muted">Carbs</dt>
                      <dd className="font-display text-lg font-bold text-ink">
                        {nutrition.carbsG}g
                      </dd>
                    </div>
                    <div className="rounded-sm border-2 border-bark/25 bg-parchment-hi p-3">
                      <dt className="text-xs font-medium text-ink-muted">Fat</dt>
                      <dd className="font-display text-lg font-bold text-ink">
                        {nutrition.fatG}g
                      </dd>
                    </div>
                    <div className="rounded-sm border-2 border-bark/25 bg-parchment-hi p-3">
                      <dt className="text-xs font-medium text-ink-muted">Sugar</dt>
                      <dd className="font-display text-lg font-bold text-ink">
                        {nutrition.sugarG}g
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Per-serving nutrition data is not available for this Recipe.
                  </p>
                )}
              </CardContent>
            </Card>
          </section>
        </div>

        <Card surface="default">
          <CardHeader className="border-b-2 border-bark/15 bg-honey/45 pb-4">
            <h2 className="font-display text-xl font-bold leading-tight tracking-tight text-ink">
              Instructions
            </h2>
          </CardHeader>
          <CardContent className="pt-4">
            {sortedInstructions.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No preparation steps provided.
              </p>
            ) : (
              <ol
                aria-label="Cooking instructions"
                className="space-y-3.5"
              >
                {sortedInstructions.map((step, index) => {
                  const stepIngredients = matchStepIngredients(
                    step.text,
                    scaledIngredients,
                  );

                  return (
                    <li
                      key={`${step.stepNumber}-${index}`}
                      className="flex gap-3.5 rounded-sm border-2 border-bark/20 bg-parchment/70 p-4 break-inside-avoid"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border-2 border-bark bg-honey font-pixel text-xs font-bold text-ink">
                        {step.stepNumber}
                      </span>
                      <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
                        <p className="text-sm leading-relaxed text-ink">
                          {step.text}
                        </p>
                        {stepIngredients.length > 0 && (
                          <div
                            role="group"
                            aria-label={`Step ${step.stepNumber} ingredients`}
                            className="flex flex-wrap gap-1.5"
                          >
                            {stepIngredients.map((item) => (
                              <span
                                key={`${item.index}-${item.name}`}
                                className="inline-flex items-center rounded-sm border border-bark/25 bg-parchment-hi px-2.5 py-0.5 text-xs font-medium text-ink"
                              >
                                {item.displayLabel}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
      <PrivateKitchenLogPanel
        recipeId={recipe.id}
        isAuthenticated={isAuthenticated}
        signInHref={signInHref}
        privateNote={privateNote}
        onPrivateNoteChange={setPrivateNote}
        cookLogs={cookLogs}
        onCookLogsChange={setCookLogs}
        onAuthError={(message) => setFeedback({ kind: "auth", message })}
        onSuccessToast={pushSuccessToast}
      />
      {isPublic && (
        <RecipeCommentsPanel
          recipeId={recipe.id}
          initialComments={initialComments}
          isAuthenticated={isAuthenticated}
          currentUserId={currentUserId}
          currentUsername={currentUsername}
          isRecipeOwner={isRecipeOwner}
          signInHref={signInHref}
        />
      )}
      {sortedInstructions.length > 0 && isPastHero && !isCookingMode && (
        <div
          role="region"
          aria-label="Quick cooking action"
          className="fixed inset-x-0 bottom-[calc(3.375rem+env(safe-area-inset-bottom))] z-20 border-t-2 border-bark bg-honey/95 px-4 py-2.5 shadow-[0_-3px_0_0_rgba(74,31,10,0.16)] backdrop-blur-sm lg:hidden print:hidden"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <span className="min-w-0 flex-1 truncate font-display text-sm font-bold text-ink">
              {recipe.title}
            </span>
            <Button
              type="button"
              variant="sage"
              className="shrink-0"
              onClick={() => setIsCookingMode(true)}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Start Cooking
            </Button>
          </div>
        </div>
      )}
      <div className="print:hidden">
        <ToastRegion
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((item) => item.id !== id))
          }
        />
      </div>
      {isCookingMode && sortedInstructions.length > 0 && (
        <CookingModeOverlay
          recipeTitle={recipe.title}
          instructions={sortedInstructions}
          scaledIngredients={scaledIngredients}
          targetServings={targetServings}
          onChangeServings={setTargetServings}
          checkedIndices={checkedIndices}
          onToggleIngredient={toggleIngredient}
          onClearChecked={() => setCheckedIndices(new Set())}
          onCookedIt={isAuthenticated ? handleQuickCookedIt : undefined}
          onClose={() => setIsCookingMode(false)}
        />
      )}
    </article>
  );
}
