import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'minimax',
  label: 'MiniMax',
  accent: '#ff7a8a',
  connection: { keys: ['MINIMAX_API_KEY'], model: 'MINIMAX_MODEL', required: true },
  settings: env => ({
    protocol: 'openai',
    address: 'https://api.minimax.io/v1',
    key: env.MINIMAX_API_KEY,
    name: env.MINIMAX_MODEL || 'MiniMax-M3'
  })
} satisfies provider_definition;
