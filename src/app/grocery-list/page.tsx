import { GroceryListWorkspace } from "@/components/grocery/GroceryListWorkspace";
import { requireServerSession } from "@/lib/auth/session";

export default async function GroceryListPage() {
  await requireServerSession("/grocery-list");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Grocery List</h1>
        <p className="text-sm text-muted-foreground">
          Check off ingredients aggregated from scheduled Meals and Recipes, or
          add manual pantry items.
        </p>
      </div>
      <GroceryListWorkspace />
    </div>
  );
}
