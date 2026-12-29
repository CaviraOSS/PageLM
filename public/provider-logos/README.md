# Provider logos

These are the official brand marks used by the setup provider picker. They are stored locally so the picker works offline and makes no third-party image requests. Trademarks and logos belong to their respective owners.

## Adding a provider logo

1. Add the provider to `src/providers/llm/index.ts`.
2. Drop its square SVG mark at `public/provider-logos/<provider-id>.svg` (or a PNG and list the filename in `logo_files` in `src/providers/llm/branding.ts`).
3. Optionally set the tile accent colour in `src/providers/llm/branding.ts`.

`GET /api/v1/setup` returns `logo` and `accent` for each provider, so the setup UI needs no logo or CSS changes.

## Sources

- OpenAI, Claude, Gemini, Grok, Groq, MiniMax, Ollama, OpenRouter, Atlas Cloud, WorldRouter: [LobeHub Icons](https://github.com/lobehub/lobe-icons) / Simple Icons, recoloured for dark UI where needed.
- LiteLLM: [Self-Hosted Icons](https://selfh.st/icons/) via Iconify.
- RapidMLX: https://rapidmlx.com/rapid-mlx-logo-mark.svg
- Requesty: https://www.requesty.ai/apple-icon.png
- Cheaper Inference: https://www.cheaperinference.com/brand/ci-app-icon-512.png
- API Route: https://www.api-route.com/apple-touch-icon.png (background removed)
- Leaflow: https://leaflow.net/icons/favicon.svg
- Atlara: https://api.atlara.ai/atlara-tab-icon.svg
- BF16: https://bf16.ai/logo.svg
- CloudGPU: https://cloudgpu.app/icon.svg
- Hopscotch: https://hopscotchlabs.ai/favicon.svg
- Infer: https://infer.flow7.org/assets/mark.svg
- LLMTR: https://llmtr.com/favicon.svg
- Lunomi: https://lunomi.io/static/icons/favicon.svg
- MartLLM: https://martllm.com/favicon.svg
- Opper: https://opper.ai/images/icon-light.png
- Runcrate: https://www.runcrate.ai/runcrate_logo.png

- Gradium, Microsoft Edge, Google Cloud: [SVG Logos](https://github.com/gilbarbara/logos/tree/main/logos), Gradium recoloured for dark UI.
- ElevenLabs: [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/elevenlabs.svg), recoloured for dark UI.
- VoxCPM: [official project logo](https://github.com/OpenBMB/VoxCPM/blob/main/assets/voxcpm_logo.png), cropped to the waveform mark.
- Speech SDK: [official SDK README](https://github.com/Jellypod-Inc/speech-sdk), resized from the project logo.

The speech settings API and audio model catalogue use the same centralized branding metadata as text providers.
