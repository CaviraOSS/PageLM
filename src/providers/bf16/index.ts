import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'bf16',
  label: 'BF16',
  prefix: 'BF16',
  address: 'https://api.bf16.ai/v1',
  model: 'deepseek/deepseek-v4.1-flash-uncensored-fast',
  accent: '#f0a6ca'
});
