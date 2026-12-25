import * as THREE from 'three/webgpu';
import { GAP, opening, THICK } from '../../sim/level.ts';
import { BLOCK, BULWARK, DECKS, ENDS, FLOAT, HAWSE, KEEL, LADDER, NEST, PINS, PORT, RAIL, SHEER, SHIP } from '../../sim/ship.ts';
import { stowed } from './battery.ts';
import { buildLadders } from './quarters.ts';
import { BRASS, IRON, type Rect, Timber, WOOD } from './timber.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

export interface Livery { side: string; stripe: string; low: string; inside: string; deck: string; trim: string; sail: string; /** An old wreck mended with whatever came to hand? */ patched?: boolean }
export const OURS: Livery = { side: '#6a4c34', stripe: '#8a6238', low: '#3f342e', inside: '#5d493a', deck: '#8a7052', trim: '#7d5a3a', sail: '#9a8a68', patched: true };
/** Tidy, painted and smug. */
export const THEIRS: Livery = { side: '#d9dccf', stripe: '#a8322a', low: '#2f6a4c', inside: '#b8bba8', deck: '#c2a878', trim: '#d0a23c', sail: '#efece0' };

const { low, gun, top, wheel } = DECKS;
/** Where the hull's outer boards lie beyond the inner ones, and how high she is behind the main deck. */
const SKIN = 0.16;
const POOP = wheel + BULWARK;
/** Her length as the boards run, just short of the ends, where her width falls to nothing. */
const [AFT, FORE] = [ENDS.aft + 0.02, ENDS.fore - 0.02];

/**
 * A sailing ship in plain shapes, in the coordinates of `ship.ts`: everything about her that does not move. The rest is in rigging.ts.
 * With `armed` her ports are holes and her guns are left out, for battery.ts to draw. Finished in R7.
 */
