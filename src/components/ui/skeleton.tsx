import { cn } from "@/lib/utils";

export interface LedgerSkeletonProps {
  className?: string;
  tone?: "parchment" | "wood";
}

/**
 * Tactile Pastoral Ledger skeleton block matching the parchment & oak aesthetic.
 */
export function LedgerSkeleton({
  className,
  tone = "parchment",
}: LedgerSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-sm",
        tone === "wood"
          ? "ledger-shimmer-wood border border-parchment-hi/20"
          : "ledger-shimmer border border-bark/20",
        className,
      )}
    />
  );
}

export function OakHeaderSkeleton({
  hasAction = false,
}: {
  hasAction?: boolean;
}) {
  return (
    <div className="oak-bevel rounded-sm p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2.5">
          <LedgerSkeleton tone="wood" className="h-8 w-48 sm:h-9 sm:w-64" />
          <LedgerSkeleton tone="wood" className="h-4 w-72 max-w-full sm:w-96" />
        </div>
        {hasAction && (
          <LedgerSkeleton tone="wood" className="h-9 w-36 shrink-0" />
        )}
      </div>
    </div>
  );
}

export function RecipeGridSkeleton({
  label,
  cardCount = 6,
}: {
  label: string;
  cardCount?: number;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="space-y-6"
    >
      <OakHeaderSkeleton hasAction />

      {/* Recessed filter & search bar */}
      <div className="rounded-sm border-2 border-bark bg-parchment-hi p-4 shadow-[0_3px_0_0_rgba(74,31,10,0.2)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <LedgerSkeleton className="h-10 flex-1" />
          <div className="flex flex-wrap gap-2">
            <LedgerSkeleton className="h-9 w-24" />
            <LedgerSkeleton className="h-9 w-24" />
            <LedgerSkeleton className="h-9 w-28" />
          </div>
        </div>
      </div>

      {/* Recipe cards grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cardCount }).map((_, index) => (
          <div
            key={index}
            className="flex flex-col justify-between rounded-sm border-2 border-bark bg-parchment-hi p-4 shadow-[0_3px_0_0_rgba(74,31,10,0.2)]"
          >
            <div className="space-y-3">
              <LedgerSkeleton className="h-36 w-full" />
              <div className="flex items-center gap-2">
                <LedgerSkeleton className="h-5 w-16" />
                <LedgerSkeleton className="h-5 w-20" />
              </div>
              <LedgerSkeleton className="h-6 w-4/5" />
              <LedgerSkeleton className="h-4 w-full" />
              <LedgerSkeleton className="h-4 w-2/3" />
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-bark/15 pt-3">
              <LedgerSkeleton className="h-4 w-20" />
              <LedgerSkeleton className="h-8 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SplitWorkspaceSkeleton({
  label,
  title,
  subtitle,
}: {
  label: string;
  title?: string;
  subtitle?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="space-y-6"
    >
      {title ? (
        <header className="oak-bevel rounded-sm p-5 text-parchment-hi sm:p-6">
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
              {title}
            </h1>
            {subtitle && (
              <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
                {subtitle}
              </p>
            )}
          </div>
        </header>
      ) : (
        <OakHeaderSkeleton />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-sm border-2 border-bark bg-parchment-hi p-5 shadow-[0_3px_0_0_rgba(74,31,10,0.2)] lg:col-span-5">
          <LedgerSkeleton className="h-6 w-40" />
          <LedgerSkeleton className="h-10 w-full" />
          <LedgerSkeleton className="h-10 w-full" />
          <LedgerSkeleton className="h-24 w-full" />
          <LedgerSkeleton className="h-10 w-36" />
        </div>

        <div className="space-y-4 rounded-sm border-2 border-bark bg-parchment-hi p-5 shadow-[0_3px_0_0_rgba(74,31,10,0.2)] lg:col-span-7">
          <div className="flex items-center justify-between">
            <LedgerSkeleton className="h-6 w-44" />
            <LedgerSkeleton className="h-8 w-28" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="flex items-center justify-between rounded-sm border border-bark/25 bg-parchment p-3"
              >
                <div className="space-y-2">
                  <LedgerSkeleton className="h-5 w-48" />
                  <LedgerSkeleton className="h-3.5 w-32" />
                </div>
                <LedgerSkeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
