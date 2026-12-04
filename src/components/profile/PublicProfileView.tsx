import Link from "next/link";
import { Globe, Heart, ExternalLink, ChefHat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { PublicProfile, Recipe, SocialLinks } from "@/lib/domain/types";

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function ProfileRecipeCard({ recipe }: { recipe: Recipe }) {
  return (
    <Link
      href={`/catalog/${recipe.id}`}
      className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
    >
      <Card className="h-full overflow-hidden transition-colors group-hover:border-foreground/30">
        <div className="aspect-[16/10] w-full overflow-hidden bg-muted">
          {recipe.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={recipe.imageUrl}
              alt={recipe.title}
              className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <ChefHat className="h-8 w-8" aria-hidden="true" />
            </div>
          )}
        </div>
        <CardHeader className="space-y-1.5 p-4">
          <h3 className="font-semibold leading-snug tracking-tight group-hover:underline">
            {recipe.title}
          </h3>
          {recipe.summary && (
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {recipe.summary}
            </p>
          )}
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-1.5 px-4 pb-4 pt-0">
          {recipe.authorName && (
            <Badge variant="secondary" className="text-xs">
              by {recipe.authorName}
            </Badge>
          )}
          {recipe.prepMinutes != null && (
            <Badge variant="outline" className="text-xs">
              {recipe.prepMinutes} min
            </Badge>
          )}
        </CardContent>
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
    <div className="mx-auto max-w-5xl space-y-10 py-4">
      <section className="rounded-xl border border-border bg-card p-6 shadow-xs">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {isSafeHttpUrl(profile.avatarUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatarUrl}
                alt={`${profile.displayName} avatar`}
                className="h-20 w-20 rounded-full border border-border object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xl font-semibold text-foreground"
              >
                {getInitials(profile.displayName)}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-2">
                <h1 className="text-2xl font-bold tracking-tight">
                  {profile.displayName}
                </h1>
                <span className="text-sm font-medium text-muted-foreground">
                  @{profile.username}
                </span>
              </div>

              {profile.bio && (
                <p className="max-w-xl text-sm text-foreground/90">
                  {profile.bio}
                </p>
              )}

              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Heart className="h-3.5 w-3.5" aria-hidden="true" />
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
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
                    >
                      <Globe className="h-3 w-3" aria-hidden="true" />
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
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Edit profile
            </Link>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-semibold tracking-tight">
            Top 3 Favorites
          </h2>
          <span className="text-xs text-muted-foreground">
            Curated picks from across CookBook
          </span>
        </div>

        {profile.topRecipes.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profile.topRecipes.map((recipe) => (
              <ProfileRecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            No Top 3 favorite recipes pinned yet.
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          Published Recipes
        </h2>

        {profile.publishedRecipes.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profile.publishedRecipes.map((recipe) => (
              <ProfileRecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            No published recipes yet.
          </div>
        )}
      </section>
    </div>
  );
}