export function buildShip(seed: number, look: Livery, armed = false): THREE.BufferGeometry {
  const t = new Timber(seed);
  const big = { wide: [0.3, 0.45] as [number, number], long: [2, 4.2] as [number, number] };
  // Longer ones than this show daylight behind them amidships, where she swells.
  const bent = { ...big, long: [1.4, 2.6] as [number, number] };
  // Boards are flat, so on the outside of a bend they have to be short.
  const short = { wide: [0.26, 0.4] as [number, number], long: [0.6, 1.3] as [number, number] };

  const ports: Rect[] = armed ? SHIP.cannons.filter((c) => c.z > 0).map(({ x }) => ({ u0: x - PORT.half, u1: x + PORT.half, v0: PORT.sill, v1: PORT.top })) : [];
  // Her sides, inside and out, higher behind the main deck. Then the flat stern.
  for (const side of [-1, 1]) for (const [u0, u1, v1] of [[AFT, -5, POOP], [-5, FORE, top + BULWARK]] as const) {
    const at = (out: number) => (u: number, v: number, sunk: number) => v3(u, v, side * Math.max(0, SHEER.halfAt(Math.min(Math.max(u, AFT), FORE), v) + out * (SKIN - sunk) + (out ? 0 : sunk)));
    // Long planks where she is nearly straight, and short ones round her bow.
    const spans = u0 === AFT ? [[AFT - SKIN, u1, { ...short, long: [1, 2.2] as [number, number] }]] as const : [[u0, 5.0, bent], [5.0, 8.2, { ...short, long: [0.9, 1.6] as [number, number] }], [8.2, u1, { ...short, long: [0.28, 0.5] as [number, number] }]] as const;
    for (const [a, b, boards] of spans) t.curve(at(1), { u0: a, u1: b, v0: KEEL + 0.05, v1 }, ports.filter((p) => p.u0 > a && p.u1 < b), (_, v) => (v < FLOAT ? look.low : v > top - 0.3 && v < top + 0.3 ? look.stripe : look.side), boards);
    t.curve(at(0), { u0, u1, v0: low - 0.1, v1 }, ports.filter((p) => p.u0 > u0 && p.u1 < u1), () => look.inside, big);
    // A cap along her solid side, then posts and a rail, open between so that the sea shows through.
    const edge = (x: number, y: number) => v3(x, y, side * (SHEER.halfAt(x, v1) + SKIN / 2));
    const [odd, high] = [look.patched ? 1 : 0, v1 + RAIL - top - BULWARK];
    for (let x = u0, i = 0; x < u1 - 0.05; x += 0.8, i++) {
      const next = Math.min(x + 0.82, u1);
      const [a, b] = [edge(x, v1 + 0.02), edge(next, v1 + 0.02)];
      t.beam(a.clone().lerp(b, 0.5), b.clone().sub(a), v3(0, 1, 0), [a.distanceTo(b) + 0.03, 0.06, 0.28], look.trim);
      // A core between her inner and outer boards, so that no daylight comes through the cracks.
      const down = v3(0, 0.16, 0);
      t.beam(a.clone().lerp(b, 0.5).sub(down), b.clone().sub(a), v3(0, 1, 0), [a.distanceTo(b) + 0.03, 0.32, 0.07], look.inside);
      if (i % 2) continue;
      // Ours leans every way, and some of it was never meant to be a post.
      const foot = edge(x + 0.05, v1);
      const head = edge(Math.min(x + 0.05 + t.random(-0.09, 0.09) * odd, FORE), high + t.random(-0.03, 0.05) * odd);
      t.beam(foot.clone().lerp(head, 0.5), head.clone().sub(foot), v3(1, 0, 0), [head.distanceTo(foot) + 0.04, 0.09, 0.09], odd && t.random() < 0.3 ? '#a39678' : look.trim);
    }
    for (let x = u0, i = 0; x < u1 - 0.05; x += 1.6, i++) {
      const far = Math.min(x + 1.66, u1);
      for (let from = x; from < far - 0.05; from += 0.83) {
        const lift = odd * (i % 2 ? 0.035 : -0.01);
        const [a, b] = [edge(from, high + lift), edge(Math.min(from + 0.85, far), high + lift)];
        t.beam(a.clone().lerp(b, 0.5), b.clone().sub(a), v3(0, 1, 0), [a.distanceTo(b) + 0.03, 0.07, 0.13], odd ? ['#7d5a3a', '#6b5a48', '#94744a', '#5f4a3a'][(i * 7 + side + 1) % 4]! : look.trim);
      }
      // Where two lengths meet, a goblin has wound rope round them.
      if (odd && i && t.random() < 0.7) {
        const at = edge(x, high);
        for (let k = -1; k <= 1; k++) t.shape(new THREE.TorusGeometry(0.075, 0.02, 6, 12), place(at.x + k * 0.04, at.y, at.z, 0, Math.PI / 2), '#a08c62', WOOD, 0.4);
      }
    }
  }
  t.curve((u, v, sunk) => v3(AFT - SKIN + sunk, v, u * (SHEER.halfAt(AFT, v) + SKIN + 0.03)), { u0: -1, u1: 1, v0: KEEL + 0.05, v1: POOP }, [], (_, v) => (v > top - 0.3 && v < top + 0.3 ? look.stripe : look.side), { wide: [0.3, 0.45], long: [0.5, 1] });

  /** A deck or a ceiling out to her sides. Across her, `v` is a share of her width there. */
  const flat = (x0: number, x1: number, y: number, up: 1 | -1, colour: string, holes: { x: number; z: number }[] = []) => t.curve(
    (u, v, sunk) => v3(u, y - up * sunk, v * SHEER.halfAt(u, y)), { u0: x0, u1: x1, v0: -1, v1: 1 },
    holes.map(({ x, z }): Rect => ({ u0: x - GAP, u1: x + GAP, v0: (z - GAP) / SHEER.halfAt(x, y), v1: (z + GAP) / SHEER.halfAt(x, y) })), () => colour, { wide: [0.075, 0.11], long: [1.6, 3.6] },
  );
  const [down, aft, fore] = SHIP.ladders as [typeof SHIP.ladders[number], typeof SHIP.ladders[number], typeof SHIP.ladders[number]];
  flat(-6, 7.6, low, 1, look.inside);
  flat(-6, 7.6, gun - THICK, -1, look.inside, [down]);
  flat(-10.6, 9.4, gun, 1, look.deck, [down]);
  flat(-10.6, 9.4, top - THICK, -1, look.inside, [aft, fore]);
  flat(AFT, 11.2, top, 1, look.deck, [aft, fore]);
  flat(AFT, -5, wheel - THICK, -1, look.inside);
  flat(AFT, -5, wheel, 1, look.deck);

  /** A wall across her, cut to her sides, and running a little into the decks so that no light gets by. */
  const wall = (x: number, faces: 1 | -1, y0: number, y1: number, doors: Rect[] = []) => t.curve(
    (u, v, sunk) => v3(x - faces * sunk, v, THREE.MathUtils.clamp(u, -SHEER.halfAt(x, v), SHEER.halfAt(x, v))),
    { u0: -SHEER.halfAt(x, y1), u1: SHEER.halfAt(x, y1), v0: y0 - 0.05, v1: y1 + 0.05 }, doors, () => look.inside, { wide: [0.26, 0.4], long: [1.2, 2.6] },
  );
  const door = SHIP.hatches[0]!;
  const way = (y: number): Rect => ({ u0: door.z0, u1: door.z1, v0: y + door.y0 - gun, v1: y + door.y1 - gun });
  wall(-6, 1, low, gun - THICK);
  wall(7.6, -1, low, gun - THICK);
  wall(9.4, -1, gun, top - THICK);
  for (const [y0, y1] of [[gun, top - THICK], [top, wheel - THICK]] as const) {
    wall(-10.6, 1, y0, y1);
    wall(-5, 1, y0, y1, [way(y0)]);
    wall(-5.3, -1, y0, y1, [way(y0)]);
  }
  wall(-10.6, 1, wheel, POOP);
  wall(11, -1, top, top + BULWARK);
  t.beam(v3(AFT, wheel + RAIL - top, 0), v3(0, 0, 1), v3(0, 1, 0), [SHEER.halfAt(AFT, wheel) * 2 + 0.3, 0.08, 0.14], look.trim);
  for (const z of [-1.6, -0.55, 0.55, 1.6]) t.beam(v3(AFT, wheel + 0.42, z), v3(look.patched ? t.random(-0.1, 0.1) : 0, 1, 0), v3(1, 0, 0), [0.66, 0.09, 0.09], look.trim);
  if (look.patched) patch(t);
  t.beam(v3(-5, wheel - THICK / 2, 0), v3(0, 0, 1), v3(0, 1, 0), [SHEER.halfAt(-5, wheel) * 2, THICK + 0.04, 0.12], look.trim);

  // The mast and its nest.
  const { x: mx } = SHIP.mast;
  t.shape(new THREE.CylinderGeometry(0.13, 0.19, NEST + 2.4 - low, 16), place(mx, (NEST + 2.4 + low) / 2, 0), look.trim, WOOD, 0.4);
  t.planks({ at: v3(0, NEST, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), out: v3(0, 1, 0) }, { u0: 0.9, u1: 2.4, v0: -0.75, v1: 0.75 }, [], look.deck);
  t.planks({ at: v3(0, NEST - THICK, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), out: v3(0, -1, 0) }, { u0: 0.9, u1: 2.4, v0: -0.75, v1: 0.75 }, [], look.trim);
  for (const y of [NEST + 0.3, NEST + 0.6]) {
    for (const z of [-0.79, 0.79]) t.beam(v3(1.61, y, z), v3(1, 0, 0), v3(0, 1, 0), [1.6, 0.09, 0.06], look.trim);
    t.beam(v3(0.86, y, 0), v3(0, 0, 1), v3(0, 1, 0), [1.6, 0.09, 0.06], look.trim);
  }
  for (const [x, z] of [[0.86, -0.79], [0.86, 0.79], [2.38, -0.79], [2.38, 0.79]] as const) t.beam(v3(x, NEST + 0.3, z), v3(0, 1, 0), v3(1, 0, 0), [0.66, 0.07, 0.07], look.trim);
  // Ropes that hold it up, and the pole at her bow.
  const rope = (a: THREE.Vector3, b: THREE.Vector3) => t.shape(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.028, 6), new THREE.Matrix4(), '#a08c62', WOOD, 0.4);
  const head = v3(mx, NEST - 0.3, 0);
  for (const s of [-1, 1]) for (const x of [-2.6, 0.2, 5.4]) rope(v3(x, RAIL, s * (SHEER.halfAt(x, RAIL) + 0.08)), head);
  const tip = v3(14.4, RAIL + 1.7, 0);
  t.beam(v3(12.5, RAIL + 0.9, 0), v3(3.8, 1.6, 0), v3(0, 1, 0), [4.4, 0.2, 0.2], look.trim);
  rope(tip, v3(mx, NEST + 1.7, 0));
  rope(v3(-10.9, wheel + RAIL - top, 0), v3(mx, NEST + 1.7, 0));

  // What the wheel turns on, the harpoon gun, the table in the cabin.
  t.block([-7.35, wheel, -0.12], [-7.1, wheel + 0.85, 0.12], look.trim);
  t.shape(new THREE.CylinderGeometry(0.11, 0.17, 0.62, 12), place(9.45, top + 0.31, 0), look.trim, WOOD, 0.5);
  t.block([-10.05, top + 0.74, -0.8], [-9.15, top + 0.8, 0.8], look.trim);
  for (const x of [-9.95, -9.25]) for (const z of [-0.7, 0.7]) t.block([x - 0.04, top, z - 0.04], [x + 0.04, top + 0.74, z + 0.04], look.trim);

  diving(t, look);

  // Rails with pins in, where the sail's ropes are made fast.
  for (const side of [-1, 1]) {
    const [x, z] = [PINS.x, side * PINS.z];
    for (const dx of [-0.38, 0.38]) t.block([x + dx - 0.05, top, z - 0.05], [x + dx + 0.05, top + 0.72, z + 0.05], look.trim);
    t.block([x - 0.46, top + 0.7, z - 0.08], [x + 0.46, top + 0.78, z + 0.08], look.trim);
    for (let i = -1; i <= 1; i++) {
      t.shape(new THREE.CylinderGeometry(0.022, 0.016, 0.36, 8), place(x + i * 0.24, top + 0.76, z), look.deck, WOOD, 0.6);
      for (let k = 0; k < 3; k++) t.shape(new THREE.TorusGeometry(0.07 + k * 0.008, 0.016, 6, 14).scale(0.8, 1.5, 1), place(x + i * 0.24, top + 0.55 - k * 0.03, z - side * (0.1 + k * 0.012)), '#a08c62', WOOD, 0.4);
    }
  }

  if (!armed) stowed(t, look.trim, look.deck);
  // Frames round the ports, through the thickness of her side.
  else for (const { x, z } of SHIP.cannons) {
    const s = Math.sign(z);
    const [inner, outer] = [Math.min(...[PORT.sill, PORT.top].map((y) => SHEER.halfAt(x, y))) - 0.03, Math.max(...[PORT.sill, PORT.top].map((y) => SHEER.halfAt(x, y))) + SKIN + 0.02];
    const [z0, z1] = s > 0 ? [inner, outer] : [-outer, -inner];
    for (const y of [PORT.sill, PORT.top]) t.block([x - PORT.half - 0.06, y - 0.05, z0], [x + PORT.half + 0.06, y + 0.05, z1], look.trim);
    for (const dx of [-PORT.half, PORT.half]) t.block([x + dx - 0.05, PORT.sill, z0], [x + dx + 0.05, PORT.top, z1], look.trim);
  }
  // Harpoons on the fore bulkhead.
  for (let i = 0; i < 2; i++) {
    const y = gun + 0.95 + i * 0.28;
    t.shape(new THREE.CylinderGeometry(0.022, 0.026, 1.1, 10), place(9.24, y, -1.05, Math.PI / 2), '#96784f', WOOD, 0.6);
    t.shape(new THREE.ConeGeometry(0.05, 0.24, 8), place(9.24, y, -0.4, Math.PI / 2), '#8d8c96', IRON, 0.9);
    for (const z of [-1.4, -0.75]) t.block([9.2, y - 0.09, z - 0.03], [9.4, y - 0.03, z + 0.03], look.trim);
  }
  // What the guns eat.
  for (const b of SHIP.boxes) {
    const [x, z] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
    if (b.kind === 'powder') for (const dx of [-0.66, 0, 0.66]) for (const dz of [-0.25, 0.25]) t.shape(new THREE.CylinderGeometry(0.22, 0.22, 0.55, 16), place(x + dx, b.y0 + 0.28 + (dz > 0 ? 0.3 : 0), z + dz), '#6e5238', WOOD, 0.4);
    if (b.kind === 'shot') for (let i = 0; i < 30; i++) t.shape(new THREE.SphereGeometry(0.12, 12, 9), place(x - 0.56 + (i % 6) * 0.22, b.y0 + 0.12 + Math.floor(i / 18) * 0.2, z - 0.32 + (Math.floor(i / 6) % 3) * 0.3), '#33323a', IRON, 0.5);
    if (b.kind === 'pump') {
      t.shape(new THREE.CylinderGeometry(0.2, 0.24, 0.85, 16), place(x, b.y0 + 0.42, z), '#8f6330', BRASS, 0.5);
      t.shape(new THREE.CylinderGeometry(0.07, 0.07, -low + gun - 0.9, 12), place(x + 0.16, (b.y0 + 0.8 + gun) / 2, z), '#33323a', IRON, 0.5);
    }
  }
  // The post her bell hangs on.
  const { bell } = SHIP;
  t.beam(v3(bell.x + 0.02, bell.y + 0.2, bell.z), v3(1, 0, 0), v3(0, 1, 0), [0.3, 0.06, 0.08], look.trim);
  t.shape(new THREE.SphereGeometry(0.15, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.4, 1), place(bell.x + 0.12, bell.y - 0.06, bell.z), '#c08a3a', BRASS, 0.7);
  t.shape(new THREE.TorusGeometry(0.15, 0.018, 8, 24), place(bell.x + 0.12, bell.y - 0.06, bell.z, Math.PI / 2), '#a8742f', BRASS, 0.8);
  // Ballast stones, where they are out of the way.
  for (let i = 0; i < 16; i++) t.shape(new THREE.DodecahedronGeometry(0.2 + t.random(0, 0.12)), place(6.4 + t.random(0, 0.9), low + 0.12, t.random(-1.6, 1.6), i, i * 2, i * 3), '#55525a', WOOD, 0.2);
  return t.geometry();
}

