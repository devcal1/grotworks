import * as THREE from 'three/webgpu';
import {
  attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, length, max, min, mix, perspectiveDepthToViewZ,
  positionGeometry, positionView, positionWorld, screenUV, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4, viewportDepthTexture,
} from 'three/tsl';
import { type Fire, smokeLine } from '../../sim/fire.ts';
import type { Level } from '../../sim/level.ts';
import { live } from '../../sim/power.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import { ease } from './ease.ts';
import { type Hearth, noHearth } from './hearth.ts';
import { noiseTexture } from './noise.ts';
import { roomLayer } from './sight.ts';

/** Tongues of flame in each fire, and fires there could ever be at once, dying ones too. */
const TONGUES = 9;
const MOST = TUNING.fire.most + 3;
/** Burnt places that are remembered. */
const SCORCHES = 14;

const time = uniform(0);
/** How lit the smoke is by the lanterns, 0 to 1. */
const lit = uniform(1);

interface Burning { id: number; x: number; y: number; z: number; room: number; size: number; aim: number }
interface Pall { mesh: THREE.Mesh; low: THREE.Vector3; high: THREE.Vector3; thick: { value: number } }

/** Fires aboard: the flames, the light they throw, the marks they leave, and the smoke under each ceiling. */
export class Blazes {
  readonly group = new THREE.Group();
  /** What burns in each room, for the walls to be lit by. */
  readonly hearths: Hearth[];
  private readonly level: Level;
  private readonly burning: Burning[] = [];
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly kinds: THREE.InstancedBufferAttribute;
  private readonly flames: THREE.Mesh;
  private readonly palls: Pall[];
  private readonly marks: { mesh: THREE.Mesh; id: number; dark: number }[] = [];
  private readonly light: THREE.PointLight;
  /** How much smoke is about the eye, 0 to 1. */
  choking = 0;

  constructor(level: Level) {
    this.level = level;
    this.hearths = level.rooms.map(noHearth);
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
    g.setIndex(quad.index);
    for (const name of ['position', 'uv']) g.setAttribute(name, quad.getAttribute(name));
    const each = (name: string) => {
      const made = new THREE.InstancedBufferAttribute(new Float32Array(MOST * TONGUES * 4), 4);
      made.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, made);
      return made;
    };
    [this.spots, this.kinds] = [each('spot'), each('kind')];
    g.instanceCount = MOST * TONGUES;
    this.flames = new THREE.Mesh(g, flameMaterial());
    this.flames.frustumCulled = false;
    this.flames.renderOrder = 7;
    this.group.add(this.flames);

