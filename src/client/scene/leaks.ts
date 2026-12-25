import * as THREE from 'three/webgpu';
import { letGo } from './letgo.ts';
import type { Level } from '../../sim/level.ts';
import { carry } from './sight.ts';
import {
  attribute, cameraProjectionMatrix, color, cos, float, fract, max, mix, modelScale, modelViewMatrix, positionGeometry, positionLocal, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { jetSpeed, type Leak, type Patch } from '../../sim/damage.ts';
import { HULL, type Mount, outOf } from '../../sim/hull.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { noiseTexture } from './noise.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

/** Square to the hull, as a thing built facing +Z. */
const leaning = (at: Mount) => new THREE.Euler(-at.tilt, at.yaw, 0, 'YXZ');
type Surface = (x: number, y: number, z: number) => number;
const DROPS = 300;
const PLANKS = ['plank_0', 'plank_1', 'plank_2'];

/** What the shaders need to know about the leak being drawn. */
interface Gush { speed: number; amount: number; fall: number; size: number; /** Speed upwards, as it leaves. */ rise: number }
const time = uniform(0);
const each = (key: keyof Gush) => uniform(0).onObjectUpdate(({ object }) => (object?.userData.gush as Gush | undefined)?.[key] ?? 0);
const speed = each('speed');
const amount = each('amount');
const fall = each('fall');
const size = each('size');
const rise = each('rise');

const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** Made the first time it is wanted, and shared from then on. */
const once = <T>(make: () => T) => {
  let made: T | undefined;
  return () => made ??= make();
};
const bolt = (t: Timber, x: number, y: number, z: number, big = 1) => {
  t.shape(new THREE.CylinderGeometry(0.03 * big, 0.034 * big, 0.012, 14), at(x, y, z, Math.PI / 2), '#3a3840', IRON, 0.5);
  t.shape(new THREE.SphereGeometry(0.022 * big, 12, 8).scale(1, 1, 0.7), at(x, y, z + 0.008), '#8d8578', IRON, 0.7);
};
/** An old riveted plate in the planking, and the hole torn in it: iron turned out in petals, about the same size across as the split wood. */
const TORN = once(() => {
  // Clear of the planks, some of which stand out further than others.
  const out = 0.045;
  const sheet = new Timber(931);
  // In four, round where it has gone.
  sheet.block([-0.34, 0.12, -0.03], [0.34, 0.3, out + 0.022], '#4d4a50', IRON);
  sheet.block([-0.34, -0.3, -0.03], [0.34, -0.12, out + 0.022], '#4a4348', IRON);
  for (const s of [-1, 1]) sheet.block([s * 0.23 - 0.11, -0.13, -0.03], [s * 0.23 + 0.11, 0.13, out + 0.021], '#4d4549', IRON);
  for (const x of [-0.3, -0.15, 0, 0.15, 0.3]) for (const y of [-0.26, 0.26]) bolt(sheet, x, y, out + 0.024, 0.6);
  for (const x of [-0.3, 0.3]) for (const y of [-0.1, 0.1]) bolt(sheet, x, y, out + 0.024, 0.6);
  // Rust that has run from it for years.
  for (const [x, long] of [[-0.15, 0.16], [0.02, 0.2], [0.17, 0.12]] as const) sheet.block([x - 0.02, -0.29 - long, -0.03], [x + 0.02, -0.29, out - 0.012], '#6e3a1e', [0, 1, 1]);
  const burst = new Timber(932);
  burst.shape(new THREE.CircleGeometry(0.17, 20), at(0, 0, out + 0.026), '#050607', IRON, 0);
  const petals = 9;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2 + burst.random(-0.12, 0.12);
    const long = burst.random(0.1, 0.19);
    const petal = new THREE.ConeGeometry(0.062, long, 3).scale(1, 1, 0.2).translate(0, long / 2, 0);
    // From the edge of the hole, curling out into the room.
    const turn = new THREE.Matrix4().makeRotationZ(a).multiply(at(0, 0.135, out + 0.02, burst.random(0.6, 1.25)));
    burst.shape(petal, turn, i % 3 ? '#77717a' : '#8a5a3c', IRON, 0.8);
  }
  burst.shape(new THREE.TorusGeometry(0.15, 0.016, 6, 22).scale(1, 0.94, 1), at(0, 0, out + 0.026), '#6d6870', IRON, 0.8);
  return { sheet: sheet.geometry(), burst: burst.geometry() };
});
/** The new plate over it, and four bolts to go in one by one. */
const PATCH = once(() => {
  const plate = new Timber(933);
  plate.block([-0.27, -0.27, 0.09], [0.27, 0.27, 0.118], '#5b5f68', IRON);
  for (const s of [-1, 1]) {
    plate.block([-0.27, s * 0.255 - 0.018, 0.02], [0.27, s * 0.255 + 0.018, 0.126], '#747983', IRON);
    plate.block([s * 0.255 - 0.018, -0.27, 0.02], [s * 0.255 + 0.018, 0.27, 0.126], '#747983', IRON);
  }
  // Tar squeezed out all round, and dents.
  plate.shape(new THREE.TorusGeometry(0.29, 0.035, 6, 4).rotateZ(Math.PI / 4).scale(1.18, 1.18, 0.7), at(0, 0, 0.05), '#141216', WOOD, 0.1);
  for (const [x, y] of [[0.05, 0.08], [-0.09, -0.04], [0.02, -0.12]] as const) plate.shape(new THREE.CircleGeometry(0.035, 12), at(x, y, 0.1195), '#3d4048', IRON, 0.1);
  const bolts = [[-0.19, 0.19], [0.19, -0.19], [0.19, 0.19], [-0.19, -0.19]] as const;
  return [plate.geometry(), ...bolts.map(([x, y], i) => {
    const t = new Timber(934 + i);
    bolt(t, x, y, 0.127, 1.35);
    return t.geometry();
  })];
});
/** Shirts, sacking and somebody's trousers, wadded up. */
const RAGS = once(() => {
  const t = new Timber(940);
  const cloth = ['#6e4038', '#8a7a58', '#4a5650', '#5b5660', '#94825e', '#4f4036'];
  for (let i = 0; i < 9; i++) {
    const ring = i ? (i < 5 ? 0.1 : 0.17) : 0;
    const a = i * 1.62 + (i > 4 ? 0.8 : 0);
    const lump = new THREE.SphereGeometry(1, 26, 18);
    const p = lump.getAttribute('position');
    // Gathered into folds, all running to where it has been shoved in.
    for (let j = 0; j < p.count; j++) {
      const [x, y, z] = [p.getX(j), p.getY(j), p.getZ(j)];
      const fold = 1 + 0.13 * Math.sin(Math.atan2(y, x) * 7 + z * 3 + i * 2) + 0.09 * Math.sin(x * 8 + y * 5 + i) + 0.07 * Math.sin(y * 13 - z * 6 + i * 3);
      p.setXYZ(j, x * fold * 0.13, y * fold * 0.1, z * fold * 0.085);
    }
    lump.computeVertexNormals();
    t.shape(lump, at(Math.cos(a) * ring, Math.sin(a) * ring, 0.1 - ring * 0.25, t.random(-0.3, 0.3), t.random(-0.3, 0.3), t.random(0, 3)), cloth[i % cloth.length]!, [0, 1, 1], 0.12);
  }
  // A few ends hanging out, and a button.
  for (let i = 0; i < 4; i++) t.beam(new THREE.Vector3(-0.12 + i * 0.085, -0.24 - (i % 2) * 0.05, 0.07), new THREE.Vector3(0.15 * (i - 1.5), -1, 0.12), new THREE.Vector3(0, 0.1, 1), [0.2, 0.012, 0.055], cloth[(i * 2) % cloth.length]!, { finish: [0, 1, 1], crooked: 0.02 });
  t.shape(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 10), at(0.05, 0.04, 0.19, Math.PI / 2), '#c9a24a', BRASS, 0.5);
  return t.geometry();
});

