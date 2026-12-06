import { HealthDashboard } from "@/components/health/HealthDashboard";
import { requireServerSession } from "@/lib/auth/session";

export default async function HealthPage() {
  await requireServerSession("/health");

  return (
    <div className="space-y-6">
      <header className="oak-bevel rounded-sm p-5 text-parchment-hi sm:p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
            Health &amp; Nutrition
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
            Track daily nutrition goals and compare scheduled meals multiplied
            by servings across single days or date ranges.
          </p>
        </div>
      </header>

      <HealthDashboard />
    </div>
  );
}
