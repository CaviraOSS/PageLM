# Frontend component sources — PageLM

Component-first redesign manifest. Every major component added or rebuilt on the
first-run setup screen is recorded here with its original library, demo URL,
source location, licence, implementation path, original motion and the AMOLED
adaptation made for PageLM. The setup screen (`/`, native first-run state
`required`) was the scope of wave 1; wave 2 adds the development-only component
playground (`/dev/playground`, never built for production) that surfaces the
shared AMOLED kit with the same source labels.

Verification evidence: screenshots and browser captures are in
`~/.capy/artifacts/captain-captain/renders/PAGE-54/` (application at 1440, 768
and 390 px, reduced-motion pass, storage-error pass, and originals/ captures of
the live demo pages). Automated checks ran in headless Chromium 159 against a
production build served by `node next-server.mjs`, with a mocked Tauri
`platform_setup_status` / `platform_setup_complete` /
`platform_setup_locations` / `platform_setup_reveal` bridge. Playground
verification is in `~/.capy/artifacts/captain-captain/renders/PAGE-56/`
(development server at 1440, 768 and 390 px, plus the production-build 404
check). PAGE-60 onboarding evidence lives in
`~/.capy/artifacts/captain-captain/renders/PAGE-60/` (per-step PNGs at
1440/768/390, every story phase, style changes, reduced motion and completion,
plus `onboarding-1440.webm` recording the full intro → preview → local → style
→ ready → reveal sequence).

Run `npm run manifest:check` to validate this file (all columns filled, URLs
well-formed, referenced `src/` files present); add `--json` to print the parsed
manifest table.

## Manifest

| Route | Element replaced / role | Component (original name) | Library | Demo URL | Exact source | Implementation file | Licence | Original animation | Dark-theme (AMOLED) changes | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` (native setup) | Old folio two-column layout, progress bar | Setup window shell + segmented spring progress (composed around sourced parts) | PageLM | n/a | `apps/web` local composition | `src/app/(workspace)/_components/SetupPage.tsx` | Project code | Step fades with `EASE_OUT`, segments spring to scaleX 1 | Canvas `#000000`, radial accent wash, layered stage `#101010 → #080808`, `#252525` / `#363636` borders, `#F5F5F5` / `#B5B5B5` / `#858585` text, accent via `--optical-rgb` | Screenshots at 1440/768/390; no horizontal overflow; page scrolls (`overflow-y: auto`) at 390 |
| `/` setup top bar | Old step tabs | **Tabs** (pill variant) | beUI | https://beui.dev/components/motion/tabs | `https://beui.dev/r/tabs.json` → `components/motion/tabs.tsx` | `src/app/(workspace)/_components/ui-kit/components/motion/tabs.tsx` | MIT, © Saurabh Chauhan | Spring `layoutId` gliding pill indicator, keyboard tablist, layout-tracked masks | AMOLED token overrides on `.pui-setup` (`--card #101010`, `--border #252525`, `--primary #F5F5F5`); compact 32 px triggers; future steps disabled | Browser navigation Preview → Local → Style → Ready and Back; Tab/arrow keyboard via native tablist |
| `/` Step 1 preview | Decorative dot-matrix book / feature bullets | **Expandable Tabs** (`ExpandableTabs`) | beUI | https://beui.dev/components/motion/expandable-tabs | `https://beui.dev/r/expandable-tabs.json` → `components/motion/expandable-tabs.tsx` | `src/app/(workspace)/_components/ui-kit/components/motion/expandable-tabs.tsx` | MIT, © Saurabh Chauhan | Icon-only tab bar where the active tab grows into its label; content panel animates measured width/height with `SHELL_SPRING` (0.58 s, bounce 0.06); content blur-slides between tabs | AMOLED tokens; panel sized for the setup stage; sizer duplicate hidden with the original invisible layer | Clicked SmartNotes, Flashcards, Practice, Chat tabs at 1440; content panels change with morph; screenshots `step1-*-1440.png` |
| `/` Step 1 Chat preview | Static copy | **Input** + **Button** (base) | beUI | https://beui.dev/components/motion/input · https://beui.dev/components/motion/button | `https://beui.dev/r/input.json`, `https://beui.dev/r/button-base.json` | `.../_components/ui-kit/components/motion/input.tsx`, `.../button/base.tsx` | MIT, © Saurabh Chauhan | Input focus glow and error shake; button press scale spring; icons and ripple available | AMOLED field surface via tokens; demo answers grounded in two sample biology notes | Typed "What does the mitochondrion do?" and submitted; answer and citation appear (`chatAnswer: true`) |
| `/` Step 1 SmartNotes preview | Decorative graphic | **Bouncy Accordion** (`BouncyAccordion`) | beUI | https://beui.dev/components/motion/bouncy-accordion | `https://beui.dev/r/bouncy-accordion.json` → `components/motion/bouncy-accordion.tsx` | `.../_components/ui-kit/components/motion/bouncy-accordion.tsx` | MIT, © Saurabh Chauhan | Weighted spring row gap/bounce (0.55 s, bounce 0.38) with one-item-open accordion and chevron rotation; reduced motion fallback | AMOLED card tokens (`bg-card`, `text-card-foreground`, borders); custom row copy from sample notes | Opened second row; aria-expanded count changed; screenshot `step1-smartnotes-1440.png` |
| `/` Step 1 Flashcards preview | Decorative graphic | **Swipe Deck** block (`SwipeDeck`) | beUI | https://beui.dev/components/motion/swipe-deck | `https://beui.dev/r/swipe-deck.json` → `components/motion/swipe-deck.tsx` plus its registry deps (`tooltip`, `use-controllable`, `sounds/lift`, `sounds/swipe`) | `.../components/motion/swipe-deck.tsx`; deps in `ui-kit/lib/` | MIT, © Saurabh Chauhan | Pointer drag with elastic tilt, velocity threshold fling, stacked depth cards, undo restores from the exit side, pass/undo/like controls | AMOLED tokens; card border `#363636` and gradient `#1C1C1C → #101010`; sound off (default) | Clicked Like on the visible deck: cards 3 → 2, Undo enabled; screenshots `step1-flashcards-1440.png`, `flashcards-swiped-1440.png` |
| `/` Step 1 Practice preview | Static bullet list | **Radio Group** (`RadioGroup` / `RadioGroupItem`) + **Stateful Button** | beUI | https://beui.dev/components/motion/radio · https://beui.dev/components/motion/button | `https://beui.dev/r/radio.json`, `https://beui.dev/r/button-stateful.json` | `.../components/motion/radio.tsx`, `.../components/motion/button/stateful.tsx` | MIT, © Saurabh Chauhan | Shared `layoutId` selection dot glides between radios; spring press; StatefulButton swaps text with blur cascade, check draw and error state | AMOLED row surfaces (`#0C0C0C` rows, `#252525` border, accent selected row); tokens supply borders now that `--tw-border-style` is defined | Picked correct answer and pressed Check answer → "Correct" state and explanation (`quizCorrect: true`); wrong answer path resets on new choice |
| `/` Step 2 Local | Old ledger list and action node plate | **Action Node** (`ActionNode`) | Bencho | https://bencho.dev/blocks/action-node | `https://bencho.dev/api/block-source?id=action-node` → `src/lab/ActionNode.tsx` | `.../components/bencho/action-node.tsx` (already vendored in 5ac640a) | MIT, © 2026 Lorenzo Cabra | Corner controls travel out on arcs with per-button springs; hover opens; node copy is props | AMOLED node tokens (`--fill-slab #101010`, `--pane-edge #252525`, ink `#F5F5F5` / `#B5B5B5` / `#858585`); `still` prop respects reduced motion | Hovered corner controls at 1440; screenshot `step2-local-1440.png`; no errors |
| `/` Step 2 Local | Old static checklist/ledger | **Checklist** (`Checklist`) | Bencho | https://bencho.dev/blocks/checklist | `https://bencho.dev/api/block-source?id=checklist` → `src/lab/Checklist.tsx` | `.../components/bencho/checklist.tsx` | MIT, © 2026 Lorenzo Cabra | One spring per row drives checkbox fill, tick draw and strike rule; checked rows can drop away; custom tasks supported via added `tasks` prop (defaults preserved) | AMOLED `--fill-slab #101010`, `--fill-on #F5F5F5`, `--pane-edge #252525`, radius 16; original Bencho CSS rules copied verbatim and scoped | Ticked first row: `aria-checked` false → true; screenshot `local-ticked-1440.png` |
| `/` Step 3 Style | Old setting rows | **Animated Color Selector** (`ColorSelector`) | beUI | https://beui.dev/components/motion/color-selector | `https://beui.dev/r/color-selector.json` | `.../components/motion/color-selector.tsx` (already vendored) | MIT, © Saurabh Chauhan | Spring-gliding selection ring, press feedback, native radio keyboard | Wired to `prefs.color` / `--optical-rgb`; palette from PageLM `workspaceColors` | Selected Amber: `--optical-rgb` became `235,157,72` and preview label became "Amber accent" |
| `/` Step 3 Style | Old motion toggle | **Switch** | beUI | https://beui.dev/components/motion/switch | `https://beui.dev/r/switch.json` | `.../components/motion/switch.tsx` (already vendored) | MIT, © Saurabh Chauhan | Spring-driven thumb and press feedback | Wired to `prefs.motion`; disables motion through `MotionConfig` and `data-reduced` | Toggled off: `.pui-setup[data-reduced="true"]` set; also tested OS `prefers-reduced-motion: reduce` full flow (`reduced-*.png`) |
| `/` Step 3 Style | Old backdrop chip | **Card** (selectable, interactive) + **Radio Group** | beUI | https://beui.dev/components/motion/card · https://beui.dev/components/motion/radio | `https://beui.dev/r/card.json`, `https://beui.dev/r/radio.json` | `.../components/motion/card.tsx`, `.../components/motion/radio.tsx` | MIT, © Saurabh Chauhan | Press scale spring (0.985), border/shadow transitions, selected state; radio dot glides with `layoutId` | AMOLED card surfaces, selected accent ring via `--optical-rgb`; each swatch renders the real PageLM `DitherLayer` canvas rather than a fake gradient | Clicked Dither card: preview `data-backdrop` changed to `dither`; `.pui-theme-grid` fixed from flex to grid for equal cards |
| `/` Step 3 Style | Old particle mark plate | Real **DitherLayer** preview + local composition | PageLM | n/a | `src/app/(workspace)/_components/DitherLayer.tsx` | same | Project code | Canvas Bayer dither field reacting to mode/colour/intensity; ResizeObserver repaint | Uses PageLM AMOLED dither modes and accent | Live preview updates when accent/backdrop change; screenshot `style-changed-1440.png` |
| `/` Step 4 Ready | Old checklist + plain button | **Slide to Confirm** (`SlideConfirm`) | Bencho | https://bencho.dev/blocks/slide-confirm | `https://bencho.dev/api/block-source?id=slide-confirm` → `src/lab/SlideConfirm.tsx` | `.../components/bencho/slide-confirm.tsx` | MIT, © 2026 Lorenzo Cabra | Draggable circular handle with wash; on passing the end mark it unfurls into the full track, arrow morphs to check, settles and resets; critical spring | AMOLED tokens mapped onto Bencho vars; grip/wash white `#F5F5F5`, slab `#101010`, pane `#252525`; added `onConfirm`, `label`, `doneLabel`, `holdMs`, `disabled` props (geometry and physics unchanged) | Dragged handle to end: completion ran, WaveReveal revealed "You're set."; storage-error path shows Retry; screenshots `step4-ready-*.png`, `step4-revealed-1440.png` |
| `/` Step 4 Ready | Old completion setState | **Wave Reveal** (`WaveReveal`) | beUI | https://beui.dev/components/motion/wave-reveal | `https://beui.dev/r/wave-reveal.json` → `components/motion/wave-reveal.tsx` | `.../components/motion/wave-reveal.tsx` | MIT, © Saurabh Chauhan | Canvas wave with SVG displacement map: gather/pull, colour front crosses the panel, rim glow lingers, reveals the next screen; reduced-motion crossfade (0.2 s) | AMOLED surfaces; wave colours start from current accent; reveals a `Loader` + "You're set." screen | Revealed state true after slide; 2.6 s fallback then calls `onComplete`; `afterComplete` showed wizard unmounted and server provider gate mounted |
| `/` loading / status | Plain loader | **Loader** (`dither`, `dots`) | beUI | https://beui.dev/components/motion/loader | `https://beui.dev/r/loader.json` | `.../components/motion/loader.tsx` (already vendored) | MIT, © Saurabh Chauhan | Seventeen loader variants with reduced-motion fallback | currentColor on AMOLED tokens | Seen in initial "Checking this device" state and the completion screen |
| `/` Step 4 Ready | — | **Number Ticker** (`NumberTicker`) | beUI | https://beui.dev/components/motion/number-ticker | `https://beui.dev/r/number-ticker.json` | `.../components/motion/number-ticker.tsx` (already vendored) | MIT, © Saurabh Chauhan | Rolling digit columns to the new value | Used for the step percentage in the header | 25 → 50 → 75 → 100% across steps in screenshots |
| `/` footer CTA | Old white pill button | **Magnetic Button** / **Stateful Button** | beUI | https://beui.dev/components/motion/button | `https://beui.dev/r/button-base.json` (+ magnetic/stateful variants) | `.../components/motion/button/index.tsx` | MIT, © Saurabh Chauhan | Magnetic pointer pull (hover-capable), press scale, stateful text cascade | AMOLED primary `#F5F5F5` on `#080808`; ghost back button uses `--muted-foreground` | Continue / Next / Back navigation across all steps at three widths; Retry button after storage error |
| `/dev/playground` (development only) | New — component catalogue with per-specimen labels | **Playground** (composition around the shared kit, 39 specimens) | PageLM | n/a | `next.config.mjs` (`pageExtensions` adds `dev.tsx` only in dev), `src/app/dev/playground/` | `src/app/dev/playground/page.dev.tsx`, `Playground.tsx`, `playground.css` | Project code | Specimens are the live kit components; reduced-motion switch drives `MotionConfig`; jump-nav anchors the 14 categories | `.pg-shell` restates the AMOLED tokens (`#000000` canvas, `#080808`/`#101010`/`#151515`/`#1C1C1C` surfaces, `#252525`/`#363636` borders, `#F5F5F5`/`#B5B5B5`/`#858585` text); portals inherit the same tokens; Bencho blocks receive the setup token mapping | Dev server in Chromium at 1440/768/390: all categories render, interactive specimens respond, no console errors, no horizontal overflow; production build omits the route (404) |

