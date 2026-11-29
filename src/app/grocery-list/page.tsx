import { PlannedSectionView } from "@/components/layout/PlannedSectionView";
import { requireServerSession } from "@/lib/auth/session";

export default async function GroceryListPage() {
  await requireServerSession("/grocery-list");
  return <PlannedSectionView sectionId="grocery-list" />;
}
