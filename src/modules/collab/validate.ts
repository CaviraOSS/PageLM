import { bad_request, CollabError } from './errors.ts';

export type JsonObject = Record<string, unknown>;

export const is_object = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const object_input = (raw: unknown, label = 'request body'): JsonObject => {
  if (!is_object(raw)) throw bad_request(`invalid ${label}`);
  return raw;
};

export const is_uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export const uuid_input = (value: unknown, label = 'id'): string => {
  if (!is_uuid(value)) throw bad_request(`invalid ${label}`);
  return value;
};

export const sanitize_inline = (value: string, max: number): string =>
  value
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);

export const sanitize_multiline = (value: string, max: number): string =>
  value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .slice(0, max);

export const sanitize_json_text = (value: unknown, depth = 0): unknown => {
  if (depth > 8) return null;
  if (typeof value === 'string') return sanitize_multiline(value, 20000);
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean' || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 500).map(item => sanitize_json_text(item, depth + 1));
  if (is_object(value)) {
    const out: JsonObject = {};
    for (const [key, item] of Object.entries(value).slice(0, 200)) {
      const clean_key = sanitize_inline(key, 80);
      if (!clean_key) continue;
      out[clean_key] = sanitize_json_text(item, depth + 1);
    }
    return out;
  }
  return null;
};

export const collect_texts = (value: unknown, depth = 0, out: string[] = [], max = 300): string[] => {
  if (out.length >= max || depth > 8) return out;
  if (typeof value === 'string') {
    if (value.trim()) out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collect_texts(item, depth + 1, out, max);
    return out;
  }
  if (is_object(value)) {
    for (const item of Object.values(value)) collect_texts(item, depth + 1, out, max);
  }
  return out;
};

export type StringOptions = {
  min?: number;
  max?: number;
  optional?: boolean;
  default?: string;
  multiline?: boolean;
  pattern?: RegExp;
  patternMessage?: string;
  label?: string;
};

export const read_string = (raw: JsonObject, key: string, options: StringOptions = {}): string => {
  const { min = 1, max = 200, optional = false, default: fallback, multiline = false, pattern, patternMessage, label } = options;
  const value = raw[key];
  if (value === undefined || value === null) {
    if (optional) return fallback ?? '';
    throw bad_request(`${label ?? key} is required`);
  }
  if (typeof value !== 'string') throw bad_request(`${label ?? key} must be text`);
  const clean = multiline ? sanitize_multiline(value, max) : sanitize_inline(value, max);
  const length = clean.trim().length;
  if (length < min) {
    if (optional && length === 0) return fallback ?? '';
    throw bad_request(`${label ?? key} must be at least ${min} characters`);
  }
  if (pattern && !pattern.test(clean)) throw bad_request(patternMessage ?? `invalid ${label ?? key}`);
  return clean;
};

export const read_optional_string = (raw: JsonObject, key: string, options: Omit<StringOptions, 'optional'> = {}): string | undefined => {
  if (raw[key] === undefined || raw[key] === null) return undefined;
  return read_string(raw, key, { ...options, optional: true });
};

export const read_int = (
  raw: JsonObject,
  key: string,
  options: { min?: number; max?: number; optional?: boolean; default?: number; label?: string } = {}
): number => {
  const { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, optional = false, default: fallback, label } = options;
  const value = raw[key];
  if (value === undefined || value === null) {
    if (optional) return fallback as number;
    throw bad_request(`${label ?? key} is required`);
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) throw bad_request(`${label ?? key} must be an integer`);
  if (value < min || value > max) throw bad_request(`${label ?? key} must be between ${min} and ${max}`);
  return value;
};

export const read_optional_int = (
  raw: JsonObject,
  key: string,
  options: { min?: number; max?: number; label?: string } = {}
): number | undefined => {
  if (raw[key] === undefined || raw[key] === null) return undefined;
  return read_int(raw, key, options);
};

export const read_number = (
  raw: JsonObject,
  key: string,
  options: { min?: number; max?: number; optional?: boolean; default?: number; label?: string } = {}
): number => {
  const { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, optional = false, default: fallback, label } = options;
  const value = raw[key];
  if (value === undefined || value === null) {
    if (optional) return fallback as number;
    throw bad_request(`${label ?? key} is required`);
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw bad_request(`${label ?? key} must be a number`);
  if (value < min || value > max) throw bad_request(`${label ?? key} must be between ${min} and ${max}`);
  return value;
};

export const read_bool = (raw: JsonObject, key: string, fallback: boolean): boolean => {
  const value = raw[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') throw bad_request(`${key} must be true or false`);
  return value;
};

export const read_enum = <T extends string>(
  raw: JsonObject,
  key: string,
  values: readonly T[],
  options: { optional?: boolean; default?: T; label?: string } = {}
): T => {
  const value = raw[key];
  if (value === undefined || value === null) {
    if (options.optional && options.default !== undefined) return options.default;
    if (options.optional) return undefined as unknown as T;
    throw bad_request(`${options.label ?? key} is required`);
  }
  if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
    throw bad_request(`${options.label ?? key} must be one of: ${values.join(', ')}`);
  }
  return value as T;
};

export const read_string_array = (
  raw: JsonObject,
  key: string,
  options: { min?: number; max?: number; itemMax?: number; optional?: boolean; label?: string } = {}
): string[] => {
  const { min = 0, max = 100, itemMax = 200, optional = false, label } = options;
  const value = raw[key];
  if (value === undefined || value === null) {
    if (optional) return [];
    throw bad_request(`${label ?? key} is required`);
  }
  if (!Array.isArray(value)) throw bad_request(`${label ?? key} must be a list`);
  if (value.length < min || value.length > max) throw bad_request(`${label ?? key} must contain ${min}-${max} items`);
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') throw bad_request(`${label ?? key} items must be text`);
    const clean = sanitize_inline(item, itemMax);
    if (clean) out.push(clean);
  }
  return out;
};

export const is_unique_error = (err: unknown): boolean => {
  if (err instanceof CollabError) return false;
  if (!err || typeof err !== 'object' || !('errcode' in err)) return false;
  return Number((err as { errcode?: unknown }).errcode) % 256 === 19;
};