## Component playground (development only)

The user-requested catalogue of the adapted AMOLED components lives at
`/dev/playground` and is deliberately **not** part of production:

- `next.config.mjs` appends `dev.tsx` to `pageExtensions` only when running the
  development server (`--dev` or `NODE_ENV=development`). The page file is
  `src/app/dev/playground/page.dev.tsx`, so production route scanning never sees
  it and its module graph (including `Playground.tsx` and `playground.css`) is
  never bundled. The page also calls `notFound()` unless
  `NODE_ENV === 'development'` as a second guard.
- It is absent from workspace navigation and touches no production route.
- The playground links the same built workspace stylesheets the shell links and
  wraps everything in `.pagelm-ui`, so every specimen renders the component the
  app actually ships — no re-drawn demos, no duplicated component code.
- Each specimen card shows the original component name, the source library
  (beUI / Bencho / PageLM), its demo and registry URL, the implementation file
  path, the original motion in one line, and an `onboarding` tag where the
  component is part of the `/` setup screen.

### Playground inventory

| Specimen | Library | Demo URL | Exact source | Implementation file | Licence |
| --- | --- | --- | --- | --- | --- |
| Button | beUI | https://beui.dev/components/motion/button | https://beui.dev/r/button-base.json | `src/app/(workspace)/_components/ui-kit/components/motion/button/base.tsx` | MIT, © Saurabh Chauhan |
| Magnetic Button | beUI | https://beui.dev/components/motion/button | https://beui.dev/r/button-magnetic.json | `src/app/(workspace)/_components/ui-kit/components/motion/button/magnetic.tsx` | MIT, © Saurabh Chauhan |
| Metallic Button | beUI | https://beui.dev/components/motion/button | https://beui.dev/r/button-metallic.json | `src/app/(workspace)/_components/ui-kit/components/motion/button/metallic.tsx` | MIT, © Saurabh Chauhan |
| Stateful Button | beUI | https://beui.dev/components/motion/button | https://beui.dev/r/button-stateful.json | `src/app/(workspace)/_components/ui-kit/components/motion/button/stateful.tsx` | MIT, © Saurabh Chauhan |
| Input | beUI | https://beui.dev/components/motion/input | https://beui.dev/r/input.json | `src/app/(workspace)/_components/ui-kit/components/motion/input.tsx` | MIT, © Saurabh Chauhan |
| Switch | beUI | https://beui.dev/components/motion/switch | https://beui.dev/r/switch.json | `src/app/(workspace)/_components/ui-kit/components/motion/switch.tsx` | MIT, © Saurabh Chauhan |
| Dropdown Menu | beUI | https://beui.dev/components/motion/dropdown-menu | https://beui.dev/r/dropdown-menu.json | `src/app/(workspace)/_components/ui-kit/components/motion/dropdown-menu.tsx` | MIT, © Saurabh Chauhan |
| Tooltip | beUI | https://beui.dev/components/motion/tooltip | https://beui.dev/r/tooltip.json | `src/app/(workspace)/_components/ui-kit/components/motion/tooltip.tsx` | MIT, © Saurabh Chauhan |
| Tabs | beUI | https://beui.dev/components/motion/tabs | https://beui.dev/r/tabs.json | `src/app/(workspace)/_components/ui-kit/components/motion/tabs.tsx` | MIT, © Saurabh Chauhan |
| Expandable Tabs | beUI | https://beui.dev/components/motion/expandable-tabs | https://beui.dev/r/expandable-tabs.json | `src/app/(workspace)/_components/ui-kit/components/motion/expandable-tabs.tsx` | MIT, © Saurabh Chauhan |
| Radio Group | beUI | https://beui.dev/components/motion/radio | https://beui.dev/r/radio.json | `src/app/(workspace)/_components/ui-kit/components/motion/radio.tsx` | MIT, © Saurabh Chauhan |
| Animated Color Selector | beUI | https://beui.dev/components/motion/color-selector | https://beui.dev/r/color-selector.json | `src/app/(workspace)/_components/ui-kit/components/motion/color-selector.tsx` | MIT, © Saurabh Chauhan |
| Morphing Modal | beUI | https://beui.dev/components/motion/morphing-modal | https://beui.dev/r/morphing-modal.json | `src/app/(workspace)/_components/ui-kit/components/motion/morphing-modal.tsx` | MIT, © Saurabh Chauhan |
| Drawer | beUI | https://beui.dev/components/motion/drawer | https://beui.dev/r/drawer.json | `src/app/(workspace)/_components/ui-kit/components/motion/drawer.tsx` | MIT, © Saurabh Chauhan |
| Command Palette | beUI | https://beui.dev/components/motion/command-palette | https://beui.dev/r/command-palette.json | `src/app/(workspace)/_components/ui-kit/components/motion/command-palette.tsx` | MIT, © Saurabh Chauhan |
| Animated Toast Stack | beUI | https://beui.dev/components/motion/animated-toast-stack | https://beui.dev/r/animated-toast-stack.json | `src/app/(workspace)/_components/ui-kit/components/motion/animated-toast-stack.tsx` | MIT, © Saurabh Chauhan |
| Dock + Dock Item | beUI | https://beui.dev/components/motion/dock | https://beui.dev/r/dock.json | `src/app/(workspace)/_components/ui-kit/components/motion/dock.tsx` | MIT, © Saurabh Chauhan |
| Shared Layout Background → PillTabs | beUI | https://beui.dev/components/motion/shared-layout-bg | https://beui.dev/r/shared-layout-bg.json | `src/app/(workspace)/workspace/_studio/pill-tabs.tsx` | MIT, © Saurabh Chauhan |
| Segment tabs | beUI | https://beui.dev/components/motion/tabs | https://beui.dev/r/tabs.json | `src/app/(workspace)/workspace/_studio/pill-tabs.tsx` | MIT, © Saurabh Chauhan |
| Loader | beUI | https://beui.dev/components/motion/loader | https://beui.dev/r/loader.json | `src/app/(workspace)/_components/ui-kit/components/motion/loader.tsx` | MIT, © Saurabh Chauhan |
| Number Ticker | beUI | https://beui.dev/components/motion/number-ticker | https://beui.dev/r/number-ticker.json | `src/app/(workspace)/_components/ui-kit/components/motion/number-ticker.tsx` | MIT, © Saurabh Chauhan |
| GenStatus + AgentProgress | beUI | https://beui.dev/components/motion/agent-progress | https://beui.dev/r/agent-progress.json | `src/app/(workspace)/workspace/_studio/gen-status.tsx` | MIT, © Saurabh Chauhan |
| ThinkingShimmer + AnimatedNumber | beUI | https://beui.dev/components/motion/text-shimmer | https://beui.dev/r/text-shimmer.json | `src/app/(workspace)/workspace/_studio/motion-bits.tsx` | MIT, © Saurabh Chauhan |
| Donut Chart | beUI | https://beui.dev/components/charts/donut-chart | https://beui.dev/r/charts/donut-chart.json | `src/app/(workspace)/workspace/_studio/donut-chart.tsx` | MIT, © Saurabh Chauhan |
| Heat Calendar | beUI | https://beui.dev/components/charts/heat-calendar | https://beui.dev/r/charts/heat-calendar.json | `src/app/(workspace)/workspace/_studio/heat-calendar.tsx` | MIT, © Saurabh Chauhan |
| Text Reveal | beUI | https://beui.dev/components/motion/text-reveal | https://beui.dev/r/text-reveal.json | `src/app/(workspace)/_components/ui-kit/components/motion/text-reveal.tsx` | MIT, © Saurabh Chauhan |
| Text Shimmer | beUI | https://beui.dev/components/motion/text-shimmer | https://beui.dev/r/text-shimmer.json | `src/app/(workspace)/_components/ui-kit/components/motion/text-shimmer.tsx` | MIT, © Saurabh Chauhan |
| Prompt Input | beUI | https://beui.dev/components/agents/prompt-input | https://beui.dev/r/prompt-input.json | `src/app/(workspace)/workspace/chat/_beui/components/agents/prompt-input.tsx` | MIT, © Saurabh Chauhan |
| Voice Orb | beUI | https://beui.dev/components/agents/voice-orb | https://beui.dev/r/voice-orb.json | `src/app/(workspace)/workspace/chat/_beui/components/agents/voice-orb.tsx` | MIT, © Saurabh Chauhan |
| Card (interactive) + Radio Group | beUI | https://beui.dev/components/motion/card | https://beui.dev/r/card.json | `src/app/(workspace)/_components/ui-kit/components/motion/card.tsx` | MIT, © Saurabh Chauhan |
| Bouncy Accordion | beUI | https://beui.dev/components/motion/bouncy-accordion | https://beui.dev/r/bouncy-accordion.json | `src/app/(workspace)/_components/ui-kit/components/motion/bouncy-accordion.tsx` | MIT, © Saurabh Chauhan |
| Swipe Deck | beUI | https://beui.dev/components/motion/swipe-deck | https://beui.dev/r/swipe-deck.json | `src/app/(workspace)/_components/ui-kit/components/motion/swipe-deck.tsx` | MIT, © Saurabh Chauhan |
| Tilt Card | beUI | https://beui.dev/components/motion/tilt-card | https://beui.dev/r/tilt-card.json | `src/app/(workspace)/workspace/_studio/tilt-card.tsx` | MIT, © Saurabh Chauhan |
| Action Node | Bencho | https://bencho.dev/blocks/action-node | https://bencho.dev/api/block-source?id=action-node | `src/app/(workspace)/_components/ui-kit/components/bencho/action-node.tsx` | MIT, © 2026 Lorenzo Cabra |
| Checklist | Bencho | https://bencho.dev/blocks/checklist | https://bencho.dev/api/block-source?id=checklist | `src/app/(workspace)/_components/ui-kit/components/bencho/checklist.tsx` | MIT, © 2026 Lorenzo Cabra |
| Slide to Confirm | Bencho | https://bencho.dev/blocks/slide-confirm | https://bencho.dev/api/block-source?id=slide-confirm | `src/app/(workspace)/_components/ui-kit/components/bencho/slide-confirm.tsx` | MIT, © 2026 Lorenzo Cabra |
| DitherLayer | PageLM | n/a (beUI shader-background reference) | https://beui.dev/components/motion/shader-background | `src/app/(workspace)/_components/DitherLayer.tsx` | Project code |
| Particle Morph | beUI | https://beui.dev/components/motion/particle-morph | https://beui.dev/r/particle-morph.json | `src/app/(workspace)/_components/ui-kit/components/motion/particle-morph.tsx` | MIT, © Saurabh Chauhan |
| Wave Reveal | beUI | https://beui.dev/components/motion/wave-reveal | https://beui.dev/r/wave-reveal.json | `src/app/(workspace)/_components/ui-kit/components/motion/wave-reveal.tsx` | MIT, © Saurabh Chauhan |

