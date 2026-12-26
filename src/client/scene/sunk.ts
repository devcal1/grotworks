import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, fract, length, mix, modelWorldMatrix, normalView, positionGeometry, positionLocal, positionViewDirection, positionWorld, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { calmed, doing, HAMMER } from '../../sim/geysers.ts';
import { groundAt } from '../../sim/seafloor.ts';
import { CHORES, choresOf, from, GEYSERS, KETTLES, nearestSite, SUMP } from '../../sim/sites.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { noiseTexture } from './noise.ts';
import { seaTime } from './sea.ts';
import { DRY } from './treasure.ts';

/** What has settled along old edges brightens and dims in waves that run the length of them, so that a ruin shows from far off as a drawing of itself. */
export function settled(): THREE.Material {
  const ink = attribute<'vec4'>('_tint', 'vec4');
  const far = length(positionWorld.sub(cameraPosition));
  const life = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const wave = sin(ink.w.mul(Math.PI * 2).sub(seaTime.mul(0.9))).mul(0.42).add(0.58).toVarying();
  life.colorNode = ink.xyz.mul(ink.xyz).mul(wave).mul(normalView.dot(positionViewDirection).max(0).pow(1.5)).mul(2.4).mul(exp(far.mul(-0.045))).mul(smoothstep(1, 5, far));
  return life;
}

/** A lamp seen through water: a small bright heart in a wide haze. */
function haze(tint: [number, number, number], size: number): { sprite: THREE.Sprite; strength: THREE.UniformNode<'float', number> } {
  const strength = uniform(0);
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const r = length(positionLocal.xy).mul(2);
  const far = length(positionWorld.sub(cameraPosition));
  m.colorNode = vec3(...tint).mul(exp(r.mul(-5)).sub(exp(-5)).max(0).add(exp(r.mul(-40)).mul(4))).mul(exp(far.mul(-0.022))).mul(smoothstep(0.6, 3, far)).mul(strength);
  const sprite = new THREE.Sprite(m as unknown as THREE.SpriteMaterial);
  sprite.scale.setScalar(size);
  sprite.renderOrder = 7;
  return { sprite, strength };
}

const LANTERNS = choresOf('lantern');
const VALVES = choresOf('valve');
const PUFFS = 260;

/** The drowned village and the works at the Kettles, in the world's coordinates, as art/sunk.py built them over the shapes that divers bump into; and what blows out of the ground there. */
export class Sunk {
  readonly group = new THREE.Group();
  private readonly crank: THREE.Mesh;
  private readonly hammer: THREE.Mesh;
  private readonly wheels: THREE.Mesh[];
  private readonly panes: { shine: THREE.UniformNode<'float', number>; glow: ReturnType<typeof haze>; at: THREE.Vector3 }[];
  private readonly mouths: ReturnType<typeof haze>[];
  /** What still burns in the works: the boiler's fire, and the anvil each time the hammer lands. */
  private readonly furnace = haze([1, 0.42, 0.12], 11);
  private readonly anvil = haze([1, 0.7, 0.35], 6);
  /** Two real lights between them all, wherever the eye is nearest. */
  private readonly lights = [0, 1].map(() => new THREE.PointLight('#ffb060', 0, 26, 1.3));
  private readonly clock = uniform(0);
  private readonly calm = [0, 1, 2].map(() => uniform(1));

  constructor({ sump, kettles }: Assets, painted: THREE.Material) {
    const at = { sump: new THREE.Vector3(SUMP.x, 0, SUMP.z), kettles: new THREE.Vector3(KETTLES.x, 0, KETTLES.z) };
    const put = (g: THREE.BufferGeometry, material: THREE.Material, spot: THREE.Vector3) => {
      const mesh = new THREE.Mesh(g, material);
      mesh.position.copy(spot);
      mesh.userData.wet = DRY;
      this.group.add(mesh);
      return mesh;
    };
    put(sump.get('village')!, painted, at.sump);
    put(kettles.get('works')!, painted, at.kettles);
    const life = settled();
    for (const [g, spot] of [[sump.get('life')!, at.sump], [kettles.get('life')!, at.kettles]] as const) put(g, life, spot).renderOrder = 6;
    const middle = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getCenter(new THREE.Vector3()); };
    put(sump.get('hub')!, painted, at.sump);
    this.crank = put(sump.get('crank')!, painted, middle(sump.get('hub')!).add(at.sump));
    const foot = from(KETTLES, 2, 3, 0);
    this.hammer = put(kettles.get('hammer')!, painted, new THREE.Vector3(foot.x, 0, foot.z));
    this.wheels = VALVES.map((i) => put(kettles.get('wheel')!, painted, new THREE.Vector3(CHORES[i]!.x, CHORES[i]!.y, CHORES[i]!.z)));

