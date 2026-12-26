/** Where the aeroplane's skin gives way to something else. Used by the game and by art/build.ts, so it draws nothing itself. */
import { SPAN, WALLS } from '../../sim/plane.ts';

/** The nose is all glass forward of this. */
export const GLASS = 8.7;
/** The gap in her belly that the bomb doors fill: how far along, half how wide, how high its edges are, and how far round from the bottom. */
export const WIDE = (40 * Math.PI) / 180;
export const BAY = { x0: WALLS.works[1], x1: WALLS.fore[0], half: Math.sin(WIDE) * SPAN.thick, y: -Math.cos(WIDE) * SPAN.thick };
