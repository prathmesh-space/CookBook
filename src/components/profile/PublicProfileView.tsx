import Link from "next/link";
import { ChefHat, Clock, ExternalLink, Globe, Heart } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/UserAvatar";
import type { PublicProfile, Recipe, SocialLinks } from "@/lib/domain/types";
import { computeTotalMinutes } from "@/lib/recipes/timing";

export interface PublicProfileViewProps {
  profile: PublicProfile;
  isOwner?: boolean;
}

const SOCIAL_LINK_LABELS: Array<{
  key: keyof SocialLinks;
  label: string;
}> = [
  { key: "website", label: "Website" },
  { key: "instagram", label: "Instagram" },
  { key: "youtube", label: "YouTube" },
  { key: "tiktok", label: "TikTok" },
];

function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  return /^https?:\/\//i.test(value.trim());
}

function ProfileRecipeCard({
  recipe,
  pinned = false,
}: {
  recipe: Recipe;
  pinned?: boolean;
}) {
  const totalMinutes = computeTotalMinutes(
    recipe.prepMinutes,
    recipe.cookMinutes,
  );

  return (
    <Link
      href={`/catalog/${recipe.id}`}
      className="group block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
    >
      <Card
        surface={pinned ? "pinned" : "default"}
        className="flex h-full flex-col justify-between p-4 transition-transform active:translate-y-0.5 group-hover:-translate-y-0.5"
      >
        {pinned && (
          <span
            aria-hidden="true"
            className="absolute right-2.5 top-2.5 h-3 w-3 rounded-full border-2 border-bark bg-crimson shadow-sm"
          />
        )}
        <div className="space-y-3">
          <div className="aspect-[16/10] w-full overflow-hidden rounded-sm border-2 border-bark bg-sand-slot">
            {recipe.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={recipe.imageUrl}
                alt={recipe.title}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-ink-muted">
                <ChefHat className="h-8 w-8" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold leading-snug tracking-tight text-ink group-hover:text-primary group-hover:underline underline-offset-4">
              {recipe.title}
            </h3>
            {recipe.summary && (
              <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
                {recipe.summary}
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-bark/15 pt-2.5 text-xs text-ink-muted">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {recipe.authorName && (
              <span className="min-w-0 break-words font-medium text-ink">
                by {recipe.authorName}
              </span>
            )}
            {totalMinutes !== null && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-bark/25 bg-parchment/80 px-2 py-0.5 font-medium text-ink">
                <Clock className="h-3 w-3 text-primary" aria-hidden="true" />
                {totalMinutes} {totalMinutes === 1 ? "minute" : "minutes"}
              </span>
            )}
          </div>
          <span className="ml-auto shrink-0 font-semibold text-primary underline decoration-bark/35 underline-offset-4">
            View recipe
          </span>
        </div>
      </Card>
    </Link>
  );
}

export function PublicProfileView({
  profile,
  isOwner = false,
}: PublicProfileViewProps) {
  const publishedCount = profile.stats.publishedRecipesCount;
  const likesCount = profile.stats.likesReceivedCount;
  const statsText = `${publishedCount} ${publishedCount === 1 ? "recipe" : "recipes"} published · ${likesCount} ${likesCount === 1 ? "like" : "likes"} received`;

  const socialItems = SOCIAL_LINK_LABELS.map(({ key, label }) => ({
    key,
    label,
    href: profile.socialLinks[key],
  })).filter(
    (item): item is { key: keyof SocialLinks; label: string; href: string } =>
      isSafeHttpUrl(item.href),
  );

  return (
    <div className="space-y-8">
      <header className="oak-bevel rounded-sm p-4 text-parchment-hi sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
            <UserAvatar
              src={profile.avatarUrl}
              displayName={profile.displayName}
              size="lg"
              alt={`${profile.displayName} avatar`}
            />

            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="min-w-0 break-words font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
                  {profile.displayName}
                </h1>
                <span className="max-w-full break-all rounded-sm border border-bark/60 bg-mahogany/75 px-2 py-0.5 font-pixel text-xs font-bold text-parchment-hi">
                  @{profile.username}
                </span>
              </div>

              {profile.bio && (
                <p className="max-w-xl break-words text-sm leading-relaxed text-parchment/90">
                  {profile.bio}
                </p>
              )}

              <p className="flex items-start gap-1.5 text-sm font-medium text-parchment/90">
                <Heart className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                <span>{statsText}</span>
              </p>

              {socialItems.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {socialItems.map((item) => (
                    <a
                      key={item.key}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pixel-keycap inline-flex min-h-11 items-center gap-1.5 rounded-sm bg-parchment-hi px-3 py-2 text-xs font-semibold text-ink hover:bg-parchment sm:min-h-0 sm:px-2.5 sm:py-1"
                    >
                      <Globe className="h-3 w-3 text-primary" aria-hidden="true" />
                      {item.label}
                      <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {isOwner && (
            <Link
              href="/profile"
              className={buttonVariants({ variant: "default", size: "sm" })}
            >
              Edit profile
            </Link>
          )}
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-bark/15 pb-2">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
            Favourites
          </h2>
          <span className="text-xs font-medium text-ink-muted">
            Curated picks from across CookBook
          </span>
        </div>

        {profile.topRecipes.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {profile.topRecipes.map((recipe) => (
              <ProfileRecipeCard key={recipe.id} recipe={recipe} pinned />
            ))}
          </div>
        ) : (
          <div className="rounded-sm border-2 border-dashed border-bark/35 bg-parchment/60 p-6 text-sm text-ink-muted">
            No favourite recipes pinned yet.
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="border-b-2 border-bark/15 pb-2">
          <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
            Published Recipes
          </h2>
        </div>

        {profile.publishedRecipes.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {profile.publishedRecipes.map((recipe) => (
              <ProfileRecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        ) : (
          <div className="rounded-sm border-2 border-dashed border-bark/35 bg-parchment/60 p-6 text-sm text-ink-muted">
            No published recipes yet.
          </div>
        )}
      </section>
    </div>
  );
}
