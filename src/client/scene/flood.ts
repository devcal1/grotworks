import * as THREE from 'three/webgpu';
import { roomLayer } from './sight.ts';
import {
  cameraFar, cameraNear, cameraPosition, color, exp, float, floor, Fn, fract, length, max, mix, perspectiveDepthToViewZ,
  positionView, positionWorld, screenUV, sin, smoothstep, texture, uniform, uv, vec2, vec3, viewportDepthTexture, viewportSharedTexture,
} from 'three/tsl';
import { DOOR, type Hatch, type Level, type Room, reachOf } from '../../sim/level.ts';
import { brimming, covered, type Flooding, heightAt, type Passage, passages, running, shutAt, surfaceMid, waterAt } from '../../sim/water.ts';
import { Falls } from './falls.ts';
import { noiseTexture } from './noise.ts';
import { DECKS } from '../../sim/ship.ts';
import { beamHere } from './swell.ts';
import { flash, storm } from './weather.ts';

type Scalar = THREE.Node<'float'>;
type Pair = THREE.Node<'vec2'>;

/** Metres between drips. */
const DRIP_EVERY = 2.4;

/** A flame that glints on the water. `strength` is 1 at normal brightness. */
export interface Lamp { at: THREE.Vector3; strength: number }

const time = uniform(0);
const DARK: Lamp = { at: new THREE.Vector3(0, 9, 0), strength: 0 };
const lampOf = (object: THREE.Object3D | null | undefined, which: number): Lamp => (object?.userData.lamps as Lamp[] | undefined)?.[which] ?? DARK;
/** The two lamps nearest whichever stretch of water is being drawn. */
const lamps = [0, 1].map((which) => ({
  at: uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => lampOf(object, which).at),
  strength: uniform(0).onObjectUpdate(({ object }) => lampOf(object, which).strength),
}));

/** How deep the water being drawn is over the floor it last covered. Films get little foam. */
const standing = uniform(1).onObjectUpdate(({ object }) => (object?.userData.standing as number | undefined) ?? 1);

/** The two strongest runs of water into or out of a stretch: where, and how strong, above 0 coming in. */
const STILL = [new THREE.Vector3(), new THREE.Vector3()];
const runs = [0, 1].map((which) => uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => ((object?.userData.runs as THREE.Vector3[] | undefined) ?? STILL)[which]!));

/** The floor and ceiling of whichever room it is in. A sloping surface runs on through both, and must not be seen there. */
const between = uniform(new THREE.Vector2(-99, 99)).onObjectUpdate(({ object }) => (object?.userData.between as THREE.Vector2 | undefined) ?? ANYWHERE);
const ANYWHERE = new THREE.Vector2(-99, 99);
const aboard = () => positionWorld.z.abs().lessThan(beamHere(positionWorld).add(0.06));
const inside = () => positionWorld.y.greaterThan(between.x).and(positionWorld.y.lessThan(between.y)).select(float(1), float(0));

/** All the water inside a vessel: a surface in every room, one in every doorway, what pours between decks, and its underside. */
export class Flood {
  readonly group = new THREE.Group();
  private readonly level: Level;
  private readonly surfaces: THREE.Mesh[];
  /** Water over each hole in a deck, for when the room below is full. */
  private readonly plugs: THREE.Mesh[];
  private readonly falls: Falls;
  private readonly halves: number[];
  private readonly doorways: THREE.Mesh[];
  private readonly under: THREE.Mesh;
  /** What comes through each doorway's grating and each drain while the water is lower than the lip. */
  private readonly spouts: { way: Passage; hatch: number; mesh: THREE.Mesh }[];

