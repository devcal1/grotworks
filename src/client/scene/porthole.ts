import * as THREE from 'three/webgpu';
import {
  abs, Break, cameraPosition, color, exp, float, floor, Fn, fract, If, length, Loop, max, mix, positionLocal, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3,
} from 'three/tsl';
import { GRID, tops } from '../../sim/canyon.ts';
import { type Craft, depthOf, MIDDLE } from '../../sim/craft.ts';
import type { Mount } from '../../sim/hull.ts';
import type { Hunter } from '../../sim/hunter.ts';
import { noiseTexture } from './noise.ts';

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
/** How far the sub has slid past the water: along its length, up, and sideways. */
const slid = uniform(new THREE.Vector3());

/** The hunter: its head in the world, which way it points, how sharply it is turning, and whether it is there at all. */
const beastAt = uniform(new THREE.Vector3(0, -500, 0));
const beastWay = uniform(new THREE.Vector2(1, 0));
const beastBend = uniform(0);
const beastHere = uniform(0);
/** Head to tail, in metres. */
const LONG = 17;
let faced: { heading: number; at: number } | null = null;

let last: { x: number; y: number; z: number; heading: number } | null = null;
/** Move the sea past every window. */
export function setSea(c: Craft, h: Hunter, now: number): void {
  time.value = now;
  where.value.set(c.x, c.y, c.z);
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  facing.value.set(cos, sin);
  day.value = Math.min(1, 1.35 * Math.exp(-depthOf(c) / 52));
  sight.value = 11 + 11 * day.value;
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
  faced = { heading: h.heading, at: now };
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

  constructor(p: Mount & { radius: number }) {
    const pane = new THREE.Mesh(new THREE.CircleGeometry(p.radius + 0.03, 48), sea(p));
    this.group.add(pane);
    this.group.rotation.set(-p.tilt, p.yaw, 0, 'YXZ');
    this.group.position.set(0, 0, -SET_BACK).applyEuler(this.group.rotation).add(new THREE.Vector3(p.x, p.y, p.z));
  }
}

const hash = (p: Pair): Pair => fract(sin(vec2(p.dot(vec2(127.1, 311.7)), p.dot(vec2(269.5, 183.3)))).mul(43758.545));

