import Link from "next/link";
import { notFound } from "next/navigation";
import { RecipeDetailView } from "@/components/recipes/RecipeDetailView";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { sanitizeBackendError } from "@/lib/auth/http";
import { getServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";
import { redactPublicCatalogRecipe } from "@/lib/recipes/catalog";
import { loadSavedCatalogMap } from "@/lib/recipes/cookbook";

export const dynamic = "force-dynamic";

export interface CatalogRecipeDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CatalogRecipeDetailPage({
  params,
}: CatalogRecipeDetailPageProps) {
  const { id } = await params;
  const backend = getAppBackend();
  const [session, result] = await Promise.all([
    getServerSession(),
    backend.getCatalogRecipeById(id),
  ]);

  if (!result.ok) {
    if (result.error.code === "not_found") {
      notFound();
    }

    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight">
            Unable to load Recipe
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
            href="/catalog"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Back to Catalog
          </Link>
        </CardContent>
      </Card>
    );
  }

  const isRecipeOwner = Boolean(
    session &&
      result.data.ownerId &&
      result.data.ownerId === session.user.id,
  );

  const [initialSavedRecipeId, noteResult, logsResult, likesResult, commentsResult] =
    await Promise.all([
      session
        ? loadSavedCatalogMap(backend).then((map) => map[result.data.id] ?? null)
        : Promise.resolve(null),
      session ? backend.getRecipeNote(result.data.id) : Promise.resolve(null),
      session ? backend.listCookLogs(result.data.id) : Promise.resolve(null),
      backend.getRecipeLikes(result.data.id),
      backend.listRecipeComments(result.data.id),
    ]);

  return (
    <RecipeDetailView
      recipe={redactPublicCatalogRecipe(result.data)}
      mode="catalog"
      isAuthenticated={Boolean(session)}
      initialSavedRecipeId={initialSavedRecipeId}
      initialPrivateNote={noteResult?.ok ? noteResult.data : null}
      initialCookLogs={logsResult?.ok ? logsResult.data : []}
      initialLikesSummary={likesResult.ok ? likesResult.data : null}
      initialComments={commentsResult.ok ? commentsResult.data : []}
      currentUserId={session?.user.id ?? null}
      currentUsername={session?.user.username ?? null}
      isRecipeOwner={isRecipeOwner}
    />
  );
}
