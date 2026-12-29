import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'atlara',
  label: 'Atlara',
  prefix: 'ATLARA',
  address: 'https://api.atlara.ai/v1',
  model: 'DeepSeek-V4.1-Flash',
  accent: '#f6c76b'
});
