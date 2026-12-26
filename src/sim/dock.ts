/**
 * The dock all three missions set out from and come home to. It lies far off at x past ASHORE, in the
 * coordinates of whichever vessel the crew has chosen, so nobody has to change coordinates to board.
 *
 *   boathouse                  | sailing wing                    | flying wing
 *   dive board                 archway          race board       archway          raid board
 *   ........ plank ............|........................ plank ...|........................ plank ...
 *            the sub                                   the ship                          the aeroplane
 *                                             the gnomes                                 on a cliff
 */
import { type Box, box, standing } from './boxes.ts';

export type MissionKind = 'dive' | 'race' | 'raid';
export const MISSIONS: MissionKind[] = ['dive', 'race', 'raid'];

/** Where a vessel lies, the notes on its board, and the end of its gangplank. */
export interface Berth { x: number; notes: { x: number; y: number; z: number }[]; plank: { x: number; y: number; z: number } }

export const DOCK = { x: 200, x0: 193.6, x1: 206.4, z0: -3.4, z1: 3.4, plank: 202 };
/** The sailing wing carries on eastwards along the same quay. Its gangplank barely climbs, for the ship lies low. */
export const WING = { x: 218, x0: 206.7, x1: 231.5, plank: 226, steps: 9, tread: 0.42, rise: 0.056 };
/** How high its end is. */
export const GANGWAY = WING.steps * WING.rise;
/** The flying wing carries on again, to where the land stops. She stands high on her wheels, so its steps are steep. */
export const FIELD = { x: 243, x0: 231.8, x1: 256.6, plank: 251, steps: 11, tread: 0.42, rise: 0.24 };
/** The way from each to the next. */
export const ARCH = { z0: -0.9, z1: 1.9, top: 2.9 };

export const BERTHS: Record<MissionKind, Berth> = {
  dive: {
    x: DOCK.x,
    notes: [-0.95, 0, 0.95].map((x) => ({ x: DOCK.x + x, y: 1.25, z: DOCK.z0 + 0.04 })),
    plank: { x: DOCK.plank, y: 1.9, z: DOCK.z1 + 4.1 },
  },
  race: {
    x: WING.x,
    notes: [{ x: WING.x, y: 1.25, z: DOCK.z0 + 0.04 }],
    plank: { x: WING.plank, y: GANGWAY + 0.6, z: DOCK.z1 + WING.steps * WING.tread + 0.3 },
  },
  raid: {
    x: FIELD.x,
    notes: [-0.95, 0, 0.95].map((x) => ({ x: FIELD.x + x, y: 1.25, z: DOCK.z0 + 0.04 })),
    plank: { x: FIELD.plank, y: FIELD.steps * FIELD.rise + 0.6, z: DOCK.z1 + FIELD.steps * FIELD.tread + 0.3 },
  },
};

/** On the boathouse wall, for choosing what to look like. `y` is its middle. */
export const MIRROR = { x: DOCK.x - 3.8, y: 1.02, z: DOCK.z0 + 0.06, wide: 0.62, high: 1.5 };

/** Mungo's wall, at the end of the boathouse away from the archway: where each of his wares hangs, in the order of WARES. */
export const STALL = [1.62, 0.78].flatMap((y) => [-0.35, -1.13, -1.91].map((z) => ({ x: DOCK.x0 + 0.05, y, z })));

export const GATHER = [0, 1, 2, 3].map((i) => ({ x: DOCK.x - 1.8 + i * 1.2, y: 0, z: 1.6 - (i % 2) * 0.7, yaw: 0 }));

/** Is this goblin, who is ashore, on the quay itself rather than out along a gangplank? */
export const onQuay = (p: { z: number }) => p.z < DOCK.z1;

const { x0, x1, z0, z1, plank } = DOCK;
/** The way through the wall at the end of one wing, which begins at `from`. */
const archway = (from: number, to: number): Box[] => [
  box('quay', from, -0.4, z0, to, 0, z1),
  box('quay', from, 0, z0, to, 4, ARCH.z0),
  box('quay', from, 0, ARCH.z1, to, 4, z1),
  box('quay', from, ARCH.top, ARCH.z0, to, 4, ARCH.z1),
];
/** Steps up to a vessel, roped at both sides and at the end. */
const gangway = ({ plank, steps, tread, rise }: typeof FIELD): Box[] => {
  const long = steps * tread;
  const high = steps * rise + 1.5;
  return [
    ...Array.from({ length: steps }, (_, i) => box('plank', plank - 0.55, -0.3, z1 + i * tread, plank + 0.55, rise * (i + 1), z1 + (i + 1) * tread)),
    box('rope', plank - 0.65, 0, z1, plank - 0.55, high, z1 + long + 0.1),
    box('rope', plank + 0.55, 0, z1, plank + 0.65, high, z1 + long + 0.1),
    box('rope', plank - 0.65, 0, z1 + long, plank + 0.65, high, z1 + long + 0.1),
  ];
};