## Kept contract

- The native setup gate remains `platform.setup.status()`: loading, `required`,
  `storage-error` (with a Retry button) and `complete` states are all handled.
- Completing calls `platform.setup.complete()` with **no API key** by default;
  on success the wizard reveals a completion screen and calls the parent
  `onComplete` (with a 2.6 s fallback if the wave callback never fires).
- The web/PWA provider gate (`ProviderSettings`) is untouched and still rendered
  separately when the server reports `setupRequired`; the test contract in
  `tests/first-run-setup.test.mjs` still matches.
- The flow is scrollable (`.pui-setup` `overflow-y: auto`) and keeps a consistent
  amber-free AMOLED palette; step navigation only unlocks forward steps.
- Reduced motion: `useReducedMotion() || lite || !prefs.motion` feeds
  `MotionConfig reducedMotion="always"` and `data-reduced="true"`; verified with
  both the OS media query and the in-app switch.

## Unavailable or gated sources (not faked)

- **OriginKit** (originkit.dev): licence forbids redistribution / copy
  requires an account; no app-chrome or setup components fit. Not used.
- **OrbUI** (orbui.dev): 29 MIT components are reachable via
  `orbui.dev/r/<slug>.json`; its free set is orbs, streaming text, counters,
  cards and backgrounds. No onboarding step chrome was available that fit this
  flow, so none were copied in this wave (available for later routes per
  `handoffs/component-sources/matrix.md`).
