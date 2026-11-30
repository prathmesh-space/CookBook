import { AiChefWorkspace } from "@/components/ai-chef/AiChefWorkspace";
import { requireServerSession } from "@/lib/auth/session";

export default async function AiChefPage() {
  const session = await requireServerSession("/ai-chef");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">AI Chef</h1>
        <p className="text-sm text-muted-foreground">
          Craft custom Recipes from your Cookbook tastes, pantry ingredients,
          and nutrition goals.
        </p>
      </div>
      <AiChefWorkspace
        initialDietaryPreferences={session.user.dietaryPreferences}
      />
    </div>
  );
}
