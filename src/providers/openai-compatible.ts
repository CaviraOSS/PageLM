import { discover_openai_models } from './discovery.ts';
import type { provider_definition } from './types.ts';

type compatible_options = {
  id: string;
  label: string;
  prefix: string;
  address: string;
  model: string;
  accent: string;
  logo?: string;
  aliases?: string[];
};

// Every OpenAI-compatible reseller gets the same adapter and parser. They all claim
// compatibility; half of them lie about some detail we patch in discovery.
export const openai_compatible = ({ id, label, prefix, address, model, accent, logo, aliases }: compatible_options): provider_definition => ({
  id,
  label,
  aliases,
  accent,
  logo,
  max_tokens: true,
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  connection: {
    keys: [`${prefix}_API_KEY`],
    base: `${prefix}_BASE_URL`,
    model: `${prefix}_MODEL`,
    required: true
  },
  settings: env => ({
    protocol: 'openai',
    address: env[`${prefix}_BASE_URL`] || address,
    key: env[`${prefix}_API_KEY`],
    name: env[`${prefix}_MODEL`] || model
  })
});
