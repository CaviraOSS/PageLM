export type PlateId = 'ridge' | 'thicket' | 'plains' | 'pines' | 'tide' | 'orrery';

export type Plate = {
  id: PlateId;
  name: string;
  note: string;
  src: string;
  /** Where the lamplight gathers, in normalised plate coordinates. */
  focus: { x: number; y: number; rx: number; ry: number };
};

export const plates: readonly Plate[] = [
  {
    id: 'ridge',
    name: 'Ridge at Moonset',
    note: 'Mountains · slate, teal and moss',
    src: '/art/ridge-color.webp',
    focus: { x: 0.79, y: 0.5, rx: 0.44, ry: 0.62 },
  },
  {
    id: 'thicket',
    name: 'Lantern Thicket',
    note: 'Old growth · greens, bark and amber',
    src: '/art/thicket.webp',
    focus: { x: 0.76, y: 0.6, rx: 0.54, ry: 0.64 },
  },
  {
    id: 'plains',
    name: 'Open Plains',
    note: 'Grassland · olive, gold and blue',
    src: '/art/plains.webp',
    focus: { x: 0.76, y: 0.54, rx: 0.6, ry: 0.66 },
  },
  {
    id: 'pines',
    name: 'Lantern Pines',
    note: 'Forest · fern, moss and lantern light',
    src: '/art/pines-color.webp',
    focus: { x: 0.7, y: 0.54, rx: 0.54, ry: 0.62 },
  },
  {
    id: 'tide',
    name: 'Night Tide',
    note: 'Sea · teal, slate and seafoam',
    src: '/art/tide-color.webp',
    focus: { x: 0.62, y: 0.4, rx: 0.64, ry: 0.6 },
  },
  {
    id: 'orrery',
    name: 'The Orrery',
    note: 'Stars · brass, sea-glass and stone',
    src: '/art/orrery-color.webp',
    focus: { x: 0.62, y: 0.46, rx: 0.58, ry: 0.6 },
  },
] as const;

export const plateById: Record<PlateId, Plate> = Object.fromEntries(
  plates.map(plate => [plate.id, plate]),
) as Record<PlateId, Plate>;

export function isPlateId(value: unknown): value is PlateId {
  return typeof value === 'string' && Object.hasOwn(plateById, value);
}

/** Stable artwork pick for a notebook id, so covers never shuffle. */
export function coverFor(id: string): PlateId {
  let hash = 0;
  for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return plates[Math.abs(hash) % plates.length].id;
}

/* ── Color Dither scenes (optional finish) ────────────────────────────────
   Four original painted scenes, each with its own three-tone palette and a
   scene-aware mask that keeps bright detail away from the composer column
   and the sidebar side of the stage. */

export type ColorSceneId = 'amber-hollow' | 'teal-coast' | 'violet-meridian' | 'ukiyo-ridge';

export type ColorScene = {
  id: ColorSceneId;
  name: string;
  note: string;
  src: string;
  /** Scene palette: ground black is implicit. */
  palette: {
    mid: [number, number, number];
    light: [number, number, number];
    accent: [number, number, number];
  };
  /** Where the scene's light gathers, in normalised stage coordinates. */
  focus: { x: number; y: number; rx: number; ry: number };
  mask: {
    /** Solid black until this normalised x (sidebar / copy side). */
    leftSafe: number;
    leftFeather: number;
    /** Composer column that must stay near black. */
    composer: { x: number; y: number; rx: number; ry: number; strength: number };
  };
  objectPosition: string;
};

export const colorScenes: readonly ColorScene[] = [
  {
    id: 'amber-hollow',
    name: 'Amber Hollow',
    note: 'Autumn valley · rust, gold and slate',
    src: '/artwork/amber-hollow.webp',
    palette: { mid: [92, 44, 22], light: [240, 176, 98], accent: [255, 228, 162] },
    focus: { x: 0.68, y: 0.42, rx: 0.46, ry: 0.6 },
    mask: { leftSafe: 0.28, leftFeather: 0.22, composer: { x: 0.44, y: 0.64, rx: 0.34, ry: 0.34, strength: 0.9 } },
    objectPosition: '72% 46%',
  },
  {
    id: 'teal-coast',
    name: 'Glasswater Coast',
    note: 'Sea cliffs · teal, slate and sea-foam',
    src: '/artwork/teal-coast.webp',
    palette: { mid: [30, 110, 116], light: [184, 222, 210], accent: [230, 178, 122] },
    focus: { x: 0.66, y: 0.46, rx: 0.46, ry: 0.6 },
    mask: { leftSafe: 0.3, leftFeather: 0.22, composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.92 } },
    objectPosition: '68% 52%',
  },
  {
    id: 'violet-meridian',
    name: 'Violet Meridian',
    note: 'Night lake · indigo, violet and rose',
    src: '/artwork/violet-meridian.webp',
    palette: { mid: [75, 52, 138], light: [202, 184, 240], accent: [240, 182, 216] },
    focus: { x: 0.68, y: 0.38, rx: 0.5, ry: 0.58 },
    mask: { leftSafe: 0.28, leftFeather: 0.24, composer: { x: 0.44, y: 0.68, rx: 0.36, ry: 0.32, strength: 0.9 } },
    objectPosition: '64% 40%',
  },
  {
    id: 'ukiyo-ridge',
    name: 'Ukiyo Ridge',
    note: 'Woodblock peak · indigo, cream and vermilion',
    src: '/artwork/ukiyo-ridge.webp',
    palette: { mid: [52, 84, 124], light: [236, 222, 190], accent: [214, 92, 58] },
    focus: { x: 0.7, y: 0.42, rx: 0.46, ry: 0.58 },
    mask: { leftSafe: 0.3, leftFeather: 0.22, composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.9 } },
    objectPosition: '70% 44%',
  },
] as const;

export const colorSceneById: Record<ColorSceneId, ColorScene> = Object.fromEntries(
  colorScenes.map(scene => [scene.id, scene]),
) as Record<ColorSceneId, ColorScene>;

export function isColorSceneId(value: unknown): value is ColorSceneId {
  return typeof value === 'string' && Object.hasOwn(colorSceneById, value);
}
