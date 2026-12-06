import { SplitWorkspaceSkeleton } from "@/components/ui/skeleton";

export default function HealthLoading() {
  return (
    <SplitWorkspaceSkeleton
      label="Loading Health & Nutrition"
      title="Health & Nutrition"
      subtitle="Track daily nutrition goals and compare scheduled meals multiplied by servings across single days or date ranges."
    />
  );
}
