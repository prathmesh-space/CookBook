import { ProfileSettingsForm } from "@/components/auth/ProfileSettingsForm";
import { requireServerSession } from "@/lib/auth/session";

export default async function ProfilePage() {
  const session = await requireServerSession("/profile");
  return <ProfileSettingsForm initialProfile={session.user} />;
}
