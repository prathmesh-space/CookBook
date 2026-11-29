import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { PLANNED_SECTIONS } from "@/lib/navigation";

export interface PlannedSectionViewProps {
  sectionId?: string;
  title?: string;
  description?: string;
}

export function PlannedSectionView({
  sectionId,
  title,
  description,
}: PlannedSectionViewProps) {
  const section = sectionId
    ? PLANNED_SECTIONS.find((item) => item.id === sectionId)
    : undefined;

  const heading = title ?? section?.label ?? "CookBook Workspace";
  const summary =
    description ??
    section?.description ??
    "This workspace is scaffolded in the clean-slate App Router shell.";

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader className="space-y-3">
        <div>
          <Badge variant="secondary">Planned Workspace</Badge>
        </div>
        <h1 className="text-2xl font-semibold leading-tight tracking-tight">
          {heading}
        </h1>
        <CardDescription className="text-base">{summary}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link
          href="/"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Home
        </Link>
      </CardContent>
    </Card>
  );
}
