// Copied from the OrbUI registry: https://orbui.dev/r/orbui-status-pill
// MIT License, Copyright (c) OrbUI (designeraashish/orbui) — see ../../LICENSE-orbui.
// PageLM change: imports resolve relative to ui-kit/; `framer-motion` maps to `motion/react`. No other edits.
"use client";

import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { useMotion } from "../../lib/orbui/motion";
import { cn } from "../../lib/orbui/cn";

export type TextShimmerProps = {
  children: string;
  /** Seconds for one sweep. Defaults to the shared shimmer loop, so every shimmer sweeps together. */
  duration?: number;
  /** Width of the highlight, in px per character. */
  spread?: number;
  className?: string;
};

export function TextShimmer({ children, duration, spread = 2, className }: TextShimmerProps) {
  const m = useMotion();

  if (m.reduce) {
    return <span className={cn("text-orb-fg-muted", className)}>{children}</span>;
  }

  return (
    <motion.span
      className={cn(
        "inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent [background-repeat:no-repeat,padding-box]",
        className,
      )}
      style={
        {
          "--spread": `${children.length * spread}px`,
          backgroundImage:
            "linear-gradient(90deg, transparent calc(50% - var(--spread)), var(--orb-shimmer-highlight) 50%, transparent calc(50% + var(--spread))), linear-gradient(var(--orb-shimmer-base), var(--orb-shimmer-base))",
        } as CSSProperties
      }
      initial={{ backgroundPosition: "100% center" }}
      animate={{ backgroundPosition: "0% center" }}
      transition={m.loop("shimmer", duration === undefined ? {} : { duration: duration * m.scale })}
    >
      {children}
    </motion.span>
  );
}
