import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'rapidmlx',
  label: 'RapidMLX',
  aliases: ['rapid-mlx'],
  accent: '#ffd166',
  connection: { keys: ['RAPID_MLX_API_KEY'], base: 'RAPID_MLX_BASE_URL', model: 'RAPID_MLX_MODEL', required: false },
  manual_env_extras: ['RAPID_MLX_MANUAL_MODELS'],
  settings: env => ({
    protocol: 'openai',
    address: env.RAPID_MLX_BASE_URL || 'http://localhost:8000/v1',
    key: env.RAPID_MLX_API_KEY,
    name: env.RAPID_MLX_MODEL || 'default',
    proxy: true
  })
} satisfies provider_definition;
