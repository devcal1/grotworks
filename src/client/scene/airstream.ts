/** What the wind does about the aeroplane, in her own coordinates: fire and smoke streaming off her engines, whatever is drawn to a hole, and the lines of those who have fallen out. */
import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraWorldMatrix, cos, exp, float, fract, mix, modelViewMatrix, positionGeometry, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Leak } from '../../sim/damage.ts';
import { CRAWL, ENGINES, FLOORS, PLANE } from '../../sim/plane.ts';
import type { Plane } from '../../sim/raid.ts';
import type { Player } from '../../sim/world.ts';
import { ease } from './ease.ts';
import { noiseTexture } from './noise.ts';

const time = uniform(0);
const [PUFFS, MOTES] = [46, 34];
/** Some of the same small flat thing, each with luck of its own. */
function many(count: number): THREE.InstancedBufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(quad.index);
  for (const name of ['position', 'uv']) g.setAttribute(name, quad.getAttribute(name));
  const seeds = Float32Array.from({ length: count * 4 }, (_, i) => Math.abs(Math.sin(i * 78.233 + 1.7) * 43758.5453) % 1);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  return g;
}
const own = (key: string) => uniform(0).onObjectUpdate(({ object }) => (object?.userData[key] as number | undefined) ?? 0);

/** Off one engine: flames at the front of it and soot behind, or only steam from one that is too hot. */
function trail(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const seed = attribute<'vec4'>('seed', 'vec4');
  const [blaze, steam, wind] = [own('blaze'), own('steam'), own('wind')];
  const age = fract(time.mul(seed.x.mul(0.35).add(0.75)).add(seed.w));
  const around = seed.y.mul(6.283);
  const out = seed.z.sqrt().mul(0.5);
  // Straight up when she stands, and flat out behind her when she flies.
  const at = vec3(
    age.mul(wind).mul(age.mul(9).add(6)).negate().add(seed.x.sub(0.4).mul(1.4)),
    age.mul(wind.oneMinus().mul(3).add(0.7)).add(sin(around).mul(out)).add(0.35),
    cos(around).mul(out).mul(age.add(1)),
  );
  const wide = mix(float(0.45), float(2.3), age).mul(blaze.max(steam.mul(0.6)).mul(0.6).add(0.4));
  const middle = modelViewMatrix.mul(vec4(at, 1)).xyz;
  const seen = middle.add(vec3(positionGeometry.xy.mul(wide), 0));
  material.vertexNode = cameraProjectionMatrix.mul(vec4(seen, 1));
  // None of it comes into the crawlway, which it streams over.
  const spot = varying(cameraWorldMatrix.mul(vec4(seen, 1)).xyz) as THREE.Node<'vec3'>;
  const within = step(CRAWL.x0 - 0.1, spot.x).mul(step(spot.x, CRAWL.x1 + 0.08)).mul(step(FLOORS.wing - 0.16, spot.y)).mul(step(spot.y, CRAWL.top + 0.06));
  const old = varying(age) as THREE.Node<'float'>;
  const luck = varying(seed.w) as THREE.Node<'float'>;
  const grain = texture(noiseTexture(), uv().mul(0.33).add(vec2(luck.mul(7), luck.mul(3).sub(time.mul(0.12))))).r;
  const soft = smoothstep(0.5, 0.12, uv().sub(0.5).length().add(grain.sub(0.5).mul(0.45)));
  const hot = exp(old.mul(-7)).mul(smoothstep(0.02, 0.35, blaze));
  const soot = mix(vec3(0.5, 0.45, 0.44), vec3(0.03, 0.025, 0.028), smoothstep(0, 0.25, blaze));
  const much = blaze.max(steam.mul(0.35)).clamp(0, 1).mul(soft).mul(smoothstep(1, 0.45, old)).mul(smoothstep(0, 0.06, old)).mul(within.oneMinus());
  const thick = much.mul(0.62);
  material.colorNode = soot.mul(thick).add(mix(vec3(1.5, 0.28, 0.03), vec3(2.6, 1.4, 0.35), hot.mul(grain.add(0.3))).mul(hot).mul(much).mul(1.3));
  material.opacityNode = thick;
  return material;
}

/** Dust, straw and what was somebody's lunch, on its way to a hole. */
function draught(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const seed = attribute<'vec4'>('seed', 'vec4');
  const pull = own('pull');
  const u = fract(time.mul(seed.x.mul(0.5).add(0.9)).mul(pull.mul(0.6).add(0.7)).add(seed.w));
  const [turn, lift] = [seed.y.mul(6.283), seed.z.mul(0.85).add(0.12)];
  const flat = lift.mul(lift).oneMinus().sqrt();
  const from = vec3(cos(turn).mul(flat), sin(turn).mul(flat), lift).mul(seed.x.mul(1).add(0.7)).mul(pull.mul(0.7).add(0.5));
  const along = (at: THREE.Node<'float'>) => modelViewMatrix.mul(vec4(from.mul(at.mul(at).oneMinus()), 1)).xyz;
  const [head, back] = [along(u), along(u.sub(0.07).max(0))];
  const way = head.xy.sub(back.xy).add(vec2(0.0001, 0.0002));
  const across = vec2(way.y.negate(), way.x).normalize();
  material.vertexNode = cameraProjectionMatrix.mul(vec4(mix(back, head, positionGeometry.y.add(0.5)).add(vec3(across.mul(positionGeometry.x).mul(seed.z.mul(0.005).add(0.004)), 0)), 1));
  material.colorNode = vec3(0.95, 0.86, 0.7);
  material.opacityNode = varying(smoothstep(0, 0.25, u).mul(smoothstep(0.08, 0.35, pull)).mul(0.55).mul(smoothstep(0.7, 1.7, head.z.negate()))) as THREE.Node<'float'>;
  return material;
}

