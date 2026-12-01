"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NutritionGoal, NutritionGoalInput } from "@/lib/domain/types";
import { saveNutritionGoalRequest } from "@/lib/health/health-client";
import {
  NUTRITION_GOAL_FIELDS,
  parseNutritionGoalFormValues,
  toNutritionGoalFormValues,
  type MacroKey,
  type NutritionGoalFormValues,
} from "@/lib/health/nutrition-goals";

export interface NutritionGoalFormProps {
  goal: NutritionGoalInput | null;
  loading?: boolean;
  onSaved: (goal: NutritionGoal) => void;
  idPrefix?: string;
  compact?: boolean;
}

export function NutritionGoalForm({
  goal,
  loading = false,
  onSaved,
  idPrefix = "nutrition-goal",
  compact = false,
}: NutritionGoalFormProps) {
  const [draftValues, setDraftValues] =
    React.useState<NutritionGoalFormValues | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);

  const values = React.useMemo(() => {
    if (draftValues) return draftValues;
    if (loading) {
      return {
        calories: "",
        proteinG: "",
        carbsG: "",
        fatG: "",
        sugarG: "",
      };
    }
    return toNutritionGoalFormValues(goal);
  }, [draftValues, goal, loading]);

  function handleFieldChange(key: MacroKey, nextValue: string) {
    setDraftValues({ ...values, [key]: nextValue });
    setErrorMessage(null);
    setSavedMessage(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSavedMessage(null);

    const parsed = parseNutritionGoalFormValues(values);
    if (!parsed.ok) {
      const firstFieldError = parsed.error.fieldErrors
        ? Object.values(parsed.error.fieldErrors).flat()[0]
        : undefined;
      setErrorMessage(firstFieldError || parsed.error.message);
      return;
    }

    setSaving(true);
    const result = await saveNutritionGoalRequest(parsed.data);
    setSaving(false);

    if (!result.ok) {
      setErrorMessage(result.message);
      return;
    }

    setDraftValues(null);
    setSavedMessage("Nutrition Goals saved.");
    onSaved(result.data.goal);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
        >
          {errorMessage}
        </div>
      )}

      {savedMessage && (
        <div
          role="status"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {savedMessage}
        </div>
      )}

      <div
        className={
          compact
            ? "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
            : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1"
        }
      >
        {NUTRITION_GOAL_FIELDS.map((field) => {
          const inputId = `${idPrefix}-${field.key}`;
          return (
            <div key={field.key} className="min-w-0 space-y-1.5">
              <Label htmlFor={inputId}>
                {field.label} ({field.unit})
              </Label>
              <Input
                id={inputId}
                name={field.key}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={values[field.key]}
                onChange={(e) => handleFieldChange(field.key, e.target.value)}
                disabled={loading || saving}
              />
            </div>
          );
        })}
      </div>

      <Button type="submit" disabled={loading || saving} className="w-full sm:w-auto">
        {saving ? "Saving..." : "Save Nutrition Goals"}
      </Button>
    </form>
  );
}
