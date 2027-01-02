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
