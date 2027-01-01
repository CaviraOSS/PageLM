"use client";

// StatusPill — copied from OrbUI (https://orbui.dev/components/status-pill), free MIT set.
// MIT License, Copyright (c) 2026 OrbUI — see ../LICENSE.
// PageLM changes: Tailwind token utilities replaced by the scoped `.orb-status*` AMOLED rules in
// `orbui.css`; geometry, springs, label swap, shimmer and rolling dots are the original source.

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { TextShimmer } from "./text-shimmer";
import { useMotion } from "../lib/motion";
import { cn } from "../lib/utils";

export type StatusPillProps = {
  /** The animated indicator, e.g. <ThinkingSphere />. */
  icon: ReactNode;
  /** What the agent is doing: "Thinking", "Searching the web"… */
  label: string;
  /** Shimmer the label and run the trailing dots. */
  active?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
};

/** An agent-state indicator with a label: icon on the left, shimmering status text, rolling dots. */
export function StatusPill({ icon, label, active = true, size = "md", className }: StatusPillProps) {
  const m = useMotion();

  return (
    <motion.div
      layout
      role="status"
      aria-label={`${label}${active ? "…" : ""}`}
      className={cn("orb-status", className)}
      data-size={size}
      transition={m.spring("layout")}
    >
      <motion.span layout="position" aria-hidden className="orb-status-icon">
        {icon}
      </motion.span>
      <motion.span layout="position" aria-hidden className="orb-status-label">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={label} className="orb-status-text" {...m.swap()}>
            {active ? <TextShimmer>{label}</TextShimmer> : label}
          </motion.span>
        </AnimatePresence>
        {active && <Ellipsis />}
      </motion.span>
    </motion.div>
  );
}

/** Four dots that fill in one by one, then reset: reads as ongoing without a spinner. */
function Ellipsis() {
  const m = useMotion();
  return (
    <span className="orb-ellipsis">
      {[0, 1, 2, 3].map((i) => (
        <motion.span
          key={i}
          className="orb-ellipsis-dot"
          animate={m.reduce ? { opacity: 0.6 } : { opacity: [0.15, 1, 1, 0.15] }}
          transition={m.loop("breathe", { times: [0, 0.2, 0.75, 1], delay: m.stagger(3 * i), ease: m.spec.ease.out })}
        >
          .
        </motion.span>
      ))}
    </span>
  );
}
