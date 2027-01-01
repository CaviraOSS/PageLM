// Copied from the OrbUI registry: https://orbui.dev/r/orbui-status-pill
// MIT License, Copyright (c) OrbUI (designeraashish/orbui) — see ../../LICENSE-orbui.
// PageLM change: imports resolve relative to ui-kit/; `framer-motion` maps to `motion/react`. No other edits.
"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { TextShimmer } from "./text-shimmer";
import { useMotion } from "../../lib/orbui/motion";
import { cn } from "../../lib/orbui/cn";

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

const sizes = {
  sm: { pill: "h-9 gap-2 pl-1.5 pr-3.5 text-orb-sm", icon: "size-6" },
  md: { pill: "h-12 gap-2.5 pl-2 pr-5 text-orb-md", icon: "size-8" },
  lg: { pill: "h-16 gap-3.5 pl-3 pr-7 text-orb-xl", icon: "size-11" },
};

/** An agent-state indicator with a label: icon on the left, shimmering status text, rolling dots. */
export function StatusPill({ icon, label, active = true, size = "md", className }: StatusPillProps) {
  const m = useMotion();
  const s = sizes[size];

  return (
    <motion.div
      layout
      role="status"
      aria-label={`${label}${active ? "…" : ""}`}
      className={cn(
        "inline-flex items-center rounded-full bg-[color-mix(in_oklab,var(--orb-surface-panel)_80%,transparent)]",
        s.pill,
        className,
      )}
      style={{ borderRadius: 9999 }}
      transition={m.spring("layout")}
    >
      <motion.span layout="position" aria-hidden className={cn("grid shrink-0 place-items-center", s.icon)}>
        {icon}
      </motion.span>
      <motion.span layout="position" aria-hidden className="relative inline-flex items-baseline whitespace-nowrap text-orb-fg-tertiary">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={label} className="block" {...m.swap()}>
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
    <span className="ml-px inline-flex">
      {[0, 1, 2, 3].map((i) => (
        <motion.span
          key={i}
          className="text-orb-fg-muted"
          animate={m.reduce ? { opacity: 0.6 } : { opacity: [0.15, 1, 1, 0.15] }}
          transition={m.loop("breathe", { times: [0, 0.2, 0.75, 1], delay: m.stagger(3 * i), ease: m.spec.ease.out })}
        >
          .
        </motion.span>
      ))}
    </span>
  );
}
