import { MealPlannerWorkspace } from "@/components/planner/MealPlannerWorkspace";
import { requireServerSession } from "@/lib/auth/session";

export default async function PlannerPage() {
  await requireServerSession("/planner");

  return (
    <div className="space-y-6">
      <header className="oak-bevel rounded-sm p-5 text-parchment-hi sm:p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
            Meal Planner
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
            Schedule Cookbook and Catalog recipes across calendar dates and meal
            slots, then send ingredients straight to your Grocery List.
          </p>
        </div>
      </header>

      <MealPlannerWorkspace />
    </div>
  );
}