/** Goblin repairs to her sides: boards at every angle, a sheet of iron, a cupboard door and a frying pan. */
function patch(t: Timber): void {
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const x = -9.5 + i * 2.05 + t.random(-0.5, 0.5);
    const y = t.random(0.75, 1.85);
    const out = (dx: number) => v3(x + dx, y, side * (SHEER.halfAt(x + dx, y) + SKIN + 0.035));
    const along = out(0.4).sub(out(-0.4)).normalize();
    const face = v3(0, 1, 0).cross(along).normalize();
    const iron = i % 4 === 2;
    // Not over a gun port.
    if (SHIP.cannons.some((c) => Math.abs(c.x - x) < PORT.half + 0.75)) continue;
    for (let k = 0; k < (iron ? 1 : 2 + (i % 2)); k++) {
      const turn = t.random(-0.35, 0.35) + (k ? 0.5 * (-1) ** k : 0);
      const way = along.clone().applyAxisAngle(face, turn);
      const at = out(0).add(v3(0, (k - 1) * 0.16, 0)).addScaledVector(face, Math.sign(face.z) * side * k * 0.03);
      t.beam(at, way, face, iron ? [0.85, 0.05, 0.7] : [t.random(0.8, 1.3), 0.05, 0.2], iron ? '#5a4a42' : ['#8a7354', '#54708a', '#7a4238', '#96855e'][(i + k) % 4]!, iron ? { finish: IRON } : {});
    }
  }
  // The frying pan, over a hole by the cabin door.
  const { z } = SHIP.bell;
  t.shape(new THREE.CylinderGeometry(0.2, 0.17, 0.05, 20), place(-4.97, top + 1.3, z - 0.95, 0, 0, Math.PI / 2), '#33323a', IRON, 0.5);
  t.beam(v3(-4.96, top + 0.98, z - 0.9), v3(0, 1, -0.15), v3(1, 0, 0), [0.34, 0.03, 0.05], '#33323a', { finish: IRON });
}

