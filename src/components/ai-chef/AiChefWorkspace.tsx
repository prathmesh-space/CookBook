"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  Clock,
  Loader2,
  Users,
} from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Button, buttonVariants } from "@/components/ui/button";
import { SectionPixelIcon } from "@/components/ui/SectionPixelIcon";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToastRegion, useToastQueue } from "@/components/ui/toast";
import type { MealSlot, Recipe } from "@/lib/domain/types";
import type {
  AiChefRecipeDraft,
  AiChefRequestInput,
} from "@/lib/recipes/ai-chef";
import { MEAL_SLOT_LABELS, MEAL_SLOTS } from "@/lib/recipes/catalog";
import { formatRecipeTiming } from "@/lib/recipes/timing";
import {
  requestAiChefRecommendation,
  saveAiRecipeRequest,
} from "@/lib/recipes/cookbook-client";

const DIETARY_SUGGESTIONS = [
  "vegetarian",
  "vegan",
  "gluten-free",
  "dairy-free",
  "high-protein",
] as const;

export interface AiChefWorkspaceProps {
  initialDietaryPreferences?: string[];
}

function parseMacroInput(
  raw: string,
  label: string,
): { ok: true; value: number | undefined } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: undefined };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      ok: false,
      message: `${label} must be 0 or greater.`,
    };
  }
  return { ok: true, value: parsed };
}

