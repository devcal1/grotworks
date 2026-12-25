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
        breach = new Breach(leak, this.boardUp(leak), this.assets, this.painted, this.spray, this.dribble);
        this.open.set(leak.id, breach);
        this.group.add(breach.group);
        if (this.level) carry(this.level, breach.group, leak, 0.6, 0.6);
      }
      breach.update(leak, surface, dt);
    }
  }

  /** Crooked planks over a leak. The same leak always gets the same crookedness, on every screen. */
  private boardUp(at: Patch): THREE.Group {
    const group = new THREE.Group();
    group.position.set(at.x, at.y, at.z);
    group.rotation.copy(leaning(at));
    const luck = Math.abs(Math.sin(at.id * 12.9898) * 43758.5453) % 1;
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
  private readonly streak: THREE.Mesh;
  private readonly spray: THREE.Mesh;
  private readonly gush: Gush = { speed: 0, amount: 0, fall: 1, size: 0, rise: 0 };
  private readonly landed = PLANKS.map(() => 1);

  constructor(leak: Leak, planks: THREE.Object3D, assets: Assets, painted: THREE.Material, spray: THREE.Mesh, dribble: THREE.Mesh) {
    this.planks = planks;
    const inner = new THREE.Group();
    inner.position.set(leak.x, leak.y, leak.z);
    inner.rotation.copy(leaning(leak));
    // Falling water keeps upright, whatever the wall does.
    const level = new THREE.Group();
    level.position.copy(inner.position);
    level.rotation.y = leak.yaw;
    this.hole = new THREE.Mesh(assets.props.get('breach')!, painted);
    this.hole.rotation.z = leak.id * 2.4;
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
    const held = 1 - leak.fixed * 0.85;
    const jetting = THREE.MathUtils.smoothstep(leak.size, TUNING.leaks.jetAt * 0.45, TUNING.leaks.jetAt);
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
    // Planks are slapped on one by one as the hammering goes on.
    for (const [i, plank] of this.planks.children.entries()) {
      const on = leak.fixed > [0.02, 0.36, 0.7][i]!;
      plank.visible = on;
      this.landed[i] = on ? Math.max(0, this.landed[i]! - dt * 7) : 1;
      plank.position.z = this.landed[i]! * 0.35;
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
