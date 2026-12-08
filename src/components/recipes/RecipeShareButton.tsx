"use client";

import * as React from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Recipe } from "@/lib/domain/types";
import { canPublishRecipeSource } from "@/lib/recipes/cookbook";
import { setCookbookPublishedRequest } from "@/lib/recipes/cookbook-client";
import { formatRecipeShareText } from "@/lib/recipes/social";

export interface RecipeShareButtonProps {
  recipe: Recipe;
  onPublished?: (updatedRecipe: Recipe) => void;
  onNotify?: (message: string) => void;
  onError?: (message: string) => void;
  size?: "sm" | "default";
  variant?: "outline" | "ghost" | "secondary";
}

async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function RecipeShareButton({
  recipe,
  onPublished,
  onNotify,
  onError,
  size = "default",
  variant = "outline",
}: RecipeShareButtonProps) {
  const recipeKey = `${recipe.id}:${recipe.isPublic}`;
  const [prevRecipeKey, setPrevRecipeKey] = React.useState(recipeKey);
  const [isPromptOpen, setIsPromptOpen] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);

  if (recipeKey !== prevRecipeKey) {
    setPrevRecipeKey(recipeKey);
    setIsPromptOpen(false);
    setStatusMessage(null);
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const publicUrl = `${origin}/catalog/${recipe.id}`;

  function announceSuccess(message: string) {
    setStatusMessage(message);
    onNotify?.(message);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === message ? null : prev));
    }, 2500);
  }

  async function handleShareClick() {
    if (recipe.isPublic) {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share({ title: recipe.title, url: publicUrl });
          announceSuccess("Shared recipe link.");
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          // Fall through to clipboard copy when Web Share fails
        }
      }
      const copied = await copyToClipboard(publicUrl);
      if (copied) {
        announceSuccess("Copied public recipe link.");
      } else {
        onError?.("Could not access clipboard. Copy URL from your address bar.");
      }
      return;
    }

    if (canPublishRecipeSource(recipe.source)) {
      setIsPromptOpen((prev) => !prev);
      return;
    }

    const formatted = formatRecipeShareText(recipe, origin);
    const copied = await copyToClipboard(formatted);
    if (copied) {
      announceSuccess("Copied recipe text to clipboard.");
    } else {
      onError?.("Could not access clipboard.");
    }
  }

  async function handlePublishAndCopy() {
    setIsBusy(true);
    const res = await setCookbookPublishedRequest(recipe.id, true);
    setIsBusy(false);

    if (!res.ok) {
      onError?.(res.message);
      return;
    }

    setIsPromptOpen(false);
    onPublished?.(res.data.recipe);
    const copied = await copyToClipboard(publicUrl);
    announceSuccess(
      copied
        ? "Published to Feed and copied link!"
        : "Published to Feed!",
    );
  }

  async function handleCopyPrivateText() {
    setIsPromptOpen(false);
    const formatted = formatRecipeShareText(recipe, origin);
    const copied = await copyToClipboard(formatted);
    if (copied) {
      announceSuccess("Copied recipe text (kept private).");
    } else {
      onError?.("Could not access clipboard.");
    }
  }

  return (
    <div className="relative inline-flex items-center gap-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={isBusy}
        aria-label="Share"
        aria-expanded={isPromptOpen ? "true" : undefined}
        onClick={() => void handleShareClick()}
      >
        {statusMessage ? (
          <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
        ) : (
          <Share2 className="h-4 w-4" aria-hidden="true" />
        )}
        {statusMessage ? "Copied" : "Share"}
      </Button>

      {isPromptOpen && (
        <div
          role="dialog"
          aria-label="Share private recipe"
          className="space-y-2 rounded-lg border border-border bg-card p-3 shadow-lg max-sm:fixed max-sm:inset-x-4 max-sm:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-sm:z-50 max-sm:w-auto sm:absolute sm:left-0 sm:top-full sm:z-30 sm:mt-2 sm:w-72 sm:max-w-[calc(100vw-2rem)]"
        >
          <p className="text-xs font-medium text-muted-foreground">
            This recipe is currently private. How would you like to share it?
          </p>
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isBusy}
              onClick={() => void handlePublishAndCopy()}
            >
              Publish to Feed &amp; Copy Link
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBusy}
              onClick={() => void handleCopyPrivateText()}
            >
              Copy Recipe Text (Keep Private)
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
