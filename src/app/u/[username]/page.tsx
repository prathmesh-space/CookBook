import { notFound } from "next/navigation";
import { PublicProfileView } from "@/components/profile/PublicProfileView";
import { getServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const backend = getAppBackend();
  const [profileResult, session] = await Promise.all([
    backend.getPublicProfileByUsername(username),
    getServerSession(),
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
