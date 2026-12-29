import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'cloudgpu',
  label: 'Cloudgpu',
  prefix: 'CLOUDGPU',
  address: 'https://cloudgpu.app/v1',
  model: 'deepseek-v4-flash',
  accent: '#74e0c1'
});