/** Every open leak and every mended one. */
export class Leaks {
  readonly group = new THREE.Group();
  private readonly open = new Map<number, Breach>();
  private readonly mended = new Map<number, THREE.Object3D>();
  private readonly assets: Assets;
  private readonly level?: Pick<Level, 'rooms'>;
  private readonly painted: THREE.Material;
  private readonly spray = new THREE.Mesh(dropGeometry(), sprayMaterial());
  private readonly dribble = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 10).translate(0, -0.5, 0), dribbleMaterial());

  /** With a `level`, each is only drawn while its room is in sight. */
  constructor(assets: Assets, painted: THREE.Material, level?: Pick<Level, 'rooms'>) {
    this.level = level;
    this.assets = assets;
    this.painted = painted;
    // Drawn once out of sight at the start, so the first leak does not stutter while it is prepared.
    this.group.add(this.spray, this.dribble);
    this.spray.frustumCulled = this.dribble.frustumCulled = false;
    this.spray.position.y = this.dribble.position.y = -50;
  }

  /** `surface` gives the height that water lands on at a place. */
  update(leaks: Leak[], patches: Patch[], surface: Surface, now: number, dt: number): void {
    time.value = now;
    for (const patch of patches) {
      if (this.mended.has(patch.id)) continue;
      const planks = this.boardUp(patch);
      this.mended.set(patch.id, planks);
      this.group.add(planks);
      if (this.level) carry(this.level, planks, patch, 0.6, 0.6);
    }
    const here = new Set(leaks.map((l) => l.id));
    for (const [id, breach] of this.open) {
      if (here.has(id)) continue;
      letGo(breach.group);
      this.open.delete(id);
    }
    if (this.mended.size > patches.length) {
      const known = new Set(patches.map((p) => p.id));
      for (const [id, planks] of this.mended) {
        if (known.has(id)) continue;
        letGo(planks);
        this.mended.delete(id);
      }
    }
    for (const leak of leaks) {
      let breach = this.open.get(leak.id);
      if (!breach) {
        breach = new Breach(leak, this.boardUp(leak), this.level ? RAGS() : null, this.assets, this.painted, this.spray, this.dribble);
        this.open.set(leak.id, breach);
        this.group.add(breach.group);
        if (this.level) carry(this.level, breach.group, leak, 0.6, 0.6);
      }
      breach.update(leak, surface, dt);
    }
  }

  /** Crooked planks over a leak, or an iron plate and its bolts. The same leak always gets the same crookedness, on every screen. */
  private boardUp(at: Patch): THREE.Group {
    const group = new THREE.Group();
    group.position.set(at.x, at.y, at.z);
    group.rotation.copy(leaning(at));
    const luck = Math.abs(Math.sin(at.id * 12.9898) * 43758.5453) % 1;
    if (at.iron) {
      for (const g of PATCH()) {
        const part = new THREE.Mesh(g, this.painted);
        part.castShadow = part.receiveShadow = true;
        group.add(part);
      }
      group.rotation.z += (luck - 0.5) * 0.5;
      return group;
    }
    for (const name of PLANKS) {
      const plank = new THREE.Mesh(this.assets.props.get(name)!, this.painted);
      plank.castShadow = plank.receiveShadow = true;
      group.add(plank);
    }
    group.children.forEach((p, i) => { p.rotation.z = (luck - 0.5) * 0.9 * (i % 2 ? -1 : 1); });
    return group;
  }
}