  /** `lamps` lists the lamps in each room. */
  constructor(level: Level, lamps: Lamp[][]) {
    this.level = level;
    this.halves = level.rooms.map(reachOf);
    this.falls = new Falls(level);
    this.group.add(this.falls.group);
    // Under a ship's curved side, flat sheets would stick out through her planks.
    const material = waterMaterial(level.kind === 'ship');
    this.surfaces = level.rooms.map((room, i) => {
      const mesh = new THREE.Mesh(surfaceGeometry(level, room, i), material);
      mesh.position.set((room.x0 + room.x1) / 2, room.floor, 0);
      mesh.userData.lamps = lamps[i];
      mesh.userData.runs = STILL.map((v) => v.clone());
      mesh.userData.between = new THREE.Vector2(room.floor + 0.006, room.ceiling);
      mesh.layers.set(roomLayer(i));
      return mesh;
    });
    this.plugs = level.openings.map((o) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.x1 - o.x0, o.z1 - o.z0).rotateX(-Math.PI / 2), material);
      mesh.position.set((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2);
      mesh.userData.lamps = lamps[o.rooms[1]];
      mesh.userData.runs = this.surfaces[o.rooms[1]]!.userData.runs;
      return mesh;
    });
    this.doorways = level.hatches.map((h) => {
      const mesh = new THREE.Mesh(sheetGeometry(), material);
      mesh.frustumCulled = false;
      mesh.userData.lamps = [lamps[h.rooms[0]]![0], lamps[h.rooms[1]]![0]].filter(Boolean);
      return mesh;
    });
    this.under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2), undersideMaterial(level.kind === 'ship'));
    this.under.visible = false;
    this.under.userData.between = new THREE.Vector2(-99, 99);
    this.spouts = passages(level, level.hatches.map(() => true)).map((way, i) => {
      const mesh = new THREE.Mesh(spoutGeometry(), spoutMaterial());
      mesh.frustumCulled = false;
      return { way, hatch: i < level.hatches.length ? i : -1, mesh };
    });
    for (const mesh of [...this.surfaces, ...this.plugs, ...this.doorways, ...this.spouts.map((s) => s.mesh), this.under]) {
      mesh.renderOrder = 5;
      this.group.add(mesh);
    }
  }

  /** Ripples and froth where water runs from room to room, and spouts from the gratings. */
  private stream(state: Flooding, under: boolean): void {
    const found: THREE.Vector3[][] = this.level.rooms.map(() => []);
    for (const { way, hatch, mesh } of this.spouts) {
      const strength = hatch >= 0 && !state.open[hatch] ? 0 : running(this.level, state, way);
      const [high, low] = strength > 0 ? way.rooms : [way.rooms[1], way.rooms[0]];
      if (strength) {
        found[high]!.push(new THREE.Vector3(strength > 0 ? way.x0 : way.x1, way.z, -Math.abs(strength)));
        found[low]!.push(new THREE.Vector3(strength > 0 ? way.x1 + 0.2 : way.x0 - 0.2, way.z, Math.abs(strength)));
      }
      const above = heightAt(this.level, state, high, strength > 0 ? way.x0 : way.x1, way.z);
      const below = heightAt(this.level, state, low, strength > 0 ? way.x1 : way.x0, way.z);
      const mouth = Math.min(above, way.foot + (hatch >= 0 ? DOOR.sill : way.top - way.foot) - 0.015);
      mesh.visible = !under && strength !== 0 && below < mouth;
      if (mesh.visible) shapeSpout(mesh.geometry, way, mouth, Math.max(below, this.level.rooms[low]!.floor) + 0.012, strength);
    }
    // Water landing from a ladder's hole spreads out too, and is drawn to the next one.
    for (const o of this.level.openings) {
      if (o.rooms[0] === o.rooms[1] || brimming(this.level, state.levels, o) || covered(this.level, state.open, o)) continue;
      const [x, z] = [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2];
      const deep = heightAt(this.level, state, o.rooms[1], x, z) - o.y1;
      if (deep < 0.01) continue;
      const strength = Math.min(1, 0.3 + deep * 2);
      found[o.rooms[1]]!.push(new THREE.Vector3(x, z, -strength));
      found[o.rooms[0]]!.push(new THREE.Vector3(x, z, strength));
    }
    for (const [i, mesh] of this.surfaces.entries()) {
      found[i]!.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
      for (const [n, run] of (mesh.userData.runs as THREE.Vector3[]).entries()) {
        const next = found[i]![n];
        // Eased, so that nothing snaps when water starts or stops.
        if (next && Math.hypot(next.x - run.x, next.y - run.y) < 0.6 && next.z * run.z > 0) run.lerp(next, 0.1);
        else if (next && Math.abs(run.z) < 0.02) run.set(next.x, next.y, next.z * 0.05);
        else run.z *= 0.9;
      }
    }
  }

  /** `diver` is where the camera is, if it is under water. */
  update(now: number, state: Flooding, diver: { x: number; y: number; z: number } | null, slosh = { x: 0, z: 0 }): void {
    time.value = now;
    const { rooms, hatches, openings } = this.level;
    for (const [i, mesh] of this.surfaces.entries()) {
      const y = state.levels[i]!;
      const { slope } = state;
      mesh.position.y = surfaceMid(rooms[i]!, y, slope);
      mesh.userData.standing = Math.max(0.01, y - rooms[i]!.floor);
      // It lies level however the sub leans. On top of that it sloshes as one, though never so far as to bare the floor or climb the walls.
      const most = Math.min(0.13, (mesh.userData.standing as number) * 0.4);
      const lean = (angle: number, half: number) => Math.max(-most / half, Math.min(most / half, angle));
      mesh.rotation.x = lean(slosh.x, this.halves[i]!) - Math.atan(slope.z);
      mesh.rotation.z = lean(slosh.z, (rooms[i]!.x1 - rooms[i]!.x0) / 2) + Math.atan(slope.x);
      mesh.scale.set(1 / Math.cos(mesh.rotation.z), 1, 1 / Math.cos(mesh.rotation.x));
      // A film on the boards would only flicker; and from below, the underside is drawn instead.
      mesh.visible = !diver && y > rooms[i]!.floor + 0.012 && y < rooms[i]!.ceiling - 0.01;
    }
    this.stream(state, !!diver);
    this.falls.update(now, state.levels, state.open, (r, x, z) => heightAt(this.level, state, r, x, z), !!diver);
    for (const [i, o] of openings.entries()) {
      const above = this.surfaces[o.rooms[1]]!;
      const plug = this.plugs[i]!;
      plug.visible = o.rooms[0] !== o.rooms[1] && above.visible && (brimming(this.level, state.levels, o) || covered(this.level, state.open, o));
      if (!plug.visible) continue;
      // It rocks as part of the surface round it.
      const [dx, dz] = [plug.position.x - above.position.x, plug.position.z];
      plug.position.y = above.position.y + dx * Math.tan(above.rotation.z) - dz * Math.tan(above.rotation.x);
      plug.rotation.copy(above.rotation);
      plug.userData.standing = above.userData.standing;
    }
    this.under.visible = !!diver;
    if (diver) {
      // The surface overhead may belong to a room on a higher deck.
      const y = waterAt(this.level, state, diver.x, diver.y, diver.z);
      const r = rooms.find((q, i) => heightAt(this.level, state, i, diver.x, diver.z) === y && diver.x > q.x0 - 0.4 && diver.x < q.x1 + 0.4) ?? rooms[0]!;
      const { slope } = state;
      this.under.position.set((r.x0 + r.x1) / 2, y + slope.x * ((r.x0 + r.x1) / 2 - diver.x) - slope.z * diver.z, 0);
      this.under.rotation.set(-Math.atan(slope.z), 0, Math.atan(slope.x));
      this.under.scale.set((r.x1 - r.x0) * 1.02, 1, 9);
      (this.under.userData.between as THREE.Vector2).set(r.floor, r.ceiling);
    }
    for (const [i, hatch] of hatches.entries()) {
      const levels = hatch.rooms.map((r, side) => heightAt(this.level, state, r, side ? hatch.x1 : hatch.x0, 0)) as [number, number];
      const mesh = this.doorways[i]!;
      mesh.visible = !diver && Math.max(...levels) > hatch.y0 + 0.004;
      if (mesh.visible) shapeSheet(mesh.geometry, hatch, levels, state.open[i]!, hatch.rooms.map((r) => rooms[r]!.floor) as [number, number]);
    }
  }
}