- **Wensity UI** free MIT components exist in its registry, but the onboarding
  roles here were covered by beUI + Bencho; no Wensity components were added in
  this wave. **Wensity icons and beUI icons are not redistributable in a public
  repo**, so none were committed; step glyphs use the existing PageLM `Icon`
  set and sourced components keep their upstream icons.
- **Bencho Pro** blocks (including free-tier limits) were not copied; only
  MIT-listed blocks (`action-node`, `checklist`, `slide-confirm`) appear.
- The component playground is the dev-only `/dev/playground` route documented
  above; it adds no new sourcing, only surfaces the vendored kit.

## Source notes

- Every copied beUI file carries a header comment naming
  `https://beui.dev/r/<slug>.json`; the shared MIT notice is in
  `src/app/(workspace)/_components/ui-kit/LICENSE`.
- Every copied Bencho file carries a header naming
  `https://bencho.dev/blocks/<slug>`; the MIT notice for Lorenzo Cabra is in
  `src/app/(workspace)/_components/ui-kit/LICENSE-bencho`.
- PageLM edits are limited to import path resolution (`@/lib/*` →
  relative ui-kit paths), `motion/react` instead of `framer-motion`, prop
  plumbing for `tasks` / `onConfirm` / labels / `disabled`, and token mapping in
  `styles/workspace/motion/ui-kit.css`. Geometry and animation constants are
  untouched.

## Wave 2B — Home, chat, notebooks, sources, sessions (PAGE-58)

Scope: `src/app/(workspace)/workspace/chat/**`, `workspace/notebooks/**`, `workspace/sources/**`, `workspace/sessions/**`.
Vendored source lives in `src/app/(workspace)/workspace/chat/_orbui/` (OrbUI MIT) and
`src/app/(workspace)/workspace/chat/_bencho/` (Bencho MIT); both folders carry a README and the
upstream licence text. Existing beUI PromptInput/TextReveal/TiltCard/Tabs/VoiceOrb sources from
Wave 1 stay where they are and are still used on these routes.

Verification: production build (`npm run build`), `git diff --check`, and Playwright screenshots in
`~/.capy/artifacts/captain-captain/renders/PAGE-58/` at 1440, 768 and 390 px (Home, Sessions with
the Bencho Seek filter, Notebooks, Sources, and an active chat session with citations). No console or
page errors; `document.documentElement.scrollWidth === clientWidth`; body background `rgb(0, 0, 0)`.

| Route | Element replaced / role | Component (original name) | Library | Demo URL | Exact source | Implementation file | Licence | Original animation | Dark-theme (AMOLED) changes | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` Home hero | beUI WebGL VoiceOrb on the empty home hero | **Agent State Orb** (`AgentStateOrb`, action `thinking`) | OrbUI | https://orbui.dev/components/agent-state-orb | `components/orbui/agent-state-orb.tsx` (`designeraashish/orbui` @ main) | `workspace/chat/_orbui/components/agent-state-orb.tsx`; used in `workspace/chat/ChatPage.tsx` | MIT, © 2026 OrbUI | 196 dots on a Fibonacci sphere; `thinking` formation with a band of light sweeping pole to pole; rAF loop pauses off-screen | Dots draw through the original `readInk` from `--text-primary #F5F5F5`; canvas sits on `#000000`; `.orb-canvas` replaces Tailwind `block shrink-0` | `home-1440/768/390.png`; `.chat-hero-agent-orb canvas` present; zero errors |
| `/`, `/workspace/chat/[id]` | Plain `TextShimmer` loader text and plain “Loading session…” | **Status Pill** (`StatusPill`) + **Thinking Sphere** (`ThinkingSphere`) | OrbUI | https://orbui.dev/components/status-pill · https://orbui.dev/components/thinking-sphere | `components/orbui/status-pill.tsx`, `thinking-sphere.tsx`, `text-shimmer.tsx` | `_orbui/components/status-pill.tsx`, `thinking-sphere.tsx`; used in `ChatPage.tsx` (`chat-loader`, session load) | MIT, © 2026 OrbUI | Pill `layout` spring, label `popLayout` blur swap, shimmer sweep, four breathing dots; dot sphere with rolling pole-to-pole light wave | Pill surface `#080808`, label `--text-tertiary #858585`, shimmer base `#858585` → highlight `#F5F5F5`; `sm` pill keeps the original 36 px / 24 px icon geometry in `.orb-status` | `chat-1440.png`; `chat-loader` markup preserved for `tests/lesson-kit.test.mjs` |
| `/workspace/chat/[id]` streaming | Static plain paragraph for streamed non-lesson text and blocked “Composing lesson…” state | **Streaming Text** (`StreamingText`) | OrbUI | https://orbui.dev/components/streaming-text | `components/orbui/streaming-text.tsx` | `_orbui/components/streaming-text.tsx`; used in `workspace/chat/LessonView.tsx`, `VoiceTutorPanel.tsx` | MIT, © 2026 OrbUI | Per-word blur + fade tween (`slow`), blinking caret loop while streaming; reduced motion shows final text | Words inherit the lesson ink `#F5F5F5`; caret `currentColor`; `.orb-streaming` preserves `white-space: pre-wrap` | `chat-1440.png`; interim voice transcript uses the same component |
| Chat research cards | Static research step list and trace panel | **Thought Morph** (`ThoughtMorph`) + StatusPill | OrbUI | https://orbui.dev/components/thought-morph | `components/orbui/thought-morph.tsx` | `_orbui/components/thought-morph.tsx`; used in `workspace/chat/ChatP2Panels.tsx` (`LiveResearchStepsCard`, `DeepResearchTraceCard`) | MIT, © 2026 OrbUI | Dot cloud morphs between sphere/radar/helix/route/page shapes (`searching` for live research, `reasoning` for the trace) with 1.4 s morph and idle animations | Ink `--text-primary #F5F5F5` on the `#000` chat canvas; no accent fills added | `chat-1440.png`; no page errors |
| `/workspace/chat/[id]` citations | Shared static heading on the citation block | **Animated Number** (`AnimatedNumber`) | OrbUI | https://orbui.dev/components/animated-number | `components/orbui/animated-number.tsx` | `_orbui/components/animated-number.tsx`; `workspace/chat/ChatCitationList.tsx` | MIT, © 2026 OrbUI | Each digit is a 0–9 strip rolled by the `base` spring, keyed from the right | Digits sit in a `#080808` / `#252525` pill with `#B5B5B5` text; citation blocks keep their shared markup/classes and links | `chat-1440.png`; `.citation-list-count .orb-number` present |
| `/workspace/notebooks` | Static loading line, empty state icon, `3 chats · 2 sources` text | Animated Number + Status Pill + Thinking Sphere + Agent State Orb | OrbUI | (see rows above) | same vendored files | `workspace/notebooks/NotebooksPage.tsx` | MIT, © 2026 OrbUI | Rolling digits for counts; status pill while loading; `working` orb in the empty state | Counts in `#F5F5F5`; loading pill on `#080808`; orb ink `#F5F5F5`; cards keep their beUI TiltCard | `notebooks-1440/768/390.png`; `.nb-card-counts .orb-number` = 2 |
| `/workspace/sources`, library tab | Header total, loading lines, empty states | Animated Number + Status Pill + Thinking Sphere + Agent State Orb | OrbUI | (see rows above) | same vendored files | `workspace/sources/SourcesPage.tsx`, `LibraryWorkspace.tsx` | MIT, © 2026 OrbUI | Rolling total digits; status pill for source/library loading; `working`/`searching` orbs for empty shelf and no-match states | Same AMOLED mapping; beUI shared-layout Tabs unchanged | `sources-1440/768/390.png` |
| `/workspace/notebooks/[notebookId]` | `Loading notebook…`, `Loading chats…`, `Loading sources…` text | Status Pill + Thinking Sphere | OrbUI | https://orbui.dev/components/status-pill | same vendored files | `workspace/notebooks/NotebookDetailPage.tsx` | MIT, © 2026 OrbUI | Pill springs and shimmering label with rolling dots | `#080808` pill, `#858585` label on `#000` canvas | build + no-error render check |
| `/workspace/sessions` | Static search field (`#historySearch`) | **Seek** (`Seek`) | Bencho | https://bencho.dev/blocks/seek | `https://bencho.dev/r/seek.json` → `registry/bencho/seek/Seek.tsx` + `Seek.css` | `workspace/chat/_bencho/Seek.tsx`, `Seek.css`, `bencho-tokens.css`; used in `workspace/sessions/SessionsPage.tsx` | MIT, © 2026 Lorenzo Cabra | One object: 44 px circle springs open to a 320 px field, 90 ms press beat, lens magnet lean, clear on Escape | Tokens remapped from Bencho dark to AMOLED (`--bencho-ink #F5F5F5`, pane `#080808`, edge `#252525`, pick `#b8c7ff`) scoped to `.pagelm-bencho`; `inputMode="none"` removed so touch keyboards work on a real field | `sessions-1440/768/390.png`; clicked the lens, typed “mitochondrial”, list filtered 2 → 1 with no errors |
| `/workspace/sessions` | Static history count, empty state icon | Animated Number + Agent State Orb | OrbUI | https://orbui.dev/components/animated-number · https://orbui.dev/components/agent-state-orb | same vendored files | `workspace/sessions/SessionsPage.tsx` | MIT, © 2026 OrbUI | Rolling session count; `searching` / `working` orb depending on query state | Count `#F5F5F5`, orb ink `#F5F5F5` on `#000` | `sessions-1440/768/390.png` |

