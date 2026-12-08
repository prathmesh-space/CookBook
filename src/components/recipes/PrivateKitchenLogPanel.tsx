"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarCheck, Check, Lock, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CookLog, RecipeNote } from "@/lib/domain/types";
import {
  formatCookedAtDate,
  formatCookLogSummary,
} from "@/lib/recipes/kitchen-log";
import {
  createCookLogRequest,
  deleteCookLogRequest,
  deleteRecipeNoteRequest,
  saveRecipeNoteRequest,
  updateCookLogRequest,
} from "@/lib/recipes/kitchen-log-client";

export interface PrivateKitchenLogPanelProps {
  recipeId: string;
  isAuthenticated: boolean;
  signInHref: string;
  privateNote: RecipeNote | null;
  onPrivateNoteChange: (note: RecipeNote | null) => void;
  cookLogs: CookLog[];
  onCookLogsChange: React.Dispatch<React.SetStateAction<CookLog[]>>;
  onAuthError?: (message: string) => void;
  onSuccessToast?: (message: string) => void;
}

export function PrivateKitchenLogPanel({
  recipeId,
  isAuthenticated,
  signInHref,
  privateNote,
  onPrivateNoteChange,
  cookLogs,
  onCookLogsChange,
  onAuthError,
  onSuccessToast,
}: PrivateKitchenLogPanelProps) {
  const propNote = privateNote?.note ?? "";
  const [prevPropNote, setPrevPropNote] = React.useState(propNote);
  const [noteDraft, setNoteDraft] = React.useState(propNote);
  const [cookNoteDraft, setCookNoteDraft] = React.useState("");
  const [editingLogId, setEditingLogId] = React.useState<string | null>(null);
  const [editingLogNote, setEditingLogNote] = React.useState("");
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  if (propNote !== prevPropNote) {
    setPrevPropNote(propNote);
    setNoteDraft(propNote);
  }

  const summaryText = React.useMemo(
    () => formatCookLogSummary(cookLogs),
    [cookLogs],
  );

  async function handleSaveNote(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setBusyAction("save-note");
    const result = await saveRecipeNoteRequest(recipeId, noteDraft);
    setBusyAction(null);

    if (!result.ok) {
      if (result.unauthorized && onAuthError) {
        onAuthError(result.message);
      } else {
        setErrorMessage(result.message);
      }
      return;
    }

    onPrivateNoteChange(result.data.note);
    onSuccessToast?.("Private Note saved.");
  }

  async function handleClearNote() {
    setErrorMessage(null);
    setBusyAction("clear-note");
    const result = await deleteRecipeNoteRequest(recipeId);
    setBusyAction(null);

    if (!result.ok) {
      if (result.unauthorized && onAuthError) {
        onAuthError(result.message);
      } else {
        setErrorMessage(result.message);
      }
      return;
    }

    setNoteDraft("");
    onPrivateNoteChange(null);
    onSuccessToast?.("Private Note cleared.");
  }

  async function handleLogCook(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setBusyAction("log-cook");
    const trimmed = cookNoteDraft.trim();
    const result = await createCookLogRequest(
      recipeId,
      trimmed ? { note: trimmed } : {},
    );
    setBusyAction(null);

    if (!result.ok) {
      if (result.unauthorized && onAuthError) {
        onAuthError(result.message);
      } else {
        setErrorMessage(result.message);
      }
      return;
    }

    setCookNoteDraft("");
    onCookLogsChange((prev) => [result.data.log, ...prev]);
    onSuccessToast?.("Logged to your Cook Log!");
  }

  async function handleSaveEditLog(logId: string) {
    setErrorMessage(null);
    setBusyAction(`edit-${logId}`);
    const result = await updateCookLogRequest(recipeId, logId, {
      note: editingLogNote,
    });
    setBusyAction(null);

    if (!result.ok) {
      if (result.unauthorized && onAuthError) {
        onAuthError(result.message);
      } else {
        setErrorMessage(result.message);
      }
      return;
    }

    onCookLogsChange((prev) =>
      prev.map((item) => (item.id === logId ? result.data.log : item)),
    );
    setEditingLogId(null);
    setEditingLogNote("");
    onSuccessToast?.("Cook Log entry updated.");
  }

  async function handleDeleteLog(logId: string) {
    setErrorMessage(null);
    setBusyAction(`delete-${logId}`);
    const result = await deleteCookLogRequest(recipeId, logId);
    setBusyAction(null);

    if (!result.ok) {
      if (result.unauthorized && onAuthError) {
        onAuthError(result.message);
      } else {
        setErrorMessage(result.message);
      }
      return;
    }

    onCookLogsChange((prev) => prev.filter((item) => item.id !== logId));
    if (editingLogId === logId) {
      setEditingLogId(null);
      setEditingLogNote("");
    }
    onSuccessToast?.("Cook Log entry removed.");
  }

  return (
    <section aria-labelledby="private-kitchen-heading">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
          <h2
            id="private-kitchen-heading"
            className="text-lg font-semibold leading-tight tracking-tight"
          >
            Private Kitchen Notes &amp; Cook Log
          </h2>
          <Badge variant="outline" className="gap-1 text-xs">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Private to you
          </Badge>
        </CardHeader>

        <CardContent className="space-y-5">
          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
              <span>
                Sign in to save private kitchen tweaks and track when you cooked
                this dish.
              </span>
              <Link
                href={signInHref}
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >
                Sign in
              </Link>
            </div>
          ) : (
            <>
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
                >
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleSaveNote} className="space-y-2.5">
                <Label htmlFor="private-kitchen-note">Private Note</Label>
                <textarea
                  id="private-kitchen-note"
                  rows={3}
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  placeholder="Standing tweaks, substitutions, or oven notes (only you can see this)..."
                  className="flex min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busyAction !== null}
                  >
                    {busyAction === "save-note" ? "Saving..." : "Save Note"}
                  </Button>
                  {privateNote && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyAction !== null}
                      onClick={handleClearNote}
                    >
                      Clear Note
                    </Button>
                  )}
                </div>
              </form>

              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <CalendarCheck
                      className="h-4 w-4 text-primary"
                      aria-hidden="true"
                    />
                    <span>{summaryText}</span>
                  </div>
                </div>

                <form
                  onSubmit={handleLogCook}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <Input
                    aria-label="Cook log note"
                    value={cookNoteDraft}
                    onChange={(event) => setCookNoteDraft(event.target.value)}
                    placeholder="Optional note for this cook..."
                    className="flex-1"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busyAction !== null}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {busyAction === "log-cook" ? "Logging..." : "Cooked It!"}
                  </Button>
                </form>

                {cookLogs.length > 0 && (
                  <ul
                    aria-label="Cook history"
                    className="space-y-2 pt-1"
                  >
                    {cookLogs.map((log) => {
                      const isEditing = editingLogId === log.id;
                      return (
                        <li
                          key={log.id}
                          className="rounded-md border border-border bg-muted/20 p-3 text-sm"
                        >
                          {isEditing ? (
                            <div className="space-y-2">
                              <Input
                                aria-label="Edit cook log note"
                                value={editingLogNote}
                                onChange={(event) =>
                                  setEditingLogNote(event.target.value)
                                }
                              />
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busyAction !== null}
                                  onClick={() => handleSaveEditLog(log.id)}
                                >
                                  Save
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditingLogId(null);
                                    setEditingLogNote("");
                                  }}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-xs font-medium text-muted-foreground">
                                  {formatCookedAtDate(log.cookedAt)}
                                </p>
                                {log.note && (
                                  <p className="break-words text-foreground">
                                    {log.note}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Edit cook log from ${formatCookedAtDate(log.cookedAt)}`}
                                  onClick={() => {
                                    setEditingLogId(log.id);
                                    setEditingLogNote(log.note);
                                  }}
                                >
                                  <Pencil
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Delete cook log from ${formatCookedAtDate(log.cookedAt)}`}
                                  disabled={busyAction !== null}
                                  onClick={() => handleDeleteLog(log.id)}
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Delete
                                </Button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