    this.palls = level.rooms.map((r, i) => {
      const half = level.kind === 'plane' ? r.wide ?? 1.95 : Math.min(4.1, Math.sqrt(Math.max(1, 4.1 ** 2 - Math.min(Math.abs(r.ceiling - 0.9), Math.abs(r.floor - 0.9)) ** 2)));
      const pall = { low: new THREE.Vector3(r.x0, r.ceiling, -half), high: new THREE.Vector3(r.x1, r.ceiling, half), thick: { value: 0 } };
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), smokeMaterial());
      Object.assign(mesh.userData, { pall, hearth: this.hearths[i] });
      mesh.layers.set(roomLayer(i));
      mesh.renderOrder = 6;
      mesh.visible = false;
      this.group.add(mesh);
      return { mesh, ...pall };
    });

    const char = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const dark = uniform(0).onObjectUpdate(({ object }) => (object?.userData.dark as number | undefined) ?? 0);
    const from = length(uv().sub(0.5)).mul(2);
    const torn = texture(noiseTexture(), positionWorld.xz.mul(0.7)).r.sub(0.5).mul(0.7).add(texture(noiseTexture(), positionWorld.xz.mul(2.3)).b.sub(0.5).mul(0.25));
    char.colorNode = vec3(0.012, 0.009, 0.008);
    char.opacityNode = smoothstep(0.95, 0.35, from.add(torn)).mul(dark).mul(0.93);
    const disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < SCORCHES; i++) {
      const mesh = new THREE.Mesh(disc, char);
      mesh.renderOrder = 1;
      mesh.visible = false;
      this.marks.push({ mesh, id: 0, dark: 0 });
      this.group.add(mesh);
    }

    // For goblins and whatever moves. The rooms work it out for themselves, so that it does not shine through walls.
    this.light = new THREE.PointLight('#ff7a30', 0, 6.5, 2);
    this.light.position.set(0, -50, 0);
    this.group.add(this.light);
  }

  /** `crew` is wherever somebody might be under it. `sees` says whether a room is in sight, and `lamps` how well the lanterns burn. */
  update(sub: Sub, eye: THREE.Vector3, here: number, sees: (room: number) => boolean, lamps: number, now: number, dt: number): void {
    time.value = now;
    lit.value = lamps;
    for (const f of sub.fires) if (!this.burning.some((b) => b.id === f.id) && this.burning.length < MOST) this.kindle(f);
    for (let i = this.burning.length - 1; i >= 0; i--) {
      const b = this.burning[i]!;
      b.aim = sub.fires.find((f) => f.id === b.id)?.size ?? 0;
      b.size = ease(b.size, b.aim, b.aim ? 4 : 6, dt);
      if (!b.aim && b.size < 0.02) this.burning.splice(i, 1);
    }
    this.lay();
    this.char(dt);
    this.shine(sub, eye, sees, now);

    this.choking = 0;
    for (const [i, pall] of this.palls.entries()) {
      const { floor } = this.level.rooms[i]!;
      const line = smokeLine(this.level, sub.smoke, i);
      // It thickens before it deepens.
      const thick = Math.min(1, sub.smoke[i]! / 0.3);
      pall.low.y = ease(pall.low.y, Math.max(floor + 0.02, line), 3, dt);
      const shown = (pall.mesh.userData.pall as Pall).thick;
      shown.value = ease(shown.value, thick, 2, dt);
      pall.mesh.visible = shown.value > 0.01;
      if (i === here) this.choking = shown.value * THREE.MathUtils.smoothstep(eye.y, pall.low.y - 0.1, pall.low.y + 0.25);
      // Room for its ragged underside.
      pall.mesh.scale.set(pall.high.x - pall.low.x, pall.high.y - pall.low.y + 0.5, pall.high.z - pall.low.z);
      pall.mesh.position.set((pall.low.x + pall.high.x) / 2, (pall.low.y + pall.high.y - 0.5) / 2, 0);
    }
  }

  /** Forget everything: another dive, or another picture. */
  clear(): void {
    this.burning.length = 0;
    for (const m of this.marks) [m.id, m.dark, m.mesh.visible] = [0, 0, false];
  }

  private kindle(f: Fire): void {
    this.burning.push({ ...f, size: 0.02, aim: f.size });
    // On whichever scorch is faintest, unless this place has burnt before.
    const mark = this.marks.find((m) => m.id && Math.hypot(m.mesh.position.x - f.x, m.mesh.position.z - f.z) < 0.3) ?? [...this.marks].sort((a, b) => a.dark - b.dark)[0]!;
    if (Math.hypot(mark.mesh.position.x - f.x, mark.mesh.position.z - f.z) >= 0.3) mark.dark = 0;
    mark.id = f.id;
    mark.mesh.position.set(f.x, f.y + 0.004, f.z);
    mark.mesh.rotation.y = f.id * 1.7;
    mark.mesh.layers.set(roomLayer(f.room));
  }

  private char(dt: number): void {
    for (const m of this.marks) {
      const size = this.burning.find((b) => b.id === m.id)?.size ?? 0;
      m.dark = Math.max(m.dark, ease(m.dark, Math.min(1, size * 1.5), 0.5, dt));
      m.mesh.visible = m.dark > 0.02;
      m.mesh.userData.dark = Math.min(1, m.dark * 1.4);
      m.mesh.scale.setScalar(0.7 + m.dark * 1.5);
    }
  }

  /** Put every tongue where its fire has got to: the tall ones in the middle, and small ones that wander at the edge. */
  private lay(): void {
    for (let i = 0; i < MOST; i++) {
      const b = this.burning[i];
      for (let k = 0; k < TONGUES; k++) {
        const n = i * TONGUES + k;
        if (!b) {
          this.spots.setXYZW(n, 0, 0, 0, 0);
          continue;
        }
        const turn = k * 2.399 + b.id;
        const out = k ? Math.sqrt(k / TONGUES) * (0.1 + b.size * 0.36) : 0;
        const inner = 1 - (k / TONGUES) * 0.62;
        this.spots.setXYZW(n, b.x + Math.cos(turn) * out, b.y - 0.02, b.z + Math.sin(turn) * out, (0.24 + b.size * 0.5) * (0.65 + inner * 0.45));
        this.kinds.setXYZW(n, (0.2 + b.size * 1.35) * inner, (b.id * 0.37 + k * 0.618) % 1, Math.min(1, b.size * 6), 0.8 + ((k * 0.37) % 0.5));
      }
    }
    this.spots.needsUpdate = this.kinds.needsUpdate = true;
    this.flames.visible = this.burning.length > 0;
  }

  /** The two worst fires in each room light it, and whichever matters most to the eye lights whoever is near. */
  private shine(sub: Sub, eye: THREE.Vector3, sees: (room: number) => boolean, now: number): void {
    const waver = (id: number) => 1 + Math.sin(now * 11 + id * 2) * 0.1 + Math.sin(now * 17.3 + id) * 0.08 + Math.sin(now * 5.1 + id * 3) * 0.1;
    const { level } = this;
    const sparks = level.kind !== 'sub' ? [] : sub.grid.boxes.flatMap((box, i) => {
      const { x, y, z, yaw, room } = level.junctions[i]!;
      const going = box.sparks > 0 ? 1 : box.damp > 0.05 && live(sub.grid, i) ? 0.45 : 0;
      // An arc is on or it is off.
      const on = going && Math.sin(now * 43 + i) * Math.sin(now * 29) > 0.1 ? going : 0;
      return on ? [{ x: x + Math.sin(yaw) * 0.45, y, z: z + Math.cos(yaw) * 0.45, room, strong: on * 0.55, blue: true }] : [];
    });
    const all = [
      ...this.burning.map((b) => ({ x: b.x, y: b.y + 0.25 + b.size * 0.5, z: b.z, room: b.room, strong: (0.15 + b.size * 1.5) * waver(b.id) * Math.min(1, b.size * 8), blue: false })),
      ...sparks,
    ];
    for (const [i, hearth] of this.hearths.entries()) {
      const mine = all.filter((a) => a.room === i).sort((a, b) => b.strong - a.strong);
      for (const [k, h] of hearth.entries()) {
        const a = mine[k];
        if (a) {
          h.at.set(a.x, a.y, a.z);
          h.tint.set(a.blue ? '#9cc4ff' : '#ff7426').multiplyScalar(a.strong);
        } else h.tint.setScalar(0);
      }
    }
    const [best] = all.filter((a) => sees(a.room)).sort((a, b) => b.strong / (1 + Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z)) - a.strong / (1 + Math.hypot(a.x - eye.x, a.y - eye.y, a.z - eye.z)));
    this.light.intensity = best ? best.strong * 7 : 0;
    if (!best) return;
    this.light.position.set(best.x, best.y + 0.1, best.z);
    this.light.color.set(best.blue ? '#9cc4ff' : '#ff7a30');
  }
}