const ACROSS = 9;
const DOWN = 6;
/** A short sheet leaping from a grating, `v` running from its mouth to where it lands. */
function spoutGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ACROSS * DOWN * 3), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: ACROSS * DOWN }, (_, i) => [(i % ACROSS) / (ACROSS - 1), Math.floor(i / ACROSS) / (DOWN - 1)]).flat(), 2));
  const order: number[] = [];
  for (let r = 1; r < DOWN; r++) for (let c = 1; c < ACROSS; c++) {
    const i = r * ACROSS + c;
    order.push(i - ACROSS - 1, i - ACROSS, i - 1, i - ACROSS, i, i - 1);
  }
  g.setIndex(order);
  return g;
}

function shapeSpout(g: THREE.BufferGeometry, w: Passage, from: number, to: number, strength: number): void {
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  const way = Math.sign(strength);
  const mouth = way > 0 ? w.x1 + 0.055 : w.x0 - 0.055;
  const far = 0.12 + 0.55 * Math.abs(strength);
  for (let r = 0; r < DOWN; r++) for (let c = 0; c < ACROSS; c++) {
    const t = r / (DOWN - 1);
    const side = (c / (ACROSS - 1)) * 2 - 1;
    position.setXYZ(r * ACROSS + c, mouth + way * far * t, from + (to - from) * t * t, w.z + side * (w.wide / 2) * (1 + t * 0.18));
  }
  position.needsUpdate = true;
}

