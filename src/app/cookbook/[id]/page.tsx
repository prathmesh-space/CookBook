import Link from "next/link";
import { notFound } from "next/navigation";
import { RecipeDetailView } from "@/components/recipes/RecipeDetailView";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { sanitizeBackendError } from "@/lib/auth/http";
import { requireServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";
import { readSingleSearchParam } from "@/lib/recipes/catalog";

export const dynamic = "force-dynamic";

export interface CookbookRecipeDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

const NOTICE_MESSAGES: Record<string, string> = {
  created: "Recipe created in your Cookbook.",
  updated: "Recipe changes saved.",
};

export default async function CookbookRecipeDetailPage({
  params,
  searchParams,
}: CookbookRecipeDetailPageProps) {
  const { id } = await params;
  const session = await requireServerSession(`/cookbook/${id}`);
  const backend = getAppBackend();
  const [result, resolvedSearchParams, noteResult, logsResult] =
    await Promise.all([
      backend.getCookbookRecipeById(id),
      searchParams ? searchParams : Promise.resolve({}),
      backend.getRecipeNote(id),
      backend.listCookLogs(id),
    ]);
  const noticeKey = readSingleSearchParam(resolvedSearchParams, "notice");
  const initialNotice =
    noticeKey && Object.hasOwn(NOTICE_MESSAGES, noticeKey)
      ? NOTICE_MESSAGES[noticeKey]
      : null;

  if (!result.ok) {
    if (result.error.code === "not_found") {
      notFound();
    }

    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight">
            Unable to load Cookbook Recipe
          </h1>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="alert"
            className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {sanitizeBackendError(result.error).message}
          </div>
          <Link
            href="/cookbook"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Back to Cookbook
          </Link>
        </CardContent>
      </Card>
    );
  }

  const [likesResult, commentsResult] = result.data.isPublic
    ? await Promise.all([
        backend.getRecipeLikes(id),
        backend.listRecipeComments(id),
      ])
    : [null, null];

  return (
    <RecipeDetailView
      recipe={result.data}
      mode="cookbook"
      backHref="/cookbook"
      backLabel="Back to Cookbook"
      isAuthenticated={true}
      initialNotice={initialNotice}
      initialPrivateNote={noteResult.ok ? noteResult.data : null}
      initialCookLogs={logsResult.ok ? logsResult.data : []}
      initialLikesSummary={likesResult?.ok ? likesResult.data : null}
      initialComments={commentsResult?.ok ? commentsResult.data : []}
      currentUserId={session.user.id}
      currentUsername={session.user.username ?? null}
      isRecipeOwner={true}
    />
  );
}
