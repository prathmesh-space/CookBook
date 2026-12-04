"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, UtensilsCrossed, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { isPersonalWorkspacePath } from "@/lib/auth/routes";
import type { UserSession } from "@/lib/domain/types";
import { PLANNED_SECTIONS, type PlannedSection } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export interface AppShellProps {
  session: UserSession | null;
  children: React.ReactNode;
}

function isSectionActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinkList({
  sections,
  pathname,
  isAuthenticated,
  className,
  itemClassName,
  onNavigate,
}: {
  sections: readonly PlannedSection[];
  pathname: string | null;
  isAuthenticated: boolean;
  className?: string;
  itemClassName?: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className={className}>
      {sections.map((section) => {
        const active = isSectionActive(pathname, section.href);
        const disablePrefetch =
          !isAuthenticated && isPersonalWorkspacePath(section.href);

        return (
          <li key={section.id}>
            <Link
              href={section.href}
              prefetch={disablePrefetch ? false : undefined}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                itemClassName,
              )}
            >
              {section.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({ session, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const currentPath = pathname ?? "";
  const [openPathname, setOpenPathname] = React.useState<string | null>(null);
  const [signingOut, setSigningOut] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState<string | null>(null);
  const mobileMenuOpen = openPathname === currentPath;

  const closeMobileMenu = React.useCallback(() => {
    setOpenPathname(null);
  }, []);

  React.useEffect(() => {
    if (!mobileMenuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPathname(null);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    closeMobileMenu();
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setSignOutError("Unable to sign out right now. Please try again.");
        return;
      }
      if (isPersonalWorkspacePath(currentPath)) {
        router.replace("/login");
      }
      router.refresh();
    } catch {
      setSignOutError("Unable to sign out right now. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <Link
            href="/"
            onClick={closeMobileMenu}
            className="inline-flex shrink-0 items-center gap-2 font-semibold tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />
            <span>CookBook</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center lg:flex"
          >
            <NavLinkList
              sections={PLANNED_SECTIONS}
              pathname={pathname}
              isAuthenticated={Boolean(session)}
              className="flex items-center gap-1"
            />
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {session ? (
              <>
                <Link
                  href="/profile"
                  onClick={closeMobileMenu}
                  className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full"
                >
                  <Badge
                    variant="outline"
                    className="max-w-[96px] truncate px-2.5 py-1 sm:max-w-[180px] sm:px-3"
                  >
                    {session.user.displayName}
                  </Badge>
                </Link>
                {session.user.username && (
                  <Link
                    href={`/u/${session.user.username}`}
                    onClick={closeMobileMenu}
                    className="hidden sm:inline-flex rounded-sm px-1.5 py-1 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    @{session.user.username}
                  </Link>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  className="px-2.5 text-xs sm:px-3 sm:text-sm"
                >
                  {signingOut ? "Signing out..." : "Sign out"}
                </Button>
              </>
            ) : (
              <Link
                href="/login"
                onClick={closeMobileMenu}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Sign in
              </Link>
            )}

            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() =>
                setOpenPathname((prev) =>
                  prev === currentPath ? null : currentPath,
                )
              }
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="border-t border-border bg-background px-4 py-3 lg:hidden"
          >
            <NavLinkList
              sections={PLANNED_SECTIONS}
              pathname={pathname}
              isAuthenticated={Boolean(session)}
              className="flex flex-col gap-1"
              itemClassName="block w-full"
              onNavigate={closeMobileMenu}
            />
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {signOutError && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {signOutError}
          </div>
        )}
        {children}
      </main>

      <footer className="border-t border-border bg-muted/30">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            CookBook — Recipe discovery, Cookbook, Meal Planner, and Nutrition
          </span>
          <div className="flex items-center gap-4">
            <Link
              href="/catalog"
              onClick={closeMobileMenu}
              className="hover:text-foreground"
            >
              Catalog
            </Link>
            <Link
              href="/health"
              prefetch={session ? undefined : false}
              onClick={closeMobileMenu}
              className="hover:text-foreground"
            >
              Health
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