/** Painted flames: tongues that stand upright and turn to the eye, white-gold at the root and torn red at the tip. */
function flameMaterial(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const spot = attribute<'vec4'>('spot', 'vec4');
  const kind = attribute<'vec4'>('kind', 'vec4');
  const away = cameraPosition.xz.sub(spot.xz);
  const flat = away.div(length(away).max(0.01));
  // A little nearer the eye than it is, so that the deck does not cut it.
  const side = vec3(flat.y, 0, flat.x.negate());
  const up = positionGeometry.y;
  const lean = texture(noiseTexture(), vec2(kind.y.mul(7), time.mul(0.35).mul(kind.w).sub(up.mul(0.25)))).level(float(0)).r.sub(0.5);
  const at = spot.xyz.add(side.mul(positionGeometry.x.mul(spot.w).add(lean.mul(up).mul(up).mul(0.55).mul(kind.x)))).add(vec3(0, up.mul(kind.x), 0));
  material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)));
  const seed = varying(kind.y) as THREE.Node<'float'>;
  const strong = varying(kind.z) as THREE.Node<'float'>;
  const pace = varying(kind.w) as THREE.Node<'float'>;
  const here = uv();
  const rise = time.mul(0.95).mul(pace);
  const broad = texture(noiseTexture(), vec2(here.x.mul(0.22).add(seed.mul(5)), here.y.mul(0.3).sub(rise.mul(0.42)).add(seed))).r;
  const fine = texture(noiseTexture(), vec2(here.x.mul(0.5).add(seed.mul(9)), here.y.mul(0.55).sub(rise.mul(0.9)))).r;
  const bite = broad.mul(0.65).add(fine.mul(0.45)).sub(0.5);
  const wide = here.x.sub(0.5).abs().mul(2);
  // Broad at the foot, drawn in to a point, and eaten into by the noise as it climbs.
  const body = float(1).sub(wide.div(mix(float(0.95), float(0.1), here.y.pow(0.8)))).add(bite.mul(here.y.mul(1.9).add(0.5))).sub(here.y.mul(0.32));
  const shape = smoothstep(0.02, 0.2, body).mul(smoothstep(0, 0.07, here.y)).mul(smoothstep(1, 0.86, here.y));
  // In steps, as if laid on with a brush.
  const heat = body.sub(here.y.mul(0.55)).add(0.12);
  const deep = mix(vec3(0.62, 0.045, 0.008), vec3(1.35, 0.27, 0.02), smoothstep(0.02, 0.16, heat));
  const hot = mix(deep, vec3(1.9, 0.78, 0.09), smoothstep(0.26, 0.4, heat));
  const colour = mix(hot, vec3(2.5, 1.65, 0.5), smoothstep(0.56, 0.76, heat));
  material.colorNode = colour.mul(shape).mul(strong).mul(0.6);
  material.opacityNode = shape.mul(strong).mul(0.62);
  return material;
}

