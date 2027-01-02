"use client";

import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { useMotion } from "../lib/motion";
import { cn } from "../lib/utils";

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
    return <span className={cn("orb-shimmer-static", className)}>{children}</span>;
  }

  return (
    <motion.span
      className={cn("orb-shimmer", className)}
      style={
        {
          "--spread": `${children.length * spread}px`,
          backgroundImage:
            "linear-gradient(90deg, transparent calc(50% - var(--spread)), var(--shimmer-highlight) 50%, transparent calc(50% + var(--spread))), linear-gradient(var(--shimmer-base), var(--shimmer-base))",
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
