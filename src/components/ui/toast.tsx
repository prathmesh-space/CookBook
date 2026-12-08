"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ToastNotification {
  id: string;
  kind: "success" | "error" | "info";
  message: string;
}

export function createToastId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useToastQueue() {
  const [toasts, setToasts] = React.useState<ToastNotification[]>([]);
  const timersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = React.useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = React.useCallback(
    (kind: ToastNotification["kind"], message: string) => {
      const id = createToastId();
      setToasts((prev) => [...prev.slice(-2), { id, kind, message }]);
      if (kind !== "error") {
        const timer = setTimeout(() => dismissToast(id), 6000);
        timersRef.current.set(id, timer);
      }
    },
    [dismissToast],
  );

  return { toasts, pushToast, dismissToast };
}

export interface ToastRegionProps {
  toasts: readonly ToastNotification[];
  onDismiss: (id: string) => void;
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 right-4 z-50 flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-sm lg:bottom-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      {toasts.map((toast) => {
        const isError = toast.kind === "error";
        return (
          <div
            key={toast.id}
            role={isError ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-md",
              isError
                ? "border-red-300 bg-red-50 text-red-900"
                : toast.kind === "success"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-border bg-card text-foreground",
            )}
          >
            <span className="leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded opacity-80 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