Sources reviewed but not integrated on these routes: OrbUI `answer-card`/`plan-card`/`question-card`
(carry their own demo answer datasets), OrbUI `voice-orb`/`orb-dither` (beUI's VoiceOrb already drives
the real voice state in `VoiceTutorPanel`), Bencho `context-meter` (hardcoded 200K token split with no
real token counter exposed by the chat store), Bencho `magnetic-select`/`rolling-counter` (demo
clusters/steppers without a matching numeric field in this scope), Bencho `voice-note` (a concept
recorder, while PageLM dictation is real speech-to-text), and Wensity icons (not redistributable in a
public repo).

## Wave 2C — Studio hub, study tools, podcast, examlab, maps, reports

Route-specific pass over the study surfaces. The monochrome hand-drawn icon
tiles on the Studio hub, the study empty states and the podcast format picker
were replaced with sourced components and permitted icon sets. All sources are
MIT (or MIT + Commons Clause for React Bits; not redistributed as a library),
and the fluid AMOLED palette is unchanged: `#000000` canvas, `#080808`/`#101010`
surfaces, `#252525`/`#363636` borders, `#F5F5F5`/`#B5B5B5`/`#858585` text.

| Route | Element replaced / role | Component (original name) | Library | Demo URL | Exact source | Implementation file | Licence | Original animation | Dark-theme (AMOLED) changes | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/workspace/studio` | Flashcards practice tile art | **Nebula Orb** (`OrbNebula`) | OrbUI | https://orbui.dev/components/orb-nebula | `https://orbui.dev/r/orb-nebula.json` → `components/orbui/orb-nebula.tsx` + `lib/orbui/{motion.tsx,webgl.ts,cn.ts}` + `lib/stagger.ts` | `src/app/(workspace)/workspace/_studio/orbui/orb-nebula.tsx`, `…/orbui/lib/*` | MIT, © OrbUI (`…/orbui/LICENSE-orbui`) | WebGL shader orb; idle/thinking/speaking state blends; pulses with audio level | Tailwind utility strings resolved to `.am-orb*` classes in `styles/workspace/motion/studio.css`; orb sits bottom-right of the tile, clipped by the tile radius | Chromium 1440/768/390 screenshots `renders/PAGE-59/after/workspace-studio-*.png`; original captured in `renders/PAGE-59/originals/orbui-orb-dither.png` |
| `/workspace/studio` | Practice quiz practice tile art | **Dither Orb** (`OrbDither`) | OrbUI | https://orbui.dev/components/orb-dither | `https://orbui.dev/r/orb-dither.json` → `components/orbui/orb-dither.tsx` | `…/_studio/orbui/orb-dither.tsx` | MIT, © OrbUI | 4-colour ordered-dither sphere, cloud drift, orbiting lamp, state transitions | Same `.am-orb*` conversion; motion honours reduced-motion inside the upstream shader helper | Chromium 1440/768/390 screenshots; original demo captured |
| `/workspace/studio` | Monochrome tool card tiles | **SpotlightCard** | React Bits | https://reactbits.dev/components/spotlight-card | `https://reactbits.dev/r/SpotlightCard-TS-TW` → `SpotlightCard/SpotlightCard.tsx` | `…/_studio/spotlight-card.tsx`, styles in `…/motion/studio.css` (`.rb-spot*`) | MIT + Commons Clause (DavidHDev/react-bits); used inside the app, not redistributed as a library | Pointer-following spotlight with proximity falloff, edge catch, press flare and grain | Surface/border resolved from `#050507` and `#ffffff12`; spotlight colour is the per-tool accent; Tailwind class strings replaced by `.rb-spot*` classes | Pointer hover screenshots `renders/PAGE-59/after/workspace-studio-1440.png`; original captured (`renders/PAGE-59/originals/reactbits-spotlight-card.png`) |
| `/workspace/studio` tool grid, podcast format picker, study empty states | Hand-drawn monochrome glyphs | **Tabler Icons** (`@tabler/icons-react`) | Tabler | https://tabler.io/icons | `@tabler/icons-react` (MIT) | `…/_studio/tool-glyphs.tsx`; used by `StudioPage.tsx`, `PodcastPage.tsx`, `PracticeState.tsx` | MIT | Static icon set; chips carry a CSS gloss sweep on hover | Glyph sits on a layered accent gradient chip (radial highlight, inset top light, accent drop shadow) with the tool accent from the hub palette | Icons rendered at 1440/768/390; no Wensity/beUI icon files committed |
| `/workspace/podcast` player cover | CSS-only bar cover | **Voice Orb** (`VoiceOrb`) | OrbUI | https://orbui.dev/components/voice-orb | `https://orbui.dev/r/voice-orb.json` → `components/orbui/voice-orb.tsx` | `…/_studio/orbui/voice-orb.tsx`; wired in `PodcastPlayer.tsx` (`PodcastCover`) | MIT, © OrbUI | Shader orb breathing in `idle`, pulsing ribbons in `speaking`, spring-scaled with audio level | `.pod-cover-orb` sizing in `motion/podcast.css`; the existing analyser-driven cover bars stay behind at 35% opacity; accent setting untouched | Rendered in the player cover; original demo captured (`renders/PAGE-59/originals/orbui-voice-orb.png`) |
| `/workspace/quiz`, `/workspace/mindmap`, `/workspace/report`, `/workspace/video`, `/workspace/flashcards` empty states | Monochrome empty-state glyph | **Blob Animation** (soft variant) behind the glyph | Wensity UI | https://ui.wensity.com/components/blob-animation | `https://ui.wensity.com/r/blob-animation.json` → `registry/wensity/blob-animation.tsx` | `…/_studio/wensity/blob-animation.tsx`; used by `StudyGlyph` in `tool-glyphs.tsx` and `PracticeState.tsx` | MIT (free component); **no Wensity icons committed** | Pure-CSS border-radius morph over four keyframes with a slow rotation | Blob colours use the tool accent plus `#33344a`/`#0d0d14`; 78 px soft variant behind a 48 px glyph chip | Screenshots `renders/PAGE-59/after/workspace-quiz-1440.png`, `renders/PAGE-59/after/workspace-report-1440.png`; original captured (`renders/PAGE-59/originals/wensity-blob-animation.png`) |

Manifest notes for this wave:

- OrbUI, React Bits and Wensity sources are MIT/MIT+Commons Clause; notices live
  beside the code (`_studio/orbui/LICENSE-orbui`, header comments in
  `_studio/spotlight-card.tsx` and `_studio/wensity/blob-animation.tsx`);
  `@tabler/icons-react` stays an npm dependency under its MIT licence.
- No Wensity or beUI icon files are committed. `Icon.tsx` remains for shared
  shell usage; study surfaces use `tool-glyphs.tsx`.
- Existing features are unchanged: FSRS rating/review flow (`SwipeDeck`), quiz
  generation/checking, ExamLab presets/adaptive/mistakes, SmartNotes editor and
  exports, Markmap rendering, reports, wavesurfer waveform, AMLL lyrics and the
  podcast accent setting.

## Wave 2 — shell, navigation, dialogs, Settings and provider configuration (PAGE-57)

