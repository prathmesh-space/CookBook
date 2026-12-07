"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, User, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { SectionPixelIcon } from "@/components/ui/SectionPixelIcon";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { isSafeAvatarUrl } from "@/lib/auth/validation";
import { isPersonalWorkspacePath } from "@/lib/auth/routes";
import type { UserSession } from "@/lib/domain/types";
import {
  PLANNED_SECTIONS,
  type PlannedSection,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";

const PUBLIC_SECTIONS = PLANNED_SECTIONS.filter((s) => !s.requiresAuth);
const KITCHEN_SECTIONS = PLANNED_SECTIONS.filter((s) => s.requiresAuth);

export interface AppShellProps {
  session: UserSession | null;
  children: React.ReactNode;
}

function isSectionActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinkItem({
  section,
  active,
  disablePrefetch,
  variant,
  onNavigate,
}: {
  section: PlannedSection;
  active: boolean;
  disablePrefetch: boolean;
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
}) {
  if (variant === "mobile") {
    return (
      <li>
        <Link
          href={section.href}
          prefetch={disablePrefetch ? false : undefined}
          aria-current={active ? "page" : undefined}
          onClick={onNavigate}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-sm border-2 px-3 py-2 font-display text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber",
            active
              ? "border-bark bg-parchment-hi font-bold text-ink shadow-[inset_4px_0_0_0_var(--amber)]"
              : "border-transparent text-ink hover:border-bark/35 hover:bg-parchment-hi/75",
          )}
        >
          <SectionPixelIcon section={section.id} className="h-4 w-4 shrink-0" />
          <span>{section.label}</span>
        </Link>
      </li>
    );
  }

  return (
    <li className="flex items-center">
      <Link
        href={section.href}
        prefetch={disablePrefetch ? false : undefined}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={cn(
          "whitespace-nowrap rounded-sm border-2 font-display text-sm font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber",
          active
            ? "border-bark bg-amber px-3 py-1.5 font-bold text-ink shadow-[inset_0_2px_0_0_var(--gold),0_2px_0_0_var(--bark)]"
            : "border-transparent px-2.5 py-1.5 text-parchment-hi/95 hover:text-gold",
        )}
      >
        {section.label}
      </Link>
    </li>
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
    <div className="min-h-screen bg-meadow p-2 text-ink sm:p-4 md:p-6">
      {/* 3-Layer Stepped Oak Bevel Picture-Frame Border */}
      <div className="mx-auto max-w-7xl rounded-sm bg-bark p-1 shadow-[0_6px_0_rgba(74,31,10,0.28)]">
        <div className="rounded-sm bg-oak p-1.5 shadow-[inset_3px_3px_0_var(--cedar),inset_-3px_-3px_0_var(--mahogany)]">
          <div className="rounded-sm bg-mahogany p-1 shadow-[inset_2px_2px_0_var(--cedar),inset_-2px_-2px_0_var(--bark)]">
            <div className="flex min-h-[calc(100vh-3rem)] flex-col bg-parchment">
              <header className="w-full border-b-2 border-bark bg-oak shadow-[inset_0_2px_0_0_var(--cedar),inset_0_-2px_0_0_var(--mahogany)] print:hidden">
                <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-5">
                  <Link
                    href="/"
                    onClick={closeMobileMenu}
                    className="pixel-keycap inline-flex shrink-0 items-center gap-2 rounded-sm bg-parchment-hi px-2.5 py-1 font-display text-base font-bold tracking-tight text-ink hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                  >
                    <svg
                      aria-hidden="true"
                      className="h-6 w-6 shrink-0"
                      shapeRendering="crispEdges"
                      viewBox="0 0 32 32"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <rect x="1" y="1" width="30" height="30" fill="#4A1F0A" />
                      <rect x="3" y="3" width="26" height="26" fill="#FFF4D4" />
                      <rect x="3" y="27" width="26" height="2" fill="#E2B572" />
                      <rect x="27" y="3" width="2" height="26" fill="#F6D79A" />

                      <rect x="18" y="5" width="2" height="2" fill="#DC9142" />
                      <rect x="20" y="7" width="2" height="2" fill="#DC9142" />
                      <rect x="18" y="9" width="2" height="2" fill="#F4A925" />

                      <rect x="23" y="6" width="2" height="2" fill="#DC9142" />
                      <rect x="25" y="8" width="2" height="2" fill="#F4A925" />

                      <rect x="13" y="7" width="4" height="2" fill="#4A1F0A" />
                      <rect x="14" y="8" width="2" height="1" fill="#F4A925" />
                      <rect x="9" y="9" width="12" height="2" fill="#4A1F0A" />
                      <rect x="10" y="10" width="10" height="1" fill="#B86624" />
                      <rect x="7" y="11" width="16" height="2" fill="#4A1F0A" />
                      <rect x="8" y="11" width="14" height="1" fill="#DC9142" />

                      <rect x="4" y="15" width="3" height="2" fill="#4A1F0A" />
                      <rect x="5" y="16" width="2" height="2" fill="#B86624" />
                      <rect x="25" y="15" width="3" height="2" fill="#4A1F0A" />
                      <rect x="25" y="16" width="2" height="2" fill="#B86624" />

                      <rect x="7" y="13" width="18" height="11" fill="#4A1F0A" />
                      <rect x="9" y="14" width="14" height="9" fill="#A82419" />
                      <rect x="9" y="14" width="14" height="2" fill="#DC9142" />
                      <rect x="11" y="17" width="2" height="4" fill="#FFD046" />
                      <rect x="9" y="23" width="14" height="2" fill="#4A1F0A" />
                      <rect x="10" y="24" width="12" height="1" fill="#6F2E0E" />
                    </svg>
                    <span>CookBook</span>
                  </Link>

                  <nav
                    aria-label="Primary navigation"
                    className="hidden self-center lg:flex"
                  >
                    <ul className="flex items-center gap-0.5 xl:gap-1">
                      {PUBLIC_SECTIONS.map((section) => (
                        <NavLinkItem
                          key={section.id}
                          section={section}
                          active={isSectionActive(pathname, section.href)}
                          disablePrefetch={false}
                          variant="desktop"
                        />
                      ))}
                      {KITCHEN_SECTIONS.map((section) => (
                        <NavLinkItem
                          key={section.id}
                          section={section}
                          active={isSectionActive(pathname, section.href)}
                          disablePrefetch={!session && isPersonalWorkspacePath(section.href)}
                          variant="desktop"
                        />
                      ))}
                    </ul>
                  </nav>

                  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                    {session ? (
                      <>
                        <Link
                          href={
                            session.user.username
                              ? `/u/${session.user.username}`
                              : "/profile"
                          }
                          onClick={closeMobileMenu}
                          title={`${session.user.displayName}${session.user.username ? ` (@${session.user.username})` : ""}`}
                          className="pixel-keycap inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-sm bg-parchment-hi text-ink hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                        >
                          {isSafeAvatarUrl(session.user.avatarUrl) ? (
                            <UserAvatar
                              src={session.user.avatarUrl}
                              displayName={session.user.displayName}
                              size="md"
                              decorative
                              className="h-full w-full border-0"
                            />
                          ) : (
                            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span className="sr-only">
                            {session.user.displayName}
                          </span>
                        </Link>
                        {session.user.username && (
                          <Link
                            href={`/u/${session.user.username}`}
                            onClick={closeMobileMenu}
                            className="sr-only focus:not-sr-only focus:inline-flex focus:items-center focus:rounded-sm focus:border focus:border-bark focus:bg-parchment-hi focus:px-2 focus:py-1 focus:font-pixel focus:text-[11px] focus:font-bold focus:text-ink focus:outline-none focus:ring-2 focus:ring-amber"
                          >
                            @{session.user.username}
                          </Link>
                        )}
                      </>
                    ) : (
                      <Link
                        href="/login"
                        onClick={closeMobileMenu}
                        className={cn(
                          buttonVariants({ variant: "amber", size: "sm" }),
                          "h-8 px-3 text-xs sm:text-sm",
                        )}
                      >
                        Sign in
                      </Link>
                    )}

                    <Button
                      variant="parchment"
                      size="icon"
                      className="h-9 w-9 lg:hidden"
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
                    className="border-t-2 border-bark bg-honey px-4 py-3 shadow-[inset_0_3px_0_0_rgba(111,46,14,0.16)] lg:hidden"
                  >
                    <div className="space-y-3">
                      <div>
                        <p className="mb-1 px-1 font-display text-xs font-bold text-ink-muted">
                          Discover
                        </p>
                        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-3">
                          {PUBLIC_SECTIONS.map((section) => (
                            <NavLinkItem
                              key={section.id}
                              section={section}
                              active={isSectionActive(pathname, section.href)}
                              disablePrefetch={false}
                              variant="mobile"
                              onNavigate={closeMobileMenu}
                            />
                          ))}
                        </ul>
                      </div>
                      <div className="border-t border-bark/25 pt-2.5">
                        <p className="mb-1 px-1 font-display text-xs font-bold text-ink-muted">
                          My Kitchen
                        </p>
                        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                          {KITCHEN_SECTIONS.map((section) => (
                            <NavLinkItem
                              key={section.id}
                              section={section}
                              active={isSectionActive(pathname, section.href)}
                              disablePrefetch={!session && isPersonalWorkspacePath(section.href)}
                              variant="mobile"
                              onNavigate={closeMobileMenu}
                            />
                          ))}
                        </ul>
                      </div>
                    </div>
                  </nav>
                )}
              </header>

              <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
                {signOutError && (
                  <div
                    role="alert"
                    className="mb-4 rounded-sm border-2 border-bark bg-crimson px-3 py-2 text-sm font-medium text-parchment-hi"
                  >
                    {signOutError}
                  </div>
                )}
                {children}
              </main>

              <footer className="border-t-2 border-bark bg-honey/60">
                <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <span>
                    CookBook — Recipe discovery, Cookbook, Meal Planner, and Nutrition
                  </span>
                  <div className="flex items-center gap-4 font-semibold text-primary">
                    <Link
                      href="/catalog"
                      onClick={closeMobileMenu}
                      className="hover:text-ink"
                    >
                      Catalog
                    </Link>
                    <Link
                      href="/health"
                      prefetch={session ? undefined : false}
                      onClick={closeMobileMenu}
                      className="hover:text-ink"
                    >
                      Health
                    </Link>
                    {session && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={signingOut}
                        onClick={handleSignOut}
                        className="h-7 px-2.5 text-xs"
                      >
                        {signingOut ? "Signing out..." : "Sign out"}
                      </Button>
                    )}
                  </div>
                </div>
              </footer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
