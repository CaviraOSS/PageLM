import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'martllm',
  label: 'Martllm',
  prefix: 'MARTLLM',
  address: 'https://api.martllm.com/v1',
  model: 'deepseek/deepseek-v3.2',
  accent: '#ffb07a'
});
