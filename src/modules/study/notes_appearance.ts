export const notes_surfaces = ['white', 'mild-dark', 'dark'] as const;
export const notes_designs = ['liquid-glass', 'nothing', 'material'] as const;

export type notes_appearance = {
  surface?: typeof notes_surfaces[number];
  design?: typeof notes_designs[number];
  accent?: string;
};

export const notes_accent_pattern = /^#[0-9a-f]{6}(?![\s\S])/i;
const papers = { white: '#ffffff', 'mild-dark': '#242830', dark: '#0f1115' };
const family_accents = { 'liquid-glass': '#6e83ee', nothing: '#d52e3c', material: '#7356bc' };
export const has_notes_appearance = (value?: notes_appearance) => !!(value?.surface || value?.design || value?.accent);

const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, weight: number) => `#${channels(a).map((v, i) => Math.round(v + (channels(b)[i] - v) * weight).toString(16).padStart(2, '0')).join('')}`;
const luminance = (hex: string) => channels(hex)
  .map(v => v / 255)
  .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);

export const notes_color_contrast = (a: string, b: string) => {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + .05) / (lo + .05);
};

export const notes_appearance_palette = (paper: string, previous_accent: string, appearance: notes_appearance, explicit_palette = false) => {
  const bg = appearance.surface && Object.hasOwn(papers, appearance.surface) ? papers[appearance.surface] : paper;
  const dark = luminance(bg) < .18;
  const ink = dark ? '#f4f6fa' : '#182130';
  const muted = dark ? '#bdc5d0' : '#515e6e';
  const family_accent = appearance.design && Object.hasOwn(family_accents, appearance.design) ? family_accents[appearance.design] : previous_accent;
  const accent_raw = appearance.accent && notes_accent_pattern.test(appearance.accent)
    ? appearance.accent.toLowerCase() : explicit_palette ? previous_accent : family_accent;
  const card = mix(bg, ink, dark ? .055 : .035);
  const cover_bg = mix(bg, accent_raw, dark ? .1 : .055);
  const accent_soft = mix(bg, accent_raw, dark ? .17 : .095);
  const table_alt = mix(bg, accent_raw, dark ? .09 : .065);
  const toward = dark ? '#ffffff' : '#000000';
  let accent = accent_raw;
  for (let i = 1; i <= 40 && [bg, card, cover_bg, accent_soft, table_alt].some(fill => notes_color_contrast(accent, fill) < 4.55); i++) {
    accent = mix(accent_raw, toward, i / 40);
  }
  const on_accent = notes_color_contrast(accent, '#ffffff') >= notes_color_contrast(accent, '#000000') ? '#ffffff' : '#000000';
  return {
    bg, ink, muted, accent, accent2: mix(accent_raw, accent, .25), accent_raw, accent_soft, on_accent, card, table_alt, dark,
    border: mix(bg, ink, dark ? .24 : .17), line: mix(bg, ink, dark ? .19 : .13),
    cover_bg, cover_ink: ink, cover_muted: muted, cover_accent: accent, cover_secondary: accent_raw
  };
};
