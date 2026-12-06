import type { PlannedSectionId } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export interface SectionPixelIconProps {
  section: PlannedSectionId;
  className?: string;
}

/**
 * 16x16 Pastoral Ledger pixel-art icons for CookBook workspaces and navigation.
 */
export function SectionPixelIcon({
  section,
  className,
}: SectionPixelIconProps) {
  const sizeClass = cn("h-4 w-4 shrink-0", className);

  switch (section) {
    case "home":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Chimney */}
          <rect fill="#4A1F0A" height="3" width="3" x="10" y="1" />
          <rect fill="#6F2E0E" height="2" width="1" x="11" y="2" />
          {/* Crimson pitched roof */}
          <rect fill="#4A1F0A" height="1" width="4" x="6" y="1" />
          <rect fill="#4A1F0A" height="1" width="8" x="4" y="2" />
          <rect fill="#A82419" height="1" width="4" x="6" y="2" />
          <rect fill="#4A1F0A" height="1" width="12" x="2" y="3" />
          <rect fill="#A82419" height="1" width="8" x="4" y="3" />
          <rect fill="#4A1F0A" height="1" width="14" x="1" y="4" />
          <rect fill="#A82419" height="1" width="10" x="3" y="4" />
          <rect fill="#4A1F0A" height="1" width="14" x="1" y="5" />
          <rect fill="#F6D79A" height="1" width="10" x="3" y="5" />
          {/* Cream cottage walls */}
          <rect fill="#4A1F0A" height="8" width="12" x="2" y="6" />
          <rect fill="#FFF4D4" height="7" width="10" x="3" y="6" />
          {/* Glowing hearth window */}
          <rect fill="#4A1F0A" height="4" width="3" x="4" y="7" />
          <rect fill="#FFD046" height="2" width="1" x="5" y="8" />
          {/* Oak door */}
          <rect fill="#4A1F0A" height="5" width="4" x="8" y="8" />
          <rect fill="#B86624" height="4" width="2" x="9" y="9" />
          <rect fill="#FFD046" height="1" width="1" x="10" y="11" />
          {/* Foundation */}
          <rect fill="#4A1F0A" height="1" width="12" x="2" y="14" />
        </svg>
      );

    case "catalog":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Open book cover */}
          <rect fill="#4A1F0A" height="11" width="14" x="1" y="2" />
          <rect fill="#B86624" height="9" width="12" x="2" y="3" />
          {/* Left & right parchment pages */}
          <rect fill="#FFF4D4" height="8" width="5" x="2" y="3" />
          <rect fill="#F6D79A" height="8" width="5" x="9" y="3" />
          {/* Center spine */}
          <rect fill="#4A1F0A" height="9" width="2" x="7" y="3" />
          {/* Recipe text lines */}
          <rect fill="#7A421A" height="1" width="3" x="3" y="5" />
          <rect fill="#7A421A" height="1" width="3" x="3" y="7" />
          <rect fill="#7A421A" height="1" width="3" x="3" y="9" />
          <rect fill="#7A421A" height="1" width="3" x="10" y="5" />
          <rect fill="#7A421A" height="1" width="3" x="10" y="7" />
          {/* Crimson ribbon marker */}
          <rect fill="#A82419" height="3" width="2" x="10" y="12" />
          <rect fill="#4A1F0A" height="1" width="14" x="1" y="12" />
        </svg>
      );

    case "feed":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Outer crimson hearth flame */}
          <rect fill="#4A1F0A" height="2" width="2" x="7" y="1" />
          <rect fill="#4A1F0A" height="2" width="4" x="6" y="3" />
          <rect fill="#A82419" height="2" width="2" x="7" y="3" />
          <rect fill="#4A1F0A" height="2" width="8" x="4" y="5" />
          <rect fill="#A82419" height="2" width="6" x="5" y="5" />
          <rect fill="#4A1F0A" height="5" width="10" x="3" y="7" />
          <rect fill="#A82419" height="4" width="8" x="4" y="7" />
          {/* Inner amber & gold flame */}
          <rect fill="#F4A925" height="5" width="4" x="6" y="6" />
          <rect fill="#F4A925" height="3" width="6" x="5" y="8" />
          <rect fill="#FFD046" height="3" width="2" x="7" y="8" />
          {/* Hearth logs */}
          <rect fill="#4A1F0A" height="3" width="12" x="2" y="12" />
          <rect fill="#6F2E0E" height="1" width="10" x="3" y="13" />
        </svg>
      );

    case "cookbook":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Bound hardcover journal */}
          <rect fill="#4A1F0A" height="13" width="11" x="2" y="1" />
          {/* Mahogany spine */}
          <rect fill="#6F2E0E" height="11" width="2" x="3" y="2" />
          {/* Oak cover */}
          <rect fill="#B86624" height="11" width="7" x="5" y="2" />
          <rect fill="#DC9142" height="1" width="7" x="5" y="2" />
          {/* Parchment title plate */}
          <rect fill="#4A1F0A" height="4" width="5" x="6" y="4" />
          <rect fill="#FFF4D4" height="2" width="3" x="7" y="5" />
          {/* Page edge & crimson ribbon bookmark */}
          <rect fill="#FFF4D4" height="1" width="6" x="6" y="12" />
          <rect fill="#4A1F0A" height="3" width="3" x="8" y="13" />
          <rect fill="#A82419" height="2" width="2" x="9" y="13" />
        </svg>
      );

    case "ai-chef":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Pleated Chef's Toque (Chef Hat) - zero sparkles */}
          <rect fill="#4A1F0A" height="1" width="6" x="5" y="1" />
          <rect fill="#4A1F0A" height="1" width="10" x="3" y="2" />
          <rect fill="#FFF4D4" height="1" width="8" x="4" y="2" />
          <rect fill="#4A1F0A" height="4" width="12" x="2" y="3" />
          <rect fill="#FFF4D4" height="4" width="10" x="3" y="3" />
          {/* Hat pleats & honey shading */}
          <rect fill="#F6D79A" height="3" width="1" x="5" y="4" />
          <rect fill="#F6D79A" height="3" width="1" x="8" y="4" />
          <rect fill="#F6D79A" height="3" width="1" x="10" y="4" />
          <rect fill="#4A1F0A" height="2" width="10" x="3" y="7" />
          <rect fill="#FFF4D4" height="1" width="8" x="4" y="7" />
          {/* Band & crimson culinary trim */}
          <rect fill="#4A1F0A" height="5" width="8" x="4" y="9" />
          <rect fill="#FFF4D4" height="2" width="6" x="5" y="9" />
          <rect fill="#A82419" height="1" width="6" x="5" y="11" />
          <rect fill="#FFD046" height="1" width="2" x="7" y="11" />
          <rect fill="#4A1F0A" height="1" width="8" x="4" y="13" />
        </svg>
      );

    case "planner":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Binding rings */}
          <rect fill="#4A1F0A" height="2" width="2" x="4" y="1" />
          <rect fill="#4A1F0A" height="2" width="2" x="10" y="1" />
          {/* Calendar outer frame */}
          <rect fill="#4A1F0A" height="12" width="12" x="2" y="2" />
          {/* Crimson month header */}
          <rect fill="#A82419" height="3" width="10" x="3" y="3" />
          <rect fill="#4A1F0A" height="1" width="10" x="3" y="6" />
          {/* Parchment date grid */}
          <rect fill="#FFF4D4" height="6" width="10" x="3" y="7" />
          <rect fill="#7A421A" height="1" width="2" x="4" y="8" />
          <rect fill="#7A421A" height="1" width="2" x="7" y="8" />
          <rect fill="#7A421A" height="1" width="2" x="10" y="8" />
          <rect fill="#7A421A" height="1" width="2" x="4" y="10" />
          {/* Highlighted planned meal slot */}
          <rect fill="#3EA332" height="2" width="3" x="8" y="10" />
        </svg>
      );

    case "grocery-list":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Basket handle */}
          <rect fill="#4A1F0A" height="1" width="6" x="5" y="1" />
          <rect fill="#DC9142" height="1" width="4" x="6" y="2" />
          <rect fill="#4A1F0A" height="3" width="1" x="4" y="2" />
          <rect fill="#4A1F0A" height="3" width="1" x="11" y="2" />
          {/* Produce peeking out: greens, tomato, gold squash */}
          <rect fill="#3EA332" height="3" width="3" x="4" y="4" />
          <rect fill="#006E02" height="1" width="2" x="5" y="4" />
          <rect fill="#FFD046" height="2" width="2" x="7" y="5" />
          <rect fill="#A82419" height="3" width="3" x="9" y="4" />
          {/* Rim */}
          <rect fill="#4A1F0A" height="2" width="12" x="2" y="7" />
          <rect fill="#DC9142" height="1" width="10" x="3" y="7" />
          {/* Woven basket body */}
          <rect fill="#4A1F0A" height="5" width="10" x="3" y="9" />
          <rect fill="#B86624" height="3" width="8" x="4" y="10" />
          <rect fill="#F6D79A" height="1" width="2" x="5" y="10" />
          <rect fill="#F6D79A" height="1" width="2" x="9" y="10" />
          <rect fill="#F6D79A" height="1" width="2" x="7" y="12" />
        </svg>
      );

    case "health":
      return (
        <svg
          aria-hidden="true"
          className={sizeClass}
          shapeRendering="crispEdges"
          viewBox="0 0 16 16"
        >
          {/* Pixel heart outline */}
          <rect fill="#4A1F0A" height="1" width="4" x="3" y="2" />
          <rect fill="#4A1F0A" height="1" width="4" x="9" y="2" />
          <rect fill="#4A1F0A" height="2" width="12" x="2" y="3" />
          <rect fill="#4A1F0A" height="3" width="14" x="1" y="5" />
          <rect fill="#4A1F0A" height="2" width="12" x="2" y="8" />
          <rect fill="#4A1F0A" height="2" width="8" x="4" y="10" />
          <rect fill="#4A1F0A" height="2" width="4" x="6" y="12" />
          <rect fill="#4A1F0A" height="1" width="2" x="7" y="14" />
          {/* Crimson heart fill */}
          <rect fill="#A82419" height="1" width="4" x="3" y="3" />
          <rect fill="#A82419" height="1" width="4" x="9" y="3" />
          <rect fill="#A82419" height="2" width="10" x="3" y="4" />
          <rect fill="#A82419" height="2" width="12" x="2" y="6" />
          <rect fill="#A82419" height="2" width="10" x="3" y="8" />
          <rect fill="#A82419" height="2" width="6" x="5" y="10" />
          <rect fill="#A82419" height="1" width="2" x="7" y="12" />
          {/* Crisp highlight */}
          <rect fill="#FFF4D4" height="2" width="2" x="4" y="4" />
          <rect fill="#F4A925" height="1" width="1" x="4" y="6" />
        </svg>
      );
  }
}
