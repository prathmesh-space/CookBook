import Link from "next/link";
import { notFound } from "next/navigation";
import { RecipeDetailView } from "@/components/recipes/RecipeDetailView";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";

export const dynamic = "force-dynamic";

export interface CookbookRecipeDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CookbookRecipeDetailPage({
  params,
}: CookbookRecipeDetailPageProps) {
  const { id } = await params;
  await requireServerSession(`/cookbook/${id}`);
  const result = await getAppBackend().getCookbookRecipeById(id);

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
            {result.error.message}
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

  return (
    <RecipeDetailView
      recipe={result.data}
      mode="cookbook"
      backHref="/cookbook"
      backLabel="Back to Cookbook"
      isAuthenticated={true}
    />
  );
}
