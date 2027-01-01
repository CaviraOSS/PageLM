# Frontend component sources — PageLM

Component-first redesign manifest. Every major component added or rebuilt on the
first-run setup screen is recorded here with its original library, demo URL,
source location, licence, implementation path, original motion and the AMOLED
adaptation made for PageLM. The setup screen (`/`, native first-run state
`required`) is the scope of this wave.

Verification evidence: screenshots and browser captures are in
`~/.capy/artifacts/captain-captain/renders/PAGE-54/` (application at 1440, 768
and 390 px, reduced-motion pass, storage-error pass, and originals/ captures of
the live demo pages). Automated checks ran in headless Chromium 159 against a
production build served by `node next-server.mjs`, with a mocked Tauri
`platform_setup_status` / `platform_setup_complete` bridge.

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
- The component playground requested for this wave is not included here; it is
  the next wave after onboarding.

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

## Wave 2C — Studio hub, study tools, podcast, examlab, maps, reports

Route-specific pass over the study surfaces. The monochrome hand-drawn icon
tiles on the Studio hub, the study empty states and the podcast format picker
were replaced with sourced components and permitted icon sets. All sources are
MIT (or MIT + Commons Clause for React Bits; not redistributed as a library),
and the fluid AMOLED palette is unchanged: `#000000` canvas, `#080808`/`#101010`
surfaces, `#252525`/`#363636` borders, `#F5F5F5`/`#B5B5B5`/`#858585` text.

| Route | Element replaced / role | Component (original name) | Library | Demo URL | Exact source | Implementation file | Licence | Original animation | Dark-theme (AMOLED) changes | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/workspace/studio` | Flashcards practice tile art | **Nebula Orb** (`OrbNebula`) | OrbUI | https://orbui.dev/components/orb-nebula | `https://orbui.dev/r/orb-nebula.json` → `components/orbui/orb-nebula.tsx` + `lib/orbui/{motion.tsx,webgl.ts,cn.ts}` + `lib/stagger.ts` | `src/app/(workspace)/workspace/_studio/orbui/orb-nebula.tsx`, `…/orbui/lib/*` | MIT, © OrbUI (`…/orbui/LICENSE-orbui`) | WebGL shader orb; idle/thinking/speaking state blends; pulses with audio level | Tailwind utility strings resolved to `.am-orb*` classes in `styles/workspace/motion/studio.css`; orb sits bottom-right of the tile, clipped by the tile radius | Chromium 1440/768/390 screenshots `renders/PAGE-59/studio-*.png`; original captured in `renders/PAGE-59/originals/orbui-orb-dither.png` |
| `/workspace/studio` | Practice quiz practice tile art | **Dither Orb** (`OrbDither`) | OrbUI | https://orbui.dev/components/orb-dither | `https://orbui.dev/r/orb-dither.json` → `components/orbui/orb-dither.tsx` | `…/_studio/orbui/orb-dither.tsx` | MIT, © OrbUI | 4-colour ordered-dither sphere, cloud drift, orbiting lamp, state transitions | Same `.am-orb*` conversion; motion honours reduced-motion inside the upstream shader helper | Chromium 1440/768/390 screenshots; original demo captured |
| `/workspace/studio` | Monochrome tool card tiles | **SpotlightCard** | React Bits | https://reactbits.dev/components/spotlight-card | `https://reactbits.dev/r/SpotlightCard-TS-TW` → `SpotlightCard/SpotlightCard.tsx` | `…/_studio/spotlight-card.tsx`, styles in `…/motion/studio.css` (`.rb-spot*`) | MIT + Commons Clause (DavidHDev/react-bits); used inside the app, not redistributed as a library | Pointer-following spotlight with proximity falloff, edge catch, press flare and grain | Surface/border resolved from `#050507` and `#ffffff12`; spotlight colour is the per-tool accent; Tailwind class strings replaced by `.rb-spot*` classes | Pointer hover screenshots `renders/PAGE-59/studio-hover-1440.png`; original captured (`renders/PAGE-59/originals/reactbits-spotlight-card.png`) |
| `/workspace/studio` tool grid, podcast format picker, study empty states | Hand-drawn monochrome glyphs | **Tabler Icons** (`@tabler/icons-react`) | Tabler | https://tabler.io/icons | `@tabler/icons-react` (MIT) | `…/_studio/tool-glyphs.tsx`; used by `StudioPage.tsx`, `PodcastPage.tsx`, `PracticeState.tsx` | MIT | Static icon set; chips carry a CSS gloss sweep on hover | Glyph sits on a layered accent gradient chip (radial highlight, inset top light, accent drop shadow) with the tool accent from the hub palette | Icons rendered at 1440/768/390; no Wensity/beUI icon files committed |
| `/workspace/podcast` player cover | CSS-only bar cover | **Voice Orb** (`VoiceOrb`) | OrbUI | https://orbui.dev/components/voice-orb | `https://orbui.dev/r/voice-orb.json` → `components/orbui/voice-orb.tsx` | `…/_studio/orbui/voice-orb.tsx`; wired in `PodcastPlayer.tsx` (`PodcastCover`) | MIT, © OrbUI | Shader orb breathing in `idle`, pulsing ribbons in `speaking`, spring-scaled with audio level | `.pod-cover-orb` sizing in `motion/podcast.css`; the existing analyser-driven cover bars stay behind at 35% opacity; accent setting untouched | Rendered in the player cover; original demo captured (`renders/PAGE-59/originals/orbui-voice-orb.png`) |
| `/workspace/quiz`, `/workspace/mindmap`, `/workspace/report`, `/workspace/video`, `/workspace/flashcards` empty states | Monochrome empty-state glyph | **Blob Animation** (soft variant) behind the glyph | Wensity UI | https://ui.wensity.com/components/blob-animation | `https://ui.wensity.com/r/blob-animation.json` → `registry/wensity/blob-animation.tsx` | `…/_studio/wensity/blob-animation.tsx`; used by `StudyGlyph` in `tool-glyphs.tsx` and `PracticeState.tsx` | MIT (free component); **no Wensity icons committed** | Pure-CSS border-radius morph over four keyframes with a slow rotation | Blob colours use the tool accent plus `#33344a`/`#0d0d14`; 78 px soft variant behind a 48 px glyph chip | Screenshots `renders/PAGE-59/quiz-empty-1440.png`, `report-empty-1440.png`; original captured (`renders/PAGE-59/originals/wensity-blob-animation.png`) |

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
