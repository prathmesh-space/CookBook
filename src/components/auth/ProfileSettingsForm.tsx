"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/ui/UserAvatar";
import type { Recipe, SocialLinks, UserProfile } from "@/lib/domain/types";

export interface ProfileSettingsFormProps {
  initialProfile: UserProfile;
  availablePublicRecipes?: Recipe[];
}

export function ProfileSettingsForm({
  initialProfile,
  availablePublicRecipes = [],
}: ProfileSettingsFormProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = React.useState(
    initialProfile.displayName,
  );
  const [username, setUsername] = React.useState(
    initialProfile.username ?? "",
  );
  const [avatarUrl, setAvatarUrl] = React.useState(
    initialProfile.avatarUrl ?? "",
  );
  const [isUploadingAvatar, setIsUploadingAvatar] = React.useState(false);
  const [bio, setBio] = React.useState(initialProfile.bio ?? "");
  const [website, setWebsite] = React.useState(
    initialProfile.socialLinks?.website ?? "",
  );
  const [instagram, setInstagram] = React.useState(
    initialProfile.socialLinks?.instagram ?? "",
  );
  const [youtube, setYoutube] = React.useState(
    initialProfile.socialLinks?.youtube ?? "",
  );
  const [tiktok, setTiktok] = React.useState(
    initialProfile.socialLinks?.tiktok ?? "",
  );
  const [topRecipeIds, setTopRecipeIds] = React.useState<string[]>(
    initialProfile.topRecipeIds ?? [],
  );
  const [preferencesInput, setPreferencesInput] = React.useState(
    initialProfile.dietaryPreferences.join(", "),
  );
  const [recipeSearch, setRecipeSearch] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [hasUsername, setHasUsername] = React.useState(
    Boolean(initialProfile.username),
  );

  const needsUsername = !hasUsername;

  const recipeById = React.useMemo(() => {
    const map = new Map<string, Recipe>();
    for (const recipe of availablePublicRecipes) {
      map.set(recipe.id, recipe);
    }
    return map;
  }, [availablePublicRecipes]);

  const filteredCandidates = React.useMemo(() => {
    const term = recipeSearch.trim().toLowerCase();
    return availablePublicRecipes
      .filter((recipe) => recipe.isPublic && !topRecipeIds.includes(recipe.id))
      .filter(
        (recipe) =>
          !term ||
          recipe.title.toLowerCase().includes(term) ||
          (recipe.authorName ?? "").toLowerCase().includes(term),
      )
      .slice(0, 8);
  }, [availablePublicRecipes, recipeSearch, topRecipeIds]);

  function handlePinRecipe(recipeId: string) {
    setErrorMessage(null);
    if (topRecipeIds.includes(recipeId)) return;
    if (topRecipeIds.length >= 3) {
      setErrorMessage("You can pin at most 3 favorite recipes.");
      return;
    }
    setTopRecipeIds((prev) => [...prev, recipeId]);
  }

  function handleRemoveTopRecipe(recipeId: string) {
    setTopRecipeIds((prev) => prev.filter((id) => id !== recipeId));
  }

  async function handleAvatarUpload(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsUploadingAvatar(true);
    setErrorMessage(null);
    setSavedMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/profile/avatar", {
        method: "POST",
        body: formData,
      });
      const body = (await response.json()) as {
        avatarUrl?: string;
        error?: { message?: string };
      };

      if (!response.ok || !body.avatarUrl) {
        setErrorMessage(
          body.error?.message || "Unable to upload profile picture.",
        );
        return;
      }

      setAvatarUrl(body.avatarUrl);
      setSavedMessage("Profile picture uploaded. Click Save profile to apply it.");
    } catch {
      setErrorMessage("Unable to upload profile picture right now.");
    } finally {
      setIsUploadingAvatar(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSavedMessage(null);
    setSaving(true);

    try {
      const dietaryPreferences = preferencesInput
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      const socialLinks: SocialLinks = {
        website: website.trim() || null,
        instagram: instagram.trim() || null,
        youtube: youtube.trim() || null,
        tiktok: tiktok.trim() || null,
      };

      const payload: Record<string, unknown> = {
        displayName,
        avatarUrl: avatarUrl.trim() || null,
        bio: bio.trim() || null,
        socialLinks,
        topRecipeIds,
        dietaryPreferences,
      };

      if (username.trim()) {
        payload.username = username.trim();
      }

      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as {
        profile?: UserProfile;
        error?: { message?: string };
      };

      if (!response.ok || !body.profile) {
        setErrorMessage(
          body.error?.message || "Unable to update your profile.",
        );
        return;
      }

      setDisplayName(body.profile.displayName);
      setUsername(body.profile.username ?? "");
      setHasUsername(Boolean(body.profile.username));
      setAvatarUrl(body.profile.avatarUrl ?? "");
      setBio(body.profile.bio ?? "");
      setWebsite(body.profile.socialLinks?.website ?? "");
      setInstagram(body.profile.socialLinks?.instagram ?? "");
      setYoutube(body.profile.socialLinks?.youtube ?? "");
      setTiktok(body.profile.socialLinks?.tiktok ?? "");
      setTopRecipeIds(body.profile.topRecipeIds ?? []);
      setPreferencesInput(body.profile.dietaryPreferences.join(", "));
      setSavedMessage("Profile updated.");
      router.refresh();
    } catch {
      setErrorMessage("Unable to save profile changes right now.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="oak-bevel rounded-sm p-4 text-parchment-hi sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
              Profile settings
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
              Manage your @username, public bio, social links, Top 3 favorites,
              and dietary preferences.
            </p>
          </div>
          {username.trim() && !needsUsername && (
            <Link
              href={`/u/${username.trim().toLowerCase()}`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              View public profile
            </Link>
          )}
        </div>
      </header>

      <Card surface="parchment">
        <CardContent className="space-y-5 p-4 pt-5 sm:p-5 sm:pt-6">
          {needsUsername && (
            <div
              role="status"
              className="rounded-sm border-2 border-bark bg-honey px-3.5 py-2.5 text-sm font-medium text-ink"
            >
              Choose a @username below before publishing recipes, commenting, or
              viewing your public profile.
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-sm border-2 border-bark bg-honey px-3.5 py-2.5 text-sm font-medium text-crimson"
            >
              {errorMessage}
            </div>
          )}

          {savedMessage && (
            <div
              role="status"
              className="rounded-sm border-2 border-bark bg-sage-tint px-3.5 py-2.5 text-sm font-medium text-ink"
            >
              {savedMessage}
            </div>
          )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-3 rounded-sm border-2 border-bark/25 bg-parchment-hi/70 p-3 sm:p-4">
            <p className="font-display text-base font-bold text-ink">
              Profile picture
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <UserAvatar
                src={avatarUrl}
                displayName={displayName || initialProfile.displayName}
                size="lg"
                alt={`${displayName || initialProfile.displayName} profile picture`}
              />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="profile-avatar-upload"
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "cursor-pointer",
                    })}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isUploadingAvatar
                        ? "Uploading..."
                        : avatarUrl.trim()
                          ? "Change picture"
                          : "Upload picture"}
                    </span>
                    <input
                      id="profile-avatar-upload"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label="Profile picture file"
                      disabled={saving || isUploadingAvatar}
                      onChange={(event) => void handleAvatarUpload(event)}
                      className="sr-only"
                    />
                  </label>
                  {avatarUrl.trim() && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving || isUploadingAvatar}
                      onClick={() => {
                        setAvatarUrl("");
                        setErrorMessage(null);
                      }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Remove
                    </Button>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="profile-avatar-url" className="text-xs">
                    Or paste image URL
                  </Label>
                  <Input
                    id="profile-avatar-url"
                    name="avatarUrl"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="https://example.com/avatar.jpg"
                    value={avatarUrl}
                    onChange={(event) => setAvatarUrl(event.target.value)}
                    disabled={saving || isUploadingAvatar}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  JPEG, PNG, or WebP up to 5 MB. Shown on your profile, Feed
                  cards, and recipe pages.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                value={initialProfile.email}
                disabled
                readOnly
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="profile-username">Username (@handle)</Label>
              <Input
                id="profile-username"
                name="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="chef_ada"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required={needsUsername}
                disabled={saving}
              />
              <p className="text-xs text-muted-foreground">
                3–30 lowercase letters, numbers, underscores, or hyphens.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-display-name">Display name</Label>
            <Input
              id="profile-display-name"
              name="displayName"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              required
              disabled={saving}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="profile-bio">Bio</Label>
              <span className="text-xs text-muted-foreground">
                {bio.length}/280
              </span>
            </div>
            <textarea
              id="profile-bio"
              name="bio"
              rows={3}
              maxLength={280}
              placeholder="Tell fellow cooks what you love making..."
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              disabled={saving}
              className="recessed-slot flex min-h-11 w-full rounded-sm px-3 py-2 text-base text-ink placeholder:text-ink-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
            />
          </div>

          <fieldset className="space-y-3 rounded-sm border-2 border-bark/25 bg-parchment-hi/70 p-3 sm:p-4">
            <legend className="px-1.5 font-display text-base font-bold text-ink">
              Social links
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="profile-website">Website</Label>
                <Input
                  id="profile-website"
                  name="website"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="https://yoursite.com"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                  disabled={saving}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-instagram">Instagram</Label>
                <Input
                  id="profile-instagram"
                  name="instagram"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="https://instagram.com/handle"
                  value={instagram}
                  onChange={(event) => setInstagram(event.target.value)}
                  disabled={saving}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-youtube">YouTube</Label>
                <Input
                  id="profile-youtube"
                  name="youtube"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="https://youtube.com/@handle"
                  value={youtube}
                  onChange={(event) => setYoutube(event.target.value)}
                  disabled={saving}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="profile-tiktok">TikTok</Label>
                <Input
                  id="profile-tiktok"
                  name="tiktok"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="https://tiktok.com/@handle"
                  value={tiktok}
                  onChange={(event) => setTiktok(event.target.value)}
                  disabled={saving}
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3 rounded-sm border-2 border-bark/25 bg-parchment-hi/70 p-3 sm:p-4">
            <legend className="px-1.5 font-display text-base font-bold text-ink">
              Top 3 Favorite Public Recipes ({topRecipeIds.length}/3)
            </legend>
            {topRecipeIds.length > 0 ? (
              <ul className="space-y-2">
                {topRecipeIds.map((id, index) => {
                  const recipe = recipeById.get(id);
                  return (
                    <li
                      key={id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-bark/25 bg-parchment-hi px-3 py-2 text-sm text-ink"
                    >
                      <span className="min-w-0 flex-1 break-words font-medium">
                        #{index + 1} {recipe ? recipe.title : id}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveTopRecipe(id)}
                        disabled={saving}
                      >
                        Remove
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-ink-muted">
                No Top 3 favorites pinned yet. Pick up to 3 public recipes below
                or click &ldquo;Pin to Top 3&rdquo; on any public recipe.
              </p>
            )}

            {availablePublicRecipes.length > 0 && topRecipeIds.length < 3 && (
              <div className="space-y-2 pt-1">
                <Input
                  type="search"
                  aria-label="Search public recipes to pin"
                  placeholder="Search public recipes to pin..."
                  value={recipeSearch}
                  onChange={(event) => setRecipeSearch(event.target.value)}
                  disabled={saving}
                />
                <div className="flex flex-wrap gap-2">
                  {filteredCandidates.map((recipe) => (
                    <Button
                      key={recipe.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-auto max-w-full whitespace-normal text-left"
                      onClick={() => handlePinRecipe(recipe.id)}
                      disabled={saving}
                    >
                      Pin {recipe.title}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="profile-dietary-preferences">
              Dietary preferences (comma-separated, private)
            </Label>
            <Input
              id="profile-dietary-preferences"
              name="dietaryPreferences"
              placeholder="vegetarian, gluten-free"
              value={preferencesInput}
              onChange={(event) => setPreferencesInput(event.target.value)}
              disabled={saving}
            />
          </div>

          <Button
            type="submit"
            variant="sage"
            className="w-full sm:w-auto"
            disabled={saving || isUploadingAvatar}
          >
            {saving ? "Saving..." : "Save profile"}
          </Button>
        </form>
      </CardContent>
    </Card>
    </div>
  );
}