Fresh-install defaults changed in `WorkspaceProvider.tsx`: `material: dither`, accent `amber`, `motion: true`; existing saved preferences are preserved by the `pagelm-prefs-defaults-v2` sentinel and migrated in place with the legacy defaults (`dither-amoled` / `blue`) filling only missing fields. The Dither renderer is untouched.

| Route | Element replaced / role | Component (original name) | Library | Demo URL | Exact source | Implementation file | Licence | Original animation | Dark-theme (AMOLED) changes | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| All workspace routes | Mobile sidebar toggle (`WorkspaceBar` left control) | Animated Hamburger Menu (`HamburgerMenu`, `squeeze`) | Wensity UI | https://ui.wensity.com/components/animated-hamburger-menu | `https://ui.wensity.com/r/animated-hamburger-menu.json` → `registry/wensity/animated-hamburger-menu.tsx` | `src/app/(workspace)/_components/ui-kit/components/wensity/animated-hamburger-menu.tsx`, wired in `Navigation.tsx` | MIT free registry (`LICENSE-wensity`) | Two-stage CSS bar meeting then rotation, hover hint pose, timed (no springs), reduced-motion instant | `currentColor` from AMOLED chrome, 36 px button box, `aria-controls="rail"` | 390 px click: `aria-expanded` false → true, drawer slides open; Chromium run, zero console errors |
| Settings → Appearance + Background | Layout buttons, background swatch buttons | Card (`interactive`, `selected`) + Radio Group | beUI | https://beui.dev/components/motion/card · https://beui.dev/components/motion/radio | `https://beui.dev/r/card.json`, `https://beui.dev/r/radio.json` (already vendored) | `ui-kit/components/motion/card.tsx`, `radio.tsx`; `WorkspaceOverlays.tsx`, `BackgroundSettings.tsx` | MIT, © Saurabh Chauhan | Press scale spring 0.985, selection dot glides with `layoutId`, measured ring | Cards `#080808` / `#101010`, borders `#252525`, accent ring via `--optical-rgb` | 1440 + 390 screenshots: 2-column layout/background grids, Dither selected, live Dither swatch kept |
| Settings → Appearance | Accent `<select>` | Color Selector (`ColorSelector`) | beUI | https://beui.dev/components/motion/color-selector | `https://beui.dev/r/color-selector.json` (already vendored) | `ui-kit/components/motion/color-selector.tsx`; `WorkspaceOverlays.tsx` | MIT, © Saurabh Chauhan | Selection ring hops over a low arc, spring press | Palette from PageLM `workspaceColors`; amber default, accent ring | Screenshot: Amber ring active, `--optical-rgb` = `235,157,72` |
| Settings → Appearance | Edge tint `<input type="range">` | Range Slider (`RangeSlider`) | beUI | https://beui.dev/components/motion/range-slider | `https://beui.dev/r/range-slider.json` → `components/motion/range-slider.tsx`, `lib/hooks/use-slider.ts`, `lib/sounds/tick.ts` | `ui-kit/components/motion/range-slider.tsx`, `ui-kit/lib/hooks/use-slider.ts`, `ui-kit/lib/sounds/tick.ts`; `WorkspaceOverlays.tsx` | MIT, © Saurabh Chauhan | Spring-glided handle and fill, bouncy grab, keyboard/touch slider, optional tick sound (off) | AMOLED muted track `#101010`, currentColor fill, percentage value text | Screenshot: “Edge tint · 80%”, track and handle render at 1440 |
| Settings → Appearance | Performance and Answer loader `<select>` | Select (`Select`, field variant) | Wensity UI | https://ui.wensity.com/components/select | `https://ui.wensity.com/r/select.json` → `registry/wensity/select.tsx` | `ui-kit/components/wensity/select.tsx`; `WorkspaceOverlays.tsx` | MIT free registry (`LICENSE-wensity`) | Base UI select; data-surface rim/catchlight, CSS open/close motion, highlighted/selected rows, check indicator | Tokens remapped (panel `#000`, overlay `#151515`, borders `#252525`/`#363636`); portal wrapped in `.pagelm-ui` | Opened Performance at 1440: listbox 3 options, popup bg `rgb(21,21,21)`; Escape closes |
| Settings → Appearance, Provider settings, Instructions, Memory | Native checkboxes for motion, focus, audio flags, instructions enabled | Switch (`Switch`) | Wensity UI | https://ui.wensity.com/components/switch | `https://ui.wensity.com/r/switch.json` → `registry/wensity/switch.tsx` | `ui-kit/components/wensity/switch.tsx`; `WorkspaceOverlays.tsx`, `ProviderSettings.tsx`, `SettingsTools.tsx` | MIT free registry (`LICENSE-wensity`) | Spring-driven thumb, pressed/catchlight surface, reduced-motion aware | Tokens remapped; hidden Base UI input keeps `name="activate"` / `name="transcription"` form submission | Screenshots: Interface motion on, Focus blackout off, provider audio switch rendered |
| Shell loading / error state, Settings loading | “Loading workspace…” text and bespoke pixel loader | Status Pill (`StatusPill`) + Spinner (`Spinner`) | OrbUI + Wensity UI | https://orbui.dev/components/status-pill · https://ui.wensity.com/components/spinner | `https://orbui.dev/r/status-pill.json` (`status-pill.tsx`, `text-shimmer.tsx`, `lib/orbui/motion.tsx`, `lib/orbui/cn.ts`) + OrbUI `lib/stagger.ts`; `https://ui.wensity.com/r/spinner.json` | `ui-kit/components/orbui/status-pill.tsx`, `text-shimmer.tsx`, `ui-kit/lib/orbui/*`, `ui-kit/lib/stagger.ts`; `ui-kit/components/wensity/spinner.tsx`; `WorkspaceShell.tsx`, `ProviderSettings.tsx` | MIT (`LICENSE-orbui`, `LICENSE-wensity`) | OrbUI label shimmer sweep + rolling ellipsis dots; Wensity ring spinner; reduced-motion aware | `--orb-shimmer-highlight #F5F5F5`, `--orb-shimmer-base #858585`, `--orb-surface-panel #101010`; `--orb-*` mapped to AMOLED | Settings loading uses the pill; source verified in build; upstream `orb-press` key typo fixed to `orbPress` |
| Settings errors, Workspace load error | Inline error text / plain Retry | Alert (`Alert`, error) | Wensity UI | https://ui.wensity.com/components/alert | `https://ui.wensity.com/r/alert.json` → `registry/wensity/alert.tsx` | `ui-kit/components/wensity/alert.tsx`; `ProviderSettings.tsx`, `WorkspaceShell.tsx` | MIT free registry (`LICENSE-wensity`) | Enter animation, status icon, action slot | Destructive surface/border tokens on `#000000` panel; role alert | Mocked `/api/v1/setup` 500: Alert rendered with “Retry”, screenshot `settings-error-1440.png` |
| Settings dialogs ≤740 px | Centered MorphingModal on phones | Bottom Sheet (`BottomSheet`) | beUI | https://beui.dev/components/motion/bottom-sheet | `https://beui.dev/r/bottom-sheet.json` → `components/motion/bottom-sheet.tsx` | `ui-kit/components/motion/bottom-sheet.tsx`; `WorkspaceOverlays.tsx` | MIT, © Saurabh Chauhan | Vaul-style drag glide, drag-to-dismiss, snap points, focus trap, scroll lock | Panel `#050507`, `data-beui-portal` + `.pagelm-ui` scope for tokens | 390 screenshot: Settings opens as bottom sheet, drag pill, 2-column option grids; sidebar closes first |
| Settings → AI models | Provider picker cards, provider statuses | Card + Badge | beUI + Wensity UI | https://beui.dev/components/motion/card · https://ui.wensity.com/components/badge | `beui.dev/r/card.json`; `https://ui.wensity.com/r/badge.json` | `ui-kit/components/wensity/badge.tsx`; `ProviderSettings.tsx` | MIT (beUI © Saurabh Chauhan; Wensity free registry) | beUI press/selected Card; Wensity badge tones and pill radius | Ready/Needs setup badges use AMOLED success/neutral tokens; provider radio input kept for form semantics | 1440 screenshot: 34-provider grid, Ready / Needs setup badges, selected OpenAI card |
| Settings → AI models, Model picker | Bespoke text inputs (provider search, API key, Base URL, Model ID, manual model, task search) and textarea | Input (`Input`) / Textarea (`Textarea`) | Wensity UI | https://ui.wensity.com/components/input · https://ui.wensity.com/components/textarea | `https://ui.wensity.com/r/input.json`, `text-area.json` | `ui-kit/components/wensity/input.tsx`, `text-area.tsx`; `ProviderSettings.tsx`, `SettingsTools.tsx` | MIT free registry (`LICENSE-wensity`) | Field surface rim/catchlight, focus ring, clear button, disabled/read-only states; vertical resize textarea | Tokens remapped; API key stays `type="password"` + `autoComplete="new-password"` | 1440 screenshot: API key (saved placeholder), Base URL, Model ID, Search providers render; discovery parser keeps `<Icon name="search">` |
| Settings → AI models, Instructions, Usage/Cost, Nav actions | Native buttons (`Save connection`, `Fetch models`, `Refresh`, `Add model`, `Save instructions`, `Save rate`, `Retry`, tour, wallpaper) | Button (`Button`) | Wensity UI | https://ui.wensity.com/components/button | `https://ui.wensity.com/r/button.json` | `ui-kit/components/wensity/button.tsx`; `ProviderSettings.tsx`, `SettingsTools.tsx`, `BackgroundSettings.tsx`, `WorkspaceShell.tsx` | MIT free registry (`LICENSE-wensity`) | Surface press drops 1 px into a recess, colour answers fast and release settles, focus ring, disabled/loading states | `default` uses `#F5F5F5` fill with `#080808` ink; `outline` transparent control face with AMOLED rim | Screenshots: primary/outline/ghost actions render at 1440; provider error Retry works |
| Settings → AI models | Capability mode toggle (`Chat & models` / `Podcast audio`) | Tabs (`Tabs`, segment) | beUI | https://beui.dev/components/motion/tabs | `https://beui.dev/r/tabs.json` (already vendored) | `ui-kit/components/motion/tabs.tsx`; `ProviderSettings.tsx`, `WorkspaceOverlays.tsx` | MIT, © Saurabh Chauhan | Shared `layoutId` gliding pill, keyboard tablist | AMOLED pill and tab triggers | 1440 screenshot: segmented Chat & models / Podcast audio control; `role="group" aria-label="Provider capabilities"` preserved |
| Settings → AI models, Model picker | “No providers / no models” plain paragraphs | Empty State (`EmptyState`) | Wensity UI | https://ui.wensity.com/components/empty-state | `https://ui.wensity.com/r/empty-state.json` | `ui-kit/components/wensity/empty-state.tsx`; `ProviderSettings.tsx` | MIT free registry (`LICENSE-wensity`) | Spring opacity/translate entrance, reduced-motion aware | AMOLED heading/description tokens; compact `.setup-empty-state` | Filtered provider search to `zzzznothing`: Empty State rendered with title + description |
| Background settings | Wallpaper choose/reset text links | Button (`Button`) | Wensity UI | https://ui.wensity.com/components/button | `https://ui.wensity.com/r/button.json` | `ui-kit/components/wensity/button.tsx`; `BackgroundSettings.tsx` | MIT free registry | 1 px press recess, focus ring | `outline`/`ghost` AMOLED variants | 1440 screenshot: Choose image and Reset wallpaper actions render |

