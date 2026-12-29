import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'lunomi',
  label: 'Lunomi',
  prefix: 'LUNOMI',
  address: 'https://api.lunomi.io/v1',
  model: 'qwen4-35b-a3b-uncensored-nothink',
  accent: '#cdb4ff'
});
