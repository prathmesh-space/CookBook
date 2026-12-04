export type PlannedSectionId =
  | "home"
  | "catalog"
  | "feed"
  | "cookbook"
  | "ai-chef"
  | "planner"
  | "grocery-list"
  | "health";

export type WorkspaceSectionId = Exclude<PlannedSectionId, "home">;

export interface PlannedSection<TId extends PlannedSectionId = PlannedSectionId> {
  id: TId;
  label: string;
  href: string;
  description: string;
  requiresAuth?: boolean;
}

export const PLANNED_SECTIONS: readonly PlannedSection[] = [
  {
    id: "home",
    label: "Home",
    href: "/",
    description:
      "Overview of CookBook workspaces, public discovery, and personal planning.",
    requiresAuth: false,
  },
  {
    id: "catalog",
    label: "Catalog",
    href: "/catalog",
    description:
      "Browse and filter curated and community Published Recipes by diet, cuisine, and Meal Slot.",
    requiresAuth: false,
  },
  {
    id: "feed",
    label: "Feed",
    href: "/feed",
    description:
      "Discover community Published Recipes, like dishes, and join the conversation.",
    requiresAuth: false,
  },
  {
    id: "cookbook",
    label: "Cookbook",
    href: "/cookbook",
    description:
      "Manage saved snapshot copies, custom-authored Recipes, and AI-generated dishes in one private library.",
    requiresAuth: true,
  },
  {
    id: "ai-chef",
    label: "AI Chef",
    href: "/ai-chef",
    description:
      "Generate structured Recipes tailored to your Meal Slot, pantry ingredients, and dietary constraints.",
    requiresAuth: true,
  },
  {
    id: "planner",
    label: "Meal Planner",
    href: "/planner",
    description:
      "Schedule Meals on local calendar dates across Breakfast, Lunch, Dinner, and Snack Meal Slots.",
    requiresAuth: true,
  },
  {
    id: "grocery-list",
    label: "Grocery List",
    href: "/grocery-list",
    description:
      "Aggregate scaled ingredients from scheduled Meals or Recipes alongside manual pantry items.",
    requiresAuth: true,
  },
  {
    id: "health",
    label: "Health",
    href: "/health",
    description:
      "Set daily Nutrition Goals and compare scheduled Meals against calorie and macro targets.",
    requiresAuth: true,
  },
] as const;

export const WORKSPACE_SECTIONS: readonly PlannedSection<WorkspaceSectionId>[] =
  PLANNED_SECTIONS.filter(
    (section): section is PlannedSection<WorkspaceSectionId> =>
      section.id !== "home",
  );

export function getWorkspaceSection(
  id: WorkspaceSectionId,
): PlannedSection<WorkspaceSectionId> {
  const section = WORKSPACE_SECTIONS.find((item) => item.id === id);
  if (!section) {
    throw new Error(`Unknown workspace section: ${id}`);
  }
  return section;
}
