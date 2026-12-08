"use client";

import * as React from "react";

/**
 * Subscribes to a CSS media query on the client, falling back to `defaultMatches`
 * during SSR or in environments without `window.matchMedia`.
 */
export function useMediaQuery(query: string, defaultMatches = true): boolean {
  const subscribe = React.useCallback(
    (onStoreChange: () => void) => {
      if (
        typeof window === "undefined" ||
        typeof window.matchMedia !== "function"
      ) {
        return () => {};
      }
      const mediaQuery = window.matchMedia(query);
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", onStoreChange);
        return () => mediaQuery.removeEventListener("change", onStoreChange);
      }
      mediaQuery.addListener(onStoreChange);
      return () => mediaQuery.removeListener(onStoreChange);
    },
    [query],
  );

  const getSnapshot = React.useCallback(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return defaultMatches;
    }
    return window.matchMedia(query).matches;
  }, [query, defaultMatches]);

  const getServerSnapshot = React.useCallback(
    () => defaultMatches,
    [defaultMatches],
  );

  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
