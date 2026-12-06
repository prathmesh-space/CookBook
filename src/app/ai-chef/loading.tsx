import { SplitWorkspaceSkeleton } from "@/components/ui/skeleton";

export default function AiChefLoading() {
  return (
    <SplitWorkspaceSkeleton
      label="Loading AI Chef"
      title="AI Chef"
      subtitle="Craft custom recipes from your Cookbook tastes, pantry ingredients, and daily nutrition targets."
    />
  );
}
