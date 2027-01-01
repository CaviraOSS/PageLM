export const backgroundModes = [
  ['dither-amoled', 'Dither AMOLED', 'Near-black with a fine pattern'],
  ['dither', 'Dither', 'Warm shadows with deeper texture'],
] as const;

export type BackgroundMode = typeof backgroundModes[number][0];
