import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export default function CatalogRecipeNotFound() {
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Recipe not found
        </h1>
        <CardDescription>
          This Recipe may have been unpublished, kept private by its author, or
          does not exist in the public Catalog.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Link
          href="/catalog"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Browse Catalog
        </Link>
      </CardContent>
    </Card>
  );
}
