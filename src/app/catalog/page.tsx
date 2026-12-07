import Link from "next/link";
import { CatalogBrowser } from "@/components/catalog/CatalogBrowser";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getCookBookApp } from "@/lib/app";
import { sanitizeBackendError } from "@/lib/auth/http";
import { parseCatalogSearchParams } from "@/lib/recipes/catalog";
import { loadSavedCatalogMap } from "@/lib/recipes/cookbook";

export const dynamic = "force-dynamic";

export interface CatalogPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CatalogPage(props?: CatalogPageProps) {
  const resolvedSearchParams = props?.searchParams
    ? await props.searchParams
    : {};
  const initialQuery = parseCatalogSearchParams(resolvedSearchParams);
  const app = await getCookBookApp();
  const [session, result] = await Promise.all([
    app.getSession(),
    app.queryCatalogRecipes(initialQuery),
  ]);

  const initialSavedMap = session
    ? await loadSavedCatalogMap(app)
    : {};

  if (!result.ok) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Catalog</h1>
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
            Reload Catalog
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <CatalogBrowser
      initialResult={result.data}
      initialQuery={initialQuery}
      isAuthenticated={Boolean(session)}
      initialSavedMap={initialSavedMap}
    />
  );
}
