import { GroceryListWorkspace } from "@/components/grocery/GroceryListWorkspace";
import { requireServerSession } from "@/lib/auth/session";

export default async function GroceryListPage() {
  await requireServerSession("/grocery-list");

  return (
    <div className="space-y-6">
      <header className="oak-bevel rounded-sm p-5 text-parchment-hi sm:p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
            Grocery List
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
            Check off ingredients aggregated from scheduled meals and recipes, or
            add pantry staples directly to your market list.
          </p>
        </div>
      </header>

      <GroceryListWorkspace />
    </div>
  );
}
