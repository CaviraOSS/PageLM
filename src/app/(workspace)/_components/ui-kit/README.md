# PageLM UI kit (beUI registry, MIT)

Files here are copied from the public MIT [beUI registry](https://beui.dev) source (`starc007/ui-components`): the MIT licence is kept in [LICENSE](LICENSE). They drive the workspace shell:

- `dock` — Dock and MobileNav pill navigation.
- `shared-layout-bg` — hover gliding pill in the rail.
- `tooltip`, `tabs`, `command-palette` (Ctrl+K), `morphing-modal`, `animated-toast-stack`, `switch`, `number-ticker`, `text-reveal`, `loader`, `button` (base, stateful, magnetic), `magnetic`.

PageLM changes, kept to the boundaries:

- Imports resolve relative to this directory.
- Portal contents are wrapped in `<div className="pagelm-ui" data-beui-portal>` so the AMOLED token scope in `styles/workspace/motion/ui-kit.css` reaches them.
- Modal and palette scrims are `bg-black/70 backdrop-blur-md` instead of a pale tint.
- Helper `lib/` files are the registry ones, unmodified.

beUI, Bencho free blocks, Wensity UI free components and OrbUI free components are vendored here under their MIT grants (see `LICENSE`, `LICENSE-bencho`, `LICENSE-wensity`, `LICENSE-orbui`). OrbUI Pro, Wensity Pro/Pro icons, Bencho Pro and OriginKit remain excluded; no Wensity or beUI icons are committed.

## Setup page additions (PAGE-53)

- `particle-morph` — beUI registry, MIT (`@beui/particle-morph`). The dotted canvas centerpiece on `SetupPage`.
- `color-selector` — beUI registry, MIT (`@beui/color-selector`). Accent picker wired to `prefs.color` in Setup.
- `components/bencho/context-meter.tsx` and `components/bencho/action-node.tsx` — Bencho free blocks (`https://bencho.dev/blocks/context-meter`, `https://bencho.dev/blocks/action-node`), MIT, Copyright (c) 2026 Lorenzo Cabra. PageLM changes: imports resolve to `motion/react`, `ActionNode` takes `name`, `summary` and `still` props, and both are token-mapped to the AMOLED surfaces in `styles/workspace/motion/ui-kit.css`.

OrbUI, OriginKit and Wensity remain unavailable for public-repo redistribution (sign-in or terms); nothing from them is copied.


## Setup page component-first wave (PAGE-54)

- `components/motion/expandable-tabs.tsx` — beUI MIT block (`https://beui.dev/r/expandable-tabs.json`); feature preview switcher in Setup.
- `components/motion/bouncy-accordion.tsx` — beUI MIT (`https://beui.dev/r/bouncy-accordion.json`); SmartNotes preview.
- `components/motion/radio.tsx` — beUI MIT (`https://beui.dev/r/radio.json`); practice quiz and backdrop selection.
- `components/motion/card.tsx` — beUI MIT (`https://beui.dev/r/card.json`); selectable backdrop cards.
- `components/motion/swipe-deck.tsx` — beUI MIT block (`https://beui.dev/r/swipe-deck.json`) with its registry deps (`lib/hooks/use-controllable.ts`, `lib/sounds/lift.ts`, `lib/sounds/swipe.ts`); flashcard preview.
- `components/motion/wave-reveal.tsx` — beUI MIT (`https://beui.dev/r/wave-reveal.json`); completion transition.
- `components/bencho/slide-confirm.tsx` — Bencho MIT block (`https://bencho.dev/blocks/slide-confirm`), added `onConfirm`/label/hold props; final slide-to-complete action. MIT notice in `LICENSE-bencho`.
- `components/bencho/checklist.tsx` — Bencho MIT block (`https://bencho.dev/blocks/checklist`), added `tasks` prop; local-first check.
- Shared rule fix: `.pagelm-ui` now defines `--tw-border-style: solid` because the workspace build does not include Tailwind Preflight, so beUI `border`/`border-*` utilities render.

Full manifest: `docs/frontend-component-sources.md`.


## Shell and settings wave (PAGE-57)

- `components/wensity/animated-hamburger-menu.tsx` — Wensity UI free registry (`https://ui.wensity.com/r/animated-hamburger-menu.json`), MIT. Mobile sidebar toggle in `Navigation.tsx`.
- `components/wensity/switch.tsx`, `select.tsx`, `input.tsx`, `text-area.tsx`, `button.tsx`, `alert.tsx`, `badge.tsx`, `empty-state.tsx`, `spinner.tsx` — Wensity UI free registry, MIT. Appearance, provider settings, instructions/usage tools, loading/error/empty states. Needs `@base-ui/react` and `@tabler/icons-react` (MIT); no Wensity icons shipped.
- `components/orbui/status-pill.tsx`, `text-shimmer.tsx`, `lib/orbui/motion.tsx`, `lib/orbui/cn.ts`, `lib/stagger.ts` — OrbUI free MIT components (`https://orbui.dev/r/status-pill.json`). Loading indicator in Settings and the workspace shell. Upstream `orb-press` key typo fixed to `orbPress`.
- `components/motion/bottom-sheet.tsx` — beUI MIT (`https://beui.dev/r/bottom-sheet.json`). Mobile settings dialog; portal wrapped in `.pagelm-ui` for the AMOLED token scope.
- `components/motion/range-slider.tsx`, `lib/hooks/use-slider.ts`, `lib/sounds/tick.ts` — beUI MIT (`https://beui.dev/r/range-slider.json`). Edge tint control in Appearance.
- Wensity token CSS and its component rules live at the end of `styles/workspace/motion/ui-kit.css`, remapped to the AMOLED palette.

Full manifest: `docs/frontend-component-sources.md`.
