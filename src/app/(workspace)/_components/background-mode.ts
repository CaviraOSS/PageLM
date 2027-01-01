export const backgroundModes = [
  ['dither-amoled', 'Dither AMOLED', 'Near-black with a fine pattern'],
  ['dither', 'Dither themes', 'Color-preserving artwork with a warm ink finish'],
] as const;

export type BackgroundMode = typeof backgroundModes[number][0];