/** The black flag, sewn by someone who had been told what a skull looks like. */
export function blackFlag(t: Timber, x: number, y: number): void {
  const cloth = '#1d1a20';
  const wave = (u: number) => Math.sin(u * 4.2) * 0.07 * u;
  for (let i = 0; i < 9; i++) {
    const u = 0.08 + i * 0.16;
    // Its far end has been in the wind for years.
    const torn = i > 6 ? t.random(0.1, 0.35) : 0;
    t.block([x - u - 0.09, y + torn, wave(u) - 0.012], [x - u + 0.08, y + 0.86 - torn * 0.4, wave(u) + 0.012], cloth);
  }
  const bone = '#d8d0b4';
  const at = 0.62;
  for (const s of [-1, 1]) {
    const z = wave(at) + s * 0.03;
    const dot = (dx: number, dy: number, w: number, h: number, colour: string, up = 0) => t.shape(new THREE.SphereGeometry(1, 14, 10).scale(w, h, 0.02), place(x - at + dx, y + dy, z + s * up), colour, WOOD, 0.1);
    dot(0, 0.54, 0.17, 0.15, bone);
    dot(0.01, 0.39, 0.1, 0.07, bone);
    dot(-0.07, 0.54, 0.045, 0.05, cloth, 0.014);
    dot(0.07, 0.52, 0.055, 0.04, cloth, 0.014);
    // Ears. It is one of theirs.
    for (const e of [-1, 1]) t.beam(v3(x - at + e * 0.24, y + 0.6, z), v3(e, 0.35, 0), v3(0, 0, 1), [0.24, 0.02, 0.07], bone);
    for (const e of [-1, 1]) t.beam(v3(x - at, y + 0.2, z), v3(1, e * 0.4, 0), v3(0, 0, 1), [0.56, 0.02, 0.05], bone);
  }
}