class Breach {
  readonly group = new THREE.Group();
  private readonly planks: THREE.Object3D;
  private readonly hole: THREE.Mesh;
  private readonly rags: THREE.Mesh | null = null;
  private loose = 0;
  private readonly streak: THREE.Mesh;
  private readonly spray: THREE.Mesh;
  private readonly gush: Gush = { speed: 0, amount: 0, fall: 1, size: 0, rise: 0 };
  private readonly landed = [1, 1, 1, 1, 1];

  constructor(leak: Leak, planks: THREE.Object3D, rags: THREE.BufferGeometry | null, assets: Assets, painted: THREE.Material, spray: THREE.Mesh, dribble: THREE.Mesh) {
    this.planks = planks;
    const inner = new THREE.Group();
    inner.position.set(leak.x, leak.y, leak.z);
    inner.rotation.copy(leaning(leak));
    // Falling water keeps upright, whatever the wall does.
    const level = new THREE.Group();
    level.position.copy(inner.position);
    level.rotation.y = leak.yaw;
    this.hole = new THREE.Mesh(leak.iron ? TORN().burst : assets.props.get('breach')!, painted);
    this.hole.rotation.z = leak.id * 2.4;
    if (leak.iron) {
      // The old plate it burst through, which stays the size it is.
      const sheet = new THREE.Mesh(TORN().sheet, painted);
      sheet.receiveShadow = true;
      sheet.rotation.z = (leak.id % 5 - 2) * 0.05;
      inner.add(sheet);
    }
    if (rags) {
      this.rags = new THREE.Mesh(rags, painted);
      this.rags.rotation.z = leak.id * 1.7;
      this.rags.castShadow = true;
      inner.add(this.rags);
    }
    this.spray = spray.clone();
    this.spray.position.set(0, 0, 0.03);
    this.spray.renderOrder = 7;
    this.streak = dribble.clone();
    this.streak.position.set(0, 0, 0.045);
    this.spray.userData = { gush: this.gush };
    this.streak.userData = { gush: this.gush };
    inner.add(this.hole, this.streak);
    level.add(this.spray);
    this.group.add(inner, level, planks);
  }