export class Airstream {
  readonly group = new THREE.Group();
  private readonly trails: THREE.Mesh[];
  private readonly glows: { mesh: THREE.Mesh; hot: number }[];
  private readonly draughts: { mesh: THREE.Group; motes: THREE.Mesh; gap: THREE.Mesh }[] = [];
  private readonly ropes: THREE.Mesh[];

  /** `outside` is what is seen through a hole in her. */
  constructor(outside: THREE.Material) {
    const [puffs, smoky] = [many(PUFFS), trail()];
    this.trails = ENGINES.map(({ x, y, z }) => {
      const mesh = new THREE.Mesh(puffs, smoky);
      mesh.position.set(x, y, z);
      mesh.renderOrder = 8;
      return mesh;
    });
    // The fire behind each firebox's door.
    const door = new THREE.PlaneGeometry(0.34, 0.26).rotateY(-Math.PI / 2);
    this.glows = PLANE.motors.map(({ x, y, z }) => {
      const mesh = new THREE.Mesh(door, new THREE.MeshBasicNodeMaterial({ fog: false }));
      mesh.position.set(x - 0.078, y - 0.02, z);
      return { mesh, hot: 0 };
    });
    const [motes, drawn, round] = [many(MOTES), draught(), new THREE.CircleGeometry(0.15, 9)];
    for (let i = 0; i < 12; i++) {
      const [mesh, dust, gap] = [new THREE.Group(), new THREE.Mesh(motes, drawn), new THREE.Mesh(round, outside)];
      dust.renderOrder = 8;
      gap.position.z = 0.03;
      mesh.rotation.order = 'YXZ';
      this.draughts.push({ mesh: mesh.add(dust, gap), motes: dust, gap });
    }
    const [line, hemp] = [new THREE.CylinderGeometry(0.022, 0.022, 1, 6).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#a08c62', roughness: 0.95 })];
    this.ropes = Array.from({ length: 4 }, () => new THREE.Mesh(line, hemp));
    for (const mesh of [...this.trails, ...this.draughts.map((d) => d.motes)]) mesh.frustumCulled = false;
    this.group.add(...this.trails, ...this.glows.map((g) => g.mesh), ...this.draughts.map((d) => d.mesh), ...this.ropes);
  }

  update(plane: Plane, leaks: Leak[], crew: Player[], now: number, dt: number): void {
    time.value = now;
    const wind = Math.min(1, plane.speed / 30);
    for (const [i, e] of plane.engines.entries()) {
      const mesh = this.trails[i]!;
      const steam = e.gone ? 0 : THREE.MathUtils.smoothstep(e.heat, 0.72, 0.98) + (e.fit ? 0.3 : 0);
      Object.assign(mesh.userData, { blaze: e.gone ? 0 : Math.min(1, e.blaze * 1.3), steam, wind });
      mesh.visible = !e.gone && (e.blaze > 0 || steam > 0.02);
      const glow = this.glows[i]!;
      // Dark red to white, and stuttering when it has a fit.
      glow.hot = ease(glow.hot, e.gone ? 0 : e.fire > 0 ? 0.25 + e.heat * 0.75 : 0.02, 4, dt);
      const beat = 1 + Math.sin(now * 9 + i) * 0.08 + (e.fit ? Math.sin(now * 31) * 0.45 : 0);
      (glow.mesh.material as THREE.MeshBasicNodeMaterial).color.setRGB(1.7 * glow.hot * beat, 0.8 * glow.hot ** 2.4 * beat, 0.3 * glow.hot ** 6 * beat);
    }
    for (const [i, d] of this.draughts.entries()) {
      const l = leaks[i];
      d.mesh.visible = !!l;
      if (!l) continue;
      d.mesh.position.set(l.x, l.y, l.z);
      d.mesh.rotation.set(-l.tilt, l.yaw, 0);
      const pull = l.size * (1 - l.fixed) * (1 - 0.8 * l.rags);
      d.motes.userData.pull = pull;
      d.motes.visible = plane.phase === 'flies' && pull > 0.08;
      d.gap.scale.setScalar(0.35 + l.size * 0.85);
      d.gap.rotation.z = l.id * 2.4;
    }
    for (const [i, rope] of this.ropes.entries()) {
      const p = crew.find((c) => c.id === plane.lines[i]?.id);
      rope.visible = !!p?.adrift && !p.dead;
      if (!p) continue;
      const from = new THREE.Vector3(PLANE.stern.x - 0.2, PLANE.stern.y - 0.3, 0);
      const to = new THREE.Vector3(p.x, p.y + 0.55, p.z);
      rope.position.copy(from);
      rope.lookAt(to);
      rope.scale.z = from.distanceTo(to);
    }
  }
}
