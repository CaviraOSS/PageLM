export type SceneId =
  | 'ridge'
  | 'thicket'
  | 'plains'
  | 'pines'
  | 'tide'
  | 'orrery'
  | 'amber-hollow'
  | 'teal-coast'
  | 'violet-meridian'
  | 'ukiyo-ridge'
  | 'sakura'
  | 'waterfalls';

export type PlateId = SceneId;
export type ColorSceneId = SceneId;

export type Plate = {
  id: SceneId;
  name: string;
  note: string;
  src: string;
  /** Where the lamplight gathers, in normalised plate coordinates. */
  focus: { x: number; y: number; rx: number; ry: number };
};

export type ColorScene = {
  id: SceneId;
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

/** One shared scene catalogue: every scene renders in Dither, Dither AMOLED, Color Dither and Full Color. */
export type Scene = Plate & ColorScene;

const defaultMask: ColorScene['mask'] = {
  leftSafe: 0.28,
  leftFeather: 0.22,
  composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.9 },
};

export const scenes: readonly Scene[] = [
  {
    id: 'ridge',
    name: 'Ridge at Moonset',
    note: 'Mountains · slate, teal and moss',
    src: '/art/ridge-color.webp',
    focus: { x: 0.79, y: 0.5, rx: 0.44, ry: 0.62 },
    palette: { mid: [34, 64, 84], light: [142, 178, 168], accent: [236, 198, 152] },
    mask: defaultMask,
    objectPosition: '72% 48%',
  },
  {
    id: 'thicket',
    name: 'Lantern Thicket',
    note: 'Old growth · greens, bark and amber',
    src: '/art/thicket.webp',
    focus: { x: 0.76, y: 0.6, rx: 0.54, ry: 0.64 },
    palette: { mid: [40, 66, 36], light: [168, 196, 128], accent: [240, 182, 98] },
    mask: defaultMask,
    objectPosition: '70% 54%',
  },
  {
    id: 'plains',
    name: 'Plains',
    note: 'Grassland · olive, gold and blue',
    src: '/art/plains.webp',
    focus: { x: 0.76, y: 0.54, rx: 0.6, ry: 0.66 },
    palette: { mid: [96, 104, 48], light: [214, 206, 142], accent: [244, 208, 128] },
    mask: defaultMask,
    objectPosition: '70% 52%',
  },
  {
    id: 'pines',
    name: 'Forest',
    note: 'Old growth · fern, moss and lantern light',
    src: '/art/pines-color.webp',
    focus: { x: 0.7, y: 0.54, rx: 0.54, ry: 0.62 },
    palette: { mid: [28, 72, 52], light: [166, 204, 160], accent: [240, 190, 110] },
    mask: defaultMask,
    objectPosition: '68% 54%',
  },
  {
    id: 'tide',
    name: 'Night Tide',
    note: 'Sea · teal, slate and seafoam',
    src: '/art/tide-color.webp',
    focus: { x: 0.62, y: 0.4, rx: 0.64, ry: 0.6 },
    palette: { mid: [24, 86, 96], light: [160, 214, 210], accent: [236, 196, 150] },
    mask: defaultMask,
    objectPosition: '66% 44%',
  },
  {
    id: 'orrery',
    name: 'The Orrery',
    note: 'Stars · brass, sea-glass and stone',
    src: '/art/orrery-color.webp',
    focus: { x: 0.62, y: 0.46, rx: 0.58, ry: 0.6 },
    palette: { mid: [58, 48, 86], light: [210, 196, 236], accent: [240, 196, 120] },
    mask: defaultMask,
    objectPosition: '64% 46%',
  },
  {
    id: 'amber-hollow',
    name: 'Amber Hollow',
    note: 'Autumn valley · rust, gold and slate',
    src: '/artwork/amber-hollow.webp',
    focus: { x: 0.68, y: 0.42, rx: 0.46, ry: 0.6 },
    palette: { mid: [92, 44, 22], light: [240, 176, 98], accent: [255, 228, 162] },
    mask: { leftSafe: 0.28, leftFeather: 0.22, composer: { x: 0.44, y: 0.64, rx: 0.34, ry: 0.34, strength: 0.9 } },
    objectPosition: '72% 46%',
  },
  {
    id: 'teal-coast',
    name: 'Glasswater Coast',
    note: 'Sea cliffs · teal, slate and sea-foam',
    src: '/artwork/teal-coast.webp',
    focus: { x: 0.66, y: 0.46, rx: 0.46, ry: 0.6 },
    palette: { mid: [30, 110, 116], light: [184, 222, 210], accent: [230, 178, 122] },
    mask: { leftSafe: 0.3, leftFeather: 0.22, composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.92 } },
    objectPosition: '68% 52%',
  },
  {
    id: 'violet-meridian',
    name: 'Violet Meridian',
    note: 'Night lake · indigo, violet and rose',
    src: '/artwork/violet-meridian.webp',
    focus: { x: 0.68, y: 0.38, rx: 0.5, ry: 0.58 },
    palette: { mid: [75, 52, 138], light: [202, 184, 240], accent: [240, 182, 216] },
    mask: { leftSafe: 0.28, leftFeather: 0.24, composer: { x: 0.44, y: 0.68, rx: 0.36, ry: 0.32, strength: 0.9 } },
    objectPosition: '64% 40%',
  },
  {
    id: 'ukiyo-ridge',
    name: 'Ukiyo Ridge',
    note: 'Woodblock peak · indigo, cream and vermilion',
    src: '/artwork/ukiyo-ridge.webp',
    focus: { x: 0.7, y: 0.42, rx: 0.46, ry: 0.58 },
    palette: { mid: [52, 84, 124], light: [236, 222, 190], accent: [214, 92, 58] },
    mask: { leftSafe: 0.3, leftFeather: 0.22, composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.9 } },
    objectPosition: '70% 44%',
  },
  {
    id: 'sakura',
    name: 'Sakura',
    note: 'Cherry blossom · rose, cream and indigo',
    src: '/artwork/sakura.webp',
    focus: { x: 0.7, y: 0.42, rx: 0.5, ry: 0.58 },
    palette: { mid: [122, 52, 78], light: [244, 190, 200], accent: [255, 236, 228] },
    mask: { leftSafe: 0.28, leftFeather: 0.24, composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.9 } },
    objectPosition: '72% 44%',
  },
  {
    id: 'waterfalls',
    name: 'Waterfalls',
    note: 'Cascade · emerald, slate and mist',
    src: '/artwork/waterfalls.webp',
    focus: { x: 0.72, y: 0.44, rx: 0.46, ry: 0.6 },
    palette: { mid: [28, 92, 88], light: [180, 226, 214], accent: [236, 244, 226] },
    mask: { leftSafe: 0.28, leftFeather: 0.22, composer: { x: 0.44, y: 0.66, rx: 0.34, ry: 0.32, strength: 0.9 } },
    objectPosition: '72% 46%',
  },
] as const;

export const sceneById: Record<SceneId, Scene> = Object.fromEntries(
  scenes.map(scene => [scene.id, scene]),
) as Record<SceneId, Scene>;

/** Alias kept for the engraved-plate surfaces. */
export const plates = scenes;
export const plateById = sceneById;
/** Alias kept for the painted-scene surfaces. */
export const colorScenes = scenes;
export const colorSceneById = sceneById;

export function isSceneId(value: unknown): value is SceneId {
  return typeof value === 'string' && Object.hasOwn(sceneById, value);
}

export const isPlateId = isSceneId;
export const isColorSceneId = isSceneId;

/** Stable artwork pick for a notebook id, so covers never shuffle. */
export function coverFor(id: string): SceneId {
  let hash = 0;
  for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return scenes[Math.abs(hash) % scenes.length].id;
}
