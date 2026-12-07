import Link from "next/link";
import { notFound } from "next/navigation";
import { RecipeAuthorForm } from "@/components/cookbook/RecipeAuthorForm";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getCookBookApp } from "@/lib/app";
import { sanitizeBackendError } from "@/lib/auth/http";
import { requireServerSession } from "@/lib/auth/session";
import { readSingleSearchParam } from "@/lib/recipes/catalog";

export const dynamic = "force-dynamic";

export interface NewCookbookRecipePageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NewCookbookRecipePage({
  searchParams,
}: NewCookbookRecipePageProps = {}) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const variationOf = readSingleSearchParam(resolvedSearchParams, "variationOf");

  if (!variationOf) {
    await requireServerSession("/cookbook/new");
    return <RecipeAuthorForm mode="create" />;
  }

  await requireServerSession(
    `/cookbook/new?variationOf=${encodeURIComponent(variationOf)}`,
  );
  const app = await getCookBookApp();
  const draftResult = await app.getVariationDraft(variationOf);

  if (!draftResult.ok) {
    if (draftResult.error.code === "not_found") {
      notFound();
    }

    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight">
            Unable to load Recipe Variation
          </h1>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            role="alert"
            className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {sanitizeBackendError(draftResult.error).message}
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

  return <RecipeAuthorForm mode="create" initialRecipe={draftResult.data} />;
}