  update(leak: Leak, surface: Surface, dt: number): void {
    const n = outOf(leak);
    const held = (1 - leak.fixed * 0.85) * (1 - TUNING.parts.rags.stops * leak.rags);
    const jetting = (leak.rags > 0.5 ? 0 : 1) * THREE.MathUtils.smoothstep(leak.size, TUNING.leaks.jetAt * 0.45, TUNING.leaks.jetAt);
    const { gush } = this;
    gush.size = leak.size;
    const speed = THREE.MathUtils.lerp(0.22, jetSpeed(leak.size), jetting) * held;
    gush.speed = speed * Math.cos(leak.tilt);
    gush.rise = speed * Math.sin(leak.tilt);
    gush.amount = Math.min(1, 0.03 + leak.size * 0.5 + jetting * 0.5) * held;
    // Where it lands depends on how far out it gets, so look a little way into the room.
    const lands = surface(leak.x + n.x * 0.5, leak.y, leak.z + n.z * 0.5);
    gush.fall = Math.max(0.02, leak.y - lands);
    const drowned = leak.y < lands + 0.02;
    this.spray.visible = this.streak.visible = !drowned;
    this.streak.scale.set(0.14 + leak.size * 0.3, gush.fall / Math.cos(leak.tilt), 1);
    this.hole.scale.setScalar(0.35 + leak.size * 0.85);
    // It opens wider, and stays on top of its plate.
    if (leak.iron) this.hole.scale.z = 1;
    // Planks are slapped on one by one as the hammering goes on.
    const fitted = !!this.rags && !leak.needs;
    for (const [i, plank] of this.planks.children.entries()) {
      // The plate goes on whole, and then a bolt at a time.
      const on = (!i && fitted) || leak.fixed > (leak.iron ? [0, 0.12, 0.36, 0.6, 0.84] : [0.02, 0.36, 0.7])[i]!;
      plank.visible = on;
      this.landed[i] = on ? Math.max(0, this.landed[i]! - dt * 7) : 1;
      plank.position.z = this.landed[i]! * 0.35;
      // Only held there until it has been hammered, with the water shoving at it.
      if (!i && fitted) {
        const free = 1 - THREE.MathUtils.smoothstep(leak.fixed, 0, 0.3);
        plank.position.z += free * (0.035 + Math.sin(time.value * 23 + leak.id) * 0.008 * leak.size);
        plank.rotation.x = free * 0.07;
      }
    }
    if (this.rags) {
      this.rags.visible = leak.rags > 0.02 && !fitted;
      // Pushed further out as they work loose, and shuddering.
      this.loose += dt * (6 + (1 - leak.rags) * 26);
      const wide = (0.42 + leak.size * 0.75) * (0.45 + 0.55 * Math.sqrt(leak.rags));
      this.rags.scale.set(wide, wide, wide * (0.8 + Math.sin(this.loose) * 0.05));
      this.rags.position.z = 0.02 + (1 - leak.rags) * 0.05 + Math.sin(this.loose * 1.7) * 0.006;
    }
  }
}

function dropGeometry(): THREE.BufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.instanceCount = DROPS;
  const seeds = new Float32Array(DROPS * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.abs(Math.sin(i * 78.233 + 1.7) * 43758.5453) % 1;
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  return g;
}