function sea(p: Mount & { radius: number }): THREE.Material {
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
    const at = (metres: number): Pair => start.add(drift.mul(metres));

    // Open water: teal overhead, blue-violet ahead, nearly black below.
    const wash = texture(noise, at(9).mul(vec2(0.021, 0.05)).add(vec2(time.mul(0.002), 0))).r.sub(0.5);
    const up = look.y.add(wash.mul(0.22)).toVar();
    let paint: Colour = mix(color('#02060a'), color('#0a1b28'), smoothstep(-0.55, 0.0, up));
    paint = mix(paint, color('#124247'), smoothstep(-0.02, 0.34, up));
    paint = mix(paint, color('#3b8579'), smoothstep(0.3, 0.85, up)).mul(mix(vec3(0.16, 0.2, 0.34), vec3(1), day)).toVar();
    const haze = paint.mul(1.0).toVar();

    // Shafts of light leaning down from the surface.
    const beam = at(7);
    const slant = beam.x.add(beam.y.mul(0.36));
    const shaft = smoothstep(0.52, 0.82, texture(noise, vec2(slant.mul(0.045).add(time.mul(0.0025)), time.mul(0.004))).r)
      .add(smoothstep(0.55, 0.8, texture(noise, vec2(slant.mul(0.13).sub(time.mul(0.004)), 0.37)).r).mul(0.5));
    paint = paint.add(color('#3b867e').mul(shaft).mul(smoothstep(-0.2, 0.65, up)).mul(0.36).mul(day.mul(day)));

    // The canyon itself, found by walking along the line of sight until it goes into the ground.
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
    // Blunt head, heavy shoulders, a long taper, and a ragged fin at the end.
    const girth = smoothstep(-0.06, 0.13, part).mul(smoothstep(1.02, 0.12, part)).mul(1.45)
      .add(smoothstep(0.84, 0.95, part).mul(smoothstep(1.0, 0.96, part)).mul(abs(off.y).mul(0.3).add(0.7)))
      .add(smoothstep(0.2, 0.3, part).mul(smoothstep(0.5, 0.32, part)).mul(smoothstep(0, 1.6, off.y)).mul(0.9));
    const ragged = texture(noise, vec2(along0.mul(0.09), off.y.mul(0.12))).level(float(0)).r.sub(0.5).mul(0.5);
    const edge = away.mul(0.02).add(0.12);
    const body = smoothstep(edge, edge.negate(), length(off).sub(girth).add(ragged.mul(girth))).mul(beastHere)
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
    const eye = exp(length(vec2(along0.sub(1.7), off.y.sub(0.3))).mul(-15));
    paint = paint.add(color('#8fe0a8').mul(beads.mul(pulse).mul(0.5)).add(color('#e8e2a0').mul(eye).mul(1.3)).mul(body).mul(exp(away.div(sight).negate()))).toVar();

    // Drifting specks near and far, and the odd living light.
    const specks = (metres: number, cell: number, size: number, bright: number): Colour => {
      const q = at(metres).add(past).add(vec2(time.mul(0.05).add(sin(time.mul(0.2).add(metres)).mul(0.1)), time.mul(0.022))).div(cell).toVar();
      const luck = hash(floor(q).add(metres * 7)).toVar();
      const d = length(fract(q).sub(luck.yx.mul(0.84).add(0.08))).mul(cell);
      const own = size * 0.5;
      return color('#8fd0cf').mul(exp(d.div(luck.x.mul(size).add(own)).pow(2).mul(-2.2))).mul(smoothstep(0.62, 1, luck.y).mul(bright * 0.75));
    };
    const snow = specks(0.45, 0.17, 0.007, 0.4).add(specks(1.4, 0.36, 0.016, 0.32)).add(specks(3.4, 0.7, 0.034, 0.22));
    paint = paint.add(snow.mul(smoothstep(-0.9, 0.5, up).mul(0.8).add(0.3)).mul(day.mul(0.7).add(0.3)));
    const motes = (metres: number, cell: number, tint: string): Colour => {
      const q = at(metres).add(past).add(vec2(sin(time.mul(0.13)).mul(0.5), sin(time.mul(0.17).add(1)).mul(0.3))).div(cell).toVar();
      const luck = hash(floor(q).add(metres * 3)).toVar();
      const d = length(fract(q).sub(luck.mul(0.5).add(0.25))).mul(cell);
      const pulse = sin(time.mul(luck.x.add(0.5)).add(luck.y.mul(40))).mul(0.5).add(0.5).pow(2);
      const spot = exp(d.mul(d).mul(-900 / metres)).mul(1.5).add(exp(d.mul(-11)).mul(0.22));
      return color(tint).mul(spot).mul(pulse).mul(smoothstep(0.7, 0.74, luck.x)).mul(0.75);
    };
    paint = paint.add(motes(5, 1.3, '#38e0d8')).add(motes(8.5, 1.9, '#7a78ff')).toVar();

    // The glass itself: thick, old and never cleaned.
    const q = positionLocal.xy.div(p.radius).toVar();
    const r = length(q).toVar();
    const grime = texture(noise, q.mul(0.33).add(p.z * 0.37));
    const smear = texture(noise, vec2(q.x.mul(0.17).add(q.y.mul(0.1)), q.y.mul(0.22).sub(q.x.mul(0.16))).add(p.z * 0.71)).a;
    paint = paint.mul(vec3(0.88, 1.0, 0.95)).add(color('#3d7078').mul(smoothstep(0.5, 0.8, smear)).mul(0.11));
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
    const bead = smoothstep(size, size.mul(0.75), length(inside.mul(vec2(1.15, 0.85)))).mul(smoothstep(0.76, 0.8, luck.y));
    paint = mix(paint, paint.mul(0.72).add(color('#7fd0cc').mul(smoothstep(0.02, -0.1, inside.y)).mul(0.1)), bead);
    // Algae and shadow gathering at the rim.
    const growth = smoothstep(0.0, 0.07, r.add(grime.b.mul(0.3)).add(q.y.negate().mul(0.09)).sub(1.12));
    paint = mix(paint, mix(color('#0b1f16'), color('#24402a'), smoothstep(0.45, 0.6, grime.r)).mul(0.6), growth.mul(0.88));
    paint = paint.mul(smoothstep(1.12, 0.55, r).mul(0.75).add(0.25));
    // The lantern-lit room, caught faintly as a crescent that shifts with the viewer.
    const c = q.sub(vec2(drift.x.mul(0.12), drift.y.mul(0.12).add(0.06)));
    const crescent = smoothstep(0.05, 0.0, abs(length(c).sub(0.76)).sub(0.012)).mul(smoothstep(0.35, 0.75, c.y.sub(c.x.mul(0.7)).div(max(length(c), 0.1))));
    paint = paint.add(color('#ff9a4a').mul(crescent).mul(smoothstep(0.3, 0.75, grime.b)).mul(0.13));
    return paint.mul(float(0.76));
  })();
  return material;
}
