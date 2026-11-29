import { PlannedSectionView } from "@/components/layout/PlannedSectionView";
import { requireServerSession } from "@/lib/auth/session";

export default async function PlannerPage() {
  await requireServerSession("/planner");
  return <PlannedSectionView sectionId="planner" />;
}
