"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UserProfile } from "@/lib/domain/types";

export interface ProfileSettingsFormProps {
  initialProfile: UserProfile;
}

export function ProfileSettingsForm({
  initialProfile,
}: ProfileSettingsFormProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = React.useState(
    initialProfile.displayName,
  );
  const [preferencesInput, setPreferencesInput] = React.useState(
    initialProfile.dietaryPreferences.join(", "),
  );
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);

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

      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          dietaryPreferences,
        }),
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
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <h1 className="text-2xl font-semibold leading-tight tracking-tight">
          Profile settings
        </h1>
        <CardDescription>
          Manage your display name and dietary preferences for CookBook.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="profile-email">Email</Label>
            <Input
              id="profile-email"
              type="email"
              value={initialProfile.email}
              disabled
              readOnly
            />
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
            <Label htmlFor="profile-dietary-preferences">
              Dietary preferences (comma-separated)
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

          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save profile"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