### Source notes (PAGE-57)

- Wensity free components (`animated-hamburger-menu`, `select`, `switch`, `input`, `text-area`, `button`, `alert`, `badge`, `empty-state`, `spinner`) are copied from their MIT registry JSON. PageLM edits are limited to relative imports, `framer-motion` → `motion/react`, and a `pagelm-ui` scope on the Select portal so AMOLED tokens reach it. The Wensity CSS token block and component rules are appended to `styles/workspace/motion/ui-kit.css`; dark tokens are remapped to the PageLM AMOLED palette.
- Runtime dependencies added for the Wensity Base UI components: `@base-ui/react` and `@tabler/icons-react` (MIT). No Wensity icons are committed; the icons inside sourced Wensity components come from `@tabler/icons-react` (MIT).
- OrbUI `status-pill` is copied from the MIT registry with its `TextShimmer`, `motion`, `cn` and `stagger` helpers. The upstream `orb-press` object key in `lib/orbui/motion.tsx` was fixed to `orbPress` (syntax error in the published JSON). `--orb-*` variables are mapped to the AMOLED tokens.
- New beUI files: `bottom-sheet.tsx` (portal wrapped in `.pagelm-ui` so the existing `data-beui-portal` scope applies) and `range-slider.tsx` with `use-slider.ts` + `sounds/tick.ts`. Existing beUI `card`, `radio`, `color-selector`, `tabs`, `tooltip`, `dock`, `shared-layout-bg`, `morphing-modal`, `command-palette`, `animated-toast-stack` remain as vendored.
- Verification: `npm run build` passing; targeted Playwright checks at 1440, 768, 390 px against a production build served by `next-server.mjs` in an isolated working directory with a synthetic `OPENAI_API_KEY`; zero console errors. Error and empty paths verified with a mocked failing `/api/v1/setup` and a no-match search.

## Wave 3 — elevated onboarding (PAGE-60)

The onboarding was rebuilt again to the libraries' own level: one animated
stepper, a real WebGL orb, animated beams and a dot pattern, a persistent Dither
background, a guided study story, a local workspace map, a live miniature
workspace preview and a coordinated completion transition. New evidence lives
in `~/.capy/artifacts/captain-captain/renders/PAGE-60/`.

### Added manifest rows

