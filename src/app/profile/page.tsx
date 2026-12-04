import { ProfileSettingsForm } from "@/components/auth/ProfileSettingsForm";
import { requireServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";

export default async function ProfilePage() {
  const session = await requireServerSession("/profile");
  const backend = getAppBackend();
  const [profileResult, publicRecipes] = await Promise.all([
    backend.getProfile(),
    backend.listCatalogRecipes(),
  ]);

  const initialProfile = profileResult.ok ? profileResult.data : session.user;

  return (
    <ProfileSettingsForm
      initialProfile={initialProfile}
      availablePublicRecipes={publicRecipes}
    />
  );
}
