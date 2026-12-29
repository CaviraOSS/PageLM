import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'openrouter',
  label: 'OpenRouter',
  accent: '#b7c8ff',
  connection: { keys: ['OPENROUTER_API_KEY'], model: 'OPENROUTER_MODEL', required: true },
  settings: env => ({
    protocol: 'openai',
    address: 'https://openrouter.ai/api/v1',
    key: env.OPENROUTER_API_KEY,
    name: env.OPENROUTER_MODEL || env.openrouter_model || 'google/gemini-3.5-flash-lite',
    routing: true
  })
} satisfies provider_definition;
