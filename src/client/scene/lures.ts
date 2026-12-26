import * as THREE from 'three/webgpu';
import { abs, color, float, floor, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl';
import type { Craft } from '../../sim/craft.ts';
import { HULL, radiusAt } from '../../sim/hull.ts';
import type { SubLevel } from '../../sim/level.ts';
import { type Lure, type LureKind, LURES, MUZZLE } from '../../sim/lures.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Beat } from './beats.ts';
import type { Bubbles } from './bubbles.ts';
import { glowing } from './depths.ts';
import { ease } from './ease.ts';
import { noiseTexture } from './noise.ts';
import { seaTime } from './sea.ts';
import { Sign } from './signs.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

/** The tin drummers and the flares: on their hooks, in the hand and in the sea; the tube they go out by; and the pulse along the hull. */

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const rod = (r0: number, r1: number, long: number, sides = 14) => new THREE.CylinderGeometry(r0, r1, long, sides);
const ball = (r: number, x = 1, y = 1, z = 1) => new THREE.SphereGeometry(r, 18, 12).scale(x, y, z);

/** How strongly the jars are going through the hull, 0 to 1. */
export const shock = uniform(0);

const [TIN, COAT] = ['#5f9a3c', '#b3291c'];
const SHOULDER = { x: 0.075, y: 0.245 };

/** One arm with its stick, from the shoulder at the origin, reaching out over the drum along +Z. */
function drumArm(t: Timber, side: number, at = v3(0, 0, 0)): void {
  const arm = (g: THREE.BufferGeometry, m: THREE.Matrix4, paint: string, finish: typeof IRON) => t.shape(g, m.premultiply(new THREE.Matrix4().makeTranslation(at.x, at.y, at.z)), paint, finish, 0.6);
  arm(rod(0.018, 0.022, 0.1), place(side * 0.014, -0.022, 0.04, 1.1, 0, side * 0.25), COAT, IRON);
  arm(ball(0.022), place(side * 0.022, -0.045, 0.085), TIN, IRON);
  arm(rod(0.006, 0.008, 0.13, 8), place(0, -0.03, 0.125, 1.35, 0, side * 0.3), '#d8b878', WOOD);
  arm(ball(0.014), place(-side * 0.02, -0.018, 0.186), '#f2e3bd', WOOD);
}

/** A goblin of painted tin with a key in its back and a drum on its belly. It stands on y = 0 and looks along +Z. */
export function drummer(t: Timber, arms = true): void {
  for (const s of [-1, 1]) {
    t.shape(ball(0.036, 1, 0.6, 1.5), place(s * 0.042, 0.02, 0.014), '#1f1a1c', IRON, 0.7);
    t.shape(rod(0.026, 0.024, 0.08), place(s * 0.04, 0.07, 0), '#e8dfc4', IRON, 0.5);
  }
  t.shape(rod(0.066, 0.084, 0.16, 22), place(0, 0.185, 0), COAT, IRON, 0.7);
  for (const y of [0.108, 0.262]) t.shape(new THREE.TorusGeometry(y < 0.2 ? 0.084 : 0.067, 0.007, 6, 24), place(0, y, 0, Math.PI / 2), '#d9a63c', BRASS, 0.8);
  // The drum, on a slant, with white cords up and down it.
  const tilt = 0.45;
  t.shape(rod(0.064, 0.064, 0.07, 24), place(0, 0.17, 0.115, tilt), '#2c57a0', IRON, 0.6);
  t.shape(rod(0.059, 0.059, 0.076, 24), place(0, 0.17, 0.115, tilt), '#f4ead0', WOOD, 0.4);
  for (const s of [-1, 1]) t.shape(new THREE.TorusGeometry(0.064, 0.0065, 6, 24), place(0, 0.17 + s * 0.034 * Math.cos(tilt), 0.115 + s * 0.034 * Math.sin(tilt), Math.PI / 2 + tilt), '#d9a63c', BRASS, 0.8);
  // A head too big for it, ears wider than its shoulders, and all its teeth.
  t.shape(ball(0.072, 1.05, 0.9, 0.95), place(0, 0.325, 0.004), TIN, IRON, 0.7);
  for (const s of [-1, 1]) {
    t.shape(new THREE.ConeGeometry(0.03, 0.12, 10).scale(1, 1, 0.4), place(s * 0.115, 0.342, -0.006, 0, 0, -s * 1.25), TIN, IRON, 0.7);
    t.shape(ball(0.021), place(s * 0.029, 0.343, 0.059), '#fff3c4', IRON, 0.8);
    t.shape(ball(0.009), place(s * 0.027, 0.343, 0.078), '#140d0c', IRON, 0.8);
    if (arms) drumArm(t, s, v3(s * SHOULDER.x, SHOULDER.y, 0.01));
  }
  t.shape(new THREE.ConeGeometry(0.014, 0.05, 10), place(0, 0.325, 0.09, Math.PI / 2 + 0.3), TIN, IRON, 0.7);
  t.shape(ball(0.036, 1.05, 0.36, 0.5), place(0, 0.294, 0.056), '#3a0d10', IRON, 0.4);
  for (let i = 0; i < 5; i++) t.block([-0.03 + i * 0.0125, 0.29, 0.066], [-0.021 + i * 0.0125, 0.302, 0.0755], '#fff6dc', IRON);
  // A paper-hat of brass with a ring to hang it by, and the key.
  t.shape(rod(0.044, 0.056, 0.05, 20), place(0, 0.392, 0), '#d9a63c', BRASS, 0.8);
  t.shape(new THREE.TorusGeometry(0.014, 0.004, 6, 14), place(0, 0.428, 0), '#8a8790', IRON, 0.8);
  t.shape(rod(0.007, 0.007, 0.06, 8), place(0, 0.2, -0.098, Math.PI / 2), '#d9a63c', BRASS, 0.8);
  for (const s of [-1, 1]) t.shape(new THREE.TorusGeometry(0.021, 0.0075, 7, 16), place(s * 0.024, 0.2, -0.132), '#d9a63c', BRASS, 0.8);
}

/** A fat paper stick with a brass cap, a wire to hang it by, and a warning band. It stands on y = 0. */
export function flare(t: Timber): void {
  t.shape(rod(0.036, 0.036, 0.25, 20), place(0, 0.145, 0), '#c4301f', WOOD, 0.4);
  t.shape(rod(0.0375, 0.0375, 0.06, 20), place(0, 0.17, 0), '#f1dfae', WOOD, 0.4);
  for (const y of [0.152, 0.188]) t.shape(rod(0.0382, 0.0382, 0.006, 20), place(0, y, 0), '#221816', WOOD, 0.4);
  t.shape(rod(0.043, 0.047, 0.045, 20), place(0, 0.023, 0), '#c0892f', BRASS, 0.8);
  t.shape(rod(0.03, 0.042, 0.035, 20), place(0, 0.285, 0), '#c0892f', BRASS, 0.8);
  t.shape(new THREE.TorusGeometry(0.02, 0.0035, 6, 16), place(0, 0.32, 0), '#9a97a0', IRON, 0.8);
}

const SHAPE: Record<LureKind, (t: Timber) => void> = { drummer, flare };
/** One of them by itself, as a loose thing. */
export function lureShape(kind: LureKind): THREE.BufferGeometry {
  const t = new Timber(kind === 'drummer' ? 971 : 972);
  SHAPE[kind](t);
  return t.geometry();
}

/** How far apart each kind hangs, and the hook above its feet. */
const APART: Record<LureKind, number> = { drummer: 0.27, flare: 0.13 };
const HOOKED: Record<LureKind, number> = { drummer: 0.435, flare: 0.335 };

/** The hooks on the loft's forward wall, with what is left on them, and the tube beside them. */
export class Locker {
  readonly group = new THREE.Group();
  private readonly hung: THREE.Object3D[][];
  private readonly swing = [0, 0];
  private readonly door = new THREE.Group();
  private readonly ready = uniform(new THREE.Color());
  private slam = 0;

  constructor(level: SubLevel, shapes: Record<LureKind, THREE.BufferGeometry>, painted: THREE.Material, lit: THREE.Light[]) {
    const mesh = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, painted);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    // On a wall that faces aft: +X is to starboard, and +Z out from the wall.
    const wall = new THREE.Group();
    const [first, last] = [level.hooks[0]!, level.hooks.at(-1)!];
    const middle = (first.z + last.z) / 2;
    wall.position.set(first.x + 0.07, 0, middle);
    wall.rotation.y = -Math.PI / 2;
    const top = first.y + 0.31;
    const t = new Timber(973);
    t.block([-0.66, top - 0.07, 0], [0.62, top + 0.05, 0.035], '#6b4f38');
    t.block([-0.66, top - 0.68, 0], [0.62, top - 0.53, 0.085], '#6b4f38');
    this.hung = LURES.map((kind, k) => {
      const many = TUNING.lures.many[k]!;
      return Array.from({ length: many }, (_, i) => {
        const x = level.hooks[k]!.z - middle + (i - (many - 1) / 2) * APART[kind];
        t.shape(new THREE.TorusGeometry(0.03, 0.007, 7, 14, Math.PI * 1.3), place(x, top, 0.062, 0, Math.PI / 2, Math.PI * 0.95), '#a8742f', BRASS, 0.7);
        const swings = new THREE.Group();
        swings.position.set(x, top - 0.02, 0.105);
        const one = mesh(shapes[kind]);
        one.position.y = -HOOKED[kind];
        swings.add(one);
        wall.add(swings);
        return swings;
      });
    });
    wall.add(mesh(t.geometry()));
    const words = new Sign(1.24, 0.12, lit, 620);
    words.write('names', (g, w, h) => {
      for (const [k, name] of ['DRUMMERS', 'FLARES'].entries()) {
        const [x, long] = [((level.hooks[k]!.z - middle + 0.62) / 1.24) * w, ((k ? 0.42 : 0.56) / 1.24) * w];
        g.fillStyle = '#e6d6ab';
        g.fillRect(x - long / 2, h * 0.06, long, h * 0.88);
        g.strokeStyle = '#0006';
        g.lineWidth = 3;
        g.strokeRect(x - long / 2, h * 0.06, long, h * 0.88);
        g.fillStyle = '#2a1a12';
        g.font = `900 ${h * 0.6}px Georgia, serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(name, x, h * 0.54, long * 0.88);
      }
    });
    words.mesh.position.set(0, top - 0.605, 0.106);
    wall.add(words.mesh);

    // The tube: a breech to load, and a pipe up through the planks to where it comes out.
    const { x, y, z } = level.tube;
    const pipe = new Timber(974);
    const [low, high] = [y - 0.24, y + 0.24];
    pipe.shape(new THREE.CylinderGeometry(0.17, 0.17, high - low, 28, 1, true, -Math.PI / 2 + 0.72, Math.PI * 2 - 1.44), place(x, y, z), '#a87434', BRASS, 0.6);
    pipe.shape(new THREE.CylinderGeometry(0.16, 0.16, high - low, 28, 1, true, -Math.PI / 2 + 0.72, Math.PI * 2 - 1.44).scale(-1, 1, 1).rotateY(Math.PI), place(x, y, z), '#241610', WOOD, 0.2);
    for (const h of [low - 0.015, high + 0.015]) {
      pipe.shape(rod(0.2, 0.2, 0.05, 28), place(x, h, z), '#7a5528', BRASS, 0.6);
      for (let i = 0; i < 8; i++) pipe.shape(ball(0.015), place(x + Math.cos(i * 0.785) * 0.182, h + 0.027, z + Math.sin(i * 0.785) * 0.182), '#c9973f', BRASS, 0.8);
    }
    pipe.shape(rod(0.135, 0.135, 1.6, 26), place(x, high + 0.8, z), '#a87434', BRASS, 0.25);
    pipe.shape(new THREE.TorusGeometry(0.14, 0.02, 8, 28), place(x, high + 0.28, z, Math.PI / 2), '#7a5528', BRASS, 0.6);
    // Down to the deck, and held to the wall by two straps.
    pipe.shape(rod(0.05, 0.07, low - level.tube.y + 0.95, 16), place(x, (low + level.tube.y - 0.95) / 2, z), '#5a5862', IRON, 0.6);
    for (const h of [y - 0.16, y + 0.16]) pipe.block([x + 0.14, h - 0.025, z - 0.1], [7.4, h + 0.025, z + 0.1], '#34333b', IRON);
    // Hinged at one edge of the opening.
    const flap = new Timber(975);
    flap.shape(new THREE.CylinderGeometry(0.178, 0.178, high - low - 0.03, 18, 1, true, -Math.PI / 2 - 0.74, 1.48), place(0.12, 0, -0.13), '#c08a3e', BRASS, 0.7);
    flap.shape(new THREE.CylinderGeometry(0.172, 0.172, high - low - 0.03, 18, 1, true, -Math.PI / 2 - 0.74, 1.48), place(0.12, 0, -0.13), '#6b4a22', BRASS, 0.5);
    flap.shape(rod(0.014, 0.014, high - low + 0.03, 10), place(0, 0, 0), '#5a5862', IRON, 0.7);
    flap.shape(ball(0.026), place(-0.07, 0, -0.22), '#a3301c', WOOD, 0.6);
    const leaf = mesh(flap.geometry());
    this.door.add(leaf);
    this.door.position.set(x - 0.12, y, z + 0.13);
    const glass = new THREE.MeshBasicNodeMaterial({ fog: false });
    glass.colorNode = this.ready;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), glass);
    bulb.position.set(x - 0.19, high + 0.05, z);
    this.group.add(wall, mesh(pipe.geometry()), this.door, bulb);
  }

  update({ hooks, tube }: Pick<Sub, 'hooks' | 'tube'>, beats: Beat[], time: number, dt: number): void {
    for (const b of beats) {
      if (b.what === 'hang' && b.index! >= RACKS) this.swing[b.index! - RACKS] = 1;
      // Everything on the wall jumps when it goes off.
      if (b.what === 'launch') this.swing.fill(0.6);
    }
    for (const [k, row] of this.hung.entries()) {
      const swing = this.swing[k] = this.swing[k]! * Math.exp(-1.7 * dt);
      for (const [i, one] of row.entries()) {
        one.visible = i < hooks[k]!;
        one.rotation.z = Math.sin(time * 6.5 + i * 0.7) * (swing * 0.22 + 0.012);
      }
    }
    // Shut while the sea is in it, and swung wide when it may be loaded.
    this.slam = ease(this.slam, tube > 0.35 ? 0 : 1, tube > 0.35 ? 26 : 5, dt);
    this.door.rotation.y = this.slam * 1.9;
    this.ready.value.set(tube > 0 ? '#ff3a1c' : '#35ff6a').multiplyScalar(tube > 0 ? (Math.sin(time * 14) > 0 ? 2 : 0.4) : 1.6);
  }
}
/** Beats count the hooks after the racks in the stores. */
const RACKS = TUNING.parts.racks.length;

/** Where the tube comes out, on the outside of her hull. */
export function muzzle(t: Timber): void {
  const out = v3(MUZZLE.out.x, MUZZLE.out.y, MUZZLE.out.z).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), out);
  const at = (d: number, x = 0, z = 0) => new THREE.Matrix4().compose(v3(MUZZLE.x, MUZZLE.y, MUZZLE.z).addScaledVector(out, d).add(v3(x, 0, z).applyQuaternion(turn)), turn, v3(1, 1, 1));
  t.shape(new THREE.CylinderGeometry(0.19, 0.17, 0.9, 26, 1, true), at(0.1), '#a87434', BRASS, 0.6);
  t.shape(new THREE.CylinderGeometry(0.165, 0.15, 0.9, 26, 1, true).scale(-1, 1, 1), at(0.1), '#1c1512', BRASS, 0.2);
  t.shape(new THREE.CircleGeometry(0.16, 24).rotateX(-Math.PI / 2), at(0.3), '#0a0808', BRASS, 0);
  for (const d of [0.12, 0.54]) t.shape(new THREE.TorusGeometry(0.19, 0.03, 8, 28).rotateX(Math.PI / 2), at(d), '#7a5528', BRASS, 0.7);
  for (let i = 0; i < 8; i++) t.shape(ball(0.026), at(0.16, Math.cos(i * 0.785) * 0.22, Math.sin(i * 0.785) * 0.22), '#c9973f', BRASS, 0.8);
}

/** A flare's own colour, on the water and through the windows. */
export const FLARE = new THREE.Color(1, 0.2, 0.13);
/** How brightly one burns at some age, with so long to go. It spits, and never holds still. */
export function burns({ age, left }: Pick<Lure, 'age' | 'left'>, time: number): number {
  return Math.min(1, age / 0.8) * Math.min(1, left / 5) * (0.86 + Math.sin(time * 41) * 0.07 + Math.sin(time * 17.3) * 0.07);
}
/** In the sea nobody could see a toy so small. */
const LARGER = 1.7;

/** Everything that has been sent off, out in the water. It keeps the world's coordinates. */
export class Sent {
  readonly group = new THREE.Group();
  /** Lights are few and always there, or everything would have to be made ready for them again. */
  private readonly light = new THREE.PointLight('#ff5a3c', 0, 48, 1.1);
  private readonly drummers: { group: THREE.Group; arms: THREE.Group[]; lamp: ReturnType<typeof glowing> }[];
  private readonly flares: { stick: THREE.Mesh; haze: ReturnType<typeof glowing>; heart: ReturnType<typeof glowing> }[];
  private known = new Set<number>();
  private dive = -1;

  constructor(painted: THREE.Material) {
    const [drummers, flares] = TUNING.lures.many as [number, number];
    const body = new Timber(976);
    drummer(body, false);
    const [tin, stick] = [body.geometry(), lureShape('flare')];
    const limbs = [-1, 1].map((s) => {
      const t = new Timber(977 + s);
      drumArm(t, s);
      return t.geometry();
    });
    this.drummers = Array.from({ length: drummers }, () => {
      const group = new THREE.Group();
      const arms = limbs.map((g, i) => {
        const arm = new THREE.Group();
        arm.position.set((i ? 1 : -1) * SHOULDER.x, SHOULDER.y, 0.01);
        arm.add(new THREE.Mesh(g, painted));
        return arm;
      });
      const lamp = glowing();
      lamp.glow.position.y = 0.44;
      lamp.glow.scale.setScalar(1.8);
      group.add(new THREE.Mesh(tin, painted), ...arms, lamp.glow);
      group.scale.setScalar(LARGER);
      group.visible = false;
      this.group.add(group);
      return { group, arms, lamp };
    });
    this.flares = Array.from({ length: flares }, () => {
      const [haze, heart] = [glowing(FLARE, 0.013), glowing(new THREE.Color(1, 0.72, 0.6), 0.01)];
      haze.glow.scale.setScalar(26);
      heart.glow.scale.setScalar(3.4);
      const mesh = new THREE.Mesh(stick, painted);
      mesh.scale.setScalar(LARGER);
      this.group.add(mesh, haze.glow, heart.glow);
      return { stick: mesh, haze, heart };
    });
    this.group.add(this.light);
  }

  update({ lures, dive, hunter }: Pick<Sub, 'lures' | 'dive' | 'hunter'>, craft: Craft, bubbles: Bubbles, time: number, dt: number): void {
    for (const l of lures) {
      // Out it comes in a great gout of air.
      if (this.dive === dive && !this.known.has(l.id) && l.age < 1) for (let i = 0; i < 6; i++) bubbles.blow({ x: l.x + (l.x - craft.x) * 0.02 * i, y: l.y + i * 0.12, z: l.z + (l.z - craft.z) * 0.02 * i }, l.y + 9, 9, 0.3);
    }
    [this.known, this.dive] = [new Set(lures.map((l) => l.id)), dive];
    const tin = lures.filter((l) => l.kind === 'drummer');
    for (const [i, { group, arms, lamp }] of this.drummers.entries()) {
      const l = tin[i];
      group.visible = !!l;
      if (!l) continue;
      const bitten = worried(l);
      const mad = bitten && hunter.mood === 'fooled' ? 1 : 0;
      group.position.set(l.x, l.y + Math.sin(time * 5) * 0.05, l.z);
      group.rotation.set(0.5 + Math.sin(time * 23) * 0.5 * mad, Math.PI / 2 - l.heading + Math.sin(time * 17) * 0.7 * mad, Math.sin(time * 4.4) * 0.18 + Math.sin(time * 19) * 0.6 * mad);
      for (const [k, arm] of arms.entries()) arm.rotation.x = -0.75 * (0.5 + 0.5 * Math.sin(l.age * Math.PI * 2 * 3.1 + k * Math.PI));
      lamp.strength.value = Math.min(1, l.left / 3) * (mad ? 0.15 + 0.4 * Math.random() : 0.38);
    }
    const lit = lures.filter((l) => l.kind === 'flare');
    let [most, by] = [0, null as Lure | null];
    for (const [i, { stick, haze, heart }] of this.flares.entries()) {
      const l = lit[i];
      stick.visible = haze.glow.visible = heart.glow.visible = !!l;
      if (!l) continue;
      const much = burns(l, time + i * 3);
      stick.position.set(l.x, l.y, l.z);
      stick.rotation.set(0.35 * Math.sin(l.age * 1.4), l.heading, 0.35 + 0.3 * Math.sin(l.age * 1.1));
      for (const g of [haze.glow, heart.glow]) g.position.copy(stick.position).add(v3(0, 0.32 * LARGER, 0));
      haze.strength.value = much * 0.8;
      heart.strength.value = much * 5;
      if (much > most) [most, by] = [much, l];
      // Smoke, which under water is bubbles.
      if (Math.random() < dt * 26 * much) bubbles.blow({ x: l.x, y: l.y + 0.6, z: l.z }, l.y + 8, 1, 0.12);
    }
    this.light.intensity = most * 26;
    if (by) this.light.position.set(by.x, by.y + 1, by.z);
  }
}
/** Has something got its teeth into it? It has less time left than it should. */
export const worried = (l: Lure): boolean => l.kind === 'drummer' && l.left + l.age < TUNING.lures.drummer.seconds - 0.6;

/** The iron hoops the pulse runs round. */
const HOOPS = [-10.2, -8.1, -5.9, -3.4, 1.0, 3.5, 5.9, 8.2, 10.3];
/** Lightning round every hoop of her, while the jars go through them. `skin` is how thick her planks are. */
export function lightning(skin: number): { group: THREE.Group; update(): void } {
  const noise = noiseTexture();
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const step = floor(seaTime.mul(22));
  const bolt = (often: number, seed: number, thin: number) => {
    const wander = texture(noise, vec2(uv().x.mul(often), step.mul(0.173).add(seed))).level(float(0)).r.sub(0.5).mul(1.9).add(0.5);
    const off = abs(uv().y.sub(wander));
    return smoothstep(thin, 0, off).mul(6).add(smoothstep(0.3, 0, off).pow(2).mul(0.22));
  };
  const ends = smoothstep(0, 0.12, uv().y).mul(smoothstep(1, 0.88, uv().y));
  m.colorNode = color('#7db4ff').mul(bolt(2, 0.1, 0.035).add(bolt(3, 0.6, 0.02))).mul(ends).mul(shock);
  const group = new THREE.Group();
  for (const x of HOOPS) {
    const r = radiusAt(x) + skin + 0.16;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.9, 72, 1, true).rotateZ(Math.PI / 2), m);
    band.position.set(x, HULL.axis, 0);
    band.renderOrder = 7;
    group.add(band);
  }
  const light = new THREE.AmbientLight('#8fc0ff', 0);
  group.add(light);
  let fresh = true;
  return {
    group,
    update() {
      for (const c of group.children) if (c !== light) c.visible = fresh || shock.value > 0.003;
      light.intensity = shock.value * 3;
      fresh = false;
    },
  };
}
