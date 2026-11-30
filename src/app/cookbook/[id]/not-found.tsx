import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export default function CookbookRecipeNotFound() {
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Recipe not found in Cookbook
        </h1>
        <CardDescription>
          This Recipe may have been removed from your Cookbook or belongs to
          another account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Link
          href="/cookbook"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Cookbook
        </Link>
      </CardContent>
    </Card>
  );
}
