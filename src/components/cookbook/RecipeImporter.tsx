"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookmarkPlus,
  Clock,
  FileText,
  Globe,
  Loader2,
  Pencil,
  Users,
} from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildLoginRedirectUrl } from "@/lib/auth/routes";
import { formatCulinaryAmount } from "@/lib/recipes/scaling";
import {
  COOKBOOK_IMPORT_DRAFT_STORAGE_KEY,
  importRecipeRequest,
  saveImportedRecipeRequest,
  type ImportRecipeResponsePayload,
} from "@/lib/recipes/cookbook-client";
import { formatRecipeTiming } from "@/lib/recipes/timing";
import { cn } from "@/lib/utils";

type ImportTab = "url" | "text";

export function RecipeImporter() {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<ImportTab>("url");
  const [urlInput, setUrlInput] = React.useState("");
  const [textInput, setTextInput] = React.useState("");
  const [sourceUrlNote, setSourceUrlNote] = React.useState<string | null>(null);
  const [isExtracting, setIsExtracting] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = React.useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = React.useState(false);
  const [result, setResult] = React.useState<ImportRecipeResponsePayload | null>(null);

  async function handleUrlSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMessage("Enter a recipe URL to import.");
      return;
    }

    setIsExtracting(true);
    setErrorMessage(null);
    setFallbackNotice(null);
    setRequiresAuth(false);

    const res = await importRecipeRequest({ mode: "url", url: trimmed });
    setIsExtracting(false);

    if (!res.ok) {
      if (res.unauthorized) {
        setRequiresAuth(true);
        setErrorMessage(res.message);
        return;
      }
      if (res.code === "fetch_blocked") {
        setSourceUrlNote(trimmed);
        setActiveTab("text");
        setFallbackNotice(res.message);
        return;
      }
      setErrorMessage(res.message);
      return;
    }

    setResult(res.data);
  }

  async function handleTextSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) {
      setErrorMessage("Paste the recipe text to extract.");
      return;
    }

    setIsExtracting(true);
    setErrorMessage(null);
    setRequiresAuth(false);

    const res = await importRecipeRequest({
      mode: "text",
      text: trimmed,
      sourceUrl: sourceUrlNote || (urlInput.trim() || null),
    });
    setIsExtracting(false);

    if (!res.ok) {
      if (res.unauthorized) setRequiresAuth(true);
      setErrorMessage(res.message);
      return;
    }

    setResult(res.data);
  }

  async function handleSaveToCookbook() {
    if (!result) return;
    setIsSaving(true);
    setErrorMessage(null);

    const saved = await saveImportedRecipeRequest(result.draft);
    setIsSaving(false);

    if (!saved.ok) {
      if (saved.unauthorized) setRequiresAuth(true);
      setErrorMessage(saved.message);
      return;
    }

    router.push(`/cookbook/${saved.data.recipe.id}`);
  }

  function handleEditDraft() {
    if (!result) return;
    try {
      window.sessionStorage.setItem(
        COOKBOOK_IMPORT_DRAFT_STORAGE_KEY,
        JSON.stringify({ ...result.draft, source: "imported" }),
      );
    } catch {
      // Ignore storage quota issues and still navigate
    }
    router.push("/cookbook/new?from=import");
  }

  const timingSummary = result
    ? formatRecipeTiming(result.draft.prepMinutes, result.draft.cookMinutes)
    : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/cookbook"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 sm:min-h-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Cookbook
          </Link>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-stone-900">
            Import Recipe
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Clip a recipe from a food-blog URL or paste recipe text directly. Imported recipes stay private to your Cookbook.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div
            role="tablist"
            aria-label="Import method"
            className="inline-flex w-full flex-wrap rounded-xl border border-stone-200 bg-stone-100 p-1 sm:w-fit"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "url"}
              onClick={() => {
                setActiveTab("url");
                setErrorMessage(null);
              }}
              className={cn(
                "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors sm:min-h-9 sm:flex-initial",
                activeTab === "url"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900",
              )}
            >
              <Globe className="h-4 w-4" aria-hidden="true" />
              From URL
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "text"}
              onClick={() => {
                setActiveTab("text");
                setErrorMessage(null);
              }}
              className={cn(
                "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors sm:min-h-9 sm:flex-initial",
                activeTab === "text"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900",
              )}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Paste Text
            </button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {fallbackNotice && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              {fallbackNotice}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <p>{errorMessage}</p>
              {requiresAuth && (
                <Link
                  href={buildLoginRedirectUrl("/cookbook/import")}
                  className="mt-2 inline-block font-semibold underline"
                >
                  Sign in to continue
                </Link>
              )}
            </div>
          )}

          {activeTab === "url" ? (
            <form onSubmit={handleUrlSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="import-recipe-url">Recipe URL</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="import-recipe-url"
                    type="url"
                    placeholder="https://example.com/recipes/weeknight-pasta"
                    value={urlInput}
                    onChange={(event) => setUrlInput(event.target.value)}
                    disabled={isExtracting}
                  />
                  <Button type="submit" disabled={isExtracting}>
                    {isExtracting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                        Importing...
                      </>
                    ) : (
                      "Import from URL"
                    )}
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleTextSubmit} className="space-y-3">
              {sourceUrlNote && (
                <p className="break-words text-xs text-stone-500">
                  Source URL preserved:{" "}
                  <span className="break-all font-medium text-stone-700">
                    {sourceUrlNote}
                  </span>
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="import-recipe-text">Paste Recipe Text</Label>
                <textarea
                  id="import-recipe-text"
                  rows={8}
                  value={textInput}
                  onChange={(event) => setTextInput(event.target.value)}
                  disabled={isExtracting}
                  placeholder="Paste the recipe title, ingredients list, and cooking instructions here..."
                  className="min-h-11 w-full rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:text-sm"
                />
              </div>
              <Button type="submit" disabled={isExtracting}>
                {isExtracting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    Extracting...
                  </>
                ) : (
                  "Extract Recipe"
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card className="overflow-hidden border-emerald-200/80">
          <CardHeader className="border-b border-stone-100 bg-stone-50/60">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">Imported Draft</Badge>
                  <Badge variant="secondary">
                    {result.extractionMethod === "json_ld"
                      ? "Structured JSON-LD"
                      : "AI Extracted"}
                  </Badge>
                </div>
                <h2 className="font-display text-2xl font-semibold text-stone-900">
                  {result.draft.title}
                </h2>
                {result.draft.summary && (
                  <CardDescription>{result.draft.summary}</CardDescription>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleEditDraft}
                  disabled={isSaving}
                >
                  <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                  Edit Draft
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveToCookbook}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                      Save to Cookbook
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6 pt-6">
            {result.draft.imageUrl && (
              <div className="overflow-hidden rounded-2xl border border-stone-200">
                <RecipeCoverImage
                  src={result.draft.imageUrl}
                  alt={result.draft.title}
                  className="h-56 w-full object-cover"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 text-sm text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-4 w-4 text-stone-400" aria-hidden="true" />
                {result.draft.servings} servings
              </span>
              {timingSummary && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-stone-400" aria-hidden="true" />
                  {timingSummary}
                </span>
              )}
              {result.draft.nutritionPerServing && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                  {Math.round(result.draft.nutritionPerServing.calories)} kcal / serving
                </span>
              )}
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
                  Ingredients ({result.draft.ingredients.length})
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-stone-700">
                  {result.draft.ingredients.map((ing, idx) => (
                    <li key={`${ing.name}-${idx}`} className="flex gap-2">
                      <span className="font-medium text-stone-900">
                        {formatCulinaryAmount(ing.amount)}
                        {ing.unit ? ` ${ing.unit}` : ""}
                      </span>
                      <span>{ing.name}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
                  Instructions ({result.draft.instructions.length})
                </h3>
                <ol className="mt-3 space-y-3 text-sm text-stone-700">
                  {result.draft.instructions.map((step, idx) => (
                    <li key={idx} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-stone-100 text-xs font-semibold text-stone-700">
                        {step.stepNumber ?? idx + 1}
                      </span>
                      <span>{step.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
