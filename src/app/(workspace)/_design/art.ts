export type PlateId = 'ridge' | 'pines' | 'tide' | 'orrery';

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
    note: 'Mountains · last light',
    src: '/art/ridge.webp',
    focus: { x: 0.79, y: 0.5, rx: 0.44, ry: 0.62 },
  },
  {
    id: 'pines',
    name: 'Lantern Pines',
    note: 'Forest · night walk',
    src: '/art/pines.webp',
    focus: { x: 0.7, y: 0.54, rx: 0.54, ry: 0.62 },
  },
  {
    id: 'tide',
    name: 'Night Tide',
    note: 'Sea · moon path',
    src: '/art/tide.webp',
    focus: { x: 0.62, y: 0.4, rx: 0.64, ry: 0.6 },
  },
  {
    id: 'orrery',
    name: 'The Orrery',
    note: 'Stars · brass rings',
    src: '/art/orrery.webp',
    focus: { x: 0.62, y: 0.46, rx: 0.58, ry: 0.6 },
  },
] as const;

export const plateById: Record<PlateId, Plate> = Object.fromEntries(
  plates.map(plate => [plate.id, plate]),
) as Record<PlateId, Plate>;

export function isPlateId(value: unknown): value is PlateId {
  return typeof value === 'string' && Object.hasOwn(plateById, value);
}
