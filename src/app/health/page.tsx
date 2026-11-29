import { PlannedSectionView } from "@/components/layout/PlannedSectionView";
import { requireServerSession } from "@/lib/auth/session";

export default async function HealthPage() {
  await requireServerSession("/health");
  return <PlannedSectionView sectionId="health" />;
}
