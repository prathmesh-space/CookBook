import { ProfileSettingsForm } from "@/components/auth/ProfileSettingsForm";
import { getCookBookApp } from "@/lib/app";
import { requireServerSession } from "@/lib/auth/session";

export default async function ProfilePage() {
  const session = await requireServerSession("/profile");
  const app = await getCookBookApp();
  const [profileResult, catalogResult] = await Promise.all([
    app.getProfile(),
    app.queryCatalogRecipes({ mode: "search", page: 1, pageSize: 48 }),
  ]);

  const initialProfile = profileResult.ok ? profileResult.data : session.user;
  const publicRecipes = catalogResult.ok ? catalogResult.data.items : [];

  return (
    <ProfileSettingsForm
      initialProfile={initialProfile}
      availablePublicRecipes={publicRecipes}
    />
  );
}
