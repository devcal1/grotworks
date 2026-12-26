import * as THREE from 'three/webgpu';
import { abs, atan, attribute, cameraPosition, color, cos, exp, float, Fn, fract, length, mix, modelWorldMatrixInverse, positionLocal, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { BLOCK, MOUTH } from '../../sim/diving.ts';
import { HULL, inwardAt, type Mount, radiusAt } from '../../sim/hull.ts';
import { HELM, type SubLevel } from '../../sim/level.ts';
import type { Assets } from './assets.ts';
import { BARS, bowGlass, bowSpot } from './bow.ts';
import { hullFittings } from './fitted.ts';
import { noiseTexture } from './noise.ts';
import { seaTime, through } from './sea.ts';
import { muzzle } from './lures.ts';
import { BRASS, IRON, type Skin, Timber } from './timber.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** Thickness of the hull's timbers, as in diving.ts. */
export const SKIN = 0.3;
const ENDS = 11.25;
/** The glass in her nose, a little taller than it is from inside. */
const GLAZED = { x0: HELM.bow.x0, y0: HELM.bow.y0 - 0.1, y1: HELM.bow.y1 + 0.1 };
/** A surface through points given by two shares, 0 to 1. It faces the way that turning from the first to the second does. */
function grid(n: number, m: number, at: (i: number, k: number) => THREE.Vector3): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, m, n);
  const { position, uv: spread } = g.attributes as Record<string, THREE.BufferAttribute>;
  for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
    const p = at(i / n, k / m);
    position!.setXYZ(i * (m + 1) + k, p.x, p.y, p.z);
    spread!.setXY(i * (m + 1) + k, p.x + p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}
/** Bare boards above, and whatever paint was going cheap: patches of it above the line, tar red below. */
const PLANKS = ['#7a5e45', '#6a5340', '#8a6a4a', '#5f5048', '#94754e', '#6b5a4c'];
const PAINTS = ['#3f6a68', '#4a7a70', '#a8823f', '#7a3a2c', '#56707a'];
const TAR = ['#6d3026', '#5c2a26', '#78382a', '#4e2a2a'];
/** The height of the painted line. */
const LINE = -1.0;

/** The colour of a plank whose middle is here. */
function plankColour(at: THREE.Vector3, luck: number, pick: number): string {
  const from = (list: string[]) => list[Math.floor(pick * list.length)]!;
  const line = LINE + Math.sin(at.x * 1.3) * 0.08;
  if (at.y < line) return from(TAR);
  if (at.y < line + 0.34) return luck < 0.82 ? '#c4b48c' : from(PLANKS);
  // Whole stretches were painted at a time, and boards have been replaced since.
  const stretch = Math.sin(at.x * 0.9 + 1.4) + Math.sin(at.x * 0.37 + at.y * 1.1 + Math.sign(at.z)) + Math.sin(at.y * 1.7);
  if (stretch > 0.75 && luck < 0.8) return PAINTS[Math.abs(Math.floor(at.x * 0.31 + Math.sign(at.z) * 2)) % PAINTS.length]!;
  return luck < 0.06 ? from(PAINTS) : from(PLANKS);
}

/** The sub from outside: planks and hoops, warm windows, the hatch to come home by, and all that art/rigging.py hangs on her. */
export class SubShell {
  readonly group = new THREE.Group();
  private readonly screw: THREE.Object3D;
  private readonly rudder: THREE.Object3D;
  private readonly warm = uniform(1);
  private spillage?: THREE.Material;

