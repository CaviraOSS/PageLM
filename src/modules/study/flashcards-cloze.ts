export type card_type = 'basic' | 'cloze' | 'occlusion';

export type cloze_part =
  | { kind: 'text'; text: string }
  | { kind: 'cloze'; index: number; text: string; hint: string };

export type occlusion_region = { x: number; y: number; w: number; h: number };
export type occlusion_data = { image: string; regions: occlusion_region[] };

const CLOZE_PATTERN = /\{\{c(\d+)::([\s\S]*?)\}\}/g;
const IMAGE_DATA_URI = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

export const MAX_OCCLUSION_IMAGE_CHARS = 3_000_000;
export const MAX_OCCLUSION_REGIONS = 24;

export const parse_cloze = (template: string): cloze_part[] => {
  const parts: cloze_part[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  CLOZE_PATTERN.lastIndex = 0;
  while ((match = CLOZE_PATTERN.exec(template))) {
    if (match.index > cursor) parts.push({ kind: 'text', text: template.slice(cursor, match.index) });
    const raw = match[2];
    const split = raw.indexOf('::');
    const text = (split === -1 ? raw : raw.slice(0, split)).trim();
    const hint = split === -1 ? '' : raw.slice(split + 2).trim();
    if (text) parts.push({ kind: 'cloze', index: Math.max(1, Number(match[1]) || 1), text, hint });
    cursor = match.index + match[0].length;
  }
  if (cursor < template.length) parts.push({ kind: 'text', text: template.slice(cursor) });
  return parts;
};

export const count_clozes = (template: string): number => new Set(parse_cloze(template).filter(part => part.kind === 'cloze').map(part => (part as { index: number }).index)).size;

export const is_cloze_template = (text: string): boolean => {
  CLOZE_PATTERN.lastIndex = 0;
  return CLOZE_PATTERN.test(text);
};

export const cloze_answer = (template: string): string => {
  const answers = parse_cloze(template).filter((part): part is Extract<cloze_part, { kind: 'cloze' }> => part.kind === 'cloze').map(part => part.text);
  return [...new Set(answers)].join('; ');
};

export const render_cloze = (template: string, revealed: boolean, active = 0): string => {
  const parts = parse_cloze(template);
  const indexes = [...new Set(parts.filter((part): part is Extract<cloze_part, { kind: 'cloze' }> => part.kind === 'cloze').map(part => part.index))].sort((a, b) => a - b);
  const target = indexes.length && active > 0 ? active : (indexes[0] ?? 1);
  return parts.map(part => {
    if (part.kind === 'text') return part.text;
    if (revealed || part.index !== target) return `[${part.text}]`;
    return part.hint ? `[${part.hint}]` : '[…]';
  }).join('');
};

export const validate_occlusion = (value: unknown): { ok: true; data: occlusion_data } | { ok: false; reason: string } => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, reason: 'invalid occlusion data' };
  const raw = value as { image?: unknown; regions?: unknown };
  if (typeof raw.image !== 'string' || !IMAGE_DATA_URI.test(raw.image)) return { ok: false, reason: 'occlusion image must be a PNG, JPEG, WebP or GIF data URI' };
  if (raw.image.length > MAX_OCCLUSION_IMAGE_CHARS) return { ok: false, reason: 'occlusion image is too large' };
  if (!Array.isArray(raw.regions) || raw.regions.length < 1 || raw.regions.length > MAX_OCCLUSION_REGIONS) return { ok: false, reason: 'occlusion needs 1 to 24 mask regions' };
  const regions: occlusion_region[] = [];
  for (const region of raw.regions) {
    if (!region || typeof region !== 'object' || Array.isArray(region)) return { ok: false, reason: 'invalid occlusion region' };
    const { x, y, w, h } = region as Record<string, unknown>;
    if (![x, y, w, h].every(item => typeof item === 'number' && Number.isFinite(item))) return { ok: false, reason: 'invalid occlusion region' };
    const nx = Number(x), ny = Number(y), nw = Number(w), nh = Number(h);
    if (nx < 0 || ny < 0 || nw <= 0.004 || nh <= 0.004 || nx + nw > 1.001 || ny + nh > 1.001) return { ok: false, reason: 'occlusion region is outside the image' };
    regions.push({ x: Math.round(nx * 10000) / 10000, y: Math.round(ny * 10000) / 10000, w: Math.round(nw * 10000) / 10000, h: Math.round(nh * 10000) / 10000 });
  }
  return { ok: true, data: { image: raw.image, regions } };
};
