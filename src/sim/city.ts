/**
 * Grand Pompington, from above: which building stands where. The same on the server and in every browser,
 * since both work it out from here. The middle of the city is at (0, 0), and the ground is at height 0.
 */

/** How big the city is: to its walls, in metres. They are not quite round. */
export const CITY = { wall: 1180, square: 120, street: 15, avenue: 28, river: 78 };

export type Kind = 'house' | 'terrace' | 'hall' | 'tower' | 'spire' | 'rampart' | 'turret' | 'tree' | 'factory' | 'tank' | 'vault' | 'guild';
export interface Building {
  kind: Kind;
  x: number; z: number;
  /** Which way its front is, in radians about the vertical. */
  turn: number;
  /** Metres along its front, front to back, and up to the eaves. */
  wide: number; deep: number; high: number;
  /** 0 to 1, for whatever else is a matter of luck. */
  luck: number;
}

/** How the river winds, and how far to one side of the palace it goes by. */
export const RIVER = { past: 45, bends: [{ wide: 330, long: 560, off: 0.5 }, { wide: 120, long: 210, off: 0 }] };
/** The middle of the river, so far along. It runs from one side of the map to the other. */
export const riverAt = (x: number): number => RIVER.bends.reduce((z, { wide, long, off }) => z + wide * Math.sin(x / long + off), RIVER.past);
export const wet = (x: number, z: number, more = 0): boolean => {
  const slope = (riverAt(x + 5) - riverAt(x - 5)) / 10;
  return Math.abs(z - riverAt(x)) / Math.hypot(1, slope) < CITY.river / 2 + more;
};

/** Nothing in it is quite straight: from neat rings and spokes to where things are. */
export function bent(r: number, a: number): { x: number; z: number } {
  const far = r * (1 + 0.075 * Math.sin(3 * a + 1 + r / 700) + 0.05 * Math.sin(5 * a + 4 - r / 500));
  const way = a + 0.13 * Math.sin(r / 230 + 1) + 0.05 * Math.sin(2 * a + r / 150);
  return { x: Math.cos(way) * far, z: Math.sin(way) * far };
}

/** The rings of blocks, by the radius of the street inside each and the one outside it. */
export const RINGS: { from: number; to: number; blocks: number; off: number }[] = [];
export const AVENUES = 8;
/** Which avenue, if any, passes within so many metres. */
const onAvenue = (r: number, a: number, more: number): boolean => {
  const each = (Math.PI * 2) / AVENUES;
  const off = Math.abs(((a % each) + each) % each - each / 2) - each / 2;
  return Math.abs(off) * r < CITY.avenue / 2 + more;
};

/**
 * What there is to be bombed. Nothing else stands within `clear` metres of it, `size` is how far out from its middle it goes,
 * and `pays` is in brass.
 */
export interface Landmark { key: 'fireworks' | 'gasworks' | 'cheese' | 'statue' | 'clock' | 'guildhall'; name: string; x: number; z: number; /** Which way it faces. */ turn: number; clear: number; size: number; pays: number; /** Only the Special will do. */ tough?: true }
const mark = (key: Landmark['key'], name: string, r: number, a: number, clear: number, size: number, pays: number, tough?: true): Landmark => ({ key, name, ...bent(r, a), turn: -a, clear, size, pays, ...(tough && { tough }) });
export const LANDMARKS: Landmark[] = [
  mark('fireworks', 'fireworks factory', 800, 5.75, 62, 34, 70),
  mark('gasworks', 'gasworks', 860, 2.95, 74, 40, 60),
  mark('cheese', 'cheese vaults', 640, 1.32, 52, 30, 50),
  mark('statue', "Duke's statue", 430, 4.55, 40, 18, 40),
  mark('clock', 'clock tower', 560, 3.75, 40, 20, 50),
  mark('guildhall', 'Guildhall', 470, 0.42, 66, 38, 140, true),
];
/** The gasworks' tanks, down the street in a row, in the order they go. */
export const TANKS = [-1.5, -0.5, 0.5, 1.5].map((i) => {
  const { x, z, turn } = LANDMARKS[1]!;
  return { x: x + Math.cos(turn) * i * 34, z: z - Math.sin(turn) * i * 34 };
});

