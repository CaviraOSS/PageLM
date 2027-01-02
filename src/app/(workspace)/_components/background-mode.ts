export const backgroundModes = [
  ['dither', 'Dither', 'Full-color artwork with a warm ink finish'],
  ['dither-amoled', 'Dither AMOLED', 'Near-black with a fine pattern'],
] as const;

export type BackgroundMode = typeof backgroundModes[number][0];
