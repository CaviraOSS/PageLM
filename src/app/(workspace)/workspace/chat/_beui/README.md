# beUI Prompt Input

The files here are the public MIT [Prompt Input registry item](https://beui.dev/r/prompt-input.json), listed as `prompt-input` (updated December 29, 2026). Registry payload SHA-256: `ae8b3ec5bc0d4b688342e2a1c6063d9798fa7ca5917fdb7437a2095cb7800602`. Copyright Saurabh Chauhan; see [LICENSE](LICENSE).

PageLM changes:

- Imports resolve relative to this directory. The dropdown and tooltip portal contents have scope wrappers so their Tailwind utilities and beUI theme do not affect other workspace UI.
- `PromptInput` accepts a controlled textarea ref, file-drop handlers, context content, rich menu items and a model menu footer. It supports attachment/quote/source-only submission, a read-only draft during requests, and IME Enter with code 229. Its standard geometry, measure-and-cap behavior, button and menu composition, placement, and springs remain in use.
- Components use Motion's config-aware reduced-motion hook so PageLM's low-resource and motion settings work as well as OS settings. The stop ring remains still in reduced motion. Registry audio defaults are off.
- [beUI's dark palette](https://github.com/starc007/ui-components/blob/9bd716348852362316e8c8f54204bf96c69c2564/src/styles/globals.css) is scoped in `styles/workspace/motion/composer.css`, including the registry's `scrollbar-hide` utility. PageLM adjusts the outline and placeholder contrast, provides mobile touch spacing, and retains its own fonts. The surface is opaque; Dither only applies to the workspace background.