    this.panes = LANTERNS.map((_, k) => {
      const g = sump.get(`glass_${k}`)!;
      const shine = uniform(0);
      const glass = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      glass.colorNode = mix(vec3(0.05, 0.08, 0.08), vec3(2.6, 1.35, 0.45), shine);
      put(g, glass, at.sump);
      const spot = middle(g).add(at.sump);
      const glow = haze([1, 0.6, 0.24], 7);
      glow.sprite.position.copy(spot);
      this.group.add(glow.sprite);
      return { shine, glow, at: spot };
    });
    this.mouths = GEYSERS.map((g, i) => {
      const glow = haze([1, 0.36, 0.1], i === 4 ? 9 : 6);
      glow.sprite.position.set(g.x, groundAt(g.x, g.z) + 0.5, g.z);
      this.group.add(glow.sprite);
      return glow;
    });
    this.furnace.sprite.position.copy(FIRE);
    this.anvil.sprite.position.copy(ANVIL);
    this.group.add(this.plumes(), this.furnace.sprite, this.anvil.sprite, ...this.lights);
  }

  /** Steam and bubbles. Each puff works out for itself when it left, and shows only if its geyser was blowing then. */
  private plumes(): THREE.Mesh {
    const G = TUNING.geyser;
    const plane = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.instanceCount = PUFFS * GEYSERS.length;
    let s = 77;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const [seeds, mouths, times] = [4, 3, 3].map((n) => new Float32Array(g.instanceCount * n)) as [Float32Array, Float32Array, Float32Array];
    for (let i = 0; i < g.instanceCount; i++) {
      const k = i % GEYSERS.length;
      const { x, z, every, start } = GEYSERS[k]!;
      seeds.set([random(), random(), random(), random()], i * 4);
      mouths.set([x - KETTLES.x, groundAt(x, z) + 0.3, z - KETTLES.z], i * 3);
      times.set([every, start, k], i * 3);
    }
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.setAttribute('mouth', new THREE.InstancedBufferAttribute(mouths, 3));
    g.setAttribute('times', new THREE.InstancedBufferAttribute(times, 3));
    const seed = attribute<'vec4'>('seed', 'vec4');
    const mouth = attribute<'vec3'>('mouth', 'vec3');
    const time = attribute<'vec3'>('times', 'vec3');
    const LIFE = 5.5;
    const age = fract(this.clock.div(LIFE).add(seed.w)).mul(LIFE).toVar();
    const born = this.clock.sub(age).sub(time.y).div(time.x);
    const into = fract(born).mul(time.x);
    // One in twelve is a bubble that seeps out while it only rumbles.
    const seeps = step(0.92, seed.z).mul(step(time.x.sub(G.warns), into));
    const calm = mix(mix(this.calm[0]!, this.calm[1]!, step(0.5, time.z)), mix(this.calm[2]!, float(1), step(2.5, time.z)), step(1.5, time.z));
    const blowing = step(into, G.blows).max(seeps).mul(calm);
    const big = step(3.5, time.z).mul(0.35).add(1);
    const up = float(1).sub(exp(age.mul(-0.62))).mul(G.high).mul(seed.z.mul(0.5).add(0.62)).mul(big);
    const round = seed.x.mul(Math.PI * 2).add(up.mul(0.09));
    const wide = seed.y.sqrt().mul(up.mul(0.085).add(0.45)).mul(big);
    const wisp = vec3(sin(round), 0, sin(round.add(Math.PI / 2))).mul(wide).add(vec3(sin(age.mul(1.3).add(seed.y.mul(30))), 0, sin(age.mul(1.1).add(seed.x.mul(30)))).mul(up.mul(0.02)));
    const place = modelWorldMatrix.mul(vec4(mouth.add(wisp).add(vec3(0, up, 0)), 1));
    const view = cameraViewMatrix.mul(place);
    const size = step(0.92, seed.z).oneMinus().mul(up.mul(0.075).add(0.4)).add(0.05).mul(blowing);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    m.vertexNode = cameraProjectionMatrix.mul(vec4(view.xyz.add(vec3(positionGeometry.xy.mul(size), 0)), 1));
    const far = length(view.xyz);
    const hot = exp(up.mul(-0.2));
    const tint = mix(vec3(0.3, 0.52, 0.54), vec3(1.5, 0.62, 0.2), hot).mul(smoothstep(LIFE, 1.6, age)).mul(smoothstep(0, 0.12, age)).mul(exp(far.mul(-0.026))).mul(smoothstep(0.4, 2.5, far)).toVarying();
    const r = length(positionGeometry.xy);
    const cloud = texture(noiseTexture(), positionGeometry.xy.mul(0.13).add(vec2(seed.x, seed.y).toVarying()).add(seaTime.mul(0.02))).r;
    m.colorNode = tint.mul(smoothstep(1, 0.1, r)).mul(smoothstep(0.28, 0.75, cloud)).mul(0.5);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(KETTLES.x, 0, KETTLES.z);
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    return mesh;
  }

  /** `eye` is in the world. */
  update({ craft, trip: { chores } }: Pick<Sub, 'craft' | 'trip'>, eye: THREE.Vector3, time: number, dt: number): void {
    const { clock } = craft;
    this.clock.value = clock;
    this.crank.rotateOnAxis(AXLE, -dt * 2.1);
    this.hammer.position.y = KETTLES.floor + 0.78 + HAMMER.up(clock) * 2.6;
    for (const [k, i] of VALVES.entries()) {
      this.wheels[k]!.rotation.y = -(chores[i] ?? 0) * Math.PI * 7;
      this.calm[k]!.value = calmed(k, chores) ? 0 : 1;
    }
    const lit = this.panes.map((p, k) => {
      const on = (chores[LANTERNS[k]!] ?? 0) >= 1;
      p.shine.value = ease(p.shine.value, on ? 1 + Math.sin(time * 8 + k * 2) * 0.05 : 0, 3, dt);
      p.glow.strength.value = p.shine.value * 0.9;
      return { at: p.at, power: p.shine.value * 34, tint: '#ffb060' };
    });
    const warm = GEYSERS.map((g, i) => {
      const { rumble, blast } = calmed(i, chores) ? { rumble: 0, blast: 0 } : doing(g, clock);
      const power = (calmed(i, chores) ? 0.12 : 0.4) + rumble * (0.6 + Math.sin(time * 31 + i) * 0.2) + blast * 1.8;
      this.mouths[i]!.strength.value = power;
      return { at: this.mouths[i]!.sprite.position, power: power * 26, tint: '#ff7a34' };
    });
    const flicker = 0.8 + Math.sin(time * 7) * 0.1 + Math.sin(time * 11.3) * 0.1;
    const struck = Math.exp(-((clock % HAMMER.every) / HAMMER.every) * 7);
    this.furnace.strength.value = flicker * 0.85;
    this.anvil.strength.value = 0.15 + struck * 1.1;
    warm.push({ at: FIRE, power: 34 * flicker, tint: '#ff8a3c' }, { at: ANVIL, power: 8 + struck * 40, tint: '#ffb870' });
    // The organ has a light of its own, or nobody would find the street.
    const here = nearestSite(eye) === 'kettles' ? warm : [...lit, { at: ORGAN, power: 16, tint: '#8fe8ff' }];
    const nearest = here.filter((l) => l.power > 0.5).sort((a, b) => a.at.distanceToSquared(eye) / a.power - b.at.distanceToSquared(eye) / b.power);
    for (const [k, light] of this.lights.entries()) {
      const l = nearest[k];
      light.intensity = l?.power ?? 0;
      if (!l) continue;
      light.position.copy(l.at).y += l.at === ORGAN ? 0 : 0.6;
      light.color.set(l.tint);
    }
  }
}
/** The organ's axle, along its length, as it was set down. */
const AXLE = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.03).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.3 - SUMP.turn);
const { x, y, z } = from(SUMP, 0.2, 1.2, 2.6);
const ORGAN = new THREE.Vector3(x, y, z);
/** The mouth of the boiler, and where the hammer comes down. */
const spotOf = (u: number, w: number, up: number) => { const p = from(KETTLES, u, w, up); return new THREE.Vector3(p.x, p.y, p.z); };
const FIRE = spotOf(-5.7, -7, 2.7);
const ANVIL = spotOf(2, 3, 1);
