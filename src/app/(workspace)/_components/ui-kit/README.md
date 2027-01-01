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

Only beUI (MIT) source is vendored here. OrbUI, OriginKit and Wensity did not establish a public-repo redistribution grant, so none of their source or SVGs were copied.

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