/** Drops thrown out along +Z that fall in an arc, then burst where they land. */
function sprayMaterial(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const seed = attribute<'vec4'>('seed', 'vec4');
  // The last third of the drops are the splash.
  const splash = smoothstep(0.69, 0.7, seed.w);
  const airborne = rise.add(sqrt(rise.mul(rise).add(fall.mul(19.6)))).div(9.8).toVar();
  const fast = speed.mul(seed.z.mul(0.22).add(0.89));
  const angle = seed.y.mul(6.283);
  const spread = vec2(cos(angle), sin(angle)).mul(seed.x.mul(0.8).add(0.2)).mul(size.mul(0.24).add(0.02));
  const arc = (t: THREE.Node<'float'>) => vec3(spread.x.mul(t), spread.y.add(rise).mul(t).sub(t.mul(t).mul(4.9)), fast.mul(t));
  const age = fract(time.div(airborne.max(0.12)).add(seed.x.mul(7.7)).add(seed.w));
  const flight = age.mul(airborne);

  const burst = fract(time.mul(2.6).add(seed.x)).mul(0.36);
  const splat = (t: THREE.Node<'float'>) => vec3(
    cos(angle).mul(t).mul(seed.z.add(0.35)),
    fall.negate().add(seed.x.mul(1.5).add(0.8).mul(t)).sub(t.mul(t).mul(4.9)),
    fast.mul(airborne).add(sin(angle).mul(t).mul(seed.z.add(0.35))),
  );
  const tail = float(0.03);
  const head = modelViewMatrix.mul(vec4(mix(arc(flight), splat(burst), splash), 1)).xyz.toVar();
  const back = modelViewMatrix.mul(vec4(mix(arc(flight.sub(tail).max(0)), splat(burst.sub(0.02).max(0)), splash), 1)).xyz.toVar();
  const way = head.xy.sub(back.xy).add(vec2(0.0001, 0.0002)).toVar();
  const across = vec2(way.y.negate(), way.x).normalize();
  const shown = smoothstep(0, 0.02, amount.sub(mix(seed.w.div(0.7), seed.w.sub(0.7).mul(3.3), splash)));
  const wide = mix(seed.z.mul(0.018).add(0.008).add(flight.mul(size).mul(0.05)), seed.z.mul(0.03).add(0.012).mul(size.add(0.4)), splash).mul(shown);
  const middle = mix(back, head, positionGeometry.y.add(0.5));
  // Round off drips that barely move by padding them lengthways too.
  const pad = way.normalize().mul(positionGeometry.y).mul(wide);
  material.vertexNode = cameraProjectionMatrix.mul(vec4(middle.add(vec3(across.mul(positionGeometry.x).mul(wide).add(pad), 0)), 1));
  const streak = smoothstep(0.5, 0.1, positionGeometry.x.abs()).mul(smoothstep(0.5, 0.2, positionGeometry.y.abs()));
  const edge = mix(streak, smoothstep(0.5, 0.1, positionGeometry.xy.length()), splash.toVarying());
  material.colorNode = mix(color('#3c827f'), color('#a3c4b9'), seed.z.toVarying());
  material.opacityNode = edge.mul(0.5);
  return material;
}

/** Water running down the wall below a leak. */
function dribbleMaterial(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const x = positionLocal.x;
  const down = positionLocal.y.negate();
  // It keeps to the wall, which curves in below.
  const run = positionGeometry.y.mul(modelScale.y);
  material.positionNode = positionGeometry.add(vec3(0, 0, run.mul(run).div(2 * HULL.radius)));
  const threads = texture(noiseTexture(), vec2(x.mul(0.22).add(0.3), down.mul(0.07).sub(time.mul(0.11)))).b;
  const body = smoothstep(0.5, 0.15, x.abs().add(down.mul(0.1)));
  material.colorNode = mix(color('#123b3d'), color('#4f8a83'), smoothstep(0.55, 0.75, threads));
  material.opacityNode = body.mul(max(smoothstep(0.35, 0.7, threads), 0.35)).mul(size.mul(0.3).add(0.3));
  return material;
}
