import { PlannedSectionView } from "@/components/layout/PlannedSectionView";
import { requireServerSession } from "@/lib/auth/session";

export default async function AiChefPage() {
  await requireServerSession("/ai-chef");
  return <PlannedSectionView sectionId="ai-chef" />;
}
