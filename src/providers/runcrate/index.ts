import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'runcrate',
  label: 'Runcrate',
  prefix: 'RUNCRATE',
  address: 'https://api.runcrate.ai/v1',
  model: 'deepseek-ai/DeepSeek-V4.1-Flash',
  accent: '#d6b88a',
  logo: 'runcrate.png'
});
