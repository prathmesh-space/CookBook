import { AiChefWorkspace } from "@/components/ai-chef/AiChefWorkspace";
import { requireServerSession } from "@/lib/auth/session";

export default async function AiChefPage() {
  const session = await requireServerSession("/ai-chef");

  return (
    <div className="space-y-6">
      <header className="oak-bevel rounded-sm p-5 text-parchment-hi sm:p-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold tracking-tight text-parchment-hi sm:text-4xl">
            AI Chef
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-parchment/90">
            Craft custom recipes from your Cookbook tastes, pantry ingredients,
            and daily nutrition targets.
          </p>
        </div>
      </header>

      <AiChefWorkspace
        initialDietaryPreferences={session.user.dietaryPreferences}
      />
    </div>
  );
}
