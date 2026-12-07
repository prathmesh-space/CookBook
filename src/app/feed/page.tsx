import { FeedBrowser } from "@/components/feed/FeedBrowser";
import { getCookBookApp } from "@/lib/app";
import type { FeedPageResult } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

export default async function FeedPage() {
  const app = await getCookBookApp();
  const [session, feedResult] = await Promise.all([
    app.getSession(),
    app.queryFeedRecipes({ sort: "newest" }),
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
