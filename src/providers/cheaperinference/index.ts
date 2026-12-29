import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'cheaperinference',
  label: 'Cheaper Inference',
  accent: '#9be37a',
  logo: 'cheaperinference.png',
  connection: { keys: ['CHEAPER_INFERENCE_API_KEY'], base: 'CHEAPER_INFERENCE_BASE_URL', model: 'CHEAPER_INFERENCE_MODEL', required: true },
  settings: env => ({
    protocol: 'openai',
    address: env.CHEAPER_INFERENCE_BASE_URL || 'https://api.cheaperinference.com/v1',
    key: env.CHEAPER_INFERENCE_API_KEY,
    name: env.CHEAPER_INFERENCE_MODEL || 'gpt-5.4-mini'
  })
} satisfies provider_definition;
