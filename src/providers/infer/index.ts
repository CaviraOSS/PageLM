import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'infer',
  label: 'Infer',
  prefix: 'INFER',
  address: 'https://infer.flow7.org/v1',
  model: 'infer/claude-sonnet-5-5:low-cost',
  accent: '#c3a6ff'
});
