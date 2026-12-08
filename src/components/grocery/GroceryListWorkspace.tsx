"use client";

import * as React from "react";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Plus,
  ShoppingBasket,
  Trash2,
} from "lucide-react";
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
import { useMediaQuery } from "@/lib/use-media-query";
import type { GroceryItem } from "@/lib/domain/types";
import { manualGroceryItemSchema } from "@/lib/grocery/aggregator";
import {
  addManualGroceryItemRequest,
  addMealPlanToGroceryListRequest,
  clearCheckedGroceryItemsRequest,
  deleteGroceryItemRequest,
  fetchGroceryListRequest,
  toggleGroceryItemRequest,
} from "@/lib/grocery/grocery-client";
import {
  addDaysToLocalDate,
  isValidLocalDate,
  normalizeDateRange,
  toLocalDateString,
} from "@/lib/planner/meal-plan";
import { formatCulinaryAmount } from "@/lib/recipes/scaling";
import { cn } from "@/lib/utils";

export interface GroceryListWorkspaceProps {
  initialDate?: string;
}

function formatGroceryItemLabel(item: GroceryItem): string {
  if (item.amount === null) {
    return item.unit ? `${item.unit} ${item.name}` : item.name;
  }
  const amountText = [
    formatCulinaryAmount(item.amount, item.unit),
    item.unit,
  ]
    .filter(Boolean)
    .join(" ");
  return amountText ? `${amountText} ${item.name}` : item.name;
}

function formatGrocerySourceMeta(item: GroceryItem): string {
  if (item.sourceDateRange) {
    return `Meal Plan (${item.sourceDateRange})`;
  }
  if (item.sourceRecipeId) {
    return "From Recipe";
  }
  return "Manual item";
}

