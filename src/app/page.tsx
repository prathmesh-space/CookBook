import Link from "next/link";
import {
  Clock,
  Heart,
  MessageSquare,
  Search,
  Utensils,
} from "lucide-react";
import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { isPersonalWorkspacePath } from "@/lib/auth/routes";
import { getServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";
import type {
  NutritionGoal,
  PlannedMeal,
  Recipe,
} from "@/lib/domain/types";
import {
  MEAL_SLOTS,
  MEAL_SLOT_LABELS,
  redactPublicCatalogPage,
} from "@/lib/recipes/catalog";
import { computeTotalMinutes } from "@/lib/recipes/timing";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function computePlannedCalories(meals: PlannedMeal[]): number {
  return meals.reduce((total, meal) => {
    const perServing = meal.recipe.nutritionPerServing?.calories ?? 0;
    return total + Math.round(perServing * meal.servingsMultiplier);
  }, 0);
}

function TodayTableCard({
  meals,
  goal,
}: {
  meals: PlannedMeal[];
  goal: NutritionGoal | null;
}) {
  const totalCalories = computePlannedCalories(meals);
  const calorieTarget = goal?.calories ?? null;
  const progressPct =
    calorieTarget && calorieTarget > 0
      ? Math.min(100, Math.round((totalCalories / calorieTarget) * 100))
      : null;

  return (
    <Card surface="pinned" className="overflow-hidden">
      <span
        aria-hidden="true"
        className="absolute right-3 top-3 h-3 w-3 rounded-full border-2 border-bark bg-crimson shadow-sm"
      />
      <CardHeader className="space-y-1.5 border-b-2 border-bark/15 bg-honey/60 pb-3">
        <div className="flex items-center justify-between gap-2 pr-5">
          <Badge variant="default">Today&apos;s Table</Badge>
          <span className="font-pixel text-[11px] text-ink-muted">
            {meals.length} {meals.length === 1 ? "MEAL" : "MEALS"}
          </span>
        </div>
        <CardTitle className="font-display text-2xl">
          Daily Kitchen Ledger
        </CardTitle>
        <CardDescription>
          Your scheduled meals and nutrition progress for today.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        {meals.length > 0 ? (
          <ul className="divide-y-2 divide-bark/15 rounded-sm border-2 border-bark bg-parchment/70">
            {meals.slice(0, 4).map((meal) => (
              <li
                key={meal.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <span className="mr-2 font-pixel text-[10px] text-ink-muted">
                    {MEAL_SLOT_LABELS[meal.mealSlot]}
                  </span>
                  <Link
                    href={`/catalog/${meal.recipeId}`}
                    className="truncate font-semibold text-ink hover:underline"
                  >
                    {meal.recipe.title}
                  </Link>
                </div>
                {meal.recipe.nutritionPerServing && (
                  <span className="shrink-0 font-pixel text-[11px] text-crimson">
                    {Math.round(
                      meal.recipe.nutritionPerServing.calories *
                        meal.servingsMultiplier,
                    )}{" "}
                    KCAL
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="recessed-slot rounded-sm p-3.5 text-sm text-ink">
            No meals scheduled for today yet. Pick a dish from the Catalog or
            open your Meal Planner.
          </div>
        )}

        {calorieTarget !== null && (
          <div className="space-y-1.5 rounded-sm border-2 border-bark bg-parchment p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                Daily calorie target
              </span>
              <span className="font-pixel text-[11px] text-crimson">
                {totalCalories} / {calorieTarget} KCAL
              </span>
            </div>
            <div className="recessed-slot h-3 w-full overflow-hidden rounded-sm">
              <div
                className="h-full bg-sage transition-all"
                style={{ width: `${progressPct ?? 0}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            href="/planner"
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            Open Meal Planner
          </Link>
          <Link
            href="/grocery-list"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Grocery List
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

function FeaturedPickCard({ recipe }: { recipe: Recipe }) {
  const totalMinutes = computeTotalMinutes(
    recipe.prepMinutes,
    recipe.cookMinutes,
  );

  return (
    <Card surface="pinned" className="overflow-hidden">
      <span
        aria-hidden="true"
        className="absolute right-3 top-3 z-10 h-3.5 w-3.5 rounded-full border-2 border-bark bg-crimson shadow-sm"
      />
      <div className="aspect-[16/9] overflow-hidden border-b-2 border-bark bg-sand-slot">
        <RecipeCoverImage src={recipe.imageUrl} alt={recipe.title} />
      </div>
      <CardHeader className="space-y-2 pb-3">
        <CardTitle className="font-display text-2xl leading-snug">
          <Link href={`/catalog/${recipe.id}`} className="hover:text-primary hover:underline">
            {recipe.title}
          </Link>
        </CardTitle>
        <CardDescription className="line-clamp-2 text-sm text-ink-muted">
          {recipe.summary}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-0">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          {totalMinutes !== null && (
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
              <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {totalMinutes} {totalMinutes === 1 ? "minute" : "minutes"}
            </span>
          )}
          <span className="inline-flex items-center rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
            {recipe.servings} {recipe.servings === 1 ? "serving" : "servings"}
          </span>
          {recipe.nutritionPerServing && (
            <span className="inline-flex items-center rounded-sm border border-bark/30 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
              {recipe.nutritionPerServing.calories} kcal
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/catalog/${recipe.id}`}
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            Open Recipe
          </Link>
          <Link
            href="/catalog"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            More picks
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default async function HomePage() {
  const backend = getAppBackend();
  const session = await getServerSession();
  const today = new Date().toISOString().slice(0, 10);

  const [catalogResult, feedResult, plannedResult, goalResult] =
    await Promise.all([
      backend.queryCatalogRecipes({ mode: "search", page: 1, pageSize: 4 }),
      backend.queryFeedRecipes({ sort: "newest", page: 1, pageSize: 2 }),
      session
        ? backend.listPlannedMeals({ startDate: today, endDate: today })
        : Promise.resolve(null),
      session ? backend.getNutritionGoal() : Promise.resolve(null),
    ]);

  const catalogItems = catalogResult.ok
    ? redactPublicCatalogPage(catalogResult.data).items
    : [];
  const featuredRecipe = catalogItems[0] ?? null;
  const spotlightRecipe = catalogItems[1] ?? catalogItems[0] ?? null;
  const ledgerPicks = catalogItems.slice(2, 4);

  const feedItems = feedResult.ok ? feedResult.data.items : [];
  const todayMeals =
    plannedResult && plannedResult.ok ? plannedResult.data : [];
  const nutritionGoal = goalResult && goalResult.ok ? goalResult.data : null;

  const kitchenLoops = [
    {
      title: "Your Cookbook & AI Chef",
      description:
        "Save snapshot copies from the Catalog, jot Private Notes, log Cooked It! sessions, or draft a dish from what is in your fridge.",
      links: [
        { label: "Open Cookbook", href: "/cookbook", variant: "outline" as const },
        { label: "Try AI Chef", href: "/ai-chef", variant: "ghost" as const },
      ],
    },
    {
      title: "Meal Planner & Grocery List",
      description:
        "Schedule Breakfast, Lunch, Dinner, and Snack slots on your calendar, then aggregate scaled ingredients into one checklist.",
      links: [
        { label: "Open Meal Planner", href: "/planner", variant: "outline" as const },
        { label: "Grocery List", href: "/grocery-list", variant: "ghost" as const },
      ],
    },
    {
      title: "Nutrition Goals & Feed",
      description:
        "Compare daily scheduled meals against calorie and macro targets, and publish your own Variations to the community Feed.",
      links: [
        { label: "Check Health", href: "/health", variant: "outline" as const },
        { label: "Explore Feed", href: "/feed", variant: "ghost" as const },
      ],
    },
  ];

  return (
    <div className="space-y-12">
      {/* Hero: Asymmetric 7 / 5 Kitchen Counter */}
      <section className="grid items-center gap-8 rounded-sm border-2 border-bark bg-parchment-hi p-6 shadow-[0_4px_0_0_rgba(74,31,10,0.2)] sm:p-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="space-y-3">
            <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-tight text-ink sm:text-5xl">
              Cook, adapt, and plan your week in one kitchen ledger.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
              Browse community recipes, keep private notes and variations,
              schedule daily meals, and build a grocery list in one place.
            </p>
          </div>

          <form
            action="/catalog"
            method="get"
            role="search"
            aria-label="Search Catalog recipes"
            className="flex max-w-lg flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                type="search"
                name="q"
                placeholder="Search recipes, ingredients, or meal slots..."
                aria-label="Search recipes, ingredients, or meal slots"
                className="pl-9"
              />
            </div>
            <button
              type="submit"
              className={buttonVariants({ size: "default" })}
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link href="/catalog" className={buttonVariants({ variant: "sage", size: "lg" })}>
              Browse Catalog
            </Link>
            <Link
              href={session ? "/cookbook" : "/login"}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              {session ? "Open Cookbook" : "Sign in"}
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          {session && (todayMeals.length > 0 || nutritionGoal) ? (
            <TodayTableCard meals={todayMeals} goal={nutritionGoal} />
          ) : featuredRecipe ? (
            <FeaturedPickCard recipe={featuredRecipe} />
          ) : (
            <Card surface="pinned">
              <CardHeader>
                <CardTitle>Kitchen Ledger</CardTitle>
                <CardDescription>
                  Explore the public Catalog to find your next dish.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link
                  href="/catalog"
                  className={buttonVariants({ size: "sm" })}
                >
                  Browse Catalog
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      </section>

      {/* Section 2: Fresh from the Catalog (Lead Recipe Sheet + Ruled Ledger Picks) */}
      <section aria-labelledby="catalog-preview-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-bark/20 pb-3">
          <div className="space-y-1">
            <h2
              id="catalog-preview-heading"
              className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl"
            >
              Fresh from the Catalog
            </h2>
            <p className="text-sm text-ink-muted">
              Jump straight into a meal slot or open a featured recipe.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {MEAL_SLOTS.map((slot) => (
              <Link
                key={slot}
                href={`/catalog?slot=${slot}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8 px-2.5 text-xs",
                )}
              >
                {MEAL_SLOT_LABELS[slot]}
              </Link>
            ))}
            <Link
              href="/catalog"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              View full Catalog
            </Link>
          </div>
        </div>

        {spotlightRecipe && (
          <div className="grid items-stretch gap-5 lg:grid-cols-12">
            {/* Lead Recipe Sheet */}
            <Card
              surface="default"
              className="group relative flex flex-col overflow-hidden lg:col-span-7 sm:flex-row"
            >
              <div className="aspect-[16/10] shrink-0 overflow-hidden border-b-2 border-bark bg-honey sm:aspect-auto sm:w-56 sm:border-b-0 sm:border-r-2">
                <RecipeCoverImage
                  src={spotlightRecipe.imageUrl}
                  alt={spotlightRecipe.title}
                  className="transition-transform duration-200 group-hover:scale-[1.02]"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-5">
                <div className="space-y-2.5">
                  <h3 className="font-display text-2xl font-bold leading-tight text-ink">
                    <Link
                      href={`/catalog/${spotlightRecipe.id}`}
                      className="after:absolute after:inset-0 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {spotlightRecipe.title}
                    </Link>
                  </h3>
                  <p className="line-clamp-3 text-sm leading-relaxed text-ink-muted">
                    {spotlightRecipe.summary}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t-2 border-bark/15 pt-3 text-xs text-ink-muted">
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const mins = computeTotalMinutes(
                        spotlightRecipe.prepMinutes,
                        spotlightRecipe.cookMinutes,
                      );
                      return mins !== null ? (
                        <span className="inline-flex items-center gap-1 font-medium text-ink">
                          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {mins} {mins === 1 ? "minute" : "minutes"}
                        </span>
                      ) : null;
                    })()}
                    <span>
                      {spotlightRecipe.servings} servings ·{" "}
                      {spotlightRecipe.ingredients.length} ingredients
                    </span>
                  </div>
                  {spotlightRecipe.nutritionPerServing && (
                    <span className="font-medium text-ink">
                      {spotlightRecipe.nutritionPerServing.calories} kcal ·{" "}
                      {spotlightRecipe.nutritionPerServing.proteinG}g protein
                    </span>
                  )}
                </div>
              </div>
            </Card>

            {/* Ruled Ledger Index List (no nested card clutter) */}
            <div className="flex flex-col justify-between divide-y-2 divide-bark/20 rounded-sm border-2 border-bark bg-parchment-hi shadow-[0_3px_0_0_rgba(74,31,10,0.18)] lg:col-span-5">
              {ledgerPicks.map((recipe) => {
                const mins = computeTotalMinutes(
                  recipe.prepMinutes,
                  recipe.cookMinutes,
                );
                return (
                  <div
                    key={recipe.id}
                    className="relative flex flex-1 flex-col justify-center gap-1.5 p-5 transition-colors hover:bg-honey/40"
                  >
                    <h3 className="font-display text-xl font-bold leading-snug text-ink">
                      <Link
                        href={`/catalog/${recipe.id}`}
                        className="after:absolute after:inset-0 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {recipe.title}
                      </Link>
                    </h3>
                    <p className="line-clamp-2 text-sm text-ink-muted">
                      {recipe.summary}
                    </p>
                    {mins !== null && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                        <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {mins} {mins === 1 ? "minute" : "minutes"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Section 3: How Your Kitchen Runs (3-Column Ruled Honey Ledger) */}
      <section aria-labelledby="kitchen-loops-heading" className="space-y-4">
        <div className="space-y-1">
          <h2
            id="kitchen-loops-heading"
            className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl"
          >
            How your kitchen runs
          </h2>
          <p className="text-sm text-ink-muted">
            Three connected workflows from saving a recipe to checking off
            groceries.
          </p>
        </div>

        <div className="grid divide-y-2 divide-bark rounded-sm border-2 border-bark bg-honey shadow-[0_3px_0_0_rgba(74,31,10,0.18)] md:grid-cols-3 md:divide-x-2 md:divide-y-0">
          {kitchenLoops.map((loop) => (
            <div
              key={loop.title}
              className="flex flex-col justify-between gap-4 p-5 sm:p-6"
            >
              <div className="space-y-2">
                <h3 className="font-display text-xl font-bold text-ink">
                  {loop.title}
                </h3>
                <p className="text-sm leading-relaxed text-ink-muted">
                  {loop.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {loop.links.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={
                      !session && isPersonalWorkspacePath(item.href)
                        ? false
                        : undefined
                    }
                    className={buttonVariants({
                      variant: item.variant,
                      size: "sm",
                    })}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: From the Community Feed */}
      {feedItems.length > 0 && (
        <section aria-labelledby="community-feed-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-bark/20 pb-3">
            <div className="space-y-1">
              <h2
                id="community-feed-heading"
                className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl"
              >
                From the Community Feed
              </h2>
              <p className="text-sm text-ink-muted">
                Recent dishes and variations shared by home cooks.
              </p>
            </div>
            <Link
              href="/feed"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Explore Feed
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {feedItems.map((item) => (
              <Card
                key={item.recipe.id}
                surface="parchment"
                className="relative transition-colors hover:bg-parchment-hi"
              >
                <CardHeader className="space-y-1.5">
                  <span className="text-xs font-semibold text-primary">
                    {item.creator.username
                      ? `@${item.creator.username}`
                      : item.creator.displayName}
                  </span>
                  <CardTitle className="font-display text-xl">
                    <Link
                      href={`/catalog/${item.recipe.id}`}
                      className="after:absolute after:inset-0 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {item.recipe.title}
                    </Link>
                  </CardTitle>
                  <CardDescription className="line-clamp-2 text-ink-muted">
                    {item.recipe.summary}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-center gap-4 pt-0 text-xs font-medium text-ink-muted">
                  <span className="inline-flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5 text-crimson" aria-hidden="true" />
                    {item.likeCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    {item.commentCount}
                  </span>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Section 5: Oak-Framed Closing Bar (signed-out visitors only) */}
      {!session && (
        <section className="oak-bevel flex flex-wrap items-center justify-between gap-4 rounded-sm px-6 py-5 text-parchment-hi">
          <div className="flex items-center gap-3">
            <Utensils
              className="h-5 w-5 shrink-0 text-gold"
              aria-hidden="true"
            />
            <p className="font-display text-lg font-semibold tracking-tight">
              Keep your recipes, meal plans, and grocery list together.
            </p>
          </div>
          <Link href="/login" className={buttonVariants({ size: "sm" })}>
            Sign in
          </Link>
        </section>
      )}
    </div>
  );
}
