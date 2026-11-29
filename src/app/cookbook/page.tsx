import { PlannedSectionView } from "@/components/layout/PlannedSectionView";
import { requireServerSession } from "@/lib/auth/session";

export default async function CookbookPage() {
  await requireServerSession("/cookbook");
  return <PlannedSectionView sectionId="cookbook" />;
}
