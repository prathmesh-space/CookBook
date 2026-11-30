"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Minus, Plus, RotateCcw, Users } from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Recipe } from "@/lib/domain/types";
import {
  formatCatalogTagLabel,
  MEAL_SLOT_LABELS,
} from "@/lib/recipes/catalog";
import {
  clampServings,
  MAX_SERVINGS,
  MIN_SERVINGS,
  scaleIngredients,
} from "@/lib/recipes/scaling";
import { cn } from "@/lib/utils";

export interface RecipeDetailViewProps {
  recipe: Recipe;
  backHref?: string;
  backLabel?: string;
}

export function RecipeDetailView({
  recipe,
  backHref = "/catalog",
  backLabel = "Back to Catalog",
}: RecipeDetailViewProps) {
  const baseServings = clampServings(recipe.servings);
  const [targetServings, setTargetServings] = React.useState<number>(baseServings);
  const [checkedIndices, setCheckedIndices] = React.useState<Set<number>>(
    () => new Set(),
  );

  const scaledIngredients = React.useMemo(
    () => scaleIngredients(recipe.ingredients, baseServings, targetServings),
    [recipe.ingredients, baseServings, targetServings],
  );

  const sortedInstructions = React.useMemo(
    () => [...recipe.instructions].sort((a, b) => a.stepNumber - b.stepNumber),
    [recipe.instructions],
  );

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
  const sourceLabel =
    recipe.source === "curated"
      ? "Curated Recipe"
      : recipe.isPublic
        ? "Published Recipe"
        : "Private Recipe";

  return (
    <article className="space-y-8">
      <div>
        <Link
          href={backHref}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </Link>
      </div>

      <header className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-start">
        <div className="overflow-hidden rounded-xl border border-border bg-muted aspect-[16/10]">
          <RecipeCoverImage src={recipe.imageUrl} alt={recipe.title} />
        </div>

        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{sourceLabel}</Badge>
            {recipe.mealSlots.map((slot) => (
              <Badge key={slot} variant="secondary">
                {MEAL_SLOT_LABELS[slot]}
              </Badge>
            ))}
            {recipe.cuisines.map((cuisine) => (
              <Badge key={cuisine} variant="outline">
                {cuisine}
              </Badge>
            ))}
          </div>

          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {recipe.title}
          </h1>

          {recipe.summary && (
            <p className="text-base text-muted-foreground">{recipe.summary}</p>
          )}

          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <dt className="sr-only">Prep time</dt>
              <dd>
                {recipe.prepMinutes !== null
                  ? `${recipe.prepMinutes} min prep`
                  : "Prep time not listed"}
              </dd>
            </div>
            <div className="flex items-center gap-1.5">
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <dt className="sr-only">Base servings</dt>
              <dd>
                Base recipe: {baseServings}{" "}
                {baseServings === 1 ? "serving" : "servings"}
              </dd>
            </div>
            {recipe.authorName && (
              <div>
                <dt className="sr-only">Author</dt>
                <dd>By {recipe.authorName}</dd>
              </div>
            )}
          </dl>

          {(recipe.dietTags.length > 0 ||
            (recipe.intolerances && recipe.intolerances.length > 0)) && (
            <div className="space-y-2 pt-1">
              {recipe.dietTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Diets:
                  </span>
                  {recipe.dietTags.map((diet) => (
                    <Badge key={diet} variant="secondary">
                      {formatCatalogTagLabel(diet)}
                    </Badge>
                  ))}
                </div>
              )}
              {recipe.intolerances && recipe.intolerances.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Contains:
                  </span>
                  {recipe.intolerances.map((allergen) => (
                    <Badge key={allergen} variant="outline">
                      {formatCatalogTagLabel(allergen)}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.35fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold leading-tight tracking-tight">
                  Ingredients
                </h2>
                <span className="text-xs text-muted-foreground">
                  {checkedCount} of {scaledIngredients.length} checked
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
                <Label
                  htmlFor="recipe-servings-input"
                  className="text-sm font-medium"
                >
                  Servings
                </Label>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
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
                    className="h-8 w-16 text-center"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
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
                      className="h-8 px-2 text-xs"
                      onClick={() => setTargetServings(baseServings)}
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reset
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {scaledIngredients.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No ingredients listed for this Recipe.
                </p>
              ) : (
                <ul className="space-y-2">
                  {scaledIngredients.map((ingredient, index) => {
                    const checked = checkedIndices.has(index);
                    const amountText = [
                      ingredient.formattedAmount,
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
                            "flex cursor-pointer items-start gap-3 rounded-md border border-transparent px-2 py-1.5 text-sm transition-colors hover:bg-muted/50",
                            checked && "text-muted-foreground line-through",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleIngredient(index)}
                            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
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
                  onClick={() => setCheckedIndices(new Set())}
                >
                  Clear checked items
                </Button>
              )}
            </CardContent>
          </Card>

          <section aria-labelledby="nutrition-heading">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <h2
                  id="nutrition-heading"
                  className="text-lg font-semibold leading-tight tracking-tight"
                >
                  Nutrition per serving
                </h2>
                {nutrition && (
                  <Badge variant="outline" className="uppercase">
                    {nutrition.source}
                  </Badge>
                )}
              </CardHeader>
              <CardContent>
                {nutrition ? (
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <dt className="text-xs text-muted-foreground">Calories</dt>
                      <dd className="text-base font-semibold">
                        {nutrition.calories} kcal
                      </dd>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <dt className="text-xs text-muted-foreground">Protein</dt>
                      <dd className="text-base font-semibold">
                        {nutrition.proteinG}g
                      </dd>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <dt className="text-xs text-muted-foreground">Carbs</dt>
                      <dd className="text-base font-semibold">
                        {nutrition.carbsG}g
                      </dd>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <dt className="text-xs text-muted-foreground">Fat</dt>
                      <dd className="text-base font-semibold">
                        {nutrition.fatG}g
                      </dd>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <dt className="text-xs text-muted-foreground">Sugar</dt>
                      <dd className="text-base font-semibold">
                        {nutrition.sugarG}g
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Per-serving nutrition data is not available for this Recipe.
                  </p>
                )}
              </CardContent>
            </Card>
          </section>
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-tight tracking-tight">
              Instructions
            </h2>
          </CardHeader>
          <CardContent>
            {sortedInstructions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No preparation steps provided.
              </p>
            ) : (
              <ol
                aria-label="Cooking instructions"
                className="space-y-4"
              >
                {sortedInstructions.map((step, index) => (
                  <li
                    key={`${step.stepNumber}-${index}`}
                    className="flex gap-3 rounded-lg border border-border bg-background p-4"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                      {step.stepNumber}
                    </span>
                    <p className="pt-0.5 text-sm leading-relaxed text-foreground">
                      {step.text}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </article>
  );
}
