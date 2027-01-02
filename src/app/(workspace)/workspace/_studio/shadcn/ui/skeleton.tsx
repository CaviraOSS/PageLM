/* shadcn/ui Skeleton, installed with the shadcn CLI and converted to AMOLED:
   a black-to-charcoal sheen sweep that stops under reduced motion. */
import { cn } from "../../core"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="skeleton" className={cn("sh-skeleton", className)} {...props} />
}

export { Skeleton }
