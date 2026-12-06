import Link from "next/link";
import { Heart, MessageSquare, Search } from "lucide-react";
import { HomeDishImage } from "@/components/home/HomeDishImage";
import { KitchenSpread } from "@/components/home/KitchenSpread";
import { TodaysMealsCommandCenter } from "@/components/home/TodaysMealsCommandCenter";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MealSlotPixelIcon } from "@/components/ui/MealSlotPixelIcon";
import { getServerSession } from "@/lib/auth/session";
import { getAppBackend } from "@/lib/backend";
import type { Recipe } from "@/lib/domain/types";
import { toLocalDateString } from "@/lib/planner/meal-plan";
import {
  MEAL_SLOTS,
  MEAL_SLOT_LABELS,
  redactPublicCatalogPage,
} from "@/lib/recipes/catalog";
import { computeTotalMinutes } from "@/lib/recipes/timing";

export const dynamic = "force-dynamic";

function selectCatalogShelf(
  catalogItems: Recipe[],
  excludeIds: Set<string>,
  limit = 4,
): Recipe[] {
  return catalogItems
    .filter((item) => !excludeIds.has(item.id))
    .slice(0, limit);
}

export default async function HomePage() {
  const backend = getAppBackend();
  const session = await getServerSession();
  const today = toLocalDateString(new Date());

  const [catalogResult, feedResult, plannedResult, goalResult] =
    await Promise.all([
      backend.queryCatalogRecipes({ mode: "search", page: 1, pageSize: 12 }),
      backend.queryFeedRecipes({ sort: "newest", page: 1, pageSize: 3 }),
      session
        ? backend.listPlannedMeals({ startDate: today, endDate: today })
        : Promise.resolve(null),
      session ? backend.getNutritionGoal() : Promise.resolve(null),
    ]);

  const catalogItems = catalogResult.ok
    ? redactPublicCatalogPage(catalogResult.data).items
    : [];
  const feedItems = feedResult.ok ? feedResult.data.items : [];
  const todayMeals =
    plannedResult && plannedResult.ok ? plannedResult.data : [];
  const nutritionGoal = goalResult && goalResult.ok ? goalResult.data : null;

  const excludedForShelf = new Set<string>([
    ...feedItems.map((item) => item.recipe.id),
    ...(catalogItems[0] ? [catalogItems[0].id] : []),
  ]);
  const catalogShelf = selectCatalogShelf(catalogItems, excludedForShelf, 4);

  return (
    <div className="space-y-8">
      {/* Unboxed Masthead directly on parchment */}
      <header className="flex flex-col gap-4 border-b border-bark/20 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl space-y-1.5">
          <h1 className="font-display text-3xl font-bold leading-[1.08] tracking-tight text-ink sm:text-4xl">
            CookBook, open on the counter.
          </h1>
          <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
            {session
              ? "Check today's scheduled Meals and Nutrition Goal, or flip through the Catalog below."
              : "Browse Catalog Recipes by Meal Slot, scale ingredients live, and build your Cookbook, Meal plan, and Grocery List."}
          </p>
        </div>

        <form
          action="/catalog"
          method="get"
          role="search"
          aria-label="Search Catalog recipes"
          className="flex w-full max-w-md flex-col gap-2 sm:flex-row lg:shrink-0"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              name="q"
              placeholder="Search dishes, ingredients, cuisines..."
              aria-label="Search dishes, ingredients, or cuisines"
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
      </header>

      {/* Signed-in Command Center leads above the Catalog Book */}
      {session && (
        <TodaysMealsCommandCenter
          initialMeals={todayMeals}
          initialServerDate={today}
          nutritionGoal={nutritionGoal}
        />
      )}

      {/* Centerpiece: Open Catalog Recipe Book with Live Servings Scaling */}
      <KitchenSpread
        recipes={catalogItems}
        isAuthenticated={Boolean(session)}
      />

      {/* Asymmetric Lower Discovery Band: Catalog Picks (7) + From the Feed (5) */}
      <section
        aria-label="Catalog and Feed discovery"
        className="grid items-start gap-8 border-t border-bark/20 pt-7 lg:grid-cols-12"
      >
        {/* Left: More in the Catalog */}
        {catalogShelf.length > 0 && (
          <div className="min-w-0 space-y-3.5 lg:col-span-7">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-xl font-bold leading-none text-ink">
                More in the Catalog
              </h2>

              <div className="flex flex-wrap items-center gap-1.5">
                {MEAL_SLOTS.map((slot) => (
                  <Link
                    key={slot}
                    href={`/catalog?slot=${slot}`}
                    className="rounded-sm border border-bark/35 bg-parchment-hi px-2 py-0.5 text-xs font-medium text-ink transition-colors hover:border-bark hover:bg-honey"
                  >
                    {MEAL_SLOT_LABELS[slot]}
                  </Link>
                ))}
                <Link
                  href="/catalog"
                  className="px-1.5 py-0.5 text-xs font-semibold text-primary hover:text-ink hover:underline"
                >
                  All Recipes
                </Link>
              </div>
            </div>

            <ul className="divide-y divide-bark/15 rounded-sm border-2 border-bark bg-parchment-hi shadow-[0_3px_0_0_rgba(74,31,10,0.18)]">
              {catalogShelf.map((recipe) => {
                const mins = computeTotalMinutes(
                  recipe.prepMinutes,
                  recipe.cookMinutes,
                );
                const primarySlot = recipe.mealSlots[0];
                return (
                  <li key={recipe.id}>
                    <Link
                      href={`/catalog/${recipe.id}`}
                      className="group flex items-center gap-3.5 px-3.5 py-3 transition-colors hover:bg-honey/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                    >
                      <div className="recessed-slot shrink-0 rounded-sm p-1">
                        <HomeDishImage
                          src={recipe.imageUrl}
                          alt={recipe.title}
                          className="h-11 w-[70px] rounded-sm border"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h3 className="truncate font-display text-base font-bold text-ink group-hover:text-primary group-hover:underline sm:text-lg">
                          {recipe.title}
                        </h3>
                        <p className="truncate text-xs text-ink-muted">
                          {recipe.summary}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                        {primarySlot && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                            <MealSlotPixelIcon
                              slot={primarySlot}
                              className="h-3 w-3"
                            />
                            {MEAL_SLOT_LABELS[primarySlot]}
                          </span>
                        )}
                        <span className="font-pixel text-[11px] font-bold text-crimson">
                          {recipe.nutritionPerServing
                            ? `${recipe.nutritionPerServing.calories} kcal`
                            : mins !== null
                              ? `${mins} min`
                              : `${recipe.servings} srv`}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Right: From the Feed */}
        <div
          className={
            catalogShelf.length > 0
              ? "min-w-0 space-y-3.5 lg:col-span-5"
              : "min-w-0 space-y-3.5 lg:col-span-12"
          }
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold leading-none text-ink">
              From the Feed
            </h2>
            <Link
              href="/feed"
              className="text-xs font-semibold text-primary hover:text-ink hover:underline"
            >
              Open Feed
            </Link>
          </div>

          {feedItems.length > 0 ? (
            <ul className="divide-y divide-bark/15 rounded-sm border-2 border-bark bg-honey/55 shadow-[0_3px_0_0_rgba(74,31,10,0.18)]">
              {feedItems.map((item) => (
                <li key={item.recipe.id} className="px-4 py-3.5">
                  <article className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      {item.creator.username ? (
                        <Link
                          href={`/u/${item.creator.username}`}
                          className="font-semibold text-primary hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                        >
                          @{item.creator.username}
                        </Link>
                      ) : (
                        <span className="font-semibold text-ink">
                          {item.creator.displayName}
                        </span>
                      )}

                      <div className="flex items-center gap-3 text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <Heart
                            className="h-3 w-3 text-crimson"
                            aria-hidden="true"
                          />
                          {item.likeCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          {item.commentCount}
                        </span>
                      </div>
                    </div>

                    <h3 className="font-display text-base font-bold leading-snug text-ink">
                      <Link
                        href={`/catalog/${item.recipe.id}`}
                        className="hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
                      >
                        {item.recipe.title}
                      </Link>
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
                      {item.recipe.summary}
                    </p>
                  </article>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-sm border border-bark/30 bg-parchment-hi px-5 py-5 text-center">
              <p className="font-display text-base font-bold text-ink">
                Share a Published Recipe
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Publish a dish from your Cookbook to appear in the community
                Feed.
              </p>
              <Link
                href="/feed"
                className="mt-3 inline-block text-xs font-semibold text-primary hover:text-ink hover:underline"
              >
                Explore Feed
              </Link>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
