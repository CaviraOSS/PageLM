import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  id: 'leaflow',
  label: 'Leaflow',
  accent: '#8bd3ff',
  max_tokens: true,
  image: { adapter: 'openai', model_env: 'LEAFLOW_IMAGE_MODEL', default_model: 'qwen-image-2.1-turbo' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  connection: { keys: ['LEAFLOW_API_KEY'], base: 'LEAFLOW_BASE_URL', model: 'LEAFLOW_MODEL', required: true },
  settings: env => ({
    protocol: 'openai',
    address: env.LEAFLOW_BASE_URL || 'https://llm.leaflow.cloud/v1',
    key: env.LEAFLOW_API_KEY,
    name: env.LEAFLOW_MODEL || 'deepseek-v4.1-flash'
  })
} satisfies provider_definition;