/** Her ladders, and linings for the holes they come up through. */
/** What a crew needs over a wreck, all but what turns: a rope ladder down one side, an arm over the other, and somewhere to wind the cable. */
function diving(t: Timber, look: Livery): void {
  // The ladder goes over the rail, down her side and well under water.
  const side = Math.sign(LADDER.z);
  const at = (y: number, dx = 0) => v3(LADDER.x + dx, y, y > RAIL ? side * (SHEER.halfAt(LADDER.x, RAIL) + 0.05) : side * (SHEER.halfAt(LADDER.x, Math.max(y, FLOAT)) + SKIN + 0.1));
  const foot = LADDER.foot.y - 0.9;
  for (const dx of [-0.24, 0.24]) {
    const down = Array.from({ length: 9 }, (_, i) => at(RAIL + 0.1 + ((foot - RAIL - 0.1) * i) / 8, dx));
    t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(LADDER.x + dx, top + 0.45, side * (SHEER.halfAt(LADDER.x, RAIL) - 0.16)), ...down]), 40, 0.024, 6), new THREE.Matrix4(), '#b89a64', WOOD, 0.4);
  }
  for (let y = RAIL - 0.25, i = 0; y > foot; y -= 0.31, i++) t.beam(at(y), v3(1, look.patched ? t.random(-0.05, 0.05) : 0, 0), v3(0, 1, 0), [0.6, 0.045, 0.075], ['#96784f', '#a08c62', '#7d6246'][i % 3]!);

  // A post at the rail, an arm out over the sea with a wheel at its end, and a strut to hold that up.
  const { winch, windlass } = SHIP;
  const foothold = v3(BLOCK.x, top, SHEER.halfAt(BLOCK.x, top) - 0.24);
  const head = v3(BLOCK.x, BLOCK.y + 0.3, foothold.z);
  const end = v3(BLOCK.x, BLOCK.y + 0.24, BLOCK.z + 0.16);
  t.beam(foothold.clone().lerp(head, 0.5), v3(0, 1, 0), v3(1, 0, 0), [head.y - top + 0.2, 0.17, 0.17], look.trim);
  t.beam(head.clone().lerp(end, 0.5).setZ((head.z + end.z) / 2 - 0.12), end.clone().sub(head), v3(0, 1, 0), [end.distanceTo(head) + 0.3, 0.15, 0.13], look.trim);
  const strut = [v3(BLOCK.x, top + 1.15, foothold.z), v3(BLOCK.x, BLOCK.y + 0.18, BLOCK.z - 0.35)] as const;
  t.beam(strut[0].clone().lerp(strut[1], 0.5), strut[1].clone().sub(strut[0]), v3(1, 0, 0), [strut[0].distanceTo(strut[1]), 0.1, 0.1], look.trim);
  t.shape(new THREE.TorusGeometry(0.11, 0.04, 8, 20), place(BLOCK.x, BLOCK.y, BLOCK.z, 0, Math.PI / 2), '#8f6330', BRASS, 0.6);
  for (const s of [-1, 1]) t.block([BLOCK.x + s * 0.07 - 0.018, BLOCK.y - 0.15, BLOCK.z - 0.09], [BLOCK.x + s * 0.07 + 0.018, BLOCK.y + 0.24, BLOCK.z + 0.09], '#34333b', IRON);
  // The winch's cheeks, and its rope up to the arm.
  for (const s of [-1, 1]) t.beam(v3(winch.x + s * 0.27, top + 0.4, winch.z), v3(0, 1, 0), v3(1, 0, 0), [0.8, 0.07, 0.36], '#5f4836');
  t.block([winch.x - 0.36, top, winch.z - 0.3], [winch.x + 0.36, top + 0.05, winch.z + 0.3], '#34333b', IRON);
  t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(winch.x, winch.y - 0.02, winch.z + 0.17), v3(winch.x, BLOCK.y - 0.35, foothold.z - 0.16), v3(winch.x, BLOCK.y + 0.1, BLOCK.z - 0.12)]), 16, 0.026, 6), new THREE.Matrix4(), '#d9b878', WOOD, 0.3);

  // The windlass: two stout posts, with knees before them, and a hole in the bow for the cable.
  for (const s of [-1, 1]) {
    t.beam(v3(windlass.x, top + 0.42, s * 0.78), v3(0, 1, 0), v3(1, 0, 0), [0.88, 0.22, 0.16], look.trim);
    t.beam(v3(windlass.x + 0.27, top + 0.2, s * 0.78), v3(-0.8, 1, 0), v3(0, 0, 1), [0.6, 0.13, 0.13], look.trim);
    t.shape(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 14), place(windlass.x, windlass.y, s * 0.87, Math.PI / 2), '#8f6330', BRASS, 0.6);
  }
  t.shape(new THREE.TorusGeometry(0.13, 0.05, 8, 20), place(HAWSE + 0.14, top + 0.3, 0.62, 0, 0.95), '#34333b', IRON, 0.6);
}

export function shipLadders(painted: THREE.Material): THREE.Mesh {
  const holes = SHIP.ladders.slice(1, 3).map((l) => opening([1, 1], l, top));
  return buildLadders({ ladders: SHIP.ladders, openings: [...SHIP.openings, ...holes] }, painted);
}

