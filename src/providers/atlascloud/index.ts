import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'atlascloud',
  label: 'Atlascloud',
  prefix: 'ATLASCLOUD',
  address: 'https://api.atlascloud.ai/v1',
  model: 'deepseek-ai/deepseek-v4-flash',
  accent: '#7fb7ff'
});
