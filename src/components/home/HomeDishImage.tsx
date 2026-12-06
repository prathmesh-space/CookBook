import { RecipeCoverImage } from "@/components/recipes/RecipeCoverImage";
import { cn } from "@/lib/utils";

export interface HomeDishImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
}

/**
 * Frames recipe cover imagery for the home page inside a bark-bordered plate.
 */
export function HomeDishImage({ src, alt, className }: HomeDishImageProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden border-2 border-bark bg-sand-slot",
        className,
      )}
    >
      <RecipeCoverImage
        src={src}
        alt={alt}
        className="h-full w-full object-cover"
      />
    </div>
  );
}
