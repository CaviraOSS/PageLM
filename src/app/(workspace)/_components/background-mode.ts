export const backgroundModes = [
  ['dither', 'Dither', 'Full-color artwork with a warm ink finish'],
  ['dither-amoled', 'Dither AMOLED', 'Near-black with a fine pattern'],
] as const;

export const backgroundFinishes = [
  ...backgroundModes,
  ['color-dither', 'Color Dither', 'Painted scenes ordered-dithered into AMOLED black'],
  ['full-color', 'Full Color', 'Clean full-color scenic artwork with no dither overlay'],
] as const;

export type BackgroundFinish = typeof backgroundFinishes[number][0];

export const isBackgroundFinish = (value: unknown): value is BackgroundFinish =>
  value === 'dither' || value === 'dither-amoled' || value === 'color-dither' || value === 'full-color';

export type BackgroundMode = typeof backgroundModes[number][0];
