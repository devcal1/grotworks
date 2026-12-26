/** Everything solid is an upright box. */
export type BoxKind = 'shell' | 'crate' | 'barrel' | 'tabletop' | 'leg' | 'wheel'
  | 'engine' | 'firebox' | 'boiler' | 'console' | 'pump' | 'rack' | 'bunk' | 'rail' | 'hatch' | 'cover' | 'spares' | 'lever' | 'pot' | 'pen' | 'winch' | 'quay' | 'rope' | 'plank'
  | 'mast' | 'cannon' | 'shot' | 'powder' | 'gun' | 'pins'
  | 'bombs' | 'fuel';

export interface Box {
  kind: BoxKind;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
}

export function box(kind: BoxKind, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { kind, x0, y0, z0, x1, y1, z1 };
}

/** A box standing on `y`, centred on x and z. */
export function standing(kind: BoxKind, x: number, y: number, z: number, w: number, h: number, d: number): Box {
  return box(kind, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2);
}
