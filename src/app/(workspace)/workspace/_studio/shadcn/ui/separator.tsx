"use client"

/* shadcn/ui Separator (Radix primitive), installed with the shadcn CLI and
   converted to the AMOLED hairline. */
import * as React from "react"
import { cn } from "../../core"
import { Separator as SeparatorPrimitive } from "radix-ui"

function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn("sh-separator", className)}
      {...props}
    />
  )
}

export { Separator }
