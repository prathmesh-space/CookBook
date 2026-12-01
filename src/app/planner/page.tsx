import { MealPlannerWorkspace } from "@/components/planner/MealPlannerWorkspace";
import { requireServerSession } from "@/lib/auth/session";

export default async function PlannerPage() {
  await requireServerSession("/planner");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Meal Planner</h1>
        <p className="text-sm text-muted-foreground">
          Schedule Cookbook and Catalog Recipes across local calendar dates and
          Meal Slots.
        </p>
      </div>
      <MealPlannerWorkspace />
    </div>
  );
}
