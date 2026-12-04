"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calculator,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  IngredientAutocompleteRow,
  type IngredientDraftRow,
} from "@/components/cookbook/IngredientAutocompleteRow";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToastRegion, useToastQueue } from "@/components/ui/toast";
import { buildLoginRedirectUrl } from "@/lib/auth/routes";
import type {
  MealSlot,
  NutritionPerServing,
  Recipe,
  RecipeAuthorInput,
} from "@/lib/domain/types";
import {
  parseRecipeAuthorDraft,
  validateMacroFieldText,
} from "@/lib/recipes/authoring";
import {
  CANONICAL_DIET_TAGS,
  formatCatalogTagLabel,
  MEAL_SLOT_LABELS,
  MEAL_SLOTS,
} from "@/lib/recipes/catalog";
import {
  COOKBOOK_IMPORT_DRAFT_STORAGE_KEY,
  computeUsdaNutritionRequest,
  createCustomRecipeRequest,
  updateCookbookRecipeRequest,
  uploadRecipeImageRequest,
} from "@/lib/recipes/cookbook-client";
import { MAX_SERVINGS, MIN_SERVINGS } from "@/lib/recipes/scaling";
import { cn } from "@/lib/utils";

export interface RecipeAuthorFormProps {
  mode: "create" | "edit";
  initialRecipe?: Recipe;
}

interface StepDraftRow {
  localId: string;
  text: string;
}

type MacroKey = "calories" | "proteinG" | "carbsG" | "fatG" | "sugarG";

const MACRO_FIELDS: ReadonlyArray<{ key: MacroKey; label: string }> = [
  { key: "calories", label: "Calories (kcal)" },
  { key: "proteinG", label: "Protein (g)" },
  { key: "carbsG", label: "Carbs (g)" },
  { key: "fatG", label: "Fat (g)" },
  { key: "sugarG", label: "Sugar (g)" },
];

const COMMON_UNITS = [
  "g",
  "kg",
  "oz",
  "lb",
  "ml",
  "l",
  "cup",
  "tbsp",
  "tsp",
  "whole",
  "slices",
  "cloves",
];

