export const guideKey = 'pagelm.smartnotes.guide';
export const appearanceKey = 'pagelm.smartnotes.appearance';

export const lengths = [
  ['compact', 'Compact', '350–600 teaching words', '10–11 chapters'],
  ['standard', 'Standard', '800–1,250 teaching words', '11–13 chapters'],
  ['extended', 'Extended', '1,600–2,400 teaching words', '13–15 chapters'],
] as const;
export const details = [
  ['overview', 'Overview', 'Key ideas and a relevant connection.'],
  ['explained', 'Explained', 'How it works, a worked example, and related topics.'],
  ['in-depth', 'In-depth', 'Diagrams in every chapter, plus worked examples and related topics. Takes longer to write.'],
] as const;
export const papers = [['', 'Match layout'], ['white', 'White'], ['mild-dark', 'Mild dark'], ['dark', 'Dark']] as const;
export const designs = [['', 'Match layout'], ['liquid-glass', 'Liquid Glass'], ['nothing', 'Nothing'], ['material', 'Material']] as const;
export const palettes = [['auto', 'Auto'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['sunset', 'Sunset'], ['violet', 'Violet'], ['graphite', 'Graphite']] as const;
export const swatches = [['Blue', '#397af0'], ['Teal', '#168575'], ['Amber', '#b56319'], ['Violet', '#8058cf'], ['Rose', '#ca4272']] as const;

export type Guide = { length: '' | typeof lengths[number][0]; detail: typeof details[number][0] };
export type Guides = { topic: Guide; source: Guide };
export type Appearance = {
  surface: typeof papers[number][0];
  design: typeof designs[number][0];
  palette: typeof palettes[number][0];
  accent: string;
};
export type NoteSource = { topic: string } | { notes: string } | { filePath: string };
export type NoteInput = ReturnType<typeof noteInput>;
export const defaultGuides: Guides = { topic: { length: 'standard', detail: 'explained' }, source: { length: '', detail: 'explained' } };
export const defaultAppearance: Appearance = { surface: '', design: '', palette: 'auto', accent: '' };
export const accentHex = (value: unknown) =>
  typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';

function fromOptions<T extends string>(options: readonly (readonly [T, ...unknown[]])[], value: unknown, fallback: T): T {
  return options.find(([id]) => id === value)?.[0] ?? fallback;
}

export function readGuides(): Guides {
  try {
    const saved = JSON.parse(localStorage.getItem(guideKey) || '{}');
    const read = (value: Partial<Guide> | undefined, fallback: Guide['length']): Guide => ({
      length: fromOptions(lengths, value?.length, fallback),
      detail: fromOptions(details, value?.detail, 'explained'),
    });
    return { topic: read(saved?.topic, 'standard'), source: read(saved?.source, '') };
  } catch { return defaultGuides; }
}

export function readAppearance(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(appearanceKey) || '{}');
    return {
      surface: fromOptions(papers, saved?.surface, ''),
      design: fromOptions(designs, saved?.design, ''),
      palette: fromOptions(palettes, saved?.palette, 'auto'),
      accent: accentHex(saved?.accent),
    };
  } catch { return defaultAppearance; }
}

export function saveSetting(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const paletteAccents: Partial<Record<Appearance['palette'], string>> = {
  ocean: '#0369a1', forest: '#166534', sunset: '#b45309', violet: '#6d28d9', graphite: '#475569',
};
const designAccents: Partial<Record<Appearance['design'], string>> = {
  'liquid-glass': '#6e83ee', nothing: '#d52e3c', material: '#7356bc',
};
const styleAccents: Record<string, string> = {
  'light-daylight': '#174d9a', 'light-field-guide': '#535a32', 'dark-midnight': '#b2b9ff', 'dark-carbon': '#a6ebce',
};
export function previewAccent({ accent, palette, design }: Appearance, style: string) {
  return accent || paletteAccents[palette] || designAccents[design] || (Object.hasOwn(styleAccents, style) && styleAccents[style]) || '#397af0';
}

export function guideHint(guide: Guide) {
  if (!guide.length) return 'Let your source set the length and level of detail.';
  const size = lengths.find(([id]) => id === guide.length)!;
  const detail = details.find(([id]) => id === guide.detail)!;
  return `${guide.detail === 'in-depth' ? `20+ PDF pages across ${size[3]}` : size[2]}. ${detail[2]}`;
}

import type { StudyFormat } from '../../../../modules/study/smartnotes-blocks.ts';

export function noteInput(source: NoteSource, { palette, surface, design, accent }: Appearance, illustrations: boolean, guide: Guide, style: string, studyFormat?: StudyFormat) {
  return {
    ...source, theme: palette, illustrations,
    ...(studyFormat && studyFormat !== 'standard' ? { studyFormat } : {}),
    ...(guide.length ? { guide } : {}),
    ...(surface || design || accent ? { appearance: { surface: surface || undefined, design: design || undefined, accent: accent || undefined } } : {}),
    ...(style ? { style } : {}),
  };
}