export function GroceryListWorkspace({
  initialDate,
}: GroceryListWorkspaceProps) {
  const { toasts, pushToast, dismissToast } = useToastQueue();
  const [todayDate] = React.useState(
    () => initialDate ?? toLocalDateString(new Date()),
  );

  const [items, setItems] = React.useState<GroceryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [manualName, setManualName] = React.useState("");
  const [manualAmount, setManualAmount] = React.useState("");
  const [manualUnit, setManualUnit] = React.useState("");
  const [manualError, setManualError] = React.useState<string | null>(null);
  const [addingManual, setAddingManual] = React.useState(false);

  const [planStartDate, setPlanStartDate] = React.useState(todayDate);
  const [planEndDate, setPlanEndDate] = React.useState(todayDate);
  const [generatingPlan, setGeneratingPlan] = React.useState(false);

  const [busyItemId, setBusyItemId] = React.useState<string | null>(null);
  const [clearingChecked, setClearingChecked] = React.useState(false);

  const isDesktop = useMediaQuery("(min-width: 1024px)", true);
  const [showManualDetails, setShowManualDetails] = React.useState(false);
  const [importPanelOpen, setImportPanelOpen] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchGroceryListRequest(controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!res.ok) {
        if (!res.aborted) setLoadError(res.message);
        return;
      }
      setLoadError(null);
      setItems(res.data.items);
    });
    return () => controller.abort();
  }, []);

  const uncheckedItems = React.useMemo(
    () => items.filter((item) => !item.checked),
    [items],
  );
  const checkedItems = React.useMemo(
    () => items.filter((item) => item.checked),
    [items],
  );

  async function handleAddManualItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setManualError(null);

    const trimmedAmount = manualAmount.trim();
    const numericAmount = trimmedAmount === "" ? null : Number(trimmedAmount);
    const parsed = manualGroceryItemSchema.safeParse({
      name: manualName,
      amount: numericAmount,
      unit: manualUnit,
    });

    if (!parsed.success) {
      setManualError(
        parsed.error.issues[0]?.message || "Enter a valid Grocery List item.",
      );
      return;
    }

    setAddingManual(true);
    const res = await addManualGroceryItemRequest(parsed.data);
    setAddingManual(false);

    if (!res.ok) {
      setManualError(res.message);
      return;
    }

    setItems(res.data.items);
    setManualName("");
    setManualAmount("");
    setManualUnit("");
    pushToast(
      "success",
      res.data.updatedCount > 0
        ? `Updated "${parsed.data.name}" in your Grocery List.`
        : `Added "${parsed.data.name}" to your Grocery List.`,
    );
  }

  async function handleGenerateFromMealPlan() {
    if (!isValidLocalDate(planStartDate) || !isValidLocalDate(planEndDate)) {
      pushToast("error", "Enter valid start and end calendar dates.");
      return;
    }

    const normalized = normalizeDateRange(planStartDate, planEndDate);
    setGeneratingPlan(true);
    const res = await addMealPlanToGroceryListRequest(normalized);
    setGeneratingPlan(false);

    if (!res.ok) {
      pushToast("error", res.message);
      return;
    }

    setItems(res.data.items);
    const mealCount = res.data.mealCount ?? 0;
    if (mealCount === 0) {
      pushToast(
        "error",
        `No Meals scheduled between ${normalized.startDate} and ${normalized.endDate}.`,
      );
      return;
    }

    pushToast(
      "success",
      `Added ingredients from ${mealCount} scheduled Meal${mealCount === 1 ? "" : "s"} to your Grocery List.`,
    );
  }

  async function handleToggleItem(item: GroceryItem) {
    setBusyItemId(item.id);
    const nextChecked = !item.checked;
    const res = await toggleGroceryItemRequest(item.id, nextChecked);
    setBusyItemId(null);

    if (!res.ok) {
      pushToast("error", res.message);
      return;
    }

    setItems((prev) =>
      prev.map((entry) => (entry.id === item.id ? res.data.item : entry)),
    );
  }

  async function handleDeleteItem(item: GroceryItem) {
    setBusyItemId(item.id);
    const res = await deleteGroceryItemRequest(item.id);
    setBusyItemId(null);

    if (!res.ok) {
      pushToast("error", res.message);
      return;
    }

    setItems((prev) => prev.filter((entry) => entry.id !== item.id));
    pushToast("success", `Removed "${item.name}" from your Grocery List.`);
  }

  async function handleClearChecked() {
    if (checkedItems.length === 0) return;
    setClearingChecked(true);
    const res = await clearCheckedGroceryItemsRequest();
    setClearingChecked(false);

    if (!res.ok) {
      pushToast("error", res.message);
      return;
    }

    setItems((prev) => prev.filter((item) => !item.checked));
    pushToast(
      "success",
      `Cleared ${res.data.deletedCount} checked item${res.data.deletedCount === 1 ? "" : "s"}.`,
    );
  }

  function renderChecklistItem(item: GroceryItem) {
    const isBusy = busyItemId === item.id;
    const labelText = formatGroceryItemLabel(item);
    const sourceMeta = formatGrocerySourceMeta(item);

    return (
      <li
        key={item.id}
        className={cn(
          "flex items-center justify-between gap-3 rounded-sm border-2 px-3.5 py-2.5 transition-colors",
          item.checked
            ? "border-bark/15 bg-parchment/60"
            : "border-bark/25 bg-parchment-hi",
        )}
      >
        <label
          className={cn(
            "flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm",
            item.checked ? "text-ink-muted line-through" : "text-ink",
          )}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center sm:h-6 sm:w-6">
            <input
              type="checkbox"
              checked={item.checked}
              disabled={isBusy}
              onChange={() => void handleToggleItem(item)}
              className="h-5 w-5 rounded border-bark accent-sage sm:h-4 sm:w-4"
            />
          </span>
          <span className="min-w-0 flex-1 py-1">
            <span className="block break-words font-medium">{labelText}</span>
            <span className="block text-xs text-ink-muted no-underline">
              {sourceMeta}
            </span>
          </span>
        </label>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Delete ${item.name}`}
          disabled={isBusy}
          onClick={() => void handleDeleteItem(item)}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/planner"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <CalendarIcon className="h-4 w-4" aria-hidden="true" />
            Open Meal Planner
          </Link>
          <Link
            href="/cookbook"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Browse Cookbook
          </Link>
        </div>
        <span className="inline-flex items-center rounded-sm border-2 border-bark bg-parchment-hi px-3 py-1 font-display text-sm font-bold text-ink">
          {uncheckedItems.length} to buy · {checkedItems.length} checked
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start">
        {/* Quick-Add / Add Manual Item */}
        <Card
          surface="parchment"
          className="min-w-0 lg:col-start-1 lg:row-start-1"
        >
          {isDesktop ? (
            <CardHeader className="border-b-2 border-bark/15 bg-honey/45 pb-4">
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
                Add Manual Item
              </CardTitle>
              <CardDescription>
                Add pantry staples or non-recipe household items directly to your
                checklist.
              </CardDescription>
            </CardHeader>
          ) : null}
          <CardContent className={isDesktop ? "pt-4" : "p-3 sm:p-4"}>
            <form
              onSubmit={(e) => void handleAddManualItem(e)}
              className="space-y-3"
            >
              {isDesktop ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="grocery-manual-name">Item name</Label>
                    <Input
                      id="grocery-manual-name"
                      type="text"
                      placeholder="e.g. Olive oil or Paper towels"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="grocery-manual-amount">
                        Amount (optional)
                      </Label>
                      <Input
                        id="grocery-manual-amount"
                        type="number"
                        min="0.01"
                        step="any"
                        placeholder="e.g. 2"
                        value={manualAmount}
                        onChange={(e) => setManualAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="grocery-manual-unit">Unit (optional)</Label>
                      <Input
                        id="grocery-manual-unit"
                        type="text"
                        placeholder="e.g. cups, g"
                        value={manualUnit}
                        onChange={(e) => setManualUnit(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Label htmlFor="grocery-manual-name">Item name</Label>
                      <Input
                        id="grocery-manual-name"
                        type="text"
                        placeholder="Quick-add item (e.g. Paper towels)"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="sage"
                      className="shrink-0"
                      disabled={addingManual}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {addingManual ? "Adding..." : "Add item"}
                    </Button>
                  </div>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setShowManualDetails((prev) => !prev)}
                      aria-expanded={showManualDetails}
                      className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      {showManualDetails ? "Hide amount & unit" : "+ Amount & unit (optional)"}
                    </button>
                  </div>
                  {showManualDetails && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="grocery-manual-amount">
                          Amount (optional)
                        </Label>
                        <Input
                          id="grocery-manual-amount"
                          type="number"
                          min="0.01"
                          step="any"
                          placeholder="e.g. 2"
                          value={manualAmount}
                          onChange={(e) => setManualAmount(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="grocery-manual-unit">Unit (optional)</Label>
                        <Input
                          id="grocery-manual-unit"
                          type="text"
                          placeholder="e.g. cups, g"
                          value={manualUnit}
                          onChange={(e) => setManualUnit(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
              {manualError && (
                <p
                  role="alert"
                  className="rounded-sm border-2 border-bark bg-honey px-3 py-2 text-sm font-medium text-crimson"
                >
                  {manualError}
                </p>
              )}
              {isDesktop && (
                <Button
                  type="submit"
                  variant="sage"
                  className="w-full"
                  disabled={addingManual}
                >
                  {addingManual ? "Adding..." : "Add item"}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        {/* Shopping Checklist */}
        <Card
          surface="pinned"
          className="min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2"
        >
          <span
            aria-hidden="true"
            className="absolute right-3 top-3 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
          />
          <CardHeader className="flex flex-col gap-3 border-b-2 border-bark/15 bg-honey/45 pb-4 pr-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-xl">
                <CheckSquare className="h-5 w-5 text-primary" aria-hidden="true" />
                Shopping Checklist
              </CardTitle>
              <CardDescription>
                Check off items as you shop. Matching ingredients from Recipes
                and Meal Plans merge automatically.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={checkedItems.length === 0 || clearingChecked}
              onClick={() => void handleClearChecked()}
            >
              {clearingChecked ? "Clearing..." : "Clear checked"}
            </Button>
          </CardHeader>

          <CardContent className="space-y-6 pt-4">
            {loadError && (
              <p
                role="alert"
                className="rounded-sm border-2 border-bark bg-honey px-3 py-2 text-sm font-medium text-crimson"
              >
                {loadError}
              </p>
            )}
            {loading ? (
              <p className="text-sm text-ink-muted">
                Loading your Grocery List...
              </p>
            ) : items.length === 0 ? (
              <div className="rounded-sm border-2 border-dashed border-bark/35 bg-parchment/60 p-6 text-center text-sm text-ink-muted">
                Your Grocery List is empty. Push ingredients from any Recipe or
                Meal Planner date range, or add an item above.
              </div>
            ) : (
              <>
                <section aria-label="Items to buy" className="space-y-2.5">
                  <h2 className="font-display text-base font-bold text-ink">
                    To buy ({uncheckedItems.length})
                  </h2>
                  {uncheckedItems.length === 0 ? (
                    <p className="text-sm text-ink-muted">
                      Everything on your list is checked off.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {uncheckedItems.map(renderChecklistItem)}
                    </ul>
                  )}
                </section>

                {checkedItems.length > 0 && (
                  <section
                    aria-label="Checked items"
                    className="space-y-2.5 border-t-2 border-bark/15 pt-4"
                  >
                    <h2 className="font-display text-base font-bold text-ink-muted">
                      Checked ({checkedItems.length})
                    </h2>
                    <ul className="space-y-2">
                      {checkedItems.map(renderChecklistItem)}
                    </ul>
                  </section>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Generate / Import from Meal Plan */}
        <Card
          surface="parchment"
          className="min-w-0 lg:col-start-1 lg:row-start-2"
        >
          {isDesktop ? (
            <CardHeader className="border-b-2 border-bark/15 bg-honey/45 pb-4">
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <CalendarIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                Generate from Meal Plan
              </CardTitle>
              <CardDescription>
                Aggregate scaled ingredients from scheduled Meals in any date
                range.
              </CardDescription>
            </CardHeader>
          ) : (
            <CardHeader className="border-b-2 border-bark/15 bg-honey/45 p-3 sm:p-4">
              <button
                type="button"
                aria-expanded={importPanelOpen}
                onClick={() => setImportPanelOpen((prev) => !prev)}
                className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-display text-base font-bold text-ink"
              >
                <span className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                  Import from Meal Plan
                </span>
                {importPanelOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                )}
              </button>
            </CardHeader>
          )}
          {(isDesktop || importPanelOpen) && (
            <CardContent className="space-y-3 pt-4">
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPlanStartDate(todayDate);
                    setPlanEndDate(todayDate);
                  }}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPlanStartDate(todayDate);
                    setPlanEndDate(addDaysToLocalDate(todayDate, 6));
                  }}
                >
                  Next 7 days
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="grocery-plan-start">Start date</Label>
                  <Input
                    id="grocery-plan-start"
                    type="date"
                    value={planStartDate}
                    onChange={(e) => setPlanStartDate(e.target.value)}
                  />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="grocery-plan-end">End date</Label>
                  <Input
                    id="grocery-plan-end"
                    type="date"
                    value={planEndDate}
                    onChange={(e) => setPlanEndDate(e.target.value)}
                  />
                </div>
              </div>
              <Button
                type="button"
                variant="default"
                className="w-full"
                disabled={generatingPlan}
                onClick={() => void handleGenerateFromMealPlan()}
              >
                <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                {generatingPlan ? "Generating..." : "Add from Meal Plan"}
              </Button>
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