function createRowId(prefix: string, idx: number): string {
  return `${prefix}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
}

function initialMacroStrings(
  nutrition: NutritionPerServing | null | undefined,
): Record<MacroKey, string> {
  return {
    calories: nutrition ? String(nutrition.calories) : "",
    proteinG: nutrition ? String(nutrition.proteinG) : "",
    carbsG: nutrition ? String(nutrition.carbsG) : "",
    fatG: nutrition ? String(nutrition.fatG) : "",
    sugarG: nutrition ? String(nutrition.sugarG) : "",
  };
}

function parseMacroFieldNumber(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  return Number(trimmed);
}

export function RecipeAuthorForm({
  mode,
  initialRecipe,
}: RecipeAuthorFormProps) {
  const router = useRouter();

  const [title, setTitle] = React.useState(initialRecipe?.title ?? "");
  const [summary, setSummary] = React.useState(initialRecipe?.summary ?? "");
  const [cuisinesInput, setCuisinesInput] = React.useState(
    (initialRecipe?.cuisines ?? []).join(", "),
  );
  const [mealSlots, setMealSlots] = React.useState<MealSlot[]>(
    initialRecipe?.mealSlots ?? [],
  );
  const [dietTags, setDietTags] = React.useState<string[]>(
    initialRecipe?.dietTags ?? [],
  );
  const [servingsInput, setServingsInput] = React.useState(
    String(initialRecipe?.servings ?? 2),
  );
  const [prepMinutesInput, setPrepMinutesInput] = React.useState(
    initialRecipe?.prepMinutes !== null &&
      initialRecipe?.prepMinutes !== undefined
      ? String(initialRecipe.prepMinutes)
      : "",
  );
  const [cookMinutesInput, setCookMinutesInput] = React.useState(
    initialRecipe?.cookMinutes !== null &&
      initialRecipe?.cookMinutes !== undefined
      ? String(initialRecipe.cookMinutes)
      : "",
  );
  const [imageUrl, setImageUrl] = React.useState<string | null>(
    initialRecipe?.imageUrl ?? null,
  );

  const [ingredients, setIngredients] = React.useState<IngredientDraftRow[]>(
    () =>
      initialRecipe && initialRecipe.ingredients.length > 0
        ? initialRecipe.ingredients.map((item, idx) => ({
            localId: `ing-init-${idx}`,
            name: item.name,
            amount: String(item.amount),
            unit: item.unit,
            usdaFdcId: item.usdaFdcId,
          }))
        : [{ localId: "ing-init-0", name: "", amount: "1", unit: "cup" }],
  );

  const [steps, setSteps] = React.useState<StepDraftRow[]>(() =>
    initialRecipe && initialRecipe.instructions.length > 0
      ? [...initialRecipe.instructions]
          .sort((a, b) => a.stepNumber - b.stepNumber)
          .map((step, idx) => ({
            localId: `step-init-${idx}`,
            text: step.text,
          }))
      : [{ localId: "step-init-0", text: "" }],
  );

  const [macros, setMacros] = React.useState<Record<MacroKey, string>>(() =>
    initialMacroStrings(initialRecipe?.nutritionPerServing),
  );
  const [nutritionSource, setNutritionSource] = React.useState<
    "usda" | "manual" | "estimated" | null
  >(initialRecipe?.nutritionPerServing?.source ?? null);

  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {},
  );
  const [authPromptMessage, setAuthPromptMessage] = React.useState<
    string | null
  >(null);
  const [isUploadingImage, setIsUploadingImage] = React.useState(false);
  const [isComputingNutrition, setIsComputingNutrition] = React.useState(false);
  const [usdaNeedsRefresh, setUsdaNeedsRefresh] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const { toasts, pushToast, dismissToast } = useToastQueue();

  React.useEffect(() => {
    if (mode !== "create" || initialRecipe) return;
    try {
      const raw = window.sessionStorage.getItem(COOKBOOK_IMPORT_DRAFT_STORAGE_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<RecipeAuthorInput>;
      window.sessionStorage.removeItem(COOKBOOK_IMPORT_DRAFT_STORAGE_KEY);

      if (draft.title) setTitle(draft.title);
      if (draft.summary) setSummary(draft.summary);
      if (Array.isArray(draft.cuisines)) {
        setCuisinesInput(draft.cuisines.join(", "));
      }
      if (Array.isArray(draft.mealSlots)) setMealSlots(draft.mealSlots);
      if (Array.isArray(draft.dietTags)) setDietTags(draft.dietTags);
      if (typeof draft.servings === "number") {
        setServingsInput(String(draft.servings));
      }
      if (draft.prepMinutes !== undefined && draft.prepMinutes !== null) {
        setPrepMinutesInput(String(draft.prepMinutes));
      }
      if (draft.cookMinutes !== undefined && draft.cookMinutes !== null) {
        setCookMinutesInput(String(draft.cookMinutes));
      }
      if (draft.imageUrl) setImageUrl(draft.imageUrl);
      if (Array.isArray(draft.ingredients) && draft.ingredients.length > 0) {
        setIngredients(
          draft.ingredients.map((item, idx) => ({
            localId: `ing-imp-${idx}`,
            name: item.name,
            amount: String(item.amount),
            unit: item.unit,
            usdaFdcId: item.usdaFdcId,
          })),
        );
      }
      if (Array.isArray(draft.instructions) && draft.instructions.length > 0) {
        setSteps(
          draft.instructions.map((step, idx) => ({
            localId: `step-imp-${idx}`,
            text: step.text,
          })),
        );
      }
      if (draft.nutritionPerServing) {
        setMacros(initialMacroStrings(draft.nutritionPerServing));
        setNutritionSource(draft.nutritionPerServing.source);
      }
    } catch {
      // Ignore malformed draft storage
    }
  }, [initialRecipe, mode]);

  const availableDietTags = React.useMemo(() => {
    const merged = new Set<string>(CANONICAL_DIET_TAGS);
    for (const tag of dietTags) {
      if (tag) merged.add(tag);
    }
    return Array.from(merged);
  }, [dietTags]);

  function clearFieldError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleToggleMealSlot(slot: MealSlot) {
    setMealSlots((prev) =>
      prev.includes(slot) ? prev.filter((item) => item !== slot) : [...prev, slot],
    );
  }

  function handleToggleDietTag(tag: string) {
    setDietTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  }

  function updateIngredientRow(
    localId: string,
    patch: Partial<IngredientDraftRow>,
  ) {
    setIngredients((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)),
    );
    if (nutritionSource === "usda") {
      setUsdaNeedsRefresh(true);
    }
  }

  function applyMacroFieldValidation(key: MacroKey, value: string) {
    const errorKey = `nutritionPerServing.${key}`;
    const errorMessage = validateMacroFieldText(value);
    if (errorMessage) {
      setFieldErrors((prev) => ({ ...prev, [errorKey]: errorMessage }));
    } else {
      clearFieldError(errorKey);
    }
  }

  function handleMacroChange(key: MacroKey, value: string) {
    setMacros((prev) => ({ ...prev, [key]: value }));
    setNutritionSource("manual");
    setUsdaNeedsRefresh(false);
    applyMacroFieldValidation(key, value);
  }

  function handleMacroBlur(key: MacroKey) {
    applyMacroFieldValidation(key, macros[key]);
  }

  function clearAllMacros() {
    setMacros(initialMacroStrings(null));
    setNutritionSource(null);
    setUsdaNeedsRefresh(false);
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const field of MACRO_FIELDS) {
        delete next[`nutritionPerServing.${field.key}`];
      }
      return next;
    });
    pushToast("info", "Cleared nutrition values.");
  }

  async function handleImageUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsUploadingImage(true);
    setAuthPromptMessage(null);
    clearFieldError("imageUrl");

    const res = await uploadRecipeImageRequest(file);
    setIsUploadingImage(false);

    if (!res.ok) {
      if (res.unauthorized) {
        setAuthPromptMessage(res.message);
      }
      setFieldErrors((prev) => ({ ...prev, imageUrl: res.message }));
      pushToast("error", res.message);
      return;
    }

    setImageUrl(res.data.imageUrl);
    pushToast("success", "Cover photo uploaded.");
  }

  async function handleComputeNutrition() {
    const parsedServings = Number(servingsInput);
    if (
      !Number.isInteger(parsedServings) ||
      parsedServings < MIN_SERVINGS ||
      parsedServings > MAX_SERVINGS
    ) {
      const msg = `Servings must be a whole number between ${MIN_SERVINGS} and ${MAX_SERVINGS}.`;
      setFieldErrors((prev) => ({ ...prev, servings: msg }));
      pushToast("error", msg);
      return;
    }

    const validIngredients = ingredients
      .map((row, idx) => ({
        idx,
        name: row.name.trim(),
        amount: Number(row.amount),
        unit: row.unit.trim(),
        usdaFdcId: row.usdaFdcId,
      }))
      .filter(
        (row) => row.name && Number.isFinite(row.amount) && row.amount > 0,
      );

    if (validIngredients.length === 0) {
      const msg =
        "Add at least one ingredient with a name and positive amount to compute USDA nutrition.";
      setFieldErrors((prev) => ({ ...prev, "ingredients.0.name": msg }));
      pushToast("error", msg);
      return;
    }

    setIsComputingNutrition(true);
    setAuthPromptMessage(null);

    const res = await computeUsdaNutritionRequest({
      servings: parsedServings,
      ingredients: validIngredients.map(({ name, amount, unit, usdaFdcId }) => ({
        name,
        amount,
        unit,
        usdaFdcId,
      })),
    });

    setIsComputingNutrition(false);

    if (!res.ok) {
      if (res.unauthorized) {
        setAuthPromptMessage(res.message);
      }
      pushToast("error", res.message);
      return;
    }

    // Bind resolved USDA FDC IDs back to ingredient rows
    if (res.data.resolvedIngredients.length > 0) {
      setIngredients((prev) => {
        const next = [...prev];
        for (const resolved of res.data.resolvedIngredients) {
          const targetRow = validIngredients[resolved.index];
          if (targetRow && next[targetRow.idx] && !next[targetRow.idx].usdaFdcId) {
            next[targetRow.idx] = {
              ...next[targetRow.idx],
              usdaFdcId: resolved.fdcId,
            };
          }
        }
        return next;
      });
    }

    if (!res.data.nutritionPerServing) {
      pushToast(
        "error",
        "Could not match those ingredients in USDA FoodData Central. You can enter macros manually below.",
      );
      return;
    }

    setMacros(initialMacroStrings(res.data.nutritionPerServing));
    setNutritionSource("usda");
    setUsdaNeedsRefresh(false);
    for (const field of MACRO_FIELDS) {
      clearFieldError(`nutritionPerServing.${field.key}`);
    }

    if (res.data.unresolvedIngredients.length > 0) {
      pushToast(
        "info",
        `Computed per-serving nutrition from USDA (unmatched: ${res.data.unresolvedIngredients.join(", ")}).`,
      );
    } else {
      pushToast(
        "success",
        "Computed per-serving nutrition from USDA FoodData Central.",
      );
    }
  }

  function buildAuthorPayload(): {
    payload: RecipeAuthorInput;
    macroValidationErrors: Record<string, string>;
  } {
    const macroValues = MACRO_FIELDS.map((field) => ({
      key: field.key,
      raw: macros[field.key].trim(),
    }));
    const anyMacroEntered = macroValues.some((item) => item.raw !== "");
    const macroValidationErrors: Record<string, string> = {};

    let nutritionPerServing: NutritionPerServing | null = null;
    if (anyMacroEntered) {
      for (const item of macroValues) {
        if (!item.raw) {
          macroValidationErrors[`nutritionPerServing.${item.key}`] =
            "Enter a value or clear all macros.";
        }
      }
      nutritionPerServing = {
        calories: parseMacroFieldNumber(macros.calories),
        proteinG: parseMacroFieldNumber(macros.proteinG),
        carbsG: parseMacroFieldNumber(macros.carbsG),
        fatG: parseMacroFieldNumber(macros.fatG),
        sugarG: parseMacroFieldNumber(macros.sugarG),
        source: nutritionSource ?? "manual",
      };
    }

    const prepTrimmed = prepMinutesInput.trim();
    const parsedPrep = prepTrimmed === "" ? null : Number(prepTrimmed);
    const cookTrimmed = cookMinutesInput.trim();
    const parsedCook = cookTrimmed === "" ? null : Number(cookTrimmed);

    const payload: RecipeAuthorInput = {
      title,
      summary,
      cuisines: cuisinesInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
      mealSlots,
      dietTags,
      intolerances: initialRecipe?.intolerances ?? [],
      servings: Number(servingsInput),
      prepMinutes: parsedPrep,
      cookMinutes: parsedCook,
      imageUrl,
      ...(mode === "create" && initialRecipe?.sourceRecipeId
        ? { sourceRecipeId: initialRecipe.sourceRecipeId }
        : {}),
      ingredients: ingredients.map((row) => ({
        name: row.name,
        amount: row.amount.trim() ? Number(row.amount) : Number.NaN,
        unit: row.unit,
        usdaFdcId: row.usdaFdcId,
      })),
      instructions: steps.map((step, index) => ({
        stepNumber: index + 1,
        text: step.text,
      })),
      nutritionPerServing,
    };

    return { payload, macroValidationErrors };
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthPromptMessage(null);

    const { payload, macroValidationErrors } = buildAuthorPayload();
    const parsed = parseRecipeAuthorDraft(payload);

    if (!parsed.ok || Object.keys(macroValidationErrors).length > 0) {
      const mergedErrors = {
        ...(parsed.ok ? {} : parsed.fieldErrors),
        ...macroValidationErrors,
      };
      setFieldErrors(mergedErrors);
      pushToast("error", "Please fix the highlighted Recipe fields.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    let dataToSave = parsed.data;
    const shouldAutoComputeUsda =
      (mode === "create" && dataToSave.nutritionPerServing === null) ||
      (nutritionSource === "usda" && usdaNeedsRefresh);

    if (shouldAutoComputeUsda) {
      try {
        const computed = await computeUsdaNutritionRequest({
          servings: dataToSave.servings,
          ingredients: dataToSave.ingredients,
        });
        if (computed.ok && computed.data.nutritionPerServing) {
          dataToSave = {
            ...dataToSave,
            nutritionPerServing: computed.data.nutritionPerServing,
          };
        }
      } catch {
        // Fail soft if USDA lookup is unavailable during save
      }
    }

    const res =
      mode === "create"
        ? await createCustomRecipeRequest(dataToSave)
        : await updateCookbookRecipeRequest(initialRecipe!.id, dataToSave);

    setIsSubmitting(false);

    if (!res.ok) {
      if (res.unauthorized) {
        setAuthPromptMessage(res.message);
      }
      if (res.fieldErrors) {
        const flat: Record<string, string> = {};
        for (const [k, msgs] of Object.entries(res.fieldErrors)) {
          if (msgs[0]) flat[k] = msgs[0];
        }
        setFieldErrors(flat);
      }
      pushToast("error", res.message);
      return;
    }

    const notice = mode === "create" ? "created" : "updated";
    pushToast(
      "success",
      mode === "create"
        ? `Saved "${res.data.recipe.title}" to your Cookbook.`
        : `Updated "${res.data.recipe.title}".`,
    );
    router.push(`/cookbook/${res.data.recipe.id}?notice=${notice}`);
    router.refresh();
  }

  function moveStep(index: number, delta: -1 | 1) {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= steps.length) return;
    setSteps((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
  }

  const backHref =
    mode === "edit" && initialRecipe
      ? `/cookbook/${initialRecipe.id}`
      : "/cookbook";
  const backLabel = mode === "edit" ? "Back to Recipe" : "Back to Cookbook";
  const currentPath =
    mode === "edit" && initialRecipe
      ? `/cookbook/${initialRecipe.id}/edit`
      : mode === "create" && initialRecipe?.sourceRecipeId
        ? `/cookbook/new?variationOf=${encodeURIComponent(initialRecipe.sourceRecipeId)}`
        : "/cookbook/new";
  const signInHref = buildLoginRedirectUrl(currentPath);

  const hasAnyMacroValue = MACRO_FIELDS.some(
    (field) => macros[field.key].trim() !== "",
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={backHref}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </Link>
      </div>

      <header className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">
          {mode === "create" ? "Create custom Recipe" : "Edit Recipe"}
        </h1>
        <p className="text-sm text-muted-foreground sm:text-base">
          Author complete ingredients and steps, upload a cover photo, and
          calculate or adjust per-serving nutrition via USDA FoodData Central.
        </p>
      </header>

      {authPromptMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <span>{authPromptMessage}</span>
          <Link href={signInHref} className={buttonVariants({ size: "sm" })}>
            Sign in
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-tight tracking-tight">
              Recipe details
            </h2>
            <CardDescription>
              Core metadata used across your Cookbook and Recipe detail view.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="recipe-title">Title</Label>
              <Input
                id="recipe-title"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  clearFieldError("title");
                }}
                aria-invalid={Boolean(fieldErrors.title)}
                aria-describedby={
                  fieldErrors.title ? "recipe-title-error" : undefined
                }
                placeholder="e.g. Lemon Herb Chickpea Pasta"
                required
              />
              {fieldErrors.title && (
                <p id="recipe-title-error" className="text-xs text-red-700">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="recipe-summary">Summary</Label>
              <textarea
                id="recipe-summary"
                rows={3}
                value={summary}
                onChange={(event) => {
                  setSummary(event.target.value);
                  clearFieldError("summary");
                }}
                aria-invalid={Boolean(fieldErrors.summary)}
                aria-describedby={
                  fieldErrors.summary ? "recipe-summary-error" : undefined
                }
                placeholder="Short description of the dish, flavor profile, or serving notes."
                className="flex w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-[invalid=true]:border-red-600"
              />
              {fieldErrors.summary && (
                <p id="recipe-summary-error" className="text-xs text-red-700">
                  {fieldErrors.summary}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="recipe-servings">Servings</Label>
                <Input
                  id="recipe-servings"
                  type="number"
                  min={MIN_SERVINGS}
                  max={MAX_SERVINGS}
                  value={servingsInput}
                  onChange={(event) => {
                    setServingsInput(event.target.value);
                    clearFieldError("servings");
                    if (nutritionSource === "usda") {
                      setUsdaNeedsRefresh(true);
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.servings)}
                  aria-describedby={
                    fieldErrors.servings ? "recipe-servings-error" : undefined
                  }
                />
                {fieldErrors.servings && (
                  <p id="recipe-servings-error" className="text-xs text-red-700">
                    {fieldErrors.servings}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="recipe-prep-minutes">Prep time (minutes)</Label>
                <Input
                  id="recipe-prep-minutes"
                  type="number"
                  min={0}
                  max={1440}
                  placeholder="Optional"
                  value={prepMinutesInput}
                  onChange={(event) => {
                    setPrepMinutesInput(event.target.value);
                    clearFieldError("prepMinutes");
                  }}
                  aria-invalid={Boolean(fieldErrors.prepMinutes)}
                  aria-describedby={
                    fieldErrors.prepMinutes ? "recipe-prep-error" : undefined
                  }
                />
                {fieldErrors.prepMinutes && (
                  <p id="recipe-prep-error" className="text-xs text-red-700">
                    {fieldErrors.prepMinutes}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="recipe-cook-minutes">Cook time (minutes)</Label>
                <Input
                  id="recipe-cook-minutes"
                  type="number"
                  min={0}
                  max={1440}
                  placeholder="Optional"
                  value={cookMinutesInput}
                  onChange={(event) => {
                    setCookMinutesInput(event.target.value);
                    clearFieldError("cookMinutes");
                  }}
                  aria-invalid={Boolean(fieldErrors.cookMinutes)}
                  aria-describedby={
                    fieldErrors.cookMinutes ? "recipe-cook-error" : undefined
                  }
                />
                {fieldErrors.cookMinutes && (
                  <p id="recipe-cook-error" className="text-xs text-red-700">
                    {fieldErrors.cookMinutes}
                  </p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-1">
                <Label htmlFor="recipe-cuisines">
                  Cuisines (comma-separated)
                </Label>
                <Input
                  id="recipe-cuisines"
                  placeholder="Italian, Mediterranean"
                  value={cuisinesInput}
                  onChange={(event) => setCuisinesInput(event.target.value)}
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Meal Slots</legend>
              <div className="flex flex-wrap gap-2">
                {MEAL_SLOTS.map((slot) => {
                  const checked = mealSlots.includes(slot);
                  return (
                    <label
                      key={slot}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors",
                        checked
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-accent",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleMealSlot(slot)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>{MEAL_SLOT_LABELS[slot]}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Diet tags</legend>
              <div className="flex flex-wrap gap-2">
                {availableDietTags.map((tag) => {
                  const checked = dietTags.includes(tag);
                  return (
                    <label
                      key={tag}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors",
                        checked
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:bg-accent",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleDietTag(tag)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>{formatCatalogTagLabel(tag)}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-2 pt-1">
              <p className="text-sm font-medium leading-none text-foreground">
                Cover photo (JPEG, PNG, or WebP, max 5 MB)
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="recipe-cover-upload"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-accent"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isUploadingImage ? "Uploading..." : "Upload cover photo"}
                  </span>
                  <input
                    id="recipe-cover-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Cover photo"
                    disabled={isUploadingImage}
                    onChange={(event) => void handleImageUpload(event)}
                    className="sr-only"
                  />
                </label>
                {imageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setImageUrl(null)}
                  >
                    Remove photo
                  </Button>
                )}
              </div>
              {fieldErrors.imageUrl && (
                <p className="text-xs text-red-700">{fieldErrors.imageUrl}</p>
              )}
              {imageUrl && (
                <div className="mt-2 aspect-[16/10] max-w-sm overflow-hidden rounded-lg border border-border bg-muted">
                  <RecipeCoverImage
                    src={imageUrl}
                    alt={title.trim() || "Recipe cover preview"}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div>
              <h2 className="text-lg font-semibold leading-tight tracking-tight">
                Ingredients
              </h2>
              <CardDescription>
                Type at least 2 letters to search live USDA FoodData Central
                ingredients.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setIngredients((prev) => [
                  ...prev,
                  {
                    localId: createRowId("ing", prev.length),
                    name: "",
                    amount: "1",
                    unit: "g",
                  },
                ])
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add ingredient
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {fieldErrors.ingredients && (
              <p className="text-xs text-red-700">{fieldErrors.ingredients}</p>
            )}
            <datalist id="common-recipe-units">
              {COMMON_UNITS.map((unit) => (
                <option key={unit} value={unit} />
              ))}
            </datalist>
            <ul aria-label="Recipe ingredients" className="space-y-3">
              {ingredients.map((row, index) => (
                <IngredientAutocompleteRow
                  key={row.localId}
                  index={index}
                  row={row}
                  canRemove={ingredients.length > 1}
                  nameError={fieldErrors[`ingredients.${index}.name`]}
                  amountError={fieldErrors[`ingredients.${index}.amount`]}
                  unitError={fieldErrors[`ingredients.${index}.unit`]}
                  onChange={(patch) => {
                    updateIngredientRow(row.localId, patch);
                    if (patch.name !== undefined) {
                      clearFieldError(`ingredients.${index}.name`);
                    }
                    if (patch.amount !== undefined) {
                      clearFieldError(`ingredients.${index}.amount`);
                    }
                    if (patch.unit !== undefined) {
                      clearFieldError(`ingredients.${index}.unit`);
                    }
                  }}
                  onRemove={() =>
                    setIngredients((prev) =>
                      prev.length > 1
                        ? prev.filter((item) => item.localId !== row.localId)
                        : prev,
                    )
                  }
                />
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div>
              <h2 className="text-lg font-semibold leading-tight tracking-tight">
                Cooking instructions
              </h2>
              <CardDescription>
                Add clear step-by-step preparation directions.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setSteps((prev) => [
                  ...prev,
                  { localId: createRowId("step", prev.length), text: "" },
                ])
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add step
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {fieldErrors.instructions && (
              <p className="text-xs text-red-700">{fieldErrors.instructions}</p>
            )}
            <ol aria-label="Cooking steps" className="space-y-3">
              {steps.map((step, index) => {
                const stepId = `recipe-step-${step.localId}`;
                const stepError = fieldErrors[`instructions.${index}.text`];
                const stepErrorId = `${stepId}-error`;
                return (
                  <li
                    key={step.localId}
                    className="rounded-lg border border-border bg-background p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={stepId}>Step {index + 1}</Label>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Move step ${index + 1} up`}
                          disabled={index === 0}
                          onClick={() => moveStep(index, -1)}
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Move step ${index + 1} down`}
                          disabled={index === steps.length - 1}
                          onClick={() => moveStep(index, 1)}
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove step ${index + 1}`}
                          disabled={steps.length <= 1}
                          onClick={() =>
                            setSteps((prev) =>
                              prev.length > 1
                                ? prev.filter(
                                    (item) => item.localId !== step.localId,
                                  )
                                : prev,
                            )
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                    <textarea
                      id={stepId}
                      rows={2}
                      value={step.text}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSteps((prev) =>
                          prev.map((item) =>
                            item.localId === step.localId
                              ? { ...item, text: value }
                              : item,
                          ),
                        );
                        clearFieldError(`instructions.${index}.text`);
                      }}
                      aria-invalid={Boolean(stepError)}
                      aria-describedby={stepError ? stepErrorId : undefined}
                      placeholder="Describe this preparation step..."
                      className="flex w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-[invalid=true]:border-red-600"
                    />
                    {stepError && (
                      <p id={stepErrorId} className="text-xs text-red-700">
                        {stepError}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold leading-tight tracking-tight">
                  Nutrition per serving
                </h2>
                {nutritionSource && (
                  <Badge variant="outline">
                    {nutritionSource === "usda"
                      ? usdaNeedsRefresh
                        ? "USDA (refreshing on save)"
                        : "USDA"
                      : nutritionSource === "manual"
                        ? "Manual override"
                        : "Estimated"}
                  </Badge>
                )}
              </div>
              <CardDescription>
                Calculate macros automatically from USDA FoodData Central or
                override any value manually.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isComputingNutrition}
                onClick={() => void handleComputeNutrition()}
              >
                <Calculator className="h-4 w-4" aria-hidden="true" />
                {isComputingNutrition
                  ? "Calculating..."
                  : "Calculate USDA nutrition"}
              </Button>
              {hasAnyMacroValue && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearAllMacros}
                >
                  Clear macros
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {fieldErrors.nutritionPerServing && (
              <p className="text-xs text-red-700">
                {fieldErrors.nutritionPerServing}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {MACRO_FIELDS.map(({ key, label }) => {
                const inputId = `macro-${key}`;
                const errorKey = `nutritionPerServing.${key}`;
                const errorMessage = fieldErrors[errorKey];
                const errorId = `${inputId}-error`;
                return (
                  <div key={key} className="space-y-1.5">
                    <Label htmlFor={inputId}>{label}</Label>
                    <Input
                      id={inputId}
                      type="number"
                      step="0.1"
                      min="0"
                      value={macros[key]}
                      onChange={(event) =>
                        handleMacroChange(key, event.target.value)
                      }
                      onBlur={() => handleMacroBlur(key)}
                      aria-invalid={Boolean(errorMessage)}
                      aria-describedby={errorMessage ? errorId : undefined}
                      placeholder="0"
                    />
                    {errorMessage && (
                      <p id={errorId} className="text-xs text-red-700">
                        {errorMessage}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link
            href={backHref}
            className={buttonVariants({ variant: "outline" })}
          >
            Cancel
          </Link>
          <Button type="submit" disabled={isSubmitting || isUploadingImage}>
            {isSubmitting
              ? "Saving..."
              : mode === "create"
                ? "Save Recipe"
                : "Save changes"}
          </Button>
        </div>
      </form>

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
