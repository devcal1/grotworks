import * as THREE from 'three/webgpu';
import { type Guise, worn } from '../../sim/guise.ts';
import type { Assets } from './assets.ts';

/**
 * Puts a goblin together: the face it was born with, whatever is on its head, and clothes or a diving
 * suit, dyed as its player chose, all in one mesh so that a goblin costs one drawing.
 */

/** The scale art/goblin.py stores shares of ink at. */
const INK_ROOM = 0.6;
/** How creases and hollows darken each of red, green and blue, as there. */
const CREASE = [0.55, 0.62, 0.5];
const HOLLOW = [0.62, 0.74, 0.58];
const CANVAS = '#a8854e';
const LEATHER = '#5a3626';
/** What of a diver's own skin a suit leaves to be seen. */
const BARE = /^(neck|head|jaw|(brow|lip|ear|eartip|lid|hand|thumb\d|index\d|middle\d|ring\d)_[rl])$/;
const ARMS = /^(arm|forearm|hand|thumb\d|index\d|middle\d|ring\d)_[rl]$/;

type Inks = [string, string, string];
interface Piece { from: THREE.BufferGeometry; inks?: Inks; only?: RegExp }

const linear = (hex: string) => new THREE.Color(hex).toArray();

/** Join pieces into one, mixing the inks of those that have any and leaving out what hangs on other bones. */
function join(pieces: Piece[], bones: string[]): THREE.BufferGeometry {
  const corners = pieces.reduce((n, { from }) => n + from.getAttribute('position').count, 0);
  const [position, normal] = [new Float32Array(corners * 3), new Float32Array(corners * 3)];
  const [tint, mat, joints, weights] = [0, 1, 2, 3].map(() => new Uint8Array(corners * 4)) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  const index = new Uint32Array(pieces.reduce((sum, { from }) => sum + from.index!.count, 0));
  let used = 0;
  let start = 0;
  for (const { from, inks, only } of pieces) {
    const get = (name: string) => from.getAttribute(name) as THREE.BufferAttribute;
    const many = get('position').count;
    position.set(get('position').array, start * 3);
    const n = get('normal');
    for (let i = 0, to = start * 3; i < many; i++) {
      normal[to++] = n.getX(i);
      normal[to++] = n.getY(i);
      normal[to++] = n.getZ(i);
    }
    for (const [to, name] of [[tint, '_tint'], [mat, '_mat'], [joints, 'skinIndex'], [weights, 'skinWeight']] as const) to.set(get(name).array, start * 4);
    if (inks) {
      const mixed = inks.map(linear);
      const [share, shade] = [get('_tint').array, get('_shade').array];
      for (let i = 0; i < many; i++) {
        const [hollow, crease] = [shade[i * 4]! / 255, shade[i * 4 + 1]! / 255];
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let k = 0; k < 3; k++) sum += (share[i * 4 + k]! / 255) ** 2 * mixed[k]![c]!;
          tint[(start + i) * 4 + c] = Math.sqrt(Math.min(1, (sum / INK_ROOM) * (1 - crease * CREASE[c]!) * (1 - hollow * HOLLOW[c]!))) * 255 + 0.5;
        }
      }
    }
    const wanted = only && bones.map((b) => only.test(b));
    const kept = (i: number) => {
      let part = 0;
      for (let k = 0; k < 4; k++) if (wanted![joints[(start + i) * 4 + k]!]) part += weights[(start + i) * 4 + k]!;
      return part > 127;
    };
    const { array } = from.index!;
    for (let i = 0; i < array.length; i += 3) {
      const a = array[i]!, b = array[i + 1]!, c = array[i + 2]!;
      if (wanted && !(kept(a) && kept(b) && kept(c))) continue;
      index[used++] = start + a;
      index[used++] = start + b;
      index[used++] = start + c;
    }
    start += many;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('_tint', new THREE.BufferAttribute(tint, 4, true));
  g.setAttribute('_mat', new THREE.BufferAttribute(mat, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
  g.setIndex(new THREE.BufferAttribute(index.slice(0, used), 1));
  return g;
}

/** Which parts to draw: all of it, or only the arms a player sees of itself. */
export type Whole = 'body' | 'arms';

/** One goblin as it is now, dressed or suited. Its skeleton is the caller's. */
export function dressed(assets: Assets, guise: Guise, bones: string[], suited: boolean, what: Whole): THREE.BufferGeometry {
  const g = worn(guise);
  const body = assets.goblins[g.face]!.parts;
  const skin: Inks = [g.skin.base, g.skin.light, g.skin.flush];
  const hands: Piece = { from: body.get('hands')!, only: what === 'arms' ? ARMS : undefined };
  const clothes: Piece[] = suited
    ? [{ from: assets.suit.get('suit')!, inks: [CANVAS, g.cloth.ink, LEATHER] }, { from: assets.suit.get('suit_kit')! }]
    : [{ from: body.get('cloth')!, inks: [g.cloth.ink, g.shirt.ink, g.shirt.stripe] }, { from: body.get('kit')! }];
  if (what === 'arms') return join([{ from: body.get('skin')!, inks: skin, only: ARMS }, hands, ...clothes.map((p) => ({ ...p, only: ARMS }))], bones);
  const top: Piece[] = [];
  if (g.top.mesh && !(suited && g.top.hat)) {
    const [inked, fixed] = [assets.heads.get(g.top.mesh), assets.heads.get(`${g.top.mesh}_kit`)];
    if (inked) top.push({ from: inked, inks: [g.hair.ink, g.cloth.ink, g.cloth.ink] });
    if (fixed) top.push({ from: fixed });
  }
  return join([{ from: body.get('skin')!, inks: skin, only: suited ? BARE : undefined }, hands, { from: body.get('face')! }, ...clothes, ...top], bones);
}

let empty: THREE.BufferGeometry | null = null;
/** A suit with nobody in it, and nobody's colours on it. */
export const emptySuit = (assets: Assets): THREE.BufferGeometry =>
  empty ??= join([{ from: assets.suit.get('suit')!, inks: [CANVAS, '#7d6238', LEATHER] }, { from: assets.suit.get('suit_kit')! }], []);
