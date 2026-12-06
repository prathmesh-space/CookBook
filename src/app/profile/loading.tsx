import { LedgerSkeleton, OakHeaderSkeleton } from "@/components/ui/skeleton";

export default function ProfileLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading Profile settings"
      className="mx-auto max-w-3xl space-y-6"
    >
      <OakHeaderSkeleton />
      <div className="space-y-4 rounded-sm border-2 border-bark bg-parchment-hi p-6 shadow-[0_3px_0_0_rgba(74,31,10,0.2)]">
        <LedgerSkeleton className="h-6 w-40" />
        <LedgerSkeleton className="h-10 w-full" />
        <LedgerSkeleton className="h-10 w-full" />
        <LedgerSkeleton className="h-24 w-full" />
        <div className="flex justify-end">
          <LedgerSkeleton className="h-10 w-32" />
        </div>
      </div>
    </div>
  );
}
