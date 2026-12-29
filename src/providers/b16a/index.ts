import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'b16a',
  label: 'B16A',
  prefix: 'B16A',
  address: 'https://b16a.cc/v1',
  model: 'deepseek-v4.1-flash',
  accent: '#f6b85c',
  aliases: ['b16a_cc', 'b16a.cc', 'b16a-cc']
});
