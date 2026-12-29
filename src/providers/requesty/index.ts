import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'requesty',
  label: 'Requesty',
  accent: '#7de3c3',
  logo: 'requesty.png',
  connection: { keys: ['REQUESTY_API_KEY'], base: 'REQUESTY_BASE_URL', model: 'REQUESTY_MODEL', required: true },
  settings: env => ({
    protocol: 'openai',
    address: env.REQUESTY_BASE_URL || 'https://router.requesty.ai/v1',
    key: env.REQUESTY_API_KEY,
    name: env.REQUESTY_MODEL || 'openai/gpt-4o-mini'
  })
} satisfies provider_definition;