  constructor(level: SubLevel, assets: Assets, painted: THREE.Material) {
    const t = new Timber(301);
    const girth = 2 * Math.PI * (HULL.radius + SKIN);
    const skin: Skin = (x, v, sunk) => {
      const turn = (v / girth) * Math.PI * 2;
      const r = Math.max(0.05, radiusAt(x) + SKIN - sunk);
      return v3(x, HULL.axis - Math.cos(turn) * r, Math.sin(turn) * r);
    };
    // Straight down is where the boards meet, and where the hatch is.
    const hatch = [{ u0: MOUTH.x - 0.58, u1: MOUTH.x + 0.58, v0: 0, v1: 0.58 }, { u0: MOUTH.x - 0.58, u1: MOUTH.x + 0.58, v0: girth - 0.58, v1: girth }];
    t.curve(skin, { u0: -ENDS, u1: HELM.bow.x0, v0: 0, v1: girth }, hatch, (u, v) => plankColour(skin(u, v, 0), t.random(), t.random()), { wide: [0.26, 0.46], long: [0.8, 1.7] });

    const mesh = (timber: Timber) => {
      const m = new THREE.Mesh(timber.geometry(), painted);
      this.group.add(m);
      return m;
    };
    // Iron hoops, each hammered on a little crooked.
    for (const x of [-10.2, -8.1, -5.9, -3.4, 1.0, 3.5, 5.9, 8.2, 9.8]) {
      const r = radiusAt(x) + SKIN + 0.02;
      t.shape(new THREE.TorusGeometry(r, 0.055, 5, 56).scale(1, 1, 2.6), place(x, HULL.axis, 0, 0, Math.PI / 2 + t.random(-0.012, 0.012)), '#34333b', IRON, 0.55);
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        t.shape(new THREE.SphereGeometry(0.05, 6, 4), place(x, HULL.axis + Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05)), '#4a4850', IRON, 0.8);
      }
    }
    muzzle(t);
    // Keel, in two lengths with the hatch between, and a skid down either side.
    const beams = (from: number, to: number, down: number, turn: number, tall: number, wide: number, colour: string) => {
      const steps = Math.max(1, Math.round((to - from) / 1.3));
      for (let i = 0; i < steps; i++) {
        const [a, b] = [i, i + 1].map((n) => {
          const x = from + ((to - from) * n) / steps;
          const r = radiusAt(x) + SKIN + down;
          return v3(x, HULL.axis - Math.cos(turn) * r, Math.sin(turn) * r);
        }) as [THREE.Vector3, THREE.Vector3];
        t.beam(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), v3(0, -Math.cos(turn), Math.sin(turn)), [a.distanceTo(b) + 0.05, tall, wide], colour, { crooked: 0.015 });
      }
    };
    beams(-9.6, MOUTH.x - 0.95, 0.12, 0, 0.42, 0.34, '#4d3b30');
    beams(MOUTH.x + 0.95, 9.8, 0.12, 0, 0.42, 0.34, '#4d3b30');
    for (const side of [-1, 1]) {
      beams(-6.5, 6.8, 0.2, side * 0.46, 0.5, 0.24, '#5a4334');
      // Diving planes, bow and stern.
      for (const [x, long] of [[7.4, 1.5], [-8.6, 1.9]] as const) {
        const r = radiusAt(x) + SKIN;
        for (let k = 0; k < 4; k++) t.beam(v3(x - 0.45 + k * 0.32, HULL.axis - 0.1, side * (r + long / 2 - 0.15)), v3(0.12, 0.05, side), v3(0, 1, 0), [long - k * 0.12, 0.08, 0.31], '#6a5340');
        t.beam(v3(x, HULL.axis - 0.03, side * (r + long * 0.35)), v3(1, 0, 0), v3(0, 1, 0), [1.35, 0.1, 0.12], '#34333b', { finish: IRON });
      }
    }
    this.rails(t);
    this.group.add(new THREE.Mesh(assets.rigging.get('rigging')!, painted));
    const lit = new THREE.MeshBasicNodeMaterial({ fog: false });
    const tint = attribute<'vec4'>('_tint', 'vec4').xyz;
    lit.colorNode = tint.mul(tint).mul(5).mul(this.warm).mul(through(length(positionWorld.sub(cameraPosition)), 0.55));
    this.group.add(new THREE.Mesh(assets.rigging.get('glow')!, lit));
    for (const p of level.riding) this.halo(place(p.x, p.y, p.z - 0.25), 3, 0.5);
    for (const side of [-1, 1]) this.halo(place(10.6, HULL.axis + 2.3, side * 1.95, 0, Math.PI / 2), 3.4, 0.5);

    // The stern: an iron cap, and the screw's shaft.
    t.shape(new THREE.CylinderGeometry(1.2, radiusAt(ENDS) + SKIN + 0.05, 0.35, 32), place(-ENDS - 0.1, HULL.axis, 0, 0, 0, Math.PI / 2), '#34333b', IRON, 0.5);
    t.shape(new THREE.CylinderGeometry(0.16, 0.26, 0.9, 14), place(-ENDS - 0.6, HULL.axis, 0, 0, 0, Math.PI / 2), '#4a4850', IRON, 0.5);
    this.nose(t);

    const glass = this.glassMaterial();
    const pane = (m: Mount, r: number, out: number) => {
      const group = new THREE.Group();
      group.rotation.set(m.tilt, m.yaw + Math.PI, 0, 'YXZ');
      const n = inwardAt(m.x, m.y, m.z);
      group.position.set(m.x - n.x * out, m.y - n.y * out, m.z - n.z * out);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 28), glass);
      disc.position.z = 0.02;
      group.add(disc);
      group.updateMatrix();
      this.group.add(group);
      return group.matrix;
    };
    for (const p of level.fittings.portholes) {
      const stand = pane(p, p.radius, SKIN + 0.05);
      t.shape(new THREE.TorusGeometry(p.radius + 0.05, 0.075, 8, 28), stand, '#a87434', BRASS, 0.6);
      t.shape(new THREE.CylinderGeometry(p.radius + 0.17, p.radius + 0.22, 0.1, 28, 1, true).rotateX(Math.PI / 2), stand, '#34333b', IRON, 0.4);
      t.shape(new THREE.RingGeometry(p.radius + 0.1, p.radius + 0.17, 28).translate(0, 0, 0.05), stand, '#34333b', IRON, 0.4);
      this.halo(stand, p.radius * 5.5, 0.5);
      this.spill(p, p.radius, (x, turn) => skin(x, (turn / (Math.PI * 2)) * girth, -0.035));
    }
    this.group.add(new THREE.Mesh(bowGlass(SKIN - 0.04, ENDS - 0.04, GLAZED, true), this.bowMaterial(level)));
    this.halo(place(ENDS + 0.5, HULL.axis + 0.2, 0, 0, Math.PI / 2), 7.5, 0.2);
    for (const side of [-1, 1]) this.halo(place(ENDS - 0.5, HULL.axis + 0.2, side * 2.5, 0, Math.PI / 2), 4.5, 0.14);

    // The way home: a lit well with a ring round it and a ladder hanging down.
    const { x, y } = MOUTH;
    t.shape(new THREE.TorusGeometry(0.58, 0.09, 8, 32), place(x, y - 0.04, 0, Math.PI / 2), '#b9802f', BRASS, 0.7);
    t.shape(new THREE.CylinderGeometry(0.53, 0.53, 0.8, 28, 1, true).scale(-1, 1, 1), place(x, y + 0.36, 0), '#7a5a38', IRON, 0.4);
    for (const z of [-0.2, 0.2]) t.shape(new THREE.CylinderGeometry(0.022, 0.022, 1.9, 8), place(x - 0.42, y - 0.5, z), '#8f6330', BRASS, 0.5);
    for (let i = 0; i < 6; i++) t.shape(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8), place(x - 0.42, y - 1.35 + i * 0.29, 0, Math.PI / 2), '#8f6330', BRASS, 0.6);
    const well = new THREE.Mesh(new THREE.CircleGeometry(0.53, 28).rotateX(Math.PI / 2), glass);
    well.position.set(x, y + 0.55, 0);
    this.group.add(well);
    this.halo(place(x, y + 0.1, 0), 4.2, 0.6);

    // The block that the winch's rope runs down through, on a bracket under the keel.
    const under = HULL.axis - radiusAt(BLOCK.x) - SKIN;
    for (const s of [-0.11, 0.11]) t.block([BLOCK.x - 0.09, BLOCK.y - 0.16, s - 0.02], [BLOCK.x + 0.09, under + 0.1, s + 0.02], '#34333b', IRON);
    t.shape(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 24), place(BLOCK.x, BLOCK.y, 0, Math.PI / 2), '#a87434', BRASS, 0.6);
    for (const s of [-0.08, 0.08]) t.shape(new THREE.TorusGeometry(0.18, 0.03, 8, 26), place(BLOCK.x, BLOCK.y, s), '#b9802f', BRASS, 0.7);
    t.shape(new THREE.CylinderGeometry(0.04, 0.04, 0.34, 12), place(BLOCK.x, BLOCK.y, 0, Math.PI / 2), '#4a4850', IRON, 0.7);

    mesh(t);
    const s = new Timber(330);
    for (let i = 0; i < 4; i++) {
      const turn = place(0, 0, 0, (i * Math.PI) / 2).multiply(place(0, 0.72, 0, 0, 0.62));
      s.shape(new THREE.CylinderGeometry(0.36, 0.13, 1.25, 12).scale(1, 1, 0.12), turn.multiply(place(0, 0, 0, 0, Math.PI / 2)), '#94692f', BRASS, 0.6);
    }
    s.shape(new THREE.SphereGeometry(0.26, 14, 10).scale(1.5, 1, 1), new THREE.Matrix4(), '#94692f', BRASS, 0.5);
    this.screw = mesh(s);
    this.screw.position.set(-ENDS - 1.05, HULL.axis, 0);

    this.group.add(...hullFittings(painted, SKIN, -ENDS - 1.05));

    const r = new Timber(331);
    for (let k = 0; k < 4; k++) r.beam(v3(-0.2 - k * 0.34, 0.05 * (k % 2), 0), v3(0.04, 1, 0), v3(0, 0, 1), [2.7 - k * 0.16, 0.1, 0.33], '#6a5340');
    for (const h of [-0.8, 0.8]) r.beam(v3(-0.7, h, 0), v3(1, 0, 0), v3(0, 0, 1), [1.5, 0.15, 0.13], '#34333b', { finish: IRON });
    this.rudder = mesh(r);
    this.rudder.position.set(-ENDS - 1.6, HULL.axis, 0);
  }

  /** Her nose: an iron brow and chin with glass between them all the way round, in brass, with iron bars. */
  private nose(t: Timber): void {
    const { x0, y0, y1 } = GLAZED;
    const skin = (x: number) => radiusAt(x) + SKIN + 0.02;
    const iron = '#34333b';
    for (const [y, up] of [[y1, 1], [y0, -1]] as const) {
      // Round her from the glass on one side to the glass on the other, then down or up the front.
      const lap = grid(14, 22, (i, k) => {
        const x = x0 - 0.04 + (ENDS - x0 + 0.04) * i;
        const turn = Math.acos(Math.min(1, Math.abs(y - HULL.axis) / skin(x))) * (1 - k * 2) * up;
        return v3(x, HULL.axis + up * Math.cos(turn) * skin(x), Math.sin(turn) * skin(x));
      });
      const wide = Math.sqrt(skin(ENDS) ** 2 - (y - HULL.axis) ** 2);
      const front = grid(5, 16, (i, k) => {
        const z = (1 - k * 2) * wide * up;
        const rim = HULL.axis + up * Math.sqrt(skin(ENDS) ** 2 - z * z);
        return v3(ENDS, rim + (y - rim) * i, z);
      });
      for (const g of [lap, front]) t.shape(g, new THREE.Matrix4(), iron, IRON, 0.25);
      // Riveted where they meet the frame, and round the edge of the front.
      for (let i = 1; i < 36; i++) {
        const p = bowSpot((i / 36) * 3, y + up * 0.17, SKIN + 0.03, ENDS + 0.01, x0);
        t.shape(new THREE.SphereGeometry(0.035, 6, 4), place(p.x, p.y, p.z), '#5a565e', IRON, 0.8);
      }
    }
    const bar = (points: THREE.Vector3[], r: number, colour: string, finish: typeof IRON, closed = false) =>
      t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'centripetal'), points.length * 3, r, 8, closed), new THREE.Matrix4(), colour, finish, 0.55);
    const spot = (u: number, y: number) => bowSpot(u, y, SKIN + 0.02, ENDS + 0.02, x0);
    const round = Array.from({ length: 31 }, (_, i) => (i / 30) * 3);
    bar([...round.map((u) => spot(u, y1)), ...[0.75, 0.5, 0.25].map((k) => spot(3, y0 + (y1 - y0) * k)), ...round.toReversed().map((u) => spot(u, y0)), ...[0.25, 0.5, 0.75].map((k) => spot(0, y0 + (y1 - y0) * k))], 0.1, '#a87434', BRASS, true);
    for (const u of BARS) bar([0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => spot(u, y0 + (y1 - y0) * k)), Number.isInteger(u) ? 0.085 : 0.05, '#4a4850', IRON);
  }

  /**
   * The bow's glass from outside: the helm seen through it, lamplit and out of focus. The room itself is not drawn for divers, so
   * its floor, walls, wheel and lanterns are worked out along the line of sight.
   */
  private bowMaterial(level: SubLevel): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    m.colorNode = Fn(() => {
      const from = positionLocal.toVar();
      const way = from.sub(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz).normalize().toVar();
      const safe = (v: THREE.Node<'float'>) => v.lessThan(0).select(v.min(-0.001), v.max(0.001));
      const to = (low: number, high: number, at: THREE.Node<'float'>, d: THREE.Node<'float'>) => d.lessThan(0).select(float(low), float(high)).sub(at).div(safe(d)).max(0);
      const [tx, ty, tz] = [to(HELM.x0, 40, from.x, way.x).toVar(), to(0, HELM.height, from.y, way.y).toVar(), to(-3, 3, from.z, way.z).toVar()];
      const hit = from.add(way.mul(tx.min(ty).min(tz))).toVar();
      // Boards run the length of the room, and up the wall at the end of it.
      const flat = ty.lessThan(tx.min(tz));
      const across = flat.select(hit.z, hit.y);
      const seam = smoothstep(0.0, 0.1, abs(fract(across.mul(3.4)).sub(0.5)));
      const grain = texture(noiseTexture(), vec2(hit.x.add(hit.z.mul(0.3)).mul(0.12), across.mul(0.9))).level(float(0)).r;
      let light: THREE.Node<'float'> = float(0.05);
      let flames: THREE.Node<'float'> = float(0);
      for (const l of level.fittings.lanterns.slice(0, HELM.fittings.lanterns.length)) {
        const lamp = vec3(l.x, l.y - l.rope, l.z);
        const off = hit.sub(lamp);
        light = light.add(float(l.live ? 1.1 : 0.6).div(off.dot(off).mul(1.5).add(0.3)));
        const near = lamp.sub(from).dot(way).max(0);
        const miss = length(from.add(way.mul(near)).sub(lamp));
        flames = flames.add(exp(miss.mul(-13)).mul(5)).add(exp(miss.mul(-2.6)).mul(0.42));
      }
      let paint: THREE.Node<'vec3'> = mix(color('#54230a'), color('#d07a34'), smoothstep(0.3, 0.7, grain)).mul(seam.mul(0.75).add(0.25)).mul(light).mul(0.9);
      // The wheel and its stand, dark against all that.
      const { wheel } = HELM.fittings;
      const t = float(wheel.x).sub(from.x).div(way.x.min(-0.02));
      const disc = from.add(way.mul(t)).sub(vec3(wheel.x, wheel.y, wheel.z)).yz.toVar();
      const out = length(disc);
      const spokes = abs(sin(atan(disc.y, disc.x).mul(4))).mul(out);
      const stand = smoothstep(0.02, 0, abs(disc.y).sub(0.17)).mul(smoothstep(0.02, 0, disc.x));
      const shape = smoothstep(0.02, 0, abs(out.sub(wheel.radius)).sub(0.045)).max(smoothstep(0.1, 0.05, spokes).mul(smoothstep(0.6, 0.57, out))).max(stand).mul(way.x.lessThan(-0.05).select(float(1), float(0)));
      paint = mix(paint, paint.mul(0.12), shape).add(vec3(1, 0.55, 0.2).mul(flames)).add(vec3(0.07, 0.022, 0.005));
      // Old thick glass, dirtier towards its bars.
      const pane = attribute<'vec4'>('pane', 'vec4');
      const rim = abs(pane.x).oneMinus().mul(pane.z).min(abs(pane.y).oneMinus().mul(pane.w));
      const grime = texture(noiseTexture(), uv().mul(0.31)).r;
      const flicker = sin(seaTime.mul(9.1)).mul(0.03).add(sin(seaTime.mul(3.3)).mul(0.05)).add(1);
      const far = length(positionWorld.sub(cameraPosition));
      return paint.mul(smoothstep(-0.05, 0.3, rim).mul(0.65).add(0.35)).mul(grime.mul(0.5).add(0.65)).mul(flicker).mul(this.warm).mul(through(far, 0.55));
    })();
    return m;
  }

  /** A crooked rail to hold on to, along her back. The rest that is nailed there comes from art/rigging.py. */
  private rails(t: Timber): void {
    for (const z of [-0.95, 0.95]) for (let x = -5; x <= 6.2; x += 1.4) {
      const y = HULL.axis + Math.sqrt(Math.max(0, (radiusAt(x) + SKIN) ** 2 - z * z));
      t.beam(v3(x, y + 0.3, z), v3(t.random(-0.06, 0.06), 1, t.random(-0.06, 0.06)), v3(1, 0, 0), [0.72, 0.07, 0.07], '#6a5340');
      if (x + 1.4 < 6.3) t.beam(v3(x + 0.7, y + 0.62 + t.random(-0.02, 0.02), z), v3(1, t.random(-0.03, 0.03), 0), v3(0, 1, 0), [1.45, 0.05, 0.06], '#7a6048');
    }
  }

  /** Lamplight from a window, lying on the planks round it. */
  private spill(m: Mount, r: number, skin: (x: number, turn: number) => THREE.Vector3): void {
    const n = inwardAt(m.x, m.y, m.z);
    const inward = v3(n.x, n.y, n.z);
    const along = v3(1, 0, 0).addScaledVector(inward, -n.x).normalize();
    const up = inward.clone().cross(along);
    const [rings, spokes, reach] = [8, 28, r * 4.2];
    const [position, far, index]: [number[], number[], number[]] = [[], [], []];
    for (let i = 0; i <= rings; i++) for (let k = 0; k <= spokes; k++) {
      const out = r + (reach - r) * (i / rings);
      const a = (k / spokes) * Math.PI * 2;
      const p = v3(m.x, m.y, m.z).addScaledVector(along, Math.cos(a) * out).addScaledVector(up, Math.sin(a) * out);
      position.push(...skin(p.x, Math.atan2(p.z, HULL.axis - p.y)).toArray());
      far.push(i / rings, 0);
      if (i < rings && k < spokes) {
        const at = i * (spokes + 1) + k;
        index.push(at, at + 1, at + spokes + 1, at + 1, at + spokes + 2, at + spokes + 1);
      }
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(far, 2)).setIndex(index);
    this.spillage ??= this.spillMaterial();
    const mesh = new THREE.Mesh(g, this.spillage);
    mesh.renderOrder = 6;
    this.group.add(mesh);
  }

  private spillMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const away = uv().x;
    const grain = texture(noiseTexture(), vec2(positionLocal.x.mul(0.12), positionLocal.y.mul(1.1))).r;
    m.colorNode = vec3(0.85, 0.24, 0.05).mul(away.oneMinus().pow(2.4)).mul(grain.mul(0.9).add(0.35)).mul(this.warm).mul(through(length(positionWorld.sub(cameraPosition)), 0.7));
    return m;
  }

  /** Old glass with a lamplit room behind it. */
  private glassMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    const q = uv().sub(0.5).mul(2);
    const r = length(q);
    const grime = texture(noiseTexture(), q.mul(0.3).add(positionWorld.xz.mul(0.13)));
    const flicker = sin(seaTime.mul(9.1).add(positionWorld.x)).mul(0.03).add(sin(seaTime.mul(3.3).add(positionWorld.x.mul(2))).mul(0.05)).add(1);
    const lamp = exp(length(q.sub(vec2(0.18, 0.22))).mul(-2.2)).mul(4.2).add(0.75);
    const far = length(positionWorld.sub(cameraPosition));
    m.colorNode = mix(color('#ff8a2e'), color('#ffd08a'), smoothstep(0.7, 0.1, r)).mul(lamp).mul(grime.r.mul(0.5).add(0.6)).mul(flicker).mul(this.warm).mul(through(far, 0.55));
    return m;
  }

  /** Lamplight caught in the water before a window. It carries further than anything else out here. */
  private halo(at: THREE.Matrix4, size: number, strength: number): void {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const r = length(positionLocal.xy).mul(2);
    const far = length(positionWorld.sub(cameraPosition));
    m.colorNode = vec3(1, 0.5, 0.17).mul(exp(r.mul(-5)).sub(exp(-5)).max(0)).mul(strength).mul(this.warm).mul(exp(far.mul(-0.026))).mul(smoothstep(0.5, 3, far)).mul(cos(r).mul(0.2).add(0.8));
    const s = new THREE.Sprite(m as unknown as THREE.SpriteMaterial);
    s.scale.setScalar(size);
    s.position.setFromMatrixPosition(at).add(v3(0, 0, 0.25).applyMatrix4(new THREE.Matrix4().extractRotation(at)));
    s.renderOrder = 7;
    this.group.add(s);
  }

  /** `flames` is how brightly the lanterns aboard are burning. */
  update(turns: number, wheel: number, flames: number): void {
    this.screw.rotation.x = turns * Math.PI * 2;
    this.rudder.rotation.y = -wheel * 0.5;
    // Dark means dark: there are things that come to a light.
    this.warm.value = 0.008 + 0.992 * Math.max(0, (flames - 0.06) / 0.94);
  }
}
