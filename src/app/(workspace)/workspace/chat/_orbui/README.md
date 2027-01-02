# OrbUI free components

Copied from OrbUI's public MIT repository (`designeraashish/orbui`, https://orbui.dev), free
set of 26 components. MIT licence, Copyright (c) 2026 OrbUI — see [LICENSE](LICENSE).

Files copied and their source URLs (`https://raw.githubusercontent.com/designeraashish/orbui/main/...`):

- `lib/motion.tsx` — `lib/motion.tsx`; `lib/stagger.ts` — `lib/stagger.ts`; `lib/dots.ts` — `lib/dots.ts`;
  `lib/utils.ts` — `lib/utils.ts`
- `components/agent-state-orb.tsx` — `components/orbui/agent-state-orb.tsx`
  (demo https://orbui.dev/components/agent-state-orb)
- `components/thinking-sphere.tsx` — `components/orbui/thinking-sphere.tsx`
  (demo https://orbui.dev/components/thinking-sphere)
- `components/thought-morph.tsx` — `components/orbui/thought-morph.tsx`
  (demo https://orbui.dev/components/thought-morph)
- `components/streaming-text.tsx` — `components/orbui/streaming-text.tsx`
  (demo https://orbui.dev/components/streaming-text)
- `components/animated-number.tsx` — `components/orbui/animated-number.tsx`
  (demo https://orbui.dev/components/animated-number)
- `components/text-shimmer.tsx` — `components/orbui/text-shimmer.tsx`
  (demo https://orbui.dev/components/text-shimmer)
- `components/status-pill.tsx` — `components/orbui/status-pill.tsx`
  (demo https://orbui.dev/components/status-pill)

## PageLM changes

- `@/` import aliases rewritten to relative paths inside this folder.
- Tailwind token utilities from OrbUI's demo `styles/` sheet were mapped onto the PageLM AMOLED
  palette in `../orbui.css` under `.pagelm-orbui` (`--surface-panel #080808`, `--text-primary #F5F5F5`,
  `--text-secondary #B5B5B5`, `--text-tertiary #858585`, `--border-subtle #252525`, `--border-default #363636`).
  The components keep their original geometry, canvas devices, springs, durations and motion
  constants; only the utility class names were replaced by `.orb-*` rules so the OrbUI theme
  never overrides the workspace tokens.
- `StatusPill` keeps the original layout animation, label swap (`m.swap()`), `TextShimmer` and the
  four breathing dots; its pill padding sizes are expressed in the same 36/48/64 px scale.
- The dot canvases read `--text-primary` through the original `readInk` helper, so they draw in
  the AMOLED foreground and honour reduced motion through `useDotCanvas`.
- `useDotCanvas` waits for page idle before starting its loop, so the inline loaders do not fight
  hydration.

Not copied: OrbUI Pro components (licence forbids publishing their source) and answer-card /
plan-card / question-card compositions, which carry their own demo dataset and were not needed by
these routes.
