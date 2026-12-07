import Link from "next/link";
import { notFound } from "next/navigation";
import { RecipeAuthorForm } from "@/components/cookbook/RecipeAuthorForm";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getCookBookApp } from "@/lib/app";
import { sanitizeBackendError } from "@/lib/auth/http";
import { requireServerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export interface EditCookbookRecipePageProps {
  params: Promise<{ id: string }>;
}

export default async function EditCookbookRecipePage({
  params,
}: EditCookbookRecipePageProps) {
  const { id } = await params;
  await requireServerSession(`/cookbook/${id}/edit`);
  const app = await getCookBookApp();
  const result = await app.getCookbookRecipeById(id);

  if (!result.ok) {
    if (result.error.code === "not_found") {
      notFound();
    }

    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight">
            Unable to load Recipe for editing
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

  return <RecipeAuthorForm mode="edit" initialRecipe={result.data} />;
}