export function AiChefWorkspace({
  initialDietaryPreferences = [],
}: AiChefWorkspaceProps) {
  const { toasts, pushToast, dismissToast } = useToastQueue();

  const [mealSlot, setMealSlot] = React.useState<MealSlot>("dinner");
  const [pantryText, setPantryText] = React.useState("");
  const [dietTags, setDietTags] = React.useState<string[]>(() =>
    initialDietaryPreferences.map((tag) => tag.trim().toLowerCase()).filter(Boolean),
  );
  const [macroInputs, setMacroInputs] = React.useState({
    maxCalories: "",
    minProteinG: "",
    maxCarbsG: "",
    maxFatG: "",
  });

  const [generating, setGenerating] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<AiChefRecipeDraft | null>(null);
  const [savedRecipe, setSavedRecipe] = React.useState<Recipe | null>(null);

  const toggleDietTag = (tag: string) => {
    setDietTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const handleGenerate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const parsedCalories = parseMacroInput(macroInputs.maxCalories, "Max calories");
    const parsedProtein = parseMacroInput(macroInputs.minProteinG, "Min protein");
    const parsedCarbs = parseMacroInput(macroInputs.maxCarbsG, "Max carbs");
    const parsedFat = parseMacroInput(macroInputs.maxFatG, "Max fat");

    const invalidMacro = [
      parsedCalories,
      parsedProtein,
      parsedCarbs,
      parsedFat,
    ].find((item) => !item.ok);
    if (invalidMacro && !invalidMacro.ok) {
      setErrorMessage(invalidMacro.message);
      return;
    }

    setGenerating(true);
    setSavedRecipe(null);

    const pantryIngredients = pantryText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const macroTargets = {
      maxCalories: parsedCalories.ok ? parsedCalories.value : undefined,
      minProteinG: parsedProtein.ok ? parsedProtein.value : undefined,
      maxCarbsG: parsedCarbs.ok ? parsedCarbs.value : undefined,
      maxFatG: parsedFat.ok ? parsedFat.value : undefined,
    };
    const hasMacroTargets = Object.values(macroTargets).some(
      (value) => value !== undefined,
    );

    const payload: AiChefRequestInput = {
      mealSlot,
      pantryIngredients,
      dietTags,
      ...(hasMacroTargets ? { macroTargets } : {}),
    };

    const result = await requestAiChefRecommendation(payload);
    setGenerating(false);

    if (!result.ok) {
      setErrorMessage(result.message);
      return;
    }

    setDraft(result.data.recipe);
  };

  const handleSaveToCookbook = async () => {
    if (!draft || saving || savedRecipe) return;
    setSaving(true);
    setErrorMessage(null);

    const result = await saveAiRecipeRequest({
      title: draft.title,
      summary: draft.summary,
      cuisines: draft.cuisines,
      mealSlots: draft.mealSlots,
      dietTags: draft.dietTags,
      intolerances: draft.intolerances,
      servings: draft.servings,
      prepMinutes: draft.prepMinutes,
      cookMinutes: draft.cookMinutes,
      imageUrl: draft.imageUrl,
      ingredients: draft.ingredients,
      instructions: draft.instructions,
      nutritionPerServing: draft.nutritionPerServing,
    });
    setSaving(false);

    if (!result.ok) {
      setErrorMessage(result.message);
      pushToast("error", result.message);
      return;
    }

    setSavedRecipe(result.data.recipe);
    pushToast(
      "success",
      `Saved "${result.data.recipe.title}" to your Cookbook.`,
    );
  };

  return (
    <>
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      <div className="grid gap-6 lg:grid-cols-[minmax(300px,380px)_1fr]">
      <Card surface="parchment" className="min-w-0">
        <CardHeader className="border-b-2 border-bark/15 bg-honey/45 pb-4">
          <CardTitle className="font-display text-xl">
            Generate a personalized Recipe
          </CardTitle>
          <CardDescription>
            Uses your Cookbook inspirations, pantry ingredients, and nutrition targets.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          <form onSubmit={handleGenerate} className="space-y-5">
            <div className="space-y-2">
              <Label>Meal Slot</Label>
              <div className="grid grid-cols-2 gap-2">
                {MEAL_SLOTS.map((slot) => {
                  const active = mealSlot === slot;
                  return (
                    <Button
                      key={slot}
                      type="button"
                      variant={active ? "default" : "outline"}
                      size="sm"
                      onClick={() => setMealSlot(slot)}
                      aria-pressed={active}
                    >
                      {MEAL_SLOT_LABELS[slot]}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-pantry-ingredients">
                Pantry ingredients (comma-separated)
              </Label>
              <Input
                id="ai-pantry-ingredients"
                placeholder="e.g., chickpeas, spinach, lemon"
                value={pantryText}
                onChange={(e) => setPantryText(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Dietary tags</Label>
              <div className="flex flex-wrap gap-2">
                {Array.from(new Set([...DIETARY_SUGGESTIONS, ...dietTags])).map((tag) => {
                  const active = dietTags.includes(tag);
                  return (
                    <Button
                      key={tag}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      onClick={() => toggleDietTag(tag)}
                      aria-pressed={active}
                    >
                      {tag}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Macro targets per serving (optional)</Label>
              <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <Label
                    htmlFor="ai-max-calories"
                    className="text-xs text-muted-foreground"
                  >
                    Max calories
                  </Label>
                  <Input
                    id="ai-max-calories"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="550"
                    value={macroInputs.maxCalories}
                    onChange={(e) =>
                      setMacroInputs((prev) => ({
                        ...prev,
                        maxCalories: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label
                    htmlFor="ai-min-protein"
                    className="text-xs text-muted-foreground"
                  >
                    Min protein (g)
                  </Label>
                  <Input
                    id="ai-min-protein"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="25"
                    value={macroInputs.minProteinG}
                    onChange={(e) =>
                      setMacroInputs((prev) => ({
                        ...prev,
                        minProteinG: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label
                    htmlFor="ai-max-carbs"
                    className="text-xs text-muted-foreground"
                  >
                    Max carbs (g)
                  </Label>
                  <Input
                    id="ai-max-carbs"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="50"
                    value={macroInputs.maxCarbsG}
                    onChange={(e) =>
                      setMacroInputs((prev) => ({
                        ...prev,
                        maxCarbsG: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label
                    htmlFor="ai-max-fat"
                    className="text-xs text-muted-foreground"
                  >
                    Max fat (g)
                  </Label>
                  <Input
                    id="ai-max-fat"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="20"
                    value={macroInputs.maxFatG}
                    onChange={(e) =>
                      setMacroInputs((prev) => ({
                        ...prev,
                        maxFatG: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-sm border-2 border-bark bg-honey px-3 py-2 text-sm font-medium text-crimson"
              >
                {errorMessage}
              </div>
            )}

            <Button type="submit" variant="sage" className="w-full" disabled={generating}>
              {generating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating Recipe...
                </>
              ) : (
                <>
                  <SectionPixelIcon section="ai-chef" className="mr-2 h-4 w-4" />
                  Generate Recipe
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="min-w-0">
        {!draft ? (
          <Card
            surface="pinned"
            className="flex h-full min-h-[380px] flex-col items-center justify-center p-8 text-center"
          >
            <span
              aria-hidden="true"
              className="absolute right-3 top-3 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
            />
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-sm border-2 border-bark bg-honey text-ink">
              <SectionPixelIcon section="ai-chef" className="h-7 w-7" />
            </div>
            <h2 className="font-display text-2xl font-bold text-ink">
              Ready when you are
            </h2>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-muted">
              Choose a Meal Slot and optional pantry ingredients or macro
              targets, then click Generate Recipe to craft a new dish with
              USDA nutrition.
            </p>
          </Card>
        ) : (
          <Card surface="pinned" className="p-4 sm:p-5 space-y-5">
            <span
              aria-hidden="true"
              className="absolute right-3 top-3 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
            />
            <div className="relative h-64 w-full overflow-hidden rounded-sm border-2 border-bark bg-sand-slot">
              <RecipeCoverImage src={draft.imageUrl} alt={draft.title} />
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 pr-4">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                    {draft.title}
                  </h2>
                  {draft.summary && (
                    <p className="max-w-[65ch] text-sm leading-relaxed text-ink-muted">
                      {draft.summary}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {savedRecipe ? (
                    <Link
                      href={`/cookbook/${savedRecipe.id}`}
                      className={buttonVariants({ variant: "sage" })}
                    >
                      <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                      View in Cookbook
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      variant="default"
                      onClick={handleSaveToCookbook}
                      disabled={saving}
                    >
                      {saving ? (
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
                  )}
                </div>
              </div>

              <div className="rounded-sm border-2 border-bark/25 bg-honey/65 px-3.5 py-2.5 text-sm text-ink-muted">
                <span className="font-semibold text-ink">
                  Why this fits:{" "}
                </span>
                {draft.inspirationReasoning}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5 rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
                  <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {draft.servings} servings
                </span>
                {(() => {
                  const timingLabel = formatRecipeTiming(
                    draft.prepMinutes,
                    draft.cookMinutes,
                  );
                  return timingLabel ? (
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
                      <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {timingLabel}
                    </span>
                  ) : null;
                })()}
                {draft.nutritionPerServing && (
                  <span className="inline-flex items-center rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
                    {draft.nutritionPerServing.calories} kcal ·{" "}
                    {draft.nutritionPerServing.proteinG}g P ·{" "}
                    {draft.nutritionPerServing.carbsG}g C ·{" "}
                    {draft.nutritionPerServing.fatG}g F (USDA)
                  </span>
                )}
              </div>
            </div>

            <div className="grid gap-6 border-t-2 border-bark/15 pt-5 md:grid-cols-2">
              <div className="rounded-sm border-2 border-bark/20 bg-parchment/60 p-4">
                <h3 className="mb-3 font-display text-lg font-bold text-ink">
                  Ingredients
                </h3>
                <ul className="space-y-2 text-sm">
                  {draft.ingredients.map((item, idx) => (
                    <li
                      key={`${item.name}-${idx}`}
                      className="flex items-baseline justify-between gap-2 border-b border-bark/15 pb-1.5"
                    >
                      <span className="min-w-0 break-words font-medium text-ink">
                        {item.name}
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-ink-muted">
                        {item.amount} {item.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-sm border-2 border-bark/20 bg-parchment/60 p-4">
                <h3 className="mb-3 font-display text-lg font-bold text-ink">
                  Instructions
                </h3>
                <ol className="space-y-3 text-sm">
                  {draft.instructions.map((step) => (
                    <li key={step.stepNumber} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border-2 border-bark bg-honey font-pixel text-xs font-bold text-ink">
                        {step.stepNumber}
                      </span>
                      <span className="leading-relaxed text-ink">{step.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Card>
        )}
      </div>
    </div>
    </>
  );
}