const SHORE: Box[] = [
  // The boathouse floor, its walls, rope along the edge, and a gangplank up to the sub's back.
  box('quay', x0, -0.4, z0, x1, 0, z1),
  box('quay', x0, 0, z0 - 0.3, x1, 4, z0),
  box('quay', x0 - 0.3, 0, z0, x0, 4, z1),
  box('rope', x0, 0, z1 - 0.1, plank - 0.65, 1.1, z1),
  box('rope', plank + 0.65, 0, z1 - 0.1, x1, 1.1, z1),
  ...Array.from({ length: 6 }, (_, i) => box('plank', plank - 0.55, -0.3, z1 + i * 0.6, plank + 0.55, 0.2 * (i + 1), z1 + (i + 1) * 0.6)),
  box('rope', plank - 0.65, 0, z1, plank - 0.55, 2.4, z1 + 3.7),
  box('rope', plank + 0.55, 0, z1, plank + 0.65, 2.4, z1 + 3.7),
  box('rope', plank - 0.65, 0, z1 + 3.6, plank + 0.65, 2.4, z1 + 3.7),
  standing('barrel', x0 + 0.6, 0, -2.7, 0.62, 0.85, 0.62),
  standing('barrel', x0 + 1.3, 0, -2.9, 0.62, 0.85, 0.62),
  standing('crate', x1 - 0.8, 0, -2.6, 1.1, 0.9, 1.1),
  standing('crate', x1 - 0.75, 0.9, -2.65, 0.6, 0.5, 0.6),
  standing('crate', x1 - 2.1, 0, -2.85, 0.8, 0.8, 0.8),

  // The wall between, with its archway.
  ...archway(x1, WING.x0),

  // The sailing wing, the same again.
  box('quay', WING.x0, -0.4, z0, WING.x1, 0, z1),
  box('quay', WING.x0, 0, z0 - 0.3, WING.x1, 4, z0),
  box('rope', WING.x0, 0, z1 - 0.1, WING.plank - 0.65, 1.1, z1),
  box('rope', WING.plank + 0.65, 0, z1 - 0.1, WING.x1, 1.1, z1),
  ...gangway(WING),
  standing('barrel', WING.x1 - 0.6, 0, -2.8, 0.62, 0.85, 0.62),
  standing('barrel', WING.x1 - 1.3, 0, -2.95, 0.62, 0.85, 0.62),
  standing('crate', WING.x0 + 0.8, 0, -2.7, 1.1, 0.9, 1.1),
  // What stands along its wall, as art/wing.py made it: crab pots, a boat on trestles, a chest, the cup, a sail being mended, and the gnomes' fence.
  box('quay', 209.1, 0, z0, 211.3, 0.55, -2.6),
  box('quay', 212.35, 0, z0, 215.45, 1.2, -1.85),
  box('quay', 219.7, 0, z0, 220.5, 0.5, -2.75),
  box('quay', 220.6, 0, z0, 221.6, 1.76, -2.8),
  box('quay', 222.0, 0, z0, 225.1, 0.98, -2.1),
  box('quay', 227.35, 0, z0, 229.55, 0.8, -2.05),
  // Bollards.
  ...[212.6, 221.9, 229.6].map((x) => standing('quay', x, 0, 2.85, 0.4, 0.56, 0.4)),

  // The flying wing.
  ...archway(WING.x1, FIELD.x0),
  box('quay', FIELD.x0, -0.4, z0, FIELD.x1, 0, z1),
  box('quay', FIELD.x0, 0, z0 - 0.3, FIELD.x1, 4, z0),
  box('quay', FIELD.x1, 0, z0, FIELD.x1 + 0.3, 4, z1),
  box('rope', FIELD.x0, 0, z1 - 0.1, FIELD.plank - 0.65, 1.1, z1),
  box('rope', FIELD.plank + 0.65, 0, z1 - 0.1, FIELD.x1, 1.1, z1),
  ...gangway(FIELD),
  standing('crate', FIELD.x0 + 0.9, 0, -2.7, 1.1, 0.9, 1.1),
  standing('crate', FIELD.x0 + 2.1, 0, -2.85, 0.8, 0.8, 0.8),
  standing('barrel', FIELD.x1 - 0.7, 0, -2.8, 0.62, 0.85, 0.62),
  standing('barrel', FIELD.x1 - 1.4, 0, -2.95, 0.62, 0.85, 0.62),
];

/** The dock as it is for the crew of one mission: every other vessel's gangplank is roped off. */
export function shoreFor(mission: MissionKind): Box[] {
  return [...SHORE, ...MISSIONS.filter((m) => m !== mission).map((m) => BERTHS[m].plank.x).map((x) => box('rope', x - 0.65, 0, z1 - 0.1, x + 0.65, 1.1, z1))];
}