| Route | Element replaced / role | Component (original name) | Library | Demo URL | Exact source | Implementation file | Licence | Original animation | Dark-theme (AMOLED) changes | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/` setup shell | Background, stage and step transitions | Real **DitherLayer** + persistent shell (project composition) | PageLM | n/a | `src/app/(workspace)/_components/DitherLayer.tsx` | `src/app/(workspace)/_components/SetupPage.tsx` (`.pui-setup-bg`) | Project code | Dither canvas paints the whole onboarding; the backdrop crossfades on mode change; steps share one header/footer layout | Uses the same `prefs.material` / `prefs.color` / `prefs.intensity` as the workspace; `dither-amoled` (#000 + accent dots) and `dither` (#0a0807 + warm dots) both live-render in the selector and the mini workspace | `01-preview-*`, `03-style-dither-1440`, `04-ready-1440`; Dither default is owned by PAGE-57 shared prefs and consumed here |
| `/` setup header | Old beUI pill Tabs, percentage ticker and segmented footer rail | **Animated Stepper** (`AnimatedStepper`) | SmoothUI | https://smoothui.dev/components/animated-stepper | `https://smoothui.dev/r/animated-stepper.json` → `index.tsx` (constants from `packages/smoothui/lib/animation.ts`) | `src/app/(workspace)/_components/ui-kit/components/smoothui/animated-stepper.tsx` | MIT, © 2024 Eduardo Calvo | Completed markers swap icon → tick with `AnimatePresence` (`popLayout`); connector fills with `scaleX` on `SPRING_SNAPPY` (0.2 s, bounce 0); marker press springs; clickable tablist with arrow/Home/End keyboard support | Brand tokens added to `@theme` (`--color-brand: rgb(var(--optical-rgb))`, `--color-on-brand`); AMOLED marker 32 px, selected ring glows with the accent; single progress component on the screen | Clicked and keyboard-navigated between unlocked steps; `stepper: 4`; no horizontal overflow at 1440/768/390 |
| `/` opening | Plain fade into step 1 | **Intro overlay**: Dither reveal + **TextReveal** (word/char blur reveal) + **BorderBeam** | beUI + Magic UI + PageLM | https://beui.dev/components/motion/text-reveal · https://magicui.design/docs/components/border-beam | `https://beui.dev/r/text-reveal.json` · `https://magicui.design/r/border-beam.json` | `src/app/(workspace)/_components/ui-kit/components/motion/text-reveal.tsx`, `.../magicui/border-beam.tsx` | MIT, © Saurabh Chauhan; MIT, © Magic UI | Dither background scales/fades in; mark springs in; "PageLM" letter-reveals and the welcome line word-reveals; overlay exits with blur/scale; interruptible by click or any key | AMOLED intro card (#1C1C1C → #080808) with accent beam; 1.85 s auto-skip (0.6 s reduced) | `onboarding-1440.webm` (first second), every run logs intro clean exit |
| `/` Step 1 answer | Static chat answer | **OrbNebula** (WebGL orb inside the guided answer + local "study companion") | OrbUI | https://orbui.dev/components/orb-nebula | `https://orbui.dev/r/orb-nebula.json` → `components/orbui/orb-nebula.tsx`, `lib/orbui/{webgl.ts,motion.tsx,cn.ts,stagger.ts}` | `src/app/(workspace)/_components/ui-kit/components/orbui/orb-nebula.tsx`, `.../ui-kit/lib/orbui/*` | MIT, © 2026 OrbUI (LICENSE-orbui) | Full WebGL fragment shader: warped noise filaments orbit inside a shaded sphere, per-state motion (`thinking`, `speaking`, …), spring level smoothing, reduced-motion still frame and flat-disc fallback | Palette `['#0a0a0a', accentHex, '#7ec4ff', '#eb64a0']`; orb supplies its own canvas, no extra overlay | Visible in the Answer story phase; 0 console errors in Chromium SwiftShader |
| `/` Step 1 story surface | Empty space / decorative dots | **DotPattern** (static pattern) | Magic UI | https://magicui.design/docs/components/dot-pattern | `https://magicui.design/r/dot-pattern.json` | `src/app/(workspace)/_components/ui-kit/components/magicui/dot-pattern.tsx` | MIT, © Magic UI | Responsive SVG dot lattice (glow animates in the library; glow is off here for performance) | Masked to the top half of the story surface at 22 px spacing, `#fff` at 22% opacity; pointer-events none | `01-preview-1440`, `01-story-*-1440` |
| `/` Story and highlights | Plain borders on cards/surfaces | **BorderBeam** | Magic UI | https://magicui.design/docs/components/border-beam | `https://magicui.design/r/border-beam.json` | `src/app/(workspace)/_components/ui-kit/components/magicui/border-beam.tsx` | MIT, © Magic UI | An infinite `offsetDistance` linear motion along an `offset-path` border mask (`motion-reduce:hidden`) | Beam colours come from the selected accent + `#F5F5F5`; used on intro mark, local map, selected theme card and ready card (not everywhere) | `03-style-dither-1440`, `04-ready-1440`, `02-local-inspected-1440` |
| `/` Step 1 | Old parallel tab previews | **Guided study story**: Source → Ask → Answer → Citation → SmartNotes → Flashcards → Practice | PageLM composition around sourced components | n/a | Behaves as a single surface; uses beUI **Input**/**Button**/**RadioGroup**/**StatefulButton**/**BouncyAccordion**/**SwipeDeck** and OrbUI **OrbNebula** | `src/app/(workspace)/_components/SetupPage.tsx` (`StoryDemo`) | Project code + MIT components above | Phase chapters switch with a shared `layoutId` pill and a 0.32 s blur/translate crossfade; typewriter streams the question and answer; auto-play with Pause/Play (clicking a phase or the surface pauses); Scans, reveals and 3D accent glow are choreographed across phases | Samples clearly marked "Local sample · no API call"; AMOLED surfaces `#101010/#080808`, borders `#252525/#363636`, text `#F5F5F5/#B5B5B5/#858585`, accent via `--optical-rgb` | Story captured per chapter at 1440; practice answer verified "Correct"; play/pause and manual chapter switching verified; reduced motion renders still phases |
| `/` Step 1 label | — | **TextReveal** (now also opening/completion) and **TextShimmer** (completion subline) | beUI | https://beui.dev/components/motion/text-shimmer | `https://beui.dev/r/text-shimmer.json` | `.../motion/text-reveal.tsx`, `.../motion/text-shimmer.tsx` (already vendored) | MIT, © Saurabh Chauhan | Word/char spring rise with blur; shimmer sweeps a gradient across the text | AMOLED foreground tokens | `04-revealed-1440`, `05-after-complete-1440` |
| `/` Step 2 | Bencho ActionNode + Checklist | **Local workspace map** (custom composition, no third-party card) | PageLM | n/a | `SetupPage.tsx` (`LocalStep`) + new native `platform_setup_locations` / `platform_setup_reveal` in `src-tauri/src/setup.rs` | `src/app/(workspace)/_components/SetupPage.tsx`, `src-tauri/src/setup.rs`, `src/modules/platform/setup.ts` | Project code | Staggered SVG connection paths with `pathLength`, small dots follow the paths with SVG `animateMotion`, floating source chips, animated halo, `AnimatePresence` category panels, BorderBeam around the map | AMOLED surfaces/borders; content describes the real storage layout: `settings.json` in the app config folder, `files/` in app data, `storage/*.sqlite` for sessions/notes; privacy copy states provider transmission precisely; Inspect button calls the native reveal (owner-only folders; remove on web) | Category switching, mock-bridge reveal ("Opened /home/student/.config/pagelm"), 390 scroll and overflow checks |
| `/` Step 3 | Name-repeating preview card | **Miniature PageLM workspace** with live Dither, mini rail, rows, composer, Studio chips and interactive selected nav | PageLM composition | n/a | `SetupPage.tsx` (`StyleStep`); still uses beUI **ColorSelector**, **Switch**, **Card**, **RadioGroup** | same | Project code + MIT beUI components | Mini nav uses a shared-layout accent pill (`layoutId`, spring); accent/backdrop changes re-theme the mini immediately; motion toggle turns the live pulse and layout springs off and demonstrates the change; backdrop choice re-renders the real `DitherLayer` behind the mini | Accurate backdrop swatches use real DitherLayer for both modes; tokens only; selected theme card gets a BorderBeam | `03-style-1440`, `03-style-amber-1440`, `03-style-dither-1440`, `03-style-motion-off-1440`, `03-style-768/390` |
| `/` Step 4 | Four summary cards + raw button | **All set locally** card: animated Mark, inline preference chips, Bencho **SlideConfirm** + accessible **StatefulButton**, beUI **WaveReveal** into animated Mark + **TextReveal** + **TextShimmer** | Bencho + beUI + PageLM | https://bencho.dev/blocks/slide-confirm · https://beui.dev/components/motion/wave-reveal | `https://bencho.dev/r/slide-confirm.json` · `https://beui.dev/r/wave-reveal.json` | `.../bencho/slide-confirm.tsx`, `.../motion/wave-reveal.tsx` (already vendored) | MIT, © Lorenzo Cabra; MIT, © Saurabh Chauhan | Slide handle unfurls into a check; WaveReveal distortion sweeps the card away; completion mark springs in with an expanding ring, then text reveals; the background persists through the whole transition | AMOLED card + accent beam; Mark uses `Mark` icon; no confetti and no particle layer | `04-ready-1440`, `04-revealed-1440`, `05-after-complete-1440`; state transitions to the server provider gate at 1440 with `setup: false` |

### Superseded rows from PAGE-54

These elements were removed from the onboarding in PAGE-60 (the table above
stays as lineage, not current usage):

- beUI pill **Tabs** and **NumberTicker** header/percent, plus the segmented
  footer rail — replaced by the single SmoothUI **AnimatedStepper**.
- beUI **ExpandableTabs** parallel feature tabs and the static chat sample —
  replaced by the continuous **guided study story**.
- Bencho **ActionNode** and **Checklist** in step 2 — replaced by the local
  workspace map and interactive storage categories.
- The old `.pui-style-preview` name-repeating card — replaced by the live
  miniature workspace.
- The four summary tiles, `beUI confetti` (vendored then removed), and the
  `pui-ready-hint`-only primary action — replaced by the compact completion card
  with an accessible Finish button next to SlideConfirm.

### Seed sources no longer "unavailable"

- **OrbUI** (MIT orb-nebula) and **SmoothUI** (MIT animated-stepper) and
  **Magic UI** (MIT BorderBeam / DotPattern) are now committed with their
  licences: `ui-kit/LICENSE-orbui`, `ui-kit/LICENSE-smoothui`,
  `ui-kit/LICENSE-magicui`. Their upstream animation constants are unchanged
  (SmoothUI `SPRING_SNAPPY` / `DURATION_INSTANT` live in
  `ui-kit/lib/smoothui-animation.ts`; OrbUI motion/webgl/stagger files are
  verbatim except for path resolution and one quoted object key that upstream
  had unquoted).
- Aceternity, OriginKit, Wensity Pro and Wensity/beUI icons remain uncommitted.

### PAGE-60 verification notes

- Build: `npm run build` (studio + backend + Next) passed; targeted test
  `node --test tests/first-run-setup.test.mjs` passed 7/7; `git diff --check`
  clean.
- Browser: headless Chromium against the production build with the mocked Tauri
  bridge. Checked at 1440, 768 and 390 px: no horizontal overflow
  (`scrollWidth === clientWidth`), vertical scrolling at 390, step navigation,
  keyboard Enter on Continue, deadline-free prefers-reduced-motion pass, stored
  prefs honoured (older `dither-amoled` + `motion: false` kept), and zero
  console/page errors. The onboarding recording is `onboarding-1440.webm` in
  `renders/PAGE-60/`.
- Limitations: the real Tauri WebView, OS folder-reveal and cargo check were not
  run here (UI was exercised through the mocked bridge; native commands were
  added to `src-tauri/src/setup.rs` and registered in `lib.rs`). The fresh-install
  defaults (Dither / warm accent / animations on) are owned by PAGE-57 in shared
  prefs; PAGE-60 consumes `defaultPreferences` and was verified with whichever
  defaults the shared provider exposes (the running tree still defaulted to
  `dither-amoled` + blue at capture time, while selecting Dither/Amber worked and
  persisted).
