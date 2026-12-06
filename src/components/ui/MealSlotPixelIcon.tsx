import type { MealSlot } from "@/lib/domain/types";
import { cn } from "@/lib/utils";

export function MealSlotPixelIcon({
  slot,
  className,
}: {
  slot: MealSlot | "all";
  className?: string;
}) {
  const sizeClass = cn("h-4 w-4 shrink-0", className);

  switch (slot) {
    case "all":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          <rect fill="#4A1F0A" height="12" width="2" x="7" y="2" />
          <rect fill="#4A1F0A" height="2" width="12" x="2" y="7" />
          <rect fill="#FFF4D4" height="6" width="6" x="5" y="5" />
        </svg>
      );
    case "breakfast":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          <rect fill="#4A1F0A" height="6" width="12" x="2" y="6" />
          <rect fill="#DC9142" height="4" width="10" x="3" y="7" />
          <rect fill="#F4A925" height="3" width="8" x="4" y="5" />
          <rect fill="#FFF4D4" height="1" width="4" x="6" y="6" />
        </svg>
      );
    case "lunch":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          <rect fill="#3EA332" height="6" width="10" x="3" y="3" />
          <rect fill="#A82419" height="2" width="3" x="6" y="5" />
          <rect fill="#4A1F0A" height="4" width="12" x="2" y="9" />
          <rect fill="#B86624" height="2" width="10" x="3" y="10" />
        </svg>
      );
    case "dinner":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          <rect fill="#4A1F0A" height="9" width="12" x="2" y="4" />
          <rect fill="#A82419" height="6" width="10" x="3" y="6" />
          <rect fill="#F4A925" height="2" width="8" x="4" y="5" />
        </svg>
      );
    case "snack":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          <rect fill="#4A1F0A" height="8" width="12" x="2" y="5" />
          <rect fill="#2E68A8" height="4" width="10" x="3" y="6" />
          <rect fill="#DC9142" height="2" width="10" x="3" y="10" />
          <rect fill="#FFF4D4" height="2" width="2" x="6" y="7" />
        </svg>
      );
  }
}
