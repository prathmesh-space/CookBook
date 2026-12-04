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
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Community Feed
        </p>
        <h1 className="text-3xl font-bold tracking-tight">
          Published Recipes Feed
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Explore dishes shared by home cooks across CookBook, see who liked
          them, and join the conversation.
        </p>
      </header>

      <FeedBrowser
        initialFeed={initialFeed}
        isAuthenticated={Boolean(session)}
      />
    </div>
  );
}
