export interface PlannedSection {
  id: string;
  label: string;
  href: string;
  description: string;
}

export const PLANNED_SECTIONS: readonly PlannedSection[] = [
  {
    id: "home",
    label: "Home",
    href: "/",
    description:
      "Overview of CookBook workspaces, public discovery, and personal planning.",
  },
  {
    id: "catalog",
    label: "Catalog",
    href: "/catalog",
    description:
      "Browse and filter curated and community Published Recipes by diet, cuisine, and Meal Slot.",
  },
  {
    id: "cookbook",
    label: "Cookbook",
    href: "/cookbook",
    description:
      "Manage saved snapshot copies, custom-authored Recipes, and AI-generated dishes in one private library.",
  },
  {
    id: "ai-chef",
    label: "AI Chef",
    href: "/ai-chef",
    description:
      "Generate structured Recipes tailored to your Meal Slot, pantry ingredients, and dietary constraints.",
  },
  {
    id: "planner",
    label: "Meal Planner",
    href: "/planner",
    description:
      "Schedule Meals on local calendar dates across Breakfast, Lunch, Dinner, and Snack Meal Slots.",
  },
  {
    id: "grocery-list",
    label: "Grocery List",
    href: "/grocery-list",
    description:
      "Aggregate scaled ingredients from scheduled Meals or Recipes alongside manual pantry items.",
  },
  {
    id: "health",
    label: "Health",
    href: "/health",
    description:
      "Set daily Nutrition Goals and compare scheduled Meals against calorie and macro targets.",
  },
] as const;

export const WORKSPACE_SECTIONS: readonly PlannedSection[] =
  PLANNED_SECTIONS.filter((section) => section.id !== "home");
