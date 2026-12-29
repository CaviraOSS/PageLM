import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'openai',
  label: 'OpenAI',
  accent: '#f4f4f2',
  connection: { keys: ['OPENAI_API_KEY'], base: 'OPENAI_BASE_URL', model: 'OPENAI_MODEL', required: true },
  settings: env => ({
    protocol: 'openai',
    address: env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    key: env.OPENAI_API_KEY,
    name: env.OPENAI_MODEL || 'gpt-4o-mini'
  })
} satisfies provider_definition;
