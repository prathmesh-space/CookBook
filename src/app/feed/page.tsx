import { FeedBrowser } from "@/components/feed/FeedBrowser";
import { getServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";
import type { FeedPageResult } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

export default async function FeedPage() {
  const backend = getAppBackend();
  const [session, feedResult] = await Promise.all([
    getServerSession(),
    backend.queryFeedRecipes({ sort: "newest" }),
  ]);

  const initialFeed: FeedPageResult = feedResult.ok
    ? feedResult.data
    : {
        items: [],
        totalCount: 0,
        page: 1,
        pageSize: 12,
        totalPages: 1,
        sort: "newest",
      };

  return (
    <div className="space-y-6">
      <FeedBrowser
        initialFeed={initialFeed}
        isAuthenticated={Boolean(session)}
      />
    </div>
  );
}
