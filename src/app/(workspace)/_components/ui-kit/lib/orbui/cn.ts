// Copied from the OrbUI registry: https://orbui.dev/r/orbui-status-pill
// MIT License, Copyright (c) OrbUI (designeraashish/orbui) — see ../../LICENSE-orbui.
// PageLM change: imports resolve relative to ui-kit/; `framer-motion` maps to `motion/react`. No other edits.
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// OrbUI's own sizes, so tailwind-merge can tell text-orb-sm (a size) from text-orb-fg (a color)
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["orb-5xs", "orb-4xs", "orb-3xs", "orb-2xs", "orb-xs", "orb-sm", "orb-md", "orb-lg", "orb-xl", "orb-2xl", "orb-3xl", "orb-4xl", "orb-5xl", "orb-6xl", "orb-7xl", "orb-8xl"],
      radius: ["orb-xs", "orb-sm", "orb-md", "orb-lg", "orb-xl", "orb-2xl", "orb-3xl", "orb-4xl"],
      shadow: ["orb-xs", "orb-sm", "orb-md", "orb-lg", "orb-xl"],
      leading: ["orb-none", "orb-tight", "orb-snug", "orb-normal", "orb-relaxed"],
      tracking: ["orb-tighter", "orb-tight", "orb-normal", "orb-wide", "orb-widest"],
      ease: ["orb-out", "orb-in-out"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