let spouting: THREE.Material | undefined;
/** Torn strands of it, frothing as they land. */
function spoutMaterial(): THREE.Material {
  if (spouting) return spouting;
  const material = spouting = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const { x, y } = uv();
  const strands = texture(noiseTexture(), vec2(x.mul(0.5), y.mul(0.12).sub(time.mul(0.55)))).b;
  const froth = smoothstep(0.35, 0.75, strands.mul(0.6).add(y.mul(0.5)));
  material.colorNode = mix(color('#123f41'), color('#5f857e'), froth);
  material.opacityNode = smoothstep(0.28, 0.5, strands.add(y.mul(0.12))).mul(smoothstep(1, 0.7, y)).mul(smoothstep(0, 0.06, x)).mul(smoothstep(1, 0.94, x)).mul(0.75);
  return material;
}

/** A flat sheet wide enough to lose its edges in the hull, with gaps where ladders come up through the floor. */
function surfaceGeometry(level: Level, room: Room, index: number): THREE.BufferGeometry {
  const middle = (room.x0 + room.x1) / 2;
  const half = reachOf(room);
  const holes = level.openings.filter((o) => o.rooms[1] === index && o.rooms[0] !== index);
  const lines = (a: number, b: number, cuts: number[]) => [...new Set([a, ...cuts, b])].sort((p, q) => p - q);
  const xs = lines(room.x0, room.x1, holes.flatMap((o) => [o.x0, o.x1]));
  const zs = lines(-half, half, holes.flatMap((o) => [o.z0, o.z1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xs.flatMap((x) => zs.flatMap((z) => [x - middle, 0, z])), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(xs.flatMap(() => zs.flatMap(() => [0, 1, 0])), 3));
  const order: number[] = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const [x, z] = [(xs[i - 1]! + xs[i]!) / 2, (zs[j - 1]! + zs[j]!) / 2];
    if (holes.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1)) continue;
    const at = (a: number, b: number) => a * zs.length + b;
    order.push(at(i - 1, j - 1), at(i - 1, j), at(i, j), at(i - 1, j - 1), at(i, j), at(i, j - 1));
  }
  g.setIndex(order);
  return g;
}

/** Two joined strips, one from each side of a doorway to where the hatch shuts. */
function sheetGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(8 * 3).map((_, i) => Number(i % 3 === 1)), 3));
  g.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]);
  return g;
}

