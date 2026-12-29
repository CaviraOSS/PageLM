import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'llmtr',
  label: 'LLMTR',
  prefix: 'LLMTR',
  address: 'https://llmtr.com/v1',
  model: 'qwen/qwen3.8-flash',
  accent: '#9fd8ff'
});
