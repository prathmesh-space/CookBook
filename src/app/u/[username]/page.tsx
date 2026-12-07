import { notFound } from "next/navigation";
import { PublicProfileView } from "@/components/profile/PublicProfileView";
import { getCookBookApp } from "@/lib/app";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const app = await getCookBookApp();
  const [profileResult, session] = await Promise.all([
    app.getPublicProfileByUsername(username),
    app.getSession(),
  ]);

  if (!profileResult.ok) {
    notFound();
  }

  return (
    <PublicProfileView
      profile={profileResult.data}
      isOwner={session?.user.id === profileResult.data.id}
    />
  );
}
