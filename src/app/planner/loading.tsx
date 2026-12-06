import { SplitWorkspaceSkeleton } from "@/components/ui/skeleton";

export default function PlannerLoading() {
  return (
    <SplitWorkspaceSkeleton
      label="Loading Meal Planner"
      title="Meal Planner"
      subtitle="Schedule Cookbook and Catalog recipes across calendar dates and meal slots, then send ingredients straight to your Grocery List."
    />
  );
}
