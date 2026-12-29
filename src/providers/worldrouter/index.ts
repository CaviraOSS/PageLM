import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'worldrouter',
  label: 'Worldrouter',
  prefix: 'WORLDROUTER',
  address: 'https://inference-api.worldrouter.ai/v1',
  model: 'claude-sonnet-4-6:value-lite',
  accent: '#8ec5ff'
});
