import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isPersonalWorkspacePath } from "@/lib/auth/routes";
import { getServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";
import {
  MEAL_SLOT_LABELS,
  redactPublicCatalogPage,
} from "@/lib/recipes/catalog";
import { WORKSPACE_SECTIONS } from "@/lib/navigation";

export default async function HomePage() {
  const backend = getAppBackend();
  const [session, catalogResult] = await Promise.all([
    getServerSession(),
    backend.queryCatalogRecipes({ mode: "search", page: 1, pageSize: 3 }),
  ]);
  const previewRecipes = catalogResult.ok
    ? redactPublicCatalogPage(catalogResult.data).items
    : [];

  return (
    <div className="space-y-12">
      <section className="rounded-xl border border-border bg-muted/40 p-6 sm:p-10">
        <div className="max-w-2xl space-y-4">
          <Badge variant="outline">CookBook Workspace</Badge>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            CookBook — discover Recipes, plan Meals, and track Nutrition Goals
          </h1>
          <p className="text-base text-muted-foreground sm:text-lg">
            Browse the public Catalog, keep your own private Cookbook, generate
            structured dishes with AI Chef, schedule Meals across daily Meal
            Slots, and build a Meal-Plan Grocery List.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link href="/catalog" className={buttonVariants({ size: "lg" })}>
              Browse Catalog
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href={session ? "/cookbook" : "/login"}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              {session ? "Open Cookbook" : "Sign in"}
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="workspaces-heading" className="space-y-4">
        <div className="space-y-1">
          <h2
            id="workspaces-heading"
            className="text-2xl font-semibold tracking-tight"
          >
            Planned workspaces
          </h2>
          <p className="text-sm text-muted-foreground">
            Navigate seamlessly across every CookBook module on desktop and
            mobile.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WORKSPACE_SECTIONS.map((section) => (
            <Card key={section.id} className="flex flex-col justify-between">
              <CardHeader>
                <CardTitle>{section.label}</CardTitle>
                <CardDescription>{section.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href={section.href}
                  prefetch={
                    !session && isPersonalWorkspacePath(section.href)
                      ? false
                      : undefined
                  }
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                  })}
                >
                  Open {section.label}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="catalog-preview-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <h2
              id="catalog-preview-heading"
              className="text-2xl font-semibold tracking-tight"
            >
              Starter Catalog preview
            </h2>
            <p className="text-sm text-muted-foreground">
              Curated public Recipes served through the AppBackend boundary.
            </p>
          </div>
          <Link
            href="/catalog"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            View Catalog
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {previewRecipes.map((recipe) => (
            <Card
              key={recipe.id}
              className="relative transition-shadow hover:shadow-sm"
            >
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  {recipe.mealSlots.map((slot) => (
                    <Badge key={slot} variant="secondary">
                      {MEAL_SLOT_LABELS[slot]}
                    </Badge>
                  ))}
                  {recipe.prepMinutes !== null && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {recipe.prepMinutes} min
                    </span>
                  )}
                </div>
                <CardTitle className="pt-1">
                  <Link
                    href={`/catalog/${recipe.id}`}
                    className="after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {recipe.title}
                  </Link>
                </CardTitle>
                <CardDescription>{recipe.summary}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
