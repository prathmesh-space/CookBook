"use client";

import * as React from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UsdaFoodProfile } from "@/lib/domain/types";
import { searchUsdaIngredientsRequest } from "@/lib/recipes/cookbook-client";

export interface IngredientDraftRow {
  localId: string;
  name: string;
  amount: string;
  unit: string;
  usdaFdcId?: number;
}

export interface IngredientAutocompleteRowProps {
  index: number;
  row: IngredientDraftRow;
  canRemove: boolean;
  nameError?: string;
  amountError?: string;
  unitError?: string;
  onChange: (patch: Partial<IngredientDraftRow>) => void;
  onRemove: () => void;
}

export function IngredientAutocompleteRow({
  index,
  row,
  canRemove,
  nameError,
  amountError,
  unitError,
  onChange,
  onRemove,
}: IngredientAutocompleteRowProps) {
  const [suggestions, setSuggestions] = React.useState<UsdaFoodProfile[]>([]);
  const [isOpen, setIsOpen] = React.useState(false);
  const [isSearching, setIsSearching] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);

  const abortRef = React.useRef<AbortController | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const blurTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = React.useRef<HTMLLIElement | null>(null);
  const isInteractingWithListboxRef = React.useRef(false);
  const touchMovedRef = React.useRef(false);

  const nameId = `ingredient-name-${row.localId}`;
  const amountId = `ingredient-amount-${row.localId}`;
  const unitId = `ingredient-unit-${row.localId}`;
  const listboxId = `ingredient-suggestions-${row.localId}`;
  const nameErrorId = `${nameId}-error`;
  const amountErrorId = `${amountId}-error`;
  const unitErrorId = `${unitId}-error`;

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (timerRef.current) clearTimeout(timerRef.current);
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    function handleOutsidePointer(event: Event) {
      const target = event.target;
      if (
        containerRef.current &&
        target instanceof Node &&
        !containerRef.current.contains(target)
      ) {
        isInteractingWithListboxRef.current = false;
        setIsOpen(false);
      }
    }
    document.addEventListener("pointerdown", handleOutsidePointer);
    document.addEventListener("touchstart", handleOutsidePointer, {
      passive: true,
    });
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
      document.removeEventListener("touchstart", handleOutsidePointer);
    };
  }, [isOpen]);

  function scheduleSearch(rawQuery: string) {
    abortRef.current?.abort();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const trimmed = rawQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      setIsSearching(false);
      return;
    }

    timerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      setIsSearching(true);

      const res = await searchUsdaIngredientsRequest(trimmed, controller.signal);
      if (abortRef.current !== controller) return;
      setIsSearching(false);

      if (!res.ok) {
        if (!res.aborted) {
          setSuggestions([]);
          setIsOpen(false);
        }
        return;
      }

      const foods = Array.isArray(res.data?.foods) ? res.data.foods : [];
      setSuggestions(foods);
      setActiveIndex(foods.length > 0 ? 0 : -1);
      setIsOpen(foods.length > 0);
    }, 200);
  }

  function selectSuggestion(food: UsdaFoodProfile) {
    abortRef.current?.abort();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSuggestions([]);
    setIsOpen(false);
    setActiveIndex(-1);
    setIsSearching(false);
    onChange({
      name: food.description,
      usdaFdcId: food.fdcId,
    });
  }

  function handleNameKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen || suggestions.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1,
      );
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      const chosen = suggestions[activeIndex];
      if (chosen) selectSuggestion(chosen);
    } else if (event.key === "Escape") {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  const activeOptionId =
    isOpen && activeIndex >= 0 && suggestions[activeIndex]
      ? `${listboxId}-option-${suggestions[activeIndex].fdcId}`
      : undefined;

  return (
    <li
      ref={containerRef}
      className="rounded-lg border border-border bg-background p-3"
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.6fr_0.6fr_0.7fr_auto] sm:items-start">
        <div className="relative col-span-2 min-w-0 space-y-1 sm:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={nameId}>Ingredient {index + 1} name</Label>
            {row.usdaFdcId && (
              <Badge variant="secondary" className="text-[11px]">
                USDA #{row.usdaFdcId}
              </Badge>
            )}
          </div>
          <div className="relative">
            <Input
              id={nameId}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? nameErrorId : undefined}
              placeholder="e.g. rolled oats, chicken breast"
              value={row.name}
              onChange={(event) => {
                const nextName = event.target.value;
                onChange({
                  name: nextName,
                  usdaFdcId: undefined,
                });
                scheduleSearch(nextName);
              }}
              onKeyDown={handleNameKeyDown}
              onBlur={() => {
                // Keep listbox open while touch-scrolling inside it; otherwise delay close for option tap
                if (isInteractingWithListboxRef.current) return;
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                blurTimerRef.current = setTimeout(() => {
                  if (!isInteractingWithListboxRef.current) {
                    setIsOpen(false);
                  }
                }, 150);
              }}
            />
            {isSearching && (
              <Loader2
                className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            )}
          </div>
          {nameError && (
            <p id={nameErrorId} className="text-xs text-red-700">
              {nameError}
            </p>
          )}
          {isOpen && suggestions.length > 0 && (
            <ul
              id={listboxId}
              role="listbox"
              aria-label={`USDA suggestions for ingredient ${index + 1}`}
              onPointerDown={() => {
                isInteractingWithListboxRef.current = true;
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
              }}
              onTouchStart={() => {
                isInteractingWithListboxRef.current = true;
                touchMovedRef.current = false;
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
              }}
              onTouchMove={() => {
                touchMovedRef.current = true;
              }}
              onTouchEnd={() => {
                isInteractingWithListboxRef.current = false;
              }}
              className="absolute left-0 right-0 z-20 mt-1 max-h-56 overflow-y-auto overscroll-contain rounded-md border border-border bg-card p-1 shadow-lg"
            >
              {suggestions.map((food, optionIdx) => {
                const selected = optionIdx === activeIndex;
                return (
                  <li
                    key={food.fdcId}
                    id={`${listboxId}-option-${food.fdcId}`}
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      selectSuggestion(food);
                    }}
                    onClick={() => {
                      if (!touchMovedRef.current) {
                        selectSuggestion(food);
                      }
                      touchMovedRef.current = false;
                      isInteractingWithListboxRef.current = false;
                    }}
                    className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-2.5 text-xs sm:min-h-0 sm:py-2 ${
                      selected
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-accent/60"
                    }`}
                  >
                    <span className="font-medium">{food.description}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {food.nutrientsPer100g.calories} kcal / 100g
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0 space-y-1">
          <Label htmlFor={amountId}>Ingredient {index + 1} amount</Label>
          <Input
            id={amountId}
            type="number"
            inputMode="decimal"
            step="any"
            min="0.01"
            aria-invalid={Boolean(amountError)}
            aria-describedby={amountError ? amountErrorId : undefined}
            value={row.amount}
            onChange={(event) => onChange({ amount: event.target.value })}
          />
          {amountError && (
            <p id={amountErrorId} className="text-xs text-red-700">
              {amountError}
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-1">
          <Label htmlFor={unitId}>Ingredient {index + 1} unit</Label>
          <Input
            id={unitId}
            type="text"
            list="common-recipe-units"
            aria-invalid={Boolean(unitError)}
            aria-describedby={unitError ? unitErrorId : undefined}
            placeholder="g, cup, tbsp"
            value={row.unit}
            onChange={(event) => onChange({ unit: event.target.value })}
          />
          {unitError && (
            <p id={unitErrorId} className="text-xs text-red-700">
              {unitError}
            </p>
          )}
        </div>

        <div className="col-span-2 flex justify-end sm:col-span-1 sm:pt-6">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ingredient ${index + 1}`}
            disabled={!canRemove}
            onClick={onRemove}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </li>
  );
}
