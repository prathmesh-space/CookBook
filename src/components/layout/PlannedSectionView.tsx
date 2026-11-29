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
import {
  getWorkspaceSection,
  type WorkspaceSectionId,
} from "@/lib/navigation";

export type PlannedSectionViewProps =
  | {
      sectionId: WorkspaceSectionId;
      title?: never;
      description?: never;
    }
  | {
      sectionId?: never;
      title: string;
      description: string;
    };

export function PlannedSectionView(props: PlannedSectionViewProps) {
  const content = props.sectionId
    ? getWorkspaceSection(props.sectionId)
    : { label: props.title, description: props.description };

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader className="space-y-3">
        <div>
          <Badge variant="secondary">Planned Workspace</Badge>
        </div>
        <h1 className="text-2xl font-semibold leading-tight tracking-tight">
          {content.label}
        </h1>
        <CardDescription className="text-base">
          {content.description}
        </CardDescription>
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
