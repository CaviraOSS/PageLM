/* shadcn/ui Badge, installed with the shadcn CLI and converted to the AMOLED
   palette: hairline outline chips with restrained tones. */
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../core"
import { Slot } from "radix-ui"

const badgeVariants = cva("sh-badge", {
  variants: {
    variant: {
      default: "sh-badge--default",
      secondary: "sh-badge--secondary",
      destructive: "sh-badge--destructive",
      outline: "sh-badge--outline",
      ghost: "sh-badge--ghost",
      link: "sh-badge--link",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
