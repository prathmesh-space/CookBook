import { RecipeAuthorForm } from "@/components/cookbook/RecipeAuthorForm";
import { requireServerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function NewCookbookRecipePage() {
  await requireServerSession("/cookbook/new");
  return <RecipeAuthorForm mode="create" />;
}
