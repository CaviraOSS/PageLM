import { z } from 'zod';

// Provider schema subsets differ; enforce the full constraints after generation.
const convert = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(convert);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
    if (['$schema', 'minLength', 'maxLength', 'minItems', 'maxItems', 'minimum', 'maximum'].includes(key)) return [];
    if (key === 'oneOf') return [['anyOf', convert(item)]];
    if (key === 'const') return [['enum', [item]]];
    return [[key, convert(item)]];
  }));
};
export const output_format = (schema: z.ZodType) => convert(z.toJSONSchema(schema, { unrepresentable: 'any' })) as Record<string, unknown>;
