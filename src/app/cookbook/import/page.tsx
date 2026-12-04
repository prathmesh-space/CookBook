import { RecipeImporter } from "@/components/cookbook/RecipeImporter";
import { requireServerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ImportCookbookRecipePage() {
  await requireServerSession("/cookbook/import");
  return <RecipeImporter />;
}
