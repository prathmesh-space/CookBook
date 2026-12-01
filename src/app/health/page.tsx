import { HealthDashboard } from "@/components/health/HealthDashboard";
import { requireServerSession } from "@/lib/auth/session";

export default async function HealthPage() {
  await requireServerSession("/health");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Health &amp; Nutrition</h1>
        <p className="text-sm text-muted-foreground">
          Track daily Nutrition Goals and compare scheduled Meals multiplied by
          servings across single days or date ranges.
        </p>
      </div>
      <HealthDashboard />
    </div>
  );
}
