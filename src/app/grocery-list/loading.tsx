import { SplitWorkspaceSkeleton } from "@/components/ui/skeleton";

export default function GroceryListLoading() {
  return (
    <SplitWorkspaceSkeleton
      label="Loading Grocery List"
      title="Grocery List"
      subtitle="Check off ingredients aggregated from scheduled meals and recipes, or add pantry staples directly to your market list."
    />
  );
}