function shapeSheet(g: THREE.BufferGeometry, h: Hatch, [low, high]: [number, number], open: boolean, floors: [number, number]): void {
  const middle = shutAt(h);
  const { x0: a0, x1: a1, z0: d0, z1: d1 } = h;
  const [wetLow, wetHigh] = [low > h.y0, high > h.y0];
  const hidden = -9;
  let rows: [number, number][];
  if (open) {
    // Water bends over the sill, then drops in a curtain to whatever is on the emptier side.
    const drop = Math.abs(low - high);
    const bottom = Math.max(Math.min(low, high), low < high ? floors[0] : floors[1]);
    const brink = Math.max(Math.min(low, high), h.y0);
    const lip = brink + (Math.max(low, high) - brink) * 0.72;
    const spill = Math.min(0.55, Math.max(0, lip - bottom) * 0.5) * Math.min(1, drop / 0.1);
    rows = low < high
      ? [[a0 - spill, bottom], [a0, lip], [a0, lip], [a1, high]]
      : [[a0, low], [a1, lip], [a1, lip], [a1 + spill, bottom]];
  } else {
    rows = [[a0, wetLow ? low : hidden], [middle, wetLow ? low : hidden], [middle, wetHigh ? high : hidden], [a1, wetHigh ? high : hidden]];
  }
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  for (const [i, [a, y]] of rows.entries()) {
    position.setXYZ(i * 2, a, y, d1);
    position.setXYZ(i * 2 + 1, a, y, d0);
  }
  position.needsUpdate = true;
}

/** The surface seen by someone beneath it: a dim, shifting mirror. */
function undersideMaterial(sheer: boolean): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial();
  const flat = positionWorld.xz;
  const slow = texture(noiseTexture(), flat.mul(0.13).add(vec2(time.mul(0.013), time.mul(0.009))));
  const quick = texture(noiseTexture(), flat.mul(0.4).add(slow.rg.mul(0.2)).sub(vec2(time.mul(0.017), 0)));
  const veins = smoothstep(0.62, 0.95, quick.g).mul(slow.r);
  material.colorNode = mix(color('#06262b'), color('#3f9a90'), veins.mul(0.7).add(slow.b.mul(0.15)));
  material.maskNode = sheer ? inside().greaterThan(0.5).and(aboard()) : inside().greaterThan(0.5);
  return material;
}

