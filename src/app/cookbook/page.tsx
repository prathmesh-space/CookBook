import Link from "next/link";
import { CookbookBrowser } from "@/components/cookbook/CookbookBrowser";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getCookBookApp } from "@/lib/app";
import { sanitizeBackendError } from "@/lib/auth/http";
import { requireServerSession } from "@/lib/auth/session";
import { parseCookbookSearchParams } from "@/lib/recipes/cookbook";

export const dynamic = "force-dynamic";

export interface CookbookPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CookbookPage(props?: CookbookPageProps) {
  await requireServerSession("/cookbook");
  const resolvedSearchParams = props?.searchParams
    ? await props.searchParams
    : {};
  const initialQuery = parseCookbookSearchParams(resolvedSearchParams);
  const app = await getCookBookApp();
  const result = await app.queryCookbookRecipes(initialQuery);

  if (!result.ok) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Cookbook</h1>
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
            Reload Cookbook
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <CookbookBrowser initialResult={result.data} initialQuery={initialQuery} />
  );
}
