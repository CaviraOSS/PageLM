# beUI Prompt Input

The files here are the public MIT [Prompt Input registry item](https://beui.dev/r/prompt-input.json), listed as `prompt-input` (updated December 29, 2026). Registry payload SHA-256: `ae8b3ec5bc0d4b688342e2a1c6063d9798fa7ca5917fdb7437a2095cb7800602`. Copyright Saurabh Chauhan; see [LICENSE](LICENSE).

PageLM changes:

- Imports resolve relative to this directory. The dropdown and tooltip portal contents have scope wrappers so their Tailwind utilities and beUI theme do not affect other workspace UI.
- `PromptInput` accepts a controlled textarea ref, file-drop handlers, context content, rich menu items and a model menu footer. It supports attachment/quote/source-only submission, a read-only draft during requests, and IME Enter with code 229. Its standard geometry, measure-and-cap behavior, button and menu composition, placement, and springs remain in use.
- Components use Motion's config-aware reduced-motion hook so PageLM's low-resource and motion settings work as well as OS settings. The stop ring remains still in reduced motion. Registry audio defaults are off.
- [beUI's dark palette](https://github.com/starc007/ui-components/blob/9bd716348852362316e8c8f54204bf96c69c2564/src/styles/globals.css) is scoped in `styles/workspace/motion/composer.css`, including the registry's `scrollbar-hide` utility. PageLM adjusts the outline and placeholder contrast, provides mobile touch spacing, and retains its own fonts. The surface is opaque; Dither only applies to the workspace background.
- The composer palette is pure AMOLED (`#000` surfaces, hairline white borders, one restrained `#b8c7ff` accent); Tailwind utilities from this directory stay scoped to `.pagelm-beui` wrappers.

## Additional beUI registry items (same MIT license)

Each file below is copied from the same MIT registry (`https://beui.dev/r/<slug>.json`, repository `starc007/ui-components`) with only its `@/` import paths rewritten relative to this directory:

- `components/agents/voice-orb.tsx` + `voice-orb/renderer.ts` — `voice-orb`, the WebGL liquid orb. Used in the Home hero and the Voice Tutor header.
- `components/motion/text-reveal.tsx` — `text-reveal`, the blurred word-rise headline. Used for the Home title.
- `components/motion/text-shimmer.tsx` + `lib/text-shimmer.ts` — `text-shimmer`, the sweeping highlight. Used for the chat thinking status.
- `components/motion/tabs.tsx` — `tabs`, the shared-layout pill tabs. Used for the Sources view switch and type filters.
- `components/motion/tilt-card.tsx` — `tilt-card`, pointer-follow tilt + glare (hover-capable only). Used for notebook cards.

OrbUI, OriginKit and Wensity sources were reviewed earlier and remain unpublished here because their free terms do not allow distributing source into a public repository; no component was approximated in their place.