/** Standing floodwater: murky teal, with painted ripples and torn foam wherever it meets something. */
function waterMaterial(sheer: boolean): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const noise = noiseTexture();
  const flat = positionWorld.xz;

  const height = (p: Pair): Scalar => {
    const slow = texture(noise, p.mul(vec2(0.11, 0.13)).add(vec2(time.mul(0.011), time.mul(0.007)))).r;
    const ripple = texture(noise, p.mul(vec2(0.24, 0.2)).add(slow.mul(0.1)).add(vec2(time.mul(-0.011), time.mul(0.013)))).r;
    // Drips from the ceiling: one place in each stretch of water, each with its own rhythm.
    const cell = p.div(DRIP_EVERY).toVar();
    const luck = fract(sin(vec2(floor(cell).dot(vec2(127.1, 311.7)), floor(cell).dot(vec2(269.5, 183.3)))).mul(43758.5)).toVar();
    const every = luck.x.mul(2).add(2.4);
    const age = fract(time.div(every).add(luck.y));
    const away = length(fract(cell).sub(luck.mul(0.3).add(0.35)).mul(DRIP_EVERY)).sub(age.mul(every).mul(0.34));
    const ring = sin(away.mul(52)).mul(exp(away.mul(away).mul(-160)));
    // Ripples running out from where water comes in, and in towards where it leaves.
    let rush: Scalar = float(0);
    for (const run of runs) {
      const from = length(p.sub(run.xy)).toVar();
      rush = rush.add(sin(from.mul(13).sub(time.mul(run.z.sign()).mul(9)).add(slow.mul(9))).mul(exp(from.mul(-1.1))).mul(run.z.abs()));
    }
    return slow.mul(0.7).add(ripple.mul(0.24)).add(ring.mul(age.oneMinus().pow(1.6)).mul(0.05)).add(rush.mul(0.06));
  };

  const surface = Fn(() => {
    const view = positionWorld.sub(cameraPosition).normalize().toVar();
    const stretch = positionWorld.distance(cameraPosition).div(positionView.z.negate()).toVar();
    const here = height(flat).toVar();
    const slope = vec2(height(flat.add(vec2(0.018, 0))).sub(here), height(flat.add(vec2(0, 0.018))).sub(here)).div(0.018).toVar();
    const normal = vec3(slope.x.mul(-0.11), 1, slope.y.mul(-0.11)).normalize().toVar();

    // How much water the eye looks through, straight ahead and then bent by the ripples.
    // One node sampled twice: each separate depth node would copy the whole depth buffer again.
    const depth = viewportDepthTexture();
    const reach = (uv: Pair): Scalar =>
      positionView.z.sub(perspectiveDepthToViewZ(depth.sample(uv).r, cameraNear, cameraFar)).mul(stretch);
    const straight = reach(screenUV).toVar();
    const bend = normal.xz.mul(smoothstep(0, 0.5, straight)).mul(0.13).div(max(positionView.z.negate(), 1));
    const bentUV = screenUV.add(bend).toVar();
    const bent = reach(bentUV).toVar();
    const inFront = bent.lessThan(0.01);
    const through = inFront.select(straight, bent).max(0).toVar();
    const below = viewportSharedTexture(inFront.select(screenUV, bentUV)).rgb;

    const steep = view.y.negate().max(0.05).toVar();
    const murk = exp(through.mul(steep.mul(1.9).add(0.7)).negate()).oneMinus().toVar();

    // Body colour, in a few loose tones as if laid down with a wide brush.
    const patch = texture(noise, flat.mul(vec2(0.07, 0.11)).add(slope.mul(0.01)).add(vec2(time.mul(0.003), 0))).r;
    const tone = smoothstep(0.38, 0.62, patch);
    let lit: THREE.Node<'vec3'> = vec3(0.16, 0.15, 0.24);
    // On an open deck there is the sky, such as it is.
    if (sheer) lit = lit.add(mix(vec3(0.62, 0.6, 0.6), vec3(0.34, 0.44, 0.46), storm).add(flash.mul(0.8)).mul(smoothstep(DECKS.top - 0.05, DECKS.top, positionWorld.y)).mul(smoothstep(-5.1, -5, positionWorld.x)));
    let glint: THREE.Node<'vec3'> = vec3(0);
    const mirror = view.reflect(normal).toVar();
    const facing = vec2(view.x, view.z).normalize().toVar();
    const strokes = vec2(flat.dot(vec2(facing.y.negate(), facing.x)), flat.dot(facing));
    const broken = texture(noise, strokes.mul(vec2(0.42, 0.8)).add(slope.mul(0.05)).add(vec2(time.mul(0.009), time.mul(-0.012)))).a.toVar();
    for (const { at, strength } of lamps) {
      const to = at.sub(positionWorld);
      const far = length(to);
      const glow = strength.div(far.mul(far).mul(0.35).add(1));
      lit = lit.add(vec3(1.0, 0.72, 0.46).mul(glow));
      // The flame's reflection: long towards the eye, narrow across it, broken into loose strokes.
      const way = to.normalize().toVar();
      const miss = mirror.sub(way).toVar();
      const across = miss.dot(vec3(way.z.negate(), 0, way.x).normalize());
      const along = max(miss.dot(miss).sub(across.mul(across)), 0);
      const near = exp(across.mul(across).mul(90).add(along.mul(2.6)).negate());
      const streak = smoothstep(0.5, 0.62, near.mul(0.62).add(broken.mul(0.55)).sub(0.2)).mul(near);
      glint = glint.add(color('#ff9d4d').mul(streak.mul(0.75).add(near.mul(0.05))).mul(glow));
    }
    const deep = mix(color('#052a31'), color('#0e4c49'), tone).mul(lit);
    const thin = below.mul(mix(vec3(0.62, 0.95, 0.9), vec3(0.12, 0.5, 0.5), murk));
    let paint: THREE.Node<'vec3'> = mix(thin, deep, murk);

    // Dim air reflected at shallow angles: purple gloom, teal in the troughs.
    const graze = view.dot(normal).add(1).clamp(0, 1).pow(3);
    const sky = mix(color('#0e2b31'), color('#2c2842'), smoothstep(-0.5, 0.6, slope.x.add(slope.y)));
    paint = mix(paint, sky.mul(lit.add(0.12)), graze.mul(0.6)).add(glint);

    // A few loose strokes of paler teal, only where the swell lifts.
    const dab = texture(noise, flat.mul(vec2(0.16, 0.2)).add(slope.mul(0.03)).add(vec2(time.mul(0.006), time.mul(0.002)))).a;
    const stroke = smoothstep(0.7, 0.75, dab).mul(smoothstep(0.9, 0.8, dab)).mul(smoothstep(0.35, 0.6, patch));
    paint = paint.add(lit.mul(color('#2a7f7a')).mul(stroke).mul(0.3));

    // Foam: a torn line against anything solid, a fainter one further out, and drifting scraps.
    const lace = texture(noise, flat.mul(0.55).add(slope.mul(0.01)).add(vec2(time.mul(0.006), time.mul(-0.004))));
    const ragged = lace.b.mul(0.6).add(lace.g.mul(0.4)).toVar();
    const lap = sin(time.mul(1.1).add(lace.r.mul(9))).mul(0.012);
    // Measured downwards as well as ahead, so a step lying just under the surface stays clear.
    const edge = max(straight.mul(0.55), straight.mul(steep).mul(1.9)).add(lap).toVar();
    const hug = smoothstep(0.0, 0.01, ragged.sub(0.3).mul(0.055).sub(edge));
    const fine = texture(noise, flat.mul(0.42).add(slope.mul(0.015)).add(vec2(time.mul(-0.003), time.mul(0.004)))).b;
    // Contour lines of drifting clouds: thin, curling and never closed for long.
    const curl = smoothstep(0.045, 0.012, fine.sub(0.5).abs());
    const threads = curl.mul(smoothstep(0.24, 0.05, edge)).mul(smoothstep(0.35, 0.6, lace.b));
    const drift = texture(noise, flat.mul(0.16).add(vec2(time.mul(0.005), time.mul(0.003)))).r;
    const scraps = curl.mul(smoothstep(0.5, 0.7, lace.b)).mul(smoothstep(0.6, 0.78, drift));
    // Froth streaming along with it.
    let froth: Scalar = float(0);
    for (const run of runs) {
      const off = flat.sub(run.xy).toVar();
      const from = length(off).toVar();
      const round = off.div(max(from, 0.05)).mul(0.6);
      const torn = texture(noise, vec2(round.x.add(round.y.mul(0.7)), from.mul(0.6).sub(time.mul(run.z.sign()).mul(0.55)))).b;
      froth = max(froth, smoothstep(0.5, 0.68, torn.add(exp(from.mul(-1.6)).mul(run.z.abs()).mul(0.45)).sub(0.12)).mul(exp(from.mul(-1.15))).mul(run.z.abs()));
    }
    const foam = max(max(hug.mul(0.7), froth.mul(0.75)), max(threads.mul(0.5), scraps.mul(0.25))).mul(ragged.mul(0.5).add(0.6)).mul(smoothstep(0.02, 0.28, standing).mul(0.88).add(0.12));
    return mix(paint, lit.mul(0.85).add(vec3(0.03, 0.05, 0.06)).mul(color('#a9cfc4')), foam.clamp(0, 1));
  });
  material.colorNode = surface();
  material.opacityNode = inside();
  if (sheer) material.maskNode = aboard();
  return material;
}
