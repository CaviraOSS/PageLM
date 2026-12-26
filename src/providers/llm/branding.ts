// Central provider branding. Add a provider once in index.ts, drop its square
// mark in public/provider-logos/<id>.svg, and optionally set its accent or a
// PNG filename here. No frontend or CSS changes are needed for new providers.
const DEFAULT_ACCENT = '#a9c2ff';

const logo_images: Record<string, string> = {
  requesty: 'requesty.png',
  cheaperinference: 'cheaperinference.png',
  apiroute: 'apiroute.png',
  opper: 'opper.png',
  runcrate: 'runcrate.png'
};

const accents: Record<string, string> = {
  openai: '#f4f4f2',
  claude: '#e08b6b',
  gemini: '#9db9ff',
  ollama: '#f4f4f2',
  minimax: '#ff7a8a',
  openrouter: '#b7c8ff',
  groq: '#ff6b4a',
  grok: '#f4f4f2',
  leaflow: '#8bd3ff',
  litellm: '#b79cff',
  rapidmlx: '#ffd166',
  requesty: '#7de3c3',
  cheaperinference: '#9be37a',
  apiroute: '#ff9f6b',
  atlara: '#f6c76b',
  atlascloud: '#7fb7ff',
  bf16: '#f0a6ca',
  b16a: '#f6b85c',
  infistar: '#7cc8ff',
  cloudgpu: '#74e0c1',
  hopscotch: '#ffd36e',
  infer: '#c3a6ff',
  llmtr: '#9fd8ff',
  lunomi: '#cdb4ff',
  martllm: '#ffb07a',
  opper: '#a8e6cf',
  runcrate: '#d6b88a',
  worldrouter: '#8ec5ff'
};

export const provider_branding = (id: string): { logo: string; accent: string } => ({
  logo: `/provider-logos/${logo_images[id] || `${id}.svg`}`,
  accent: accents[id] || DEFAULT_ACCENT
});
