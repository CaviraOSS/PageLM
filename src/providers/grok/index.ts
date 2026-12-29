import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'grok',
  label: 'Grok',
  accent: '#f4f4f2',
  connection: { keys: ['XAI_API_KEY', 'GROK_API_KEY'], base: 'GROK_BASE', model: 'GROK_MODEL', required: true },
  manual_env_extras: ['XAI_MANUAL_MODELS', 'GROK_MANUAL_MODELS'],
  settings: env => ({
    protocol: 'openai',
    address: env.GROK_BASE || 'https://api.grok.com/v1',
    key: env.XAI_API_KEY || env.GROK_API_KEY,
    name: env.GROK_MODEL || 'grok-4.7'
  })
} satisfies provider_definition;
