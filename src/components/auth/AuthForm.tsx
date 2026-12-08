"use client";

import * as React from "react";
import Link from "next/link";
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
import { sanitizeNextPath } from "@/lib/auth/routes";

export interface AuthFormProps {
  mode: "login" | "signup";
  nextPath: string;
  authPrompt?: string | null;
  initialError?: string | null;
}

interface AuthApiErrorBody {
  error?: {
    message?: string;
    fieldErrors?: Record<string, string[]>;
  };
}

export function AuthForm({
  mode,
  nextPath,
  authPrompt,
  initialError,
}: AuthFormProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const safeNext = sanitizeNextPath(nextPath, "/");

  const [displayName, setDisplayName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(
    initialError ?? null,
  );
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, string[]>
  >({});
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = React.useState(false);

  const alternateHref = React.useMemo(() => {
    const base = isSignup ? "/login" : "/signup";
    return safeNext === "/" ? base : `${base}?next=${encodeURIComponent(safeNext)}`;
  }, [isSignup, safeNext]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});
    setInfoMessage(null);
    setIsSubmitting(true);

    try {
      const endpoint = isSignup ? "/api/auth/signup" : "/api/auth/login";
      const payload = isSignup
        ? { displayName, username, email, password }
        : { email, password };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as AuthApiErrorBody & {
        session?: unknown;
        requiresEmailConfirmation?: boolean;
      };

      if (!response.ok) {
        setErrorMessage(
          body.error?.message ||
            (isSignup
              ? "Unable to create your account."
              : "Invalid email or password."),
        );
        if (body.error?.fieldErrors) {
          setFieldErrors(body.error.fieldErrors);
        }
        return;
      }

      if (body.requiresEmailConfirmation) {
        setInfoMessage(
          "Account created. Check your email to confirm your address before signing in.",
        );
        return;
      }

      router.push(safeNext);
      router.refresh();
    } catch {
      setErrorMessage(
        "Unable to reach the authentication service. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setFieldErrors({});
    setInfoMessage(null);
    setIsOAuthLoading(true);

    try {
      const response = await fetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google", next: safeNext }),
      });

      const body = (await response.json()) as AuthApiErrorBody & {
        url?: string;
      };

      if (!response.ok || !body.url) {
        setErrorMessage(
          body.error?.message || "Unable to start Google sign-in right now.",
        );
        return;
      }

      window.location.assign(body.url);
    } catch {
      setErrorMessage("Unable to connect to Google sign-in. Please try again.");
    } finally {
      setIsOAuthLoading(false);
    }
  }

  const busy = isSubmitting || isOAuthLoading;

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader className="space-y-2 p-4 sm:p-5">
        <h1 className="text-2xl font-semibold leading-tight tracking-tight">
          {isSignup ? "Create your CookBook account" : "Sign in to CookBook"}
        </h1>
        <CardDescription>
          {isSignup
            ? "Save recipes to your Cookbook, plan Meals, and track daily Nutrition Goals."
            : "Access your private Cookbook, Meal Planner, Grocery List, and Nutrition Goals."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5 p-4 pt-0 sm:p-5 sm:pt-0">
        {authPrompt && (
          <div
            role="status"
            className="rounded-md border border-border bg-muted/60 px-3 py-2 text-sm text-foreground"
          >
            {authPrompt}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {errorMessage}
          </div>
        )}

        {infoMessage && (
          <div
            role="status"
            className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
          >
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {isSignup && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="auth-display-name">Display name</Label>
                <Input
                  id="auth-display-name"
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  placeholder="Chef Ada"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.displayName?.length)}
                  aria-describedby={
                    fieldErrors.displayName?.length
                      ? "auth-display-name-error"
                      : undefined
                  }
                  required
                  disabled={busy}
                />
                {fieldErrors.displayName?.[0] && (
                  <p
                    id="auth-display-name-error"
                    className="text-xs text-red-700"
                  >
                    {fieldErrors.displayName[0]}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="auth-username">Username</Label>
                <Input
                  id="auth-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="chef_ada"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.username?.length)}
                  aria-describedby={
                    fieldErrors.username?.length
                      ? "auth-username-error"
                      : undefined
                  }
                  required
                  disabled={busy}
                />
                {fieldErrors.username?.[0] && (
                  <p
                    id="auth-username-error"
                    className="text-xs text-red-700"
                  >
                    {fieldErrors.username[0]}
                  </p>
                )}
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="auth-email">Email</Label>
            <Input
              id="auth-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(fieldErrors.email?.length)}
              aria-describedby={
                fieldErrors.email?.length ? "auth-email-error" : undefined
              }
              required
              disabled={busy}
            />
            {fieldErrors.email?.[0] && (
              <p id="auth-email-error" className="text-xs text-red-700">
                {fieldErrors.email[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="auth-password">Password</Label>
            <Input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              placeholder={isSignup ? "At least 8 characters" : "Enter your password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password?.length)}
              aria-describedby={
                fieldErrors.password?.length ? "auth-password-error" : undefined
              }
              required
              disabled={busy}
            />
            {fieldErrors.password?.[0] && (
              <p id="auth-password-error" className="text-xs text-red-700">
                {fieldErrors.password[0]}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={busy}>
            {isSubmitting
              ? isSignup
                ? "Creating account..."
                : "Signing in..."
              : isSignup
                ? "Create account"
                : "Sign in"}
          </Button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-border" />
          <span className="px-3 text-xs uppercase tracking-wider text-muted-foreground">
            or
          </span>
          <div className="flex-grow border-t border-border" />
        </div>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={busy}
          onClick={handleGoogleSignIn}
        >
          {isOAuthLoading ? "Connecting to Google..." : "Continue with Google"}
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          {isSignup ? "Already have an account? " : "Don\u2019t have an account? "}
          <Link
            href={alternateHref}
            className="font-medium text-foreground underline underline-offset-4 hover:text-foreground/80"
          >
            {isSignup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
