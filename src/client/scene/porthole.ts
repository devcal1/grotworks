import * as THREE from 'three/webgpu';
import {
  abs, attribute, Break, cameraPosition, color, exp, float, floor, Fn, fract, If, length, Loop, max, mix, positionLocal, positionWorld, screenUV, sin, smoothstep, texture, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { GIANT, GRID, tops } from '../../sim/seafloor.ts';
import { type Craft, depthOf, MIDDLE } from '../../sim/craft.ts';
import type { Mount } from '../../sim/hull.ts';
import type { Lampjaw } from '../../sim/pack.ts';
import type { Hunter } from '../../sim/hunter.ts';
import type { Creature, Species } from '../../sim/wildlife.ts';
import { bearing, type Bearing } from './beast.ts';
import type { Colossus } from '../../sim/giant.ts';
import { apparent, bowed, FRAME, gloaming, opened, reckon } from './giant.ts';
import { ease } from './ease.ts';
import { calmed, doing } from '../../sim/geysers.ts';
import { CHORES, choresOf, GEYSERS, KETTLES } from '../../sim/sites.ts';
import { HELM } from '../../sim/level.ts';
import { bowGlass } from './bow.ts';
import { noiseTexture } from './noise.ts';
import { burns, FLARE, shock } from './lures.ts';
import type { Lure } from '../../sim/lures.ts';
import { DIM, swum } from './swimmers.ts';

type Scalar = THREE.Node<'float'>;
type Pair = THREE.Node<'vec2'>;
type Colour = THREE.Node<'vec3'>;

/** How far behind the wall's inner surface the glass sits. */
const SET_BACK = 0.13;

/** One clock for every window, so they all look out on the same sea. */
const time = uniform(0);
/** The middle of the hull in the world, and which way it points. */
const where = uniform(new THREE.Vector3());
const facing = uniform(new THREE.Vector2(1, 0));
/** How much daylight reaches this deep, and how far one can see. */
const day = uniform(1);
const sight = uniform(16);
/** 1 where things have to make their own light. */
const abyss = uniform(0);
/** How far the sub has slid past the water: along its length, up, and sideways. */
const slid = uniform(new THREE.Vector3());

/** The hunter: its head in the world, which way it points, how sharply it is turning, and whether it is there at all. */
const beastAt = uniform(new THREE.Vector3(0, -500, 0));
const beastWay = uniform(new THREE.Vector2(1, 0));
const beastBend = uniform(0);
const beastHere = uniform(0);
/** Head to tail, in metres. */
const LONG = 17;
/** Its open mouth, and its arm as seen from the side: shoulder, elbow, wrist and four fingertips, as metres from its nose and up. */
const beastGape = uniform(0);
const beastArm = Array.from({ length: 7 }, () => uniform(new THREE.Vector2()));
const SHOULDER = [4.5, -0.55] as const;
const ARM = [[0, 0], [1.25, -1.15], [-0.55, -1.95], [-1.9, -2.0], [-2.3, -2.4], [-2.2, -2.75], [-1.7, -3.0]] as const;
const held: Bearing = { gape: 0, flare: 0, reach: -1 };
/** How plainly the giant shows from here. */
const giantSeen = uniform(0);
let faced: { heading: number; at: number } | null = null;

/**
 * Other creatures, as a few soft balls each, stretched: enough for a shape that goes by in the dark.
 * Places and radii are ahead, up and aside, in metres.
 */
interface Blob { at: [number, number, number]; r: [number, number, number]; tint: string; glow?: number; halo?: number; /** Split into arms towards its front. */ arms?: number }
const PARTS = 5;
/** A hand that would go round a house, with the light of the windows on it. Reaching, its fingers are out in front; and round the hull, they stand up across the glass. */
const hand = (grip: number, t: number): Blob[] => [
  { at: [-1 + grip * 1.2, -grip * 0.4, 0], r: [3.6 - grip * 2.6, 1.1 + grip * 2, 2.8], tint: '#59636a', glow: 0.03 },
  ...[-2.1, -0.7, 0.7, 2.1].map((z, i): Blob => ({
    at: [(1 - grip) * 6.6 - grip * 0.7, grip * 4 - (1 - grip) * (0.8 + Math.sin(t * 0.8 + i) * 0.5), z * (1.5 - grip * 0.24)], r: [(1 - grip) * 4.8 + grip * 0.75, (1 - grip) * 0.6 + grip * 4.8, 0.55 + grip * 0.25], tint: grip > 0.4 ? '#3b464b' : '#6c757a', glow: 0.045 * (1 - grip),
  })),
];
const SHAPES: Record<Species, (t: number) => Blob[]> = {
  whale: (t) => [
    { at: [0.5, 0, 0], r: [9.6, 2.2, 2], tint: '#55666e' }, { at: [-8.4, Math.sin(t * 1.15 + 2) * 0.8, 0], r: [2.8, 0.55, 0.5], tint: '#46565e' },
    { at: [-10.8, Math.sin(t * 1.15 + 1.4) * 1.4, 0], r: [0.9, 0.2, 3.1], tint: '#46565e' },
    ...[-1, 1].map((s): Blob => ({ at: [3.4, -1.7 + Math.sin(t * 0.6) * 0.4, s * 3.6], r: [1.2, 0.22, 2.1], tint: '#7c8c8c' })),
  ],
  ray: (t) => [
    { at: [0, 0, 0], r: [2, 0.42, 1.1], tint: '#5c7690', glow: 0.05 }, { at: [-3.6, 0, 0], r: [2, 0.05, 0.05], tint: '#5c7690' },
    ...[-1, 1].map((s): Blob => ({ at: [-0.1, Math.sin(t * 1.7 - 1.5) * 0.75, s * 2.2], r: [1.15, 0.2, 2], tint: '#5c7690', glow: 0.07 })),
  ],
  eel: (t) => [0, 1, 2, 3, 4].map((i): Blob => ({ at: [5 - i * 2.5, 0, Math.sin((5 - i * 2.5) * 0.85 + t * 2.1) * (0.1 + i * 0.15)], r: [1.9, 0.5 - i * 0.07, 0.17], tint: i ? '#a9c0c8' : '#c96a78', glow: 0.07 })),
  squid: (t) => [
    { at: [-1.6, 0, 0], r: [2.3, 0.72, 0.72], tint: '#7d3a46', glow: 0.09 + 0.09 * Math.sin(t * 3.1) }, { at: [-3, 0, 0], r: [0.75, 0.14, 1.6], tint: '#7d3a46', glow: 0.06 },
    { at: [2.1, Math.sin(t * 1.1) * 0.12, Math.sin(t * 0.8) * 0.15], r: [2.3, 0.72, 0.72], tint: '#8c4650', glow: 0.09 + 0.09 * Math.sin(t * 3.1 - 1.6), arms: 1 },
    ...[-1, 1].map((s): Blob => ({ at: [0.4, 0.05, s * 0.52], r: [0.2, 0.22, 0.16], tint: '#f2e8b0', glow: 1 })),
  ],
  angler: (t) => [
    { at: [0, 0, 0], r: [1.15, 0.9, 0.66], tint: '#54424a' }, { at: [-1.45, 0, Math.sin(t * 2.4) * 0.15], r: [0.5, 0.55, 0.08], tint: '#54424a' },
    { at: [1.95, 1.05 + Math.sin(t * 0.9) * 0.07, 0], r: [0.12, 0.12, 0.12], tint: '#9dfff0', glow: 2.4 + Math.sin(t * 1.3) * 0.6, halo: 1 },
    ...[-1, 1].map((s): Blob => ({ at: [0.86, 0.5, s * 0.4], r: [0.08, 0.08, 0.08], tint: '#e8f4d0', glow: 0.7 })),
  ],
};
const NOTHING: Blob = { at: [0, -900, 0], r: [0.01, 0.01, 0.01], tint: '#000000' };
/** The two nearest are drawn. */
const guests = Array.from({ length: 2 }, () => ({
  at: uniform(new THREE.Vector3(0, -900, 0)), way: uniform(new THREE.Vector2(1, 0)), here: uniform(0),
  /** What it is standing in for, which only changes while it is out of sight. */
  as: '' as string,
  parts: Array.from({ length: PARTS }, () => ({ at: uniform(new THREE.Vector3()), r: uniform(new THREE.Vector3(0.01, 0.01, 0.01)), tint: uniform(new THREE.Color()), glow: uniform(0), halo: uniform(0), arms: uniform(0) })),
}));
/** Flares, and whatever is alight at the village or the Kettles: where, how bright, and of what colour. The five that matter most. */
const fires = Array.from({ length: 5 }, () => ({ at: uniform(new THREE.Vector3(0, -900, 0)), power: uniform(0), tint: uniform(new THREE.Color()) }));
const alight = uniform(0);
const [AMBER, EMBER] = [new THREE.Color(1, 0.62, 0.26), new THREE.Color(1, 0.36, 0.1)];
/** Everything there that could be. */
const HEARTHS = [
  ...choresOf('lantern').map((i) => ({ at: new THREE.Vector3(CHORES[i]!.x, CHORES[i]!.y, CHORES[i]!.z), tint: AMBER, power: (_: number, chores: number[]) => (chores[i]! >= 1 ? 1 : 0) })),
  ...GEYSERS.map((g, i) => ({
    at: new THREE.Vector3(g.x, KETTLES.floor + 2, g.z), tint: EMBER,
    power: (clock: number, chores: number[]) => { const { rumble, blast } = doing(g, clock); return calmed(i, chores) ? 0.12 : 0.4 + rumble * 0.6 + blast * 1.6; },
  })),
];
export function setFires(c: Craft, chores: number[], lures: Lure[]): void {
  const flares = lures.filter((l) => l.kind === 'flare').slice(-3);
  const near = HEARTHS.map((h) => ({ h, far: Math.hypot(h.at.x - c.x, h.at.y - c.y, h.at.z - c.z) })).filter((n) => n.far < 80).sort((a, b) => a.far - b.far);
  for (const [i, f] of fires.entries()) {
    const l = flares[i];
    if (l) {
      f.power.value = burns(l, time.value + i * 3) * 0.55;
      f.at.value.set(l.x, l.y + 0.5, l.z);
      f.tint.value.copy(FLARE);
      continue;
    }
    const n = near[i - flares.length];
    f.power.value = n ? n.h.power(c.clock, chores) * THREE.MathUtils.smoothstep(80 - n.far, 0, 25) : 0;
    if (n) { f.at.value.copy(n.h.at); f.tint.value.copy(n.h.tint); }
  }
  alight.value = near.length + flares.length;
}

/** Shoals of small fish going by: how many, which comes and goes. */
const shoaling = uniform(0);

/** A lampjaw: pale body, eyes, mouth and a red tail. */
const jaws = (keen: boolean, t: number): Blob[] => [
  { at: [-0.05, 0.04, 0], r: [0.62, 0.21, 0.16], tint: '#a9ac98', glow: 0.02 },
  { at: [-0.78, 0.04, Math.sin(t * 9) * 0.1], r: [0.2, 0.24, 0.04], tint: '#d9694a', glow: 0.05 },
  { at: [0.44, keen ? -0.12 : -0.06, 0], r: [0.24, keen ? 0.15 : 0.07, 0.15], tint: '#4a0a12', glow: 0.05 },
  ...[-1, 1].map((s): Blob => ({ at: [0.27, 0.16, s * 0.14], r: [0.07, 0.07, 0.06], tint: keen ? '#ff7a30' : '#ffcf6a', glow: 1.3, halo: 0.2 })),
];

function setParts(g: (typeof guests)[number], blobs: Blob[], size: number, pitch: number): void {
  for (const [k, p] of g.parts.entries()) {
    // Not all of them have so many parts.
    const b = blobs[k] ?? NOTHING;
    p.at.value.set(...b.at).multiplyScalar(size);
    p.at.value.y += p.at.value.x * Math.sin(pitch);
    p.r.value.set(...b.r).multiplyScalar(size);
    p.tint.value.set(b.tint);
    p.glow.value = b.glow ?? 0;
    p.halo.value = b.halo ?? 0;
    p.arms.value = b.arms ?? 0;
  }
}

function setGuests(c: Craft, giant: Colossus, wild: Creature[], pack: Lampjaw[], hunted: boolean, now: number, dt: number): void {
  const far = (w: Lampjaw | Creature) => Math.hypot(w.x - c.x, w.y - c.y, w.z - c.z);
  const near = [...wild].sort((a, b) => far(a) - far(b));
  // Whichever is on its way to a window comes first, and one already seen is kept if it can be.
  const first = (f: Lampjaw) => (f.mood === 'darting' || f.mood === 'turning' ? 20 : 0) + (guests.some((g) => g.as === `jaw${f.id}`) ? 4 : 0) - far(f);
  const pick = [...pack].sort((a, b) => first(b) - first(a)).slice(0, guests.length);
  const reaching = (giant.mood === 'hunting' || giant.mood === 'holding' || giant.mood === 'losing') && Math.hypot(giant.hand.x - c.x, giant.hand.y - c.y, giant.hand.z - c.z) < 60;
  const heading = Math.atan2(c.z - giant.hand.z, c.x - giant.hand.x);
  for (const [i, g] of guests.entries()) {
    if (i === 0 && reaching) {
      // Nothing else is looked at while that is there.
      [g.as, g.here.value] = ['hand', g.as === 'hand' ? ease(g.here.value, 1, 3, dt) : 0];
      g.at.value.set(giant.hand.x, giant.hand.y, giant.hand.z);
      g.way.value.set(Math.cos(heading), Math.sin(heading));
      setParts(g, hand(giant.grip, now), 1, 0);
      continue;
    }
    // Each keeps to the window it is already in, so that neither jumps.
    const jaw = pick.find((f) => g.as === `jaw${f.id}`) ?? pick.find((f) => !guests.some((o) => o.as === `jaw${f.id}`));
    const w = pack.length ? jaw : near[i];
    const as = !w ? '' : jaw ? `jaw${w.id}` : String(w.id);
    // Whatever was there has faded from sight before a lampjaw takes its place, or it one of theirs.
    if (as !== g.as && g.here.value > 0.02 && (as + g.as).includes('jaw')) g.here.value = ease(g.here.value, 0, 9, dt);
    else [g.as, g.here.value] = [as, !as || as.startsWith('jaw') || g.here.value < 0.99 ? ease(g.here.value, as ? 1 : 0, 6, dt) : 1];
    // Quite gone, not nearly, so that the windows can leave it out.
    if (!as && g.here.value < 0.004) g.here.value = 0;
    if (!w || g.as !== as) continue;
    g.at.value.set(w.x, w.y, w.z);
    // A squid leaves tail first.
    const turn = 'species' in w && w.species === 'squid' && w.afraid ? -1 : 1;
    g.way.value.set(Math.cos(w.heading) * turn, Math.sin(w.heading) * turn);
    const blobs = 'species' in w ? SHAPES[w.species](now) : jaws(w.mood === 'darting' || w.mood === 'turning', now + w.id);
    const size = 'species' in w ? w.size : 1;
    setParts(g, blobs, size, w.pitch);
  }
  const come = hunted ? 0 : THREE.MathUtils.smoothstep(Math.sin(now * 0.047 + 1) + Math.sin(now * 0.079) * 0.8, 0.1, 0.8);
  shoaling.value += (come - shoaling.value) * 0.02;
}

let last: { x: number; y: number; z: number; heading: number } | null = null;
/** Move the sea past every window. */
export function setSea(c: Craft, h: Hunter, giant: Colossus, wild: Creature[], pack: Lampjaw[], now: number, dt: number): void {
  setGuests(c, giant, wild, pack, h.mood !== 'away', now, dt);
  time.value = now;
  where.value.set(c.x, c.y, c.z);
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  facing.value.set(cos, sin);
  day.value = Math.min(1, 1.25 * Math.exp(-depthOf(c) / 32));
  sight.value = 13 + 12 * day.value;
  abyss.value = THREE.MathUtils.smoothstep(depthOf(c), 50, 105);
  if (last && Math.hypot(c.x - last.x, c.z - last.z) < 5) {
    const [dx, dz] = [c.x - last.x, c.z - last.z];
    slid.value.x += dx * cos + dz * sin;
    slid.value.y += c.y - last.y;
    // Turning sweeps the view sideways, as if the water were a few metres off.
    slid.value.z += -dx * sin + dz * cos + (c.heading - last.heading) * 9;
  }
  last = { x: c.x, y: c.y, z: c.z, heading: c.heading };

  beastHere.value = h.mood === 'away' ? 0 : 1;
  beastAt.value.set(h.x, h.y, h.z);
  beastWay.value.set(Math.cos(h.heading), Math.sin(h.heading));
  // Its tail swings out behind it in a turn.
  if (faced && now > faced.at) {
    const rate = Math.max(-1, Math.min(1, (h.heading - faced.heading) / (now - faced.at)));
    beastBend.value += (rate - beastBend.value) * Math.min(1, (now - faced.at) * 2);
  }
  const want = bearing(h, now);
  const since = faced ? Math.min(0.1, Math.max(0, now - faced.at)) : 0.1;
  held.gape = ease(held.gape, want.gape, 2.5, since);
  held.reach = ease(held.reach, want.reach, 1.5, since);
  beastGape.value = held.gape;
  // Backwards along its body is the way this counts, so turning is the other way too.
  const [c1, s1] = [Math.cos(held.reach), Math.sin(held.reach)];
  for (const [i, [x, y]] of ARM.entries()) beastArm[i]!.value.set(SHOULDER[0] + x * c1 + y * s1, SHOULDER[1] - x * s1 + y * c1);
  faced = { heading: h.heading, at: now };
  reckon(giant, c.clock, now, dt);
  giantSeen.value = apparent(c);
}

/** How far the sub is rolled to starboard and pitched bow up, in radians, so the sea outside stays level. */
const tilt = uniform(new THREE.Vector2());
export const setTilt = (roll: number, pitch: number) => void tilt.value.set(roll, pitch);
const upright = (v: Colour): Colour => vec3(v.x.sub(v.y.mul(tilt.y)), v.y.add(v.x.mul(tilt.y)).sub(v.z.mul(tilt.x)), v.z.add(v.y.mul(tilt.x)));

let ground: THREE.DataTexture | undefined;
/** The very heights the simulation collides with, and the outline of the wreck. */
function groundTexture(): THREE.DataTexture {
  if (ground) return ground;
  const half = Uint16Array.from(tops(), (h) => THREE.DataUtils.toHalfFloat(h));
  ground = new THREE.DataTexture(half, GRID.wide, GRID.deep, THREE.RedFormat, THREE.HalfFloatType);
  ground.minFilter = ground.magFilter = THREE.LinearFilter;
  ground.needsUpdate = true;
  return ground;
}

/**
 * A round window. The sea beyond is painted on the glass, but each layer slides with the viewer's
 * eye as if it stood metres away, so it has depth without drawing any of it.
 */
export class Porthole {
  readonly group = new THREE.Group();

  constructor(p: Mount & { radius: number }, giant: THREE.Texture) {
    const pane = new THREE.Mesh(new THREE.CircleGeometry(p.radius + 0.03, 48), sea(p, giant));
    this.group.add(pane);
    this.group.rotation.set(-p.tilt, p.yaw, 0, 'YXZ');
    this.group.position.set(0, 0, -SET_BACK).applyEuler(this.group.rotation).add(new THREE.Vector3(p.x, p.y, p.z));
  }
}

/** The great window, which is her whole nose. Behind it is the same sea. */
export class BowWindow {
  readonly group = new THREE.Group();

  constructor(giant: THREE.Texture) {
    this.group.add(new THREE.Mesh(bowGlass(0.05, HELM.x1 + 0.05, HELM.bow), sea({ yaw: -Math.PI / 2, z: 0 }, giant)));
  }
}

const hash = (p: Pair): Pair => fract(sin(vec2(p.dot(vec2(127.1, 311.7)), p.dot(vec2(269.5, 183.3)))).mul(43758.545));

/** What is seen through a round window, or, with no `radius`, through the bow. */
function sea(p: { yaw: number; z: number; radius?: number }, giant: THREE.Texture): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ fog: false });
  const noise = noiseTexture();
  // Looking out: `right` and `out` in the room's axes.
  const right = vec3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
  const out = vec3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));

  material.colorNode = Fn(() => {
    const look = upright(positionWorld.sub(cameraPosition).normalize()).toVar();
    const ahead = max(look.dot(out), 0.12);
    const drift = vec2(look.dot(right), look.y).div(ahead).toVar();
    const start = vec2(positionWorld.dot(right), positionWorld.y).toVar();
    const past = vec2(slid.dot(right), slid.y).toVar();
    /** Where the line of sight crosses a plane this many metres outside. */
    // The bow's panes bend back along her sides, but what is beyond them must not break where they meet.
    const short = p.radius ? float(0) : float(HELM.x1).sub(positionWorld.dot(out)).toVar();
    const at = (metres: number): Pair => start.add(drift.mul(short.add(metres)));
    /** Those flat layers smear when looked along, as they can be from inside the bow. */
    const square = p.radius ? float(1) : smoothstep(0.14, 0.42, look.dot(out)).toVar();

    // Open water: teal overhead, blue-violet ahead, nearly black below.
    const wash = texture(noise, at(9).mul(vec2(0.021, 0.05)).add(vec2(time.mul(0.002), 0))).r.sub(0.5);
    const up = look.y.add(wash.mul(0.22)).toVar();
    let paint: Colour = mix(color('#02060a'), color('#0a1b28'), smoothstep(-0.55, 0.0, up));
    paint = mix(paint, color('#124247'), smoothstep(-0.02, 0.34, up));
    paint = mix(paint, color('#3b8579'), smoothstep(0.3, 0.85, up)).mul(mix(vec3(0.07, 0.1, 0.2), vec3(1), day)).toVar();
    const haze = paint.mul(1.0).toVar();

    // Shafts of light leaning down from the surface.
    const beam = at(7);
    const slant = beam.x.add(beam.y.mul(0.36));
    const shaft = smoothstep(0.52, 0.82, texture(noise, vec2(slant.mul(0.045).add(time.mul(0.0025)), time.mul(0.004))).r)
      .add(smoothstep(0.55, 0.8, texture(noise, vec2(slant.mul(0.13).sub(time.mul(0.004)), 0.37)).r).mul(0.5));
    paint = paint.add(color('#3b867e').mul(shaft).mul(smoothstep(-0.2, 0.65, up)).mul(0.36).mul(day.mul(day)).mul(square));

    // The sea floor itself, found by walking along the line of sight until it goes into the ground.
    const swing = (v: Colour): Colour => vec3(v.x.mul(facing.x).sub(v.z.mul(facing.y)), v.y, v.x.mul(facing.y).add(v.z.mul(facing.x)));
    const from = swing(upright(positionWorld.sub(vec3(MIDDLE.x, MIDDLE.y, MIDDLE.z)))).add(where).toVar();
    const ray = swing(look).toVar();
    const height = (spot: Colour): Scalar => texture(groundTexture(), spot.xz.sub(vec2(GRID.x0, GRID.z0)).div(GRID.cell).add(0.5).div(vec2(GRID.wide, GRID.deep))).level(float(0)).r;
    const reach = float(0.2).toVar();
    const gap = float(9).toVar();
    Loop(34, () => {
      const spot = from.add(ray.mul(reach));
      gap.assign(spot.y.sub(height(spot)));
      If(gap.lessThan(0.06).or(reach.greaterThan(46)), () => { Break(); });
      reach.addAssign(gap.mul(0.24).clamp(0.12, 2.6));
    });
    const spot = from.add(ray.mul(reach)).toVar();
    const slope = vec2(height(spot.add(vec3(1, 0, 0))).sub(height(spot.sub(vec3(1, 0, 0)))), height(spot.add(vec3(0, 0, 1))).sub(height(spot.sub(vec3(0, 0, 1))))).mul(0.5);
    const normal = vec3(slope.x.negate(), 1, slope.y.negate()).normalize().toVar();
    // Slabs of rock in loose strokes, with weed where it is flat enough to settle.
    const along = spot.x.add(spot.z).mul(0.7);
    const strokes = texture(noise, vec2(spot.y.mul(0.09), along.mul(0.05))).level(float(0)).a.toVar();
    const lumps = texture(noise, vec2(along.mul(0.11), spot.y.mul(0.13).add(spot.x.mul(0.05)))).level(float(0)).toVar();
    const tone = smoothstep(0.36, 0.64, strokes.mul(0.6).add(lumps.b.mul(0.4)));
    const crack = smoothstep(0.72, 0.95, lumps.g).mul(0.6);
    let stone: Colour = mix(color('#1b3038'), color('#5d7a78'), tone).mul(crack.oneMinus());
    stone = mix(stone, color('#3d5a35'), smoothstep(0.45, 0.8, normal.y).mul(smoothstep(0.4, 0.6, lumps.r)).mul(0.7));
    // Lit from above by what daylight is left, and close to by the lanterns behind the glass.
    const lamp = normal.dot(ray).negate().clamp(0, 1).mul(0.8).add(0.2).mul(1.8).div(reach.mul(reach).mul(0.012).add(1));
    const light = color('#4d9c98').mul(normal.y.mul(0.6).add(0.4)).mul(day).mul(1.5).add(color('#ffcf94').mul(lamp).mul(0.6));
    const seen = exp(reach.div(sight).pow(1.5).negate()).mul(smoothstep(0.9, 0.3, gap));
    paint = mix(paint, stone.mul(light).mul(1.7), seen).toVar();

    // Pinpricks of living light on the rock, in patches, where no day comes.
    const colony = texture(noise, spot.xz.mul(0.018).add(spot.y.mul(0.011))).level(float(0)).r;
    const buds = smoothstep(0.2, 0.04, texture(noise, vec2(along.mul(0.62), spot.y.mul(0.7).add(spot.z.mul(0.2)))).level(float(0)).g).mul(smoothstep(0.45, 0.6, texture(noise, vec2(spot.y.mul(0.11), along.mul(0.13))).level(float(0)).b));
    paint = paint.add(mix(color('#23d6dc'), color('#8a63ff'), smoothstep(0.35, 0.65, lumps.r)).mul(buds).mul(smoothstep(0.42, 0.6, colony)).mul(abyss)
      .mul(exp(reach.div(sight.mul(1.5)).negate())).mul(smoothstep(0.9, 0.3, gap)).mul(sin(time.mul(0.8).add(colony.mul(60))).mul(0.25).add(0.75)).mul(0.85)).toVar();

    // Street lanterns and geysers, each a small heart in a wide haze, behind whatever is nearer.
    // Nearly every dive is spent where there are none, so nothing is worked out for them there.
    const glow = vec3(0).toVar();
    If(alight.greaterThan(0), () => {
      const behind = reach.add(3).add(smoothstep(0.3, 0.9, gap).mul(200)).toVar();
      for (const f of fires) If(f.power.greaterThan(0), () => {
        const to = f.at.sub(from).toVar();
        const along = to.dot(ray).toVar();
        const off = to.dot(to).sub(along.mul(along)).max(0.0001).toVar();
        const seen = smoothstep(0.5, 3, along).mul(smoothstep(-4, 1, behind.sub(along))).div(along.mul(along).mul(0.0007).add(1));
        glow.addAssign(f.tint.mul(exp(off.sqrt().mul(-0.55)).mul(0.55).add(float(1.6).div(off.mul(off).mul(60).add(1)))).mul(seen).mul(f.power));
      });
    });
    paint = paint.add(glow).toVar();

    // A shoal: small fish in the middle distance, all going one way.
    const fish = (metres: number, cell: number, pace: number): Colour => {
      const q = at(metres).add(past).add(vec2(time.mul(pace), sin(time.mul(0.3).add(metres)).mul(0.5))).toVar();
      const crowd = smoothstep(0.56, 0.7, texture(noise, q.mul(vec2(0.021, 0.045))).level(float(0)).r);
      // Each column of the shoal rides higher or lower than the next, so that no rows show.
      const u0 = q.div(cell);
      const u = vec2(u0.x, u0.y.add(hash(vec2(floor(u0.x), metres)).x.mul(3)).add(sin(q.x.mul(0.7).add(time)).mul(0.2))).toVar();
      const luck = hash(floor(u).add(metres * 5)).toVar();
      const v = fract(u).sub(luck.mul(0.44).add(0.28)).mul(vec2(-Math.sign(pace), 1)).toVar();
      const trunk = smoothstep(0.17, 0.12, length(v.mul(vec2(1, 2.9))));
      const tail = smoothstep(0.03, 0.0, abs(v.y).sub(v.x.negate().sub(0.13).mul(0.75))).mul(smoothstep(-0.27, -0.24, v.x)).mul(smoothstep(-0.12, -0.15, v.x));
      const turn = sin(time.mul(luck.x.add(1.2)).add(luck.y.mul(40)).add(q.x)).mul(0.5).add(0.5).pow(3);
      return mix(color('#6f9a98'), color('#e2d3a0'), turn).mul(trunk.max(tail)).mul(crowd).mul(smoothstep(0.5, 0.56, hash(luck.mul(91)).x)).mul(turn.mul(0.7).add(0.3))
        .mul(day.mul(0.5).add(0.22)).mul(smoothstep(metres - 0.5, metres + 1, reach)).mul(shoaling);
    };
    paint = paint.add(fish(4.2, 0.5, 0.9).add(fish(7, 0.8, -0.7).mul(0.7)).mul(square)).toVar();

    // Far out past the trench, something standing.
    const span = float(GIANT.z).sub(bowed).sub(from.z).div(max(ray.z, 0.05)).toVar();
    const spread = from.add(ray.mul(span)).sub(vec3(GIANT.x, GIANT.y, float(GIANT.z).sub(bowed))).toVar();
    const shape = texture(giant, vec2(spread.x.sub(FRAME.x0).div(FRAME.wide), spread.y.sub(FRAME.y0).div(FRAME.high))).level(float(0)).toVar();
    const framed = smoothstep(94, 90, abs(spread.x)).mul(smoothstep(FRAME.y0, FRAME.y0 + 30, spread.y));
    const clear = smoothstep(40, 46, reach).mul(smoothstep(0.05, 0.12, ray.z)).mul(giantSeen).toVar();
    paint = paint.add(gloaming(spread.xy).mul(shape.r.mul(framed).oneMinus()).mul(clear).mul(0.3)
      .add(color('#ffb45e').mul(shape.g).mul(framed).mul(opened(shape.b as unknown as Scalar)).mul(clear).mul(0.85))).toVar();

    // Which diver, if any, is that way, and how far beyond the glass. They are in the room's own axes, and so is this line.
    const straight = positionWorld.sub(cameraPosition).normalize().toVar();
    const nigh = float(0).toVar();
    If(swum.many.greaterThan(0), () => {
      const least = float(1e6).toVar();
      for (const s of swum.each) If(s.here.greaterThan(0), () => {
        const to = s.at.sub(positionWorld).toVar();
        const along = to.dot(straight).toVar();
        const miss = to.dot(to).sub(along.mul(along)).toVar();
        If(along.greaterThan(0).and(miss.lessThan(least)), () => {
          least.assign(miss);
          nigh.assign(along);
        });
      });
    });
    /** How much of that diver is behind something else that swims. */
    const veil = float(0).toVar();

    // Whatever else is passing: seen by the light of the windows, or its own, or as a darkness.
    const passing = paint.toVar();
    for (const g of guests) If(g.here.greaterThan(0), () => {
      const into = (v: Colour): Colour => vec3(v.x.mul(g.way.x).add(v.z.mul(g.way.y)), v.y, v.z.mul(g.way.x).sub(v.x.mul(g.way.y)));
      const [eyeAt, line] = [into(from.sub(g.at)).toVar(), into(ray).toVar()];
      for (const b of g.parts) {
        const [o, d] = [eyeAt.sub(b.at).div(b.r).toVar(), line.div(b.r).toVar()];
        // Where the line of sight comes nearest the middle of the ball, in the ball's own measure.
        const t = o.dot(d).negate().div(d.dot(d)).toVar();
        const near = o.add(d.mul(t)).toVar();
        const m = length(near).toVar();
        const seen = g.here.mul(smoothstep(0.4, 1.2, t)).mul(smoothstep(reach.add(1), reach, t)).toVar();
        // Gaps between arms, widening and wandering towards their tips.
        const tips = near.x.mul(0.5).add(0.5).clamp(0, 1);
        const gaps = sin(near.y.mul(8).add(near.z.mul(6)).add(sin(near.x.mul(3.5).sub(time.mul(1.3))).mul(1.5))).mul(0.5).add(0.5);
        const solid = smoothstep(1.08, 0.86, m).mul(mix(float(1), smoothstep(tips.mul(0.75), tips.mul(0.75).add(0.2), gaps), b.arms)).mul(seen).toVar();
        const round = m.mul(m).oneMinus().max(0).sqrt();
        const lamp = float(3).div(t.mul(t).mul(0.012).add(1));
        const mottled = texture(noise, near.xz.mul(0.24).add(near.y.mul(0.1))).level(float(0)).a.add(0.45);
        const flesh = b.tint.mul(mottled).mul(round.mul(0.75).add(0.25)).mul(vec3(1, 0.82, 0.62).mul(lamp).mul(0.42).add(vec3(0.3, 0.62, 0.66).mul(near.y.mul(0.4).add(0.6)).mul(day.mul(1.6).add(0.05))));
        const fade = exp(t.div(sight.mul(1.5)).pow(2).negate());
        veil.assign(max(veil, solid.mul(smoothstep(nigh, nigh.sub(0.5), t))));
        passing.assign(mix(passing, mix(haze.mul(0.35), flesh, fade), solid.mul(fade.mul(0.5).add(0.45))));
        const halo = exp(m.sub(1).max(0).mul(-0.42)).mul(b.halo).mul(0.16).add(exp(m.sub(1).max(0).mul(-0.1)).mul(b.halo).mul(0.035));
        passing.addAssign(b.tint.mul(b.glow).mul(solid.mul(round.mul(0.7).add(0.3)).add(halo.mul(seen))).mul(exp(t.div(sight.mul(1.4)).negate())));
      }
    });
    paint = passing;

    // The hunter: a long shape between us and what light there is. Never lit enough to be sure of.
    const back = vec3(beastWay.x.negate(), 0, beastWay.y.negate());
    const flank = vec3(beastWay.y.negate(), 0, beastWay.x);
    const toHead = beastAt.sub(from).toVar();
    // Where the line of sight passes nearest its spine, then again once the spine is bent there.
    const skew = ray.dot(back).toVar();
    const along0 = skew.mul(ray.dot(toHead)).sub(back.dot(toHead)).div(max(skew.mul(skew).oneMinus(), 0.02)).clamp(0, LONG).toVar();
    const part = along0.div(LONG).toVar();
    const wave = sin(along0.mul(0.42).sub(time.mul(2.1))).mul(part.mul(part)).mul(1.5).sub(beastBend.mul(part.mul(part)).mul(5));
    const spine = toHead.add(back.mul(along0)).add(flank.mul(wave)).toVar();
    const away = max(spine.dot(ray), 0.05).toVar();
    const off = ray.mul(away).sub(spine).toVar();
    // A long skull, heavy shoulders, a starved belly, a whip of a tail, and torn quills along the back.
    const tine = fract(along0.mul(1.35).sub(abs(off.y).mul(0.55))).toVar();
    const quills = tine.mul(smoothstep(1, 0.82, tine)).mul(0.95).add(0.2);
    const girth = smoothstep(0.1, 0.27, part).mul(smoothstep(0.62, 0.3, part)).mul(0.62).add(smoothstep(0.02, 0.12, part).mul(smoothstep(1.02, 0.6, part)).mul(0.62))
      .add(smoothstep(0.17, 0.3, part).mul(smoothstep(0.6, 0.36, part)).mul(smoothstep(0, 1.1, off.y)).mul(1.35).mul(quills))
      .add(smoothstep(0.64, 0.8, part).mul(smoothstep(1.0, 0.9, part)).mul(quills).mul(0.95).mul(abs(off.y).mul(0.5).add(0.5).min(1)))
      .add(smoothstep(0.0, 0.03, part).mul(0.16)).toVar();
    const ragged = texture(noise, vec2(along0.mul(0.09), off.y.mul(0.12))).level(float(0)).r.sub(0.5).mul(0.5);
    const edge = away.mul(0.02).add(0.12);
    // Its mouth is a wedge cut from the front of it, with the jaw hung below.
    const back0 = float(2.5).sub(along0).max(0);
    const drop = back0.mul(beastGape).mul(0.85);
    const mouth = smoothstep(0.0, 0.05, back0).mul(smoothstep(0.03, -0.03, off.y)).mul(smoothstep(drop.negate().sub(0.03), drop.negate().add(0.03), off.y)).toVar();
    const chin = smoothstep(0.0, 0.1, back0).mul(smoothstep(0.05, -0.05, abs(off.y.add(drop).add(0.2)).sub(0.17)));
    const spike = abs(fract(along0.mul(4.5)).sub(0.5)).mul(2).toVar();
    const fangs = mouth.mul(smoothstep(0.1, 0.0, off.y.negate().sub(spike.mul(0.4))).max(smoothstep(0.1, 0.0, off.y.add(drop).sub(spike.mul(0.4)))));
    // The arm, as strokes on the same flat outline.
    const flat = vec2(along0, off.y);
    const stroke = (a: Pair, b: Pair, r: number): Scalar => {
      const [ab, ap] = [b.sub(a), flat.sub(a)];
      return length(ap.sub(ab.mul(ap.dot(ab).div(ab.dot(ab)).clamp(0, 1)))).sub(r);
    };
    const joints = beastArm as unknown as Pair[];
    const arm = joints.slice(3).reduce((d, tip) => d.min(stroke(joints[2]!, tip, 0.035)), stroke(joints[0]!, joints[1]!, 0.17).min(stroke(joints[1]!, joints[2]!, 0.1)));
    const solid = smoothstep(edge, edge.negate(), length(off).sub(girth).add(ragged.mul(girth))).mul(mouth.oneMinus()).max(chin).max(smoothstep(edge.mul(0.6), edge.mul(-0.6), arm)).max(fangs);
    const body = solid.mul(beastHere)
      .mul(smoothstep(0.3, 1.2, away)).mul(smoothstep(reach.add(1.5), reach, away)).toVar();
    // It shows against the water further off than rock does, being darker than any water.
    const loom = exp(away.div(sight.mul(1.25)).pow(2).negate()).toVar();
    const hide = color('#1a1622').mul(texture(noise, vec2(along0.mul(0.16), off.y.mul(0.3))).level(float(0)).a.add(0.3)).mul(float(1.5).div(away.mul(away).mul(0.05).add(1)));
    // Disturbed water glows faintly round it, which is most of what gives its outline away.
    const stir = exp(max(length(off).sub(girth), 0).mul(-0.75)).mul(beastHere).mul(smoothstep(0.3, 1.2, away)).mul(smoothstep(reach.add(1.5), reach, away))
      .mul(smoothstep(-0.12, 0.06, part)).mul(smoothstep(1.05, 0.7, part));
    paint = paint.add(color('#2c7f86').mul(stir).mul(loom).mul(day.mul(0.35).add(0.2)));
    paint = mix(paint, hide.mul(0.5).add(haze.mul(0.06)), body.mul(loom.mul(0.5).add(0.5)).mul(0.97)).toVar();
    // A row of sickly lights down its side, and one pale eye.
    const beads = exp(length(vec2(fract(along0.mul(0.75)).sub(0.5).div(0.75), off.y.add(0.15))).mul(-13)).mul(smoothstep(0.16, 0.22, part)).mul(smoothstep(0.85, 0.6, part));
    const pulse = sin(along0.mul(0.9).add(time.mul(1.7))).mul(0.5).add(0.5).pow(2).mul(0.8).add(0.2);
    const eye = exp(length(vec2(along0.sub(1.55), off.y.sub(0.36))).mul(-17));
    paint = paint.add(color('#8fe0a8').mul(beads.mul(pulse).mul(0.5)).add(color('#d8dcae').mul(eye).mul(0.75)).add(color('#c9b98e').mul(fangs).mul(0.16)).mul(body).mul(exp(away.div(sight).negate()))).toVar();

    // The divers themselves, from their own picture: paler with every metre, and behind any rock that is nearer.
    // Their lanterns carry a good deal further than they do. (What is inside an `If` is read last of all, so it must not use `paint`.)
    const peopled = paint.toVar();
    If(swum.many.greaterThan(0), () => {
      veil.assign(max(veil, body.mul(smoothstep(nigh, nigh.sub(0.5), away))));
      const clear = veil.oneMinus().toVar();
      // Where the line of sight met no ground it only stopped looking.
      const ends = reach.add(smoothstep(0.3, 0.9, gap).mul(200)).toVar();
      const shown = texture(swum.picture.texture, screenUV).level(float(0)).mul(smoothstep(nigh.sub(1.2), nigh.sub(0.4), ends)).mul(clear).mul(smoothstep(DIM, DIM * 0.6, nigh)).toVar();
      const fade = exp(nigh.div(sight.mul(1.5)).pow(2).negate()).toVar();
      const thick = fade.mul(0.6).add(0.4);
      peopled.assign(peopled.mul(shown.a.mul(thick).oneMinus()).add(mix(haze.mul(0.35).mul(shown.a), shown.rgb, fade).mul(thick)));
      for (const s of swum.each) If(s.shine.greaterThan(0), () => {
        const to = s.lamp.sub(positionWorld).toVar();
        const along = to.dot(straight).toVar();
        const off = to.dot(to).sub(along.mul(along)).max(0.0001).toVar();
        const seen = smoothstep(0.3, 1.5, along).mul(smoothstep(along.sub(1.2), along.sub(0.2), ends)).mul(exp(along.div(sight.mul(-2.2))));
        peopled.addAssign(vec3(1, 0.62, 0.28).mul(exp(off.sqrt().mul(-3)).mul(smoothstep(1, 9, along).mul(0.16).add(0.1)).add(float(1.3).div(off.mul(off).mul(900).add(1)))).mul(seen).mul(s.shine).mul(clear));
      });
    });
    paint = peopled;

    // The jars going through the hull: the sea jumps out blue-white, with lightning crawling through it.
    const jolted = vec3(0).toVar();
    If(shock.greaterThan(0.003), () => {
      const jumps = floor(time.mul(22)).mul(0.173);
      const fork = (metres: number, often: number, thin: number): Scalar => smoothstep(thin, 0, abs(texture(noise, at(metres).mul(often).add(vec2(jumps, jumps.mul(1.7)))).level(float(0)).r.sub(0.5)));
      jolted.assign(color('#5c93e8').mul(0.45).add(color('#cfe4ff').mul(fork(0.8, 0.3, 0.02).mul(3).add(fork(2.5, 0.12, 0.05).mul(0.8)))).mul(shock));
    });
    paint = paint.add(jolted).toVar();

    // Drifting specks near and far, and the odd living light.
    const specks = (metres: number, cell: number, size: number, bright: number): Colour => {
      const q = at(metres).add(past).add(vec2(time.mul(0.05).add(sin(time.mul(0.2).add(metres)).mul(0.1)), time.mul(0.022))).div(cell).toVar();
      const luck = hash(floor(q).add(metres * 7)).toVar();
      const d = length(fract(q).sub(luck.yx.mul(0.84).add(0.08))).mul(cell);
      const own = size * 0.5;
      return color('#8fd0cf').mul(exp(d.div(luck.x.mul(size).add(own)).pow(2).mul(-2.2))).mul(smoothstep(0.62, 1, luck.y).mul(bright * 0.75));
    };
    const snow = specks(0.45, 0.17, 0.007, 0.4).add(specks(1.4, 0.36, 0.016, 0.32)).add(specks(3.4, 0.7, 0.034, 0.22));
    paint = paint.add(snow.mul(smoothstep(-0.9, 0.5, up).mul(0.8).add(0.3)).mul(day.mul(0.7).add(0.3)).mul(square));
    const motes = (metres: number, cell: number, tint: string): Colour => {
      const q = at(metres).add(past).add(vec2(sin(time.mul(0.13)).mul(0.5), sin(time.mul(0.17).add(1)).mul(0.3))).div(cell).toVar();
      const luck = hash(floor(q).add(metres * 3)).toVar();
      const d = length(fract(q).sub(luck.mul(0.5).add(0.25))).mul(cell);
      const pulse = sin(time.mul(luck.x.add(0.5)).add(luck.y.mul(40))).mul(0.5).add(0.5).pow(2);
      const spot = exp(d.mul(d).mul(-900 / metres)).mul(1.5).add(exp(d.mul(-11)).mul(0.22));
      return color(tint).mul(spot).mul(pulse).mul(smoothstep(0.7, 0.74, luck.x)).mul(0.75);
    };
    paint = paint.add(motes(5, 1.3, '#38e0d8').add(motes(8.5, 1.9, '#7a78ff')).mul(square)).toVar();

    // The glass itself: thick, old and never cleaned.
    // `q` is a place on it, and `r` how near its rim, which is 1. Each of the bow's panes has a rim of its own, a hand wide.
    const pane = attribute<'vec4'>('pane', 'vec4');
    const q = (p.radius ? positionLocal.xy.div(p.radius) : uv()).toVar();
    const r = (p.radius ? length(q) : float(1).sub(abs(pane.x).oneMinus().mul(pane.z).mul(2.6).min(abs(pane.y).oneMinus().mul(pane.w).mul(2.6))).max(0)).toVar();
    const grime = texture(noise, q.mul(0.33).add(p.z * 0.37));
    const smear = texture(noise, vec2(q.x.mul(0.17).add(q.y.mul(0.1)), q.y.mul(0.22).sub(q.x.mul(0.16))).add(p.z * 0.71)).a;
    paint = paint.mul(vec3(0.88, 1.0, 0.95)).add(color('#3d7078').mul(smoothstep(0.5, 0.8, smear)).mul(p.radius ? 0.11 : 0.03));
    const scratch = (turn: number, shift: number): Scalar => {
      const line = q.x.mul(Math.cos(turn)).add(q.y.mul(Math.sin(turn)));
      const along = q.y.mul(Math.cos(turn)).sub(q.x.mul(Math.sin(turn)));
      const wander = line.sub(shift).add(along.mul(along).mul(0.09));
      return smoothstep(0.007, 0.001, abs(wander)).mul(smoothstep(0.52, 0.66, texture(noise, vec2(along.mul(0.35), shift)).b));
    };
    paint = paint.add(color('#8fb9bd').mul(scratch(0.5, 0.2).add(scratch(0.72, -0.31)).add(scratch(-0.9, 0.42))).mul(0.07));
    // Beads of wet, each darker above and bright below as a lens would be.
    const cell = q.mul(6.5).add(vec2(0, grime.r.mul(0.6))).toVar();
    const luck = hash(floor(cell).add(p.z)).toVar();
    const inside = fract(cell).sub(luck.mul(0.5).add(0.25)).toVar();
    const size = luck.x.mul(0.13).add(0.05);
    const bead = smoothstep(size, size.mul(0.75), length(inside.mul(vec2(1.15, 0.85)))).mul(smoothstep(0.76, 0.8, luck.y)).mul(p.radius ? 1 : 0.5);
    paint = mix(paint, paint.mul(0.72).add(color('#7fd0cc').mul(smoothstep(0.02, -0.1, inside.y)).mul(0.1)), bead);
    // Algae and shadow gathering at the rim.
    const growth = smoothstep(0.0, 0.07, r.add(grime.b.mul(0.3)).add(q.y.negate().mul(0.09)).sub(1.12));
    paint = mix(paint, mix(color('#0b1f16'), color('#24402a'), smoothstep(0.45, 0.6, grime.r)).mul(0.6), growth.mul(0.88));
    paint = paint.mul(smoothstep(1.12, 0.55, r).mul(0.75).add(0.25));
    // The lantern-lit room, caught faintly as a crescent that shifts with the viewer.
    if (!p.radius) return paint.mul(float(0.76));
    const c = q.sub(vec2(drift.x.mul(0.12), drift.y.mul(0.12).add(0.06)));
    const crescent = smoothstep(0.05, 0.0, abs(length(c).sub(0.76)).sub(0.012)).mul(smoothstep(0.35, 0.75, c.y.sub(c.x.mul(0.7)).div(max(length(c), 0.1))));
    paint = paint.add(color('#ff9a4a').mul(crescent).mul(smoothstep(0.3, 0.75, grime.b)).mul(0.13));
    return paint.mul(float(0.76));
  })();
  return material;
}
