"use client";

import * as React from "react";
import Link from "next/link";
import { MessageSquare, Pencil, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/ui/UserAvatar";
import type { RecipeComment } from "@/lib/domain/types";
import { MAX_COMMENT_LENGTH } from "@/lib/recipes/social";
import {
  createRecipeCommentRequest,
  deleteRecipeCommentRequest,
  updateRecipeCommentRequest,
} from "@/lib/recipes/social-client";

export interface RecipeCommentsPanelProps {
  recipeId: string;
  initialComments: RecipeComment[];
  isAuthenticated: boolean;
  currentUserId?: string | null;
  currentUsername?: string | null;
  isRecipeOwner?: boolean;
  signInHref: string;
}

export function RecipeCommentsPanel({
  recipeId,
  initialComments,
  isAuthenticated,
  currentUserId = null,
  currentUsername = null,
  isRecipeOwner = false,
  signInHref,
}: RecipeCommentsPanelProps) {
  const [comments, setComments] =
    React.useState<RecipeComment[]>(initialComments);
  const [newBody, setNewBody] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBody, setEditingBody] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newBody.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setError(null);
    const res = await createRecipeCommentRequest(recipeId, trimmed);
    setIsSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      return;
    }

    setComments((prev) => [...prev, res.data.comment]);
    setNewBody("");
  }

  async function handleSaveEdit(commentId: string) {
    const trimmed = editingBody.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setError(null);
    const res = await updateRecipeCommentRequest(recipeId, commentId, trimmed);
    setIsSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      return;
    }

    setComments((prev) =>
      prev.map((item) => (item.id === commentId ? res.data.comment : item)),
    );
    setEditingId(null);
    setEditingBody("");
  }

  async function handleDelete(commentId: string) {
    setIsSubmitting(true);
    setError(null);
    const res = await deleteRecipeCommentRequest(recipeId, commentId);
    setIsSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      return;
    }

    setComments((prev) => prev.filter((item) => item.id !== commentId));
  }

  return (
    <section id="comments" aria-label="Comments" className="print:hidden">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare
              className="h-5 w-5 text-muted-foreground"
              aria-hidden="true"
            />
            <h2 className="text-lg font-semibold tracking-tight">
              Comments ({comments.length})
            </h2>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
            >
              {error}
            </div>
          )}

          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Sign in to leave a comment on this recipe.
              </span>
              <Link href={signInHref} className={buttonVariants({ size: "sm" })}>
                Sign in
              </Link>
            </div>
          ) : !currentUsername ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Set a @username in your profile to post comments.
              </span>
              <Link
                href="/profile"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Set @username
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-2">
              <Label htmlFor="new-recipe-comment">Add a comment</Label>
              <textarea
                id="new-recipe-comment"
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                maxLength={MAX_COMMENT_LENGTH}
                rows={3}
                placeholder="Share how this turned out or any tips..."
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {newBody.length}/{MAX_COMMENT_LENGTH}
                </span>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting || newBody.trim().length === 0}
                >
                  Post comment
                </Button>
              </div>
            </form>
          )}

          {comments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No comments yet. Be the first to share a note!
            </p>
          ) : (
            <ul className="space-y-4">
              {comments.map((comment) => {
                const isAuthor =
                  Boolean(currentUserId) && comment.userId === currentUserId;
                const canDelete = isAuthor || isRecipeOwner;
                const isEditing = editingId === comment.id;

                return (
                  <li
                    key={comment.id}
                    className="rounded-lg border border-border bg-muted/20 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <Link
                          href={`/u/${comment.username}`}
                          aria-label={`View ${comment.displayName}'s profile`}
                          className="inline-flex shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                        >
                          <UserAvatar
                            src={comment.avatarUrl}
                            displayName={comment.displayName}
                            size="sm"
                          />
                        </Link>
                        <Link
                          href={`/u/${comment.username}`}
                          className="break-words font-semibold text-foreground hover:text-primary hover:underline underline-offset-2"
                        >
                          {comment.displayName}
                        </Link>
                        <Link
                          href={`/u/${comment.username}`}
                          className="break-all text-xs text-primary underline underline-offset-2"
                        >
                          @{comment.username}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {new Date(comment.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      {(isAuthor || canDelete) && !isEditing && (
                        <div className="flex items-center gap-1">
                          {isAuthor && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isSubmitting}
                              onClick={() => {
                                setEditingId(comment.id);
                                setEditingBody(comment.body);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isSubmitting}
                              onClick={() => void handleDelete(comment.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Delete
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          aria-label="Edit comment"
                          value={editingBody}
                          onChange={(e) => setEditingBody(e.target.value)}
                          maxLength={MAX_COMMENT_LENGTH}
                          rows={2}
                          className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
                        />
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              isSubmitting || editingBody.trim().length === 0
                            }
                            onClick={() => void handleSaveEdit(comment.id)}
                          >
                            Save
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingId(null);
                              setEditingBody("");
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                        {comment.body}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
