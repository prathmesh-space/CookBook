"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  ChefHat,
  Clock,
  Loader2,
  Sparkles,
  Users,
} from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
      <div className="grid gap-8 lg:grid-cols-[minmax(300px,380px)_1fr]">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-primary">
            <Sparkles className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              AI Chef
            </span>
          </div>
          <CardTitle className="text-xl">Generate a personalized Recipe</CardTitle>
          <CardDescription>
            Uses your Cookbook inspirations, pantry ingredients, and nutrition targets.
          </CardDescription>
        </CardHeader>
        <CardContent>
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
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label
                    htmlFor="ai-max-calories"
                    className="text-xs text-muted-foreground"
                  >
                    Max calories
                  </Label>
                  <Input
                    id="ai-max-calories"
                    type="number"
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
                <div className="space-y-1">
                  <Label
                    htmlFor="ai-min-protein"
                    className="text-xs text-muted-foreground"
                  >
                    Min protein (g)
                  </Label>
                  <Input
                    id="ai-min-protein"
                    type="number"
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
                <div className="space-y-1">
                  <Label
                    htmlFor="ai-max-carbs"
                    className="text-xs text-muted-foreground"
                  >
                    Max carbs (g)
                  </Label>
                  <Input
                    id="ai-max-carbs"
                    type="number"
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
                <div className="space-y-1">
                  <Label
                    htmlFor="ai-max-fat"
                    className="text-xs text-muted-foreground"
                  >
                    Max fat (g)
                  </Label>
                  <Input
                    id="ai-max-fat"
                    type="number"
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
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {errorMessage}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={generating}>
              {generating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generating Recipe...
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generate Recipe
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div>
        {!draft ? (
          <Card className="flex h-full min-h-[360px] flex-col items-center justify-center border-dashed p-8 text-center">
            <ChefHat className="mb-3 h-10 w-10 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Ready when you are</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Choose a Meal Slot and optional pantry ingredients or macro
              targets, then click Generate Recipe to craft a new dish with
              USDA nutrition.
            </p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="relative h-64 w-full">
              <RecipeCoverImage src={draft.imageUrl} alt={draft.title} />
            </div>
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="secondary">AI Chef Draft</Badge>
                    {draft.mealSlots.map((slot) => (
                      <Badge key={slot} variant="outline">
                        {MEAL_SLOT_LABELS[slot]}
                      </Badge>
                    ))}
                    {draft.dietTags.map((tag) => (
                      <Badge key={tag} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {draft.title}
                  </h2>
                  {draft.summary && (
                    <p className="text-sm text-muted-foreground">
                      {draft.summary}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {savedRecipe ? (
                    <Link
                      href={`/cookbook/${savedRecipe.id}`}
                      className={buttonVariants({ variant: "default" })}
                    >
                      <Check className="mr-2 h-4 w-4" />
                      View in Cookbook
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSaveToCookbook}
                      disabled={saving}
                    >
                      {saving ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="mr-2 h-4 w-4" />
                          Save to Cookbook
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>

              <div className="rounded-md bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">
                  Why this fits:{" "}
                </span>
                {draft.inspirationReasoning}
              </div>

              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4" />
                  {draft.servings} servings
                </span>
                {(() => {
                  const timingLabel = formatRecipeTiming(
                    draft.prepMinutes,
                    draft.cookMinutes,
                  );
                  return timingLabel ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4" />
                      {timingLabel}
                    </span>
                  ) : null;
                })()}
                {draft.nutritionPerServing && (
                  <span className="font-medium text-foreground">
                    {draft.nutritionPerServing.calories} kcal ·{" "}
                    {draft.nutritionPerServing.proteinG}g P ·{" "}
                    {draft.nutritionPerServing.carbsG}g C ·{" "}
                    {draft.nutritionPerServing.fatG}g F (USDA)
                  </span>
                )}
              </div>
            </CardHeader>

            <CardContent className="grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="mb-3 font-semibold">Ingredients</h3>
                <ul className="space-y-2 text-sm">
                  {draft.ingredients.map((item, idx) => (
                    <li
                      key={`${item.name}-${idx}`}
                      className="flex justify-between border-b border-border/50 pb-1"
                    >
                      <span>{item.name}</span>
                      <span className="text-muted-foreground">
                        {item.amount} {item.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="mb-3 font-semibold">Instructions</h3>
                <ol className="space-y-3 text-sm">
                  {draft.instructions.map((step) => (
                    <li key={step.stepNumber} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {step.stepNumber}
                      </span>
                      <span>{step.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
    </>
  );
}