/** Smoke lying under a ceiling: as much of it as the eye looks through, from the inside or from beneath. */
function smokeMaterial(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, side: THREE.BackSide });
  const pallOf = (object: THREE.Object3D | null | undefined) => object?.userData.pall as Pall | undefined;
  const nowhere = new THREE.Vector3();
  const low = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => pallOf(object)?.low ?? nowhere);
  const high = uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => pallOf(object)?.high ?? nowhere);
  const thick = uniform(0).onObjectUpdate(({ object }) => pallOf(object)?.thick.value ?? 0);
  const glow = [0, 1].map((k) => ({
    at: uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (object?.userData.hearth as Hearth | undefined)?.[k]?.at ?? nowhere),
    tint: uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => {
      const t = (object?.userData.hearth as Hearth | undefined)?.[k]?.tint;
      return t ? shade.set(t.r, t.g, t.b) : nowhere;
    }),
  }));
  const depth = viewportDepthTexture();
  const seen = Fn(() => {
    const way = positionWorld.sub(cameraPosition).toVar();
    const far = length(way).toVar();
    const ray = way.div(far).toVar();
    const scene = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar);
    const until = far.mul(scene.div(positionView.z)).toVar();
    // Its underside rolls: found where the ray comes near it, and again from there.
    const safe = ray.y.abs().max(0.02).mul(ray.y.sign().add(0.001).sign());
    const strike = low.y.sub(cameraPosition.y).div(safe).clamp(0, 9).min(until);
    const p = cameraPosition.xz.add(ray.xz.mul(strike));
    // Nothing to see of it edge on.
    const steep = smoothstep(0.0, 0.16, ray.y.abs());
    const roll = texture(noiseTexture(), p.mul(0.16).add(vec2(time.mul(0.012), time.mul(-0.009)))).r;
    const curl = texture(noiseTexture(), p.mul(0.43).add(roll.mul(0.22)).add(vec2(time.mul(-0.018), time.mul(0.014)))).r;
    const under = low.y.sub(roll.sub(0.4).mul(steep).mul(0.55)).sub(curl.sub(0.5).mul(steep).mul(0.28));
    const a = vec3(low.x, under, low.z).sub(cameraPosition).div(ray.add(0.00001));
    const b = high.sub(cameraPosition).div(ray.add(0.00001));
    const [near, off] = [min(a, b).toVar(), max(a, b).toVar()];
    const enter = max(near.x, near.y, near.z, float(0)).toVar();
    const leave = min(off.x, off.y, off.z, until).toVar();
    const through = leave.sub(enter).max(0).toVar();
    const middle = cameraPosition.add(ray.mul(enter.add(through.min(1.6).mul(0.4)))).toVar();
    const wisps = texture(noiseTexture(), middle.xz.mul(0.3).add(middle.y.mul(0.35)).add(vec2(time.mul(0.02), time.mul(0.013)))).r;
    const full = float(1).sub(exp(through.mul(wisps.mul(1.5).add(0.75)).mul(thick).mul(-1.25))).toVar();
    // Umber where the lanterns reach it, nearly black where they do not, and lit from below by whatever burns.
    const base = mix(vec3(0.012, 0.012, 0.016), vec3(0.082, 0.058, 0.046), lit).mul(wisps.mul(0.85).add(mix(float(0.25), curl.mul(0.5), steep)).add(0.35)).toVar();
    for (const { at, tint } of glow) {
      const d = middle.sub(at).toVar();
      base.addAssign(tint.mul(float(0.1).div(d.dot(d).add(0.55))).mul(wisps.mul(0.9).add(0.35)));
    }
    return vec4(base, full.mul(0.97));
  })();
  material.colorNode = seen.rgb;
  material.opacityNode = seen.a;
  return material;
}
const shade = new THREE.Vector3();