function lucky(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lay(): Building[] {
  const luck = lucky(1816);
  const any = (low: number, high: number) => low + luck() * (high - low);
  const all: Building[] = [];
  const put = (kind: Kind, r: number, a: number, wide: number, deep: number, high: number, face: number) => {
    const { x, z } = bent(r, a);
    // Which way the ring runs just here, since the bends tilt it.
    const [p, q] = [bent(r, a - 0.01), bent(r, a + 0.01)];
    all.push({ kind, x, z, turn: Math.atan2(-(q.z - p.z), q.x - p.x) + face, wide, deep, high, luck: luck() });
  };

  for (let from = CITY.square, i = 0; from < CITY.wall - 70; i++) {
    const to = Math.min(from + any(70, 92), CITY.wall - 24);
    RINGS.push({ from, to, blocks: Math.max(AVENUES, Math.round((Math.PI * (from + to)) / any(78, 170))), off: any(0, 1) });
    from = to;
  }
  for (const [n, { from, to, blocks, off }] of RINGS.entries()) {
    const tall = 1.4 - (n / RINGS.length) * 0.8;
    const each = (Math.PI * 2) / blocks;
    for (let b = 0; b < blocks; b++) {
      const middle = (b + 0.5 + off) * each;
      const grand = luck();
      const heart = bent((from + to) / 2, middle);
      const [half, mid] = [CITY.street / 2, (from + to) / 2];
      if (n > 0 && grand < 0.07 && !wet(heart.x, heart.z, 38) && !onAvenue(mid, middle, 34)) {
        // A block with one great thing in it, and trees round that.
        const what: Kind = grand < 0.028 ? 'spire' : 'hall';
        put(what, mid, middle, what === 'hall' ? any(44, 54) : any(24, 30), what === 'hall' ? any(28, 34) : any(44, 54), any(20, 27), 0);
        for (let k = 0; k < 12; k++) {
          const at = middle + (k % 2 ? 1 : -1) * any(0.33, 0.42) * each;
          const r = any(from + 14, to - 14);
          if (!onAvenue(r, at, 5)) put('tree', r, at, any(6, 9), 0, any(7, 11), 0);
        }
        continue;
      }
      // Houses shoulder to shoulder along each street, with gardens behind them.
      for (const outer of [true, false]) {
        const deep = any(13, 18);
        const r = outer ? to - half - deep / 2 : from + half + deep / 2;
        const [start, end] = [middle - each / 2 + half / r, middle + each / 2 - half / r];
        for (let a = start; ;) {
          const wide = any(12, 24);
          if ((a + wide / r) > end + 3 / r) break;
          const at = a + wide / 2 / r;
          a += (wide + (luck() < 0.12 ? any(2, 6) : 0.15)) / r;
          const spot = bent(r, at);
          if (wet(spot.x, spot.z, 12) || onAvenue(r, at, wide / 2)) continue;
          const pick = luck();
          if (pick < 0.012) put('tower', r, at, 9, 9, any(24, 38), 0);
          else put(pick < 0.45 ? 'terrace' : 'house', r, at, wide, deep, any(6.5, 10.5) * tall, outer ? 0 : Math.PI);
        }
      }
      for (const end of [-1, 1]) {
        const a = middle + end * (each / 2 - (half + 6) / mid);
        const spot = bent(mid, a);
        const room = to - from - CITY.street - 27;
        if (room > 12 && !wet(spot.x, spot.z, 12) && !onAvenue(mid, a, 7)) put('house', mid, a, room, 11, any(7, 11) * tall, end * Math.PI / 2);
      }
      for (let k = 0; k < 4; k++) {
        const [r, a] = [mid + any(-9, 9), middle + any(-0.34, 0.34) * each];
        const spot = bent(r, a);
        if (!wet(spot.x, spot.z, 6) && !onAvenue(r, a, 4)) put('tree', r, a, any(5, 8), 0, any(5, 9), 0);
      }
    }
  }
  // The Duke's palace has the middle of the square, and thinks it should have more.
  put('hall', 1, 0, 78, 44, 26, 0);
  put('spire', 34, Math.PI / 2, 26, 40, 34, 0);
  for (const a of [0.6, 2.54, 3.74, 5.68]) put('tower', 58, a, 13, 13, 42, 0);
  const lengths = 200;
  for (let i = 0; i < lengths; i++) {
    const a = (i / lengths) * Math.PI * 2;
    const { x, z } = bent(CITY.wall, a);
    if (wet(x, z, 16)) continue;
    put('rampart', CITY.wall, a, (CITY.wall * Math.PI * 2 * 1.06) / lengths, 7, 13, 0);
    if (i % 5 === 0) put('turret', CITY.wall, a, 15, 15, 21, 0);
  }
  // The landmarks have their ground to themselves.
  const left = all.filter((b) => LANDMARKS.every((m) => Math.hypot(b.x - m.x, b.z - m.z) > m.clear + (b.kind === 'tree' ? 0 : Math.max(b.wide, b.deep) / 2)));
  const [fireworks, , cheese, , , guild] = LANDMARKS as [Landmark, Landmark, Landmark, Landmark, Landmark, Landmark];
  const build = (kind: Kind, { x, z, turn }: { x: number; z: number; turn: number }, wide: number, deep: number, high: number) => left.push({ kind, x, z, turn, wide, deep, high, luck: luck() });
  build('factory', fireworks, 84, 40, 17);
  for (const t of TANKS) build('tank', { ...t, turn: 0 }, 29, 29, 24);
  build('vault', cheese, 62, 46, 15);
  build('guild', guild, 88, 56, 34);
  return left;
}
export const BUILDINGS: Building[] = lay();
