import * as THREE from 'three/webgpu';
import { atan, cameraPosition, color, float, mix, normalize, positionWorld, reflect, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { ARCH, DOCK, FIELD, MIRROR, MISSIONS, STALL, WING } from '../../sim/dock.ts';
import type { SubLevel } from '../../sim/level.ts';
import { type Job, JOBS } from '../../sim/salvage.ts';
import { PLACES } from '../../sim/sites.ts';
import { type Practice, unpractised } from '../../sim/trades.ts';
import type { Trip } from '../../sim/voyage.ts';
import type { Assets } from './assets.ts';
import { Lantern } from './lantern.ts';
import { noiseTexture } from './noise.ts';
import { paintedMaterial } from './painted.ts';
import { Sign, slate, wrapped } from './signs.ts';
import { Field } from './field.ts';
import { fitOut } from './fitted.ts';
import { Stall } from './stall.ts';
import { TradesBoard } from './medals.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';
import { Wing } from './wing.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** The lanterns by the gangplanks, which are bright only for the vessel that is going. */
const GUIDES = { dive: 1, race: 3, raid: 5 } as const;

/** The water's height, how far off the painted night hangs, how high it goes, and how much of the way round. */
const TIDE = -0.95;
const NIGHT = { far: 46, high: 34, low: -3, arc: Math.PI * 1.3 };
const LAMPS = [
  { x: DOCK.x - 0.2, y: 3.75, z: -1.5, rope: 0.7, live: true },
  { x: DOCK.plank + 1.0, y: 3.2, z: 2.7, rope: 0.5, live: false },
  { x: WING.x - 0.6, y: 3.9, z: -1.5, rope: 0.7, live: false, power: 16 },
  { x: WING.plank + 1.0, y: 3.2, z: 2.7, rope: 0.5, live: false, power: 9 },
  { x: FIELD.x - 0.6, y: 3.9, z: -1.5, rope: 0.7, live: false, power: 16 },
  { x: FIELD.plank + 1.0, y: 3.2, z: 2.7, rope: 0.5, live: false, power: 11 },
];

/** Over Mungo's wall, on an arm. */
const OVER = { x: DOCK.x0 + 1.05, y: 3.02, z: STALL[1]!.z, rope: 0.22, live: false, power: 8 };

/** Where along the wings the boathouse's lights become the flying wing's. */
const CHANGE = 228;

const CANDLE = new THREE.Vector3(MIRROR.x + 0.55, 1.75, MIRROR.z + 0.3);

/** The boathouse the crew sets out from, at night, with the sub lying alongside, and the sailing wing beyond it. In the main scene, well away from the sub's rooms. */
export class Dock {
  readonly group = new THREE.Group();
  private readonly lanterns: Lantern[];
  /**
   * Lights cost the same wherever they are, so the dock has none of its own. It borrows these
   * from the sub, which nobody is in while the crew is ashore.
   */
  private readonly borrowed: { light: THREE.PointLight; home: THREE.Vector3 }[];
  private readonly notes: Sign[];
  private readonly tin: Sign;
  private readonly time = uniform(0);
  private sky!: THREE.Mesh;
  private readonly about = uniform(DOCK.x);
  private readonly sub: THREE.Object3D;
  private readonly wing: Wing;
  private readonly field: Field;
  private readonly stall: Stall;
  private readonly over: Lantern;
  private readonly trades: TradesBoard;

  constructor(level: SubLevel, assets: Assets, painted: THREE.Material, air: THREE.Light, sub: THREE.Object3D, borrowed: THREE.PointLight[]) {
    this.borrowed = borrowed.map((light) => ({ light, home: light.position.clone() }));
    this.lanterns = LAMPS.map((l, i) => new Lantern(l, i + 4, assets, painted));
    // Out here the bars of the cage would throw shadows as big as houses.
    this.over = new Lantern(OVER, 10, assets, painted);
    for (const l of [...this.lanterns, this.over]) {
      l.light.removeFromParent();
      l.group.traverse((o) => { o.castShadow = false; });
      this.group.add(l.group);
    }
    const lit = [...borrowed, air];
    const boards = paintedMaterial(assets, { only: lit });
    const { x0, x1, z0, z1, plank } = DOCK;
    const t = new Timber(640);
    const wide = { wide: [0.22, 0.36] as [number, number], long: [1.4, 3.6] as [number, number] };
    t.planks({ at: v3(0, 0, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), out: v3(0, 1, 0) }, { u0: x0, u1: x1, v0: z0, v1: z1 }, [], '#7a6450', wide);
    t.planks({ at: v3(0, 0, z0), u: v3(1, 0, 0), v: v3(0, 1, 0), out: v3(0, 0, 1) }, { u0: x0, u1: x1, v0: 0, v1: 4.3 }, [], '#5a4a44', wide);
    for (const [x, out] of [[x0, 1], [x1, -1]] as const) {
      const way = out < 0;
      t.planks({ at: v3(x, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(out, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [way ? { u0: ARCH.z0, u1: ARCH.z1, v0: -0.1, v1: ARCH.top } : { u0: 0.2, u1: 1.7, v0: 1.3, v1: 2.5 }], '#544a48', wide);
      if (way) continue;
      for (const z of [0.95]) t.beam(v3(x, 1.9, z), v3(0, 1, 0), v3(1, 0, 0), [1.24, 0.06, 0.07], '#6b5642');
      t.beam(v3(x + out * 0.03, 1.26, 0.95), v3(0, 0, 1), v3(0, 1, 0), [1.75, 0.07, 0.16], '#7d6246');
      t.beam(v3(x + out * 0.03, 2.54, 0.95), v3(0, 0, 1), v3(0, 1, 0), [1.75, 0.07, 0.12], '#7d6246');
    }
    // Rafters, and as much of a roof as has not blown off.
    for (let x = x0 + 0.5; x < x1; x += 1.75) t.beam(v3(x, 4.0, 0), v3(0, -0.09, 1), v3(0, 1, 0), [7.4, 0.22, 0.16], '#4d3f38');
    for (const [z, y] of [[-2.9, 4.2], [z1 - 0.1, 3.7]] as const) t.beam(v3(DOCK.x, y, z), v3(1, 0, 0), v3(0, 1, 0), [x1 - x0 + 0.5, 0.22, 0.2], '#574840');
    for (let z = z0; z < 1.6; z += 0.33) for (let x = x0; x < x1; x += 3.3) if (t.random() > 0.12 + Math.max(0, z) * 0.28) t.beam(v3(x + 1.6, 4.2 - z * 0.09 + 0.05, z), v3(1, t.random(-0.01, 0.01), 0), v3(0, 1, 0.09), [3.25, 0.05, 0.3], '#443a3a');
    // Posts down into the water, wound with rope where boats have rubbed.
    for (const x of [x0 + 0.1, plank - 0.75, plank + 0.75, x1 - 0.1]) {
      const high = Math.abs(x - plank) < 1 ? 3.7 : 3.7;
      t.shape(new THREE.CylinderGeometry(0.12, 0.15, high + 3, 12), place(x, (high - 3) / 2, z1 + 0.02), '#5b4636', WOOD, 0.5);
      for (let i = 0; i < 5; i++) t.shape(new THREE.TorusGeometry(0.155, 0.03, 6, 16), place(x, 0.32 + i * 0.055, z1 + 0.02, Math.PI / 2), '#a08c62', WOOD, 0.4);
    }
    for (let x = x0 + 1.4; x < x1; x += 2.2) if (Math.abs(x - plank) > 0.9) t.shape(new THREE.CylinderGeometry(0.1, 0.13, 4, 10), place(x, -1, z1 + 0.05), '#4c3b30', WOOD, 0.5);
    // Rope along the edge, sagging between the posts, and up both sides of the plank.
    const rope = (a: THREE.Vector3, b: THREE.Vector3, sag: number) => {
      const middle = a.clone().lerp(b, 0.5);
      middle.y -= sag;
      t.shape(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, middle, b), 16, 0.026, 7), new THREE.Matrix4(), '#a08c62', WOOD, 0.4);
    };
    for (const [a, b] of [[x0 + 0.1, 197.4], [197.4, plank - 0.75], [plank + 0.75, x1 - 0.1]] as const) for (const y of [0.95, 0.55]) rope(v3(a, y, z1), v3(b, y - 0.03, z1), 0.24);
    t.beam(v3(197.4, 0.5, z1), v3(0, 1, 0.02), v3(1, 0, 0), [1.05, 0.12, 0.12], '#5b4636');
    for (const s of [-1, 1]) {
      const x = plank + s * 0.58;
      t.beam(v3(x, 1.75, z1 + 3.6), v3(0, 1, 0), v3(1, 0, 0), [1.2, 0.08, 0.08], '#6b5642');
      rope(v3(plank + s * 0.75, 1.0, z1), v3(x, 2.25, z1 + 3.6), 0.12);
      t.beam(v3(x, 0.52, z1 + 1.8), v3(0, 1.2, 3.6), v3(1, 0, 0), [3.85, 0.09, 0.14], '#5b4636');
    }
    for (let i = 0; i < 12; i++) t.beam(v3(plank, 0.1 + (i / 12) * 1.1, z1 + 0.16 + i * 0.3), v3(1, t.random(-0.02, 0.02), 0), v3(0, 1, -0.32), [1.14, 0.05, 0.26], i % 5 === 3 ? '#96784f' : '#7a6048');

    // The board, and what a dock collects.
    t.block([DOCK.x - 1.6, 0.72, z0 + 0.0], [DOCK.x + 1.6, 1.86, z0 + 0.03], '#6d523c');
    for (const y of [0.7, 1.88]) t.beam(v3(DOCK.x, y, z0 + 0.03), v3(1, 0, 0), v3(0, 1, 0), [3.3, 0.07, 0.08], '#8a6c4a');
    for (const s of [-1, 1]) t.beam(v3(DOCK.x + s * 1.62, 1.29, z0 + 0.03), v3(0, 1, 0), v3(0, 0, 1), [1.25, 0.07, 0.08], '#8a6c4a');
    const coil = (x: number, z: number) => { for (let i = 0; i < 5; i++) t.shape(new THREE.TorusGeometry(0.25 - (i % 2) * 0.025, 0.035, 7, 22), place(x + t.random(-0.02, 0.02), 0.04 + i * 0.06, z, Math.PI / 2), '#a08c62', WOOD, 0.4); };
    coil(195.4, 2.4);
    coil(204.9, 2.3);
    // A ring for whoever falls in. It has been used.
    for (let i = 0; i < 8; i++) t.shape(new THREE.TorusGeometry(0.3, 0.075, 10, 8, Math.PI / 4), place(x1 - 0.1, 2.0, -1.5).multiply(place(0, 0, 0, 0, Math.PI / 2, i * Math.PI / 4)), i % 2 ? '#c9bfa4' : '#a3412c', [0, 0.8, 1], 0.5);
    // An anchor that was too good to leave.
    const anchor = place(195.1, 0.95, z0 + 0.35, -0.16, 0, 0.1);
    t.shape(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 10), anchor, '#34333b', IRON, 0.7);
    t.shape(new THREE.TorusGeometry(0.48, 0.055, 8, 22, Math.PI * 0.8), anchor.clone().multiply(place(0, -0.26, 0, 0, 0, Math.PI * 1.1)), '#34333b', IRON, 0.7);
    t.shape(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), anchor.clone().multiply(place(0, 0.56, 0, 0, 0, Math.PI / 2)), '#6b5642', WOOD, 0.6);
    t.shape(new THREE.TorusGeometry(0.1, 0.022, 8, 16), anchor.clone().multiply(place(0, 0.84, 0)), '#34333b', IRON, 0.7);
    // A tall mirror from some better ship's cabin, in what is left of its frame.
    const { x: mx, y: my, wide: mw, high: mh } = MIRROR;
    t.block([mx - mw / 2 - 0.03, my - mh / 2 - 0.03, z0], [mx + mw / 2 + 0.03, my + mh / 2 + 0.03, z0 + 0.035], '#4d3626');
    for (const s of [-1, 1]) {
      t.shape(new THREE.CylinderGeometry(0.034, 0.034, mh + 0.06, 10), place(mx + s * (mw / 2 + 0.01), my, z0 + 0.06), '#a87434', BRASS, 0.7);
      t.shape(new THREE.CylinderGeometry(0.034, 0.034, mw + 0.06, 10), place(mx, my + s * (mh / 2 + 0.01), z0 + 0.06, 0, 0, Math.PI / 2), '#a87434', BRASS, 0.7);
      for (const u of [-1, 1]) t.shape(new THREE.SphereGeometry(0.058, 12, 9), place(mx + s * (mw / 2 + 0.01), my + u * (mh / 2 + 0.01), z0 + 0.06), '#b9802f', BRASS, 0.8);
    }
    const wood = new THREE.Mesh(t.geometry(), boards);
    wood.castShadow = wood.receiveShadow = true;
    wood.userData.wet = { y: TIDE + 0.12 };
    this.group.add(wood);
    for (const b of level.boxes) {
      if (b.x0 < x0 || (b.kind !== 'barrel' && b.kind !== 'crate')) continue;
      const m = new THREE.Mesh(assets.props.get(b.kind === 'crate' ? 'crate' : 'cask')!, boards);
      const natural = b.kind === 'crate' ? [0.8, 0.8, 0.8] : [0.62, 0.85, 0.62];
      m.position.set((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2);
      m.scale.set((b.x1 - b.x0) / natural[0]!, (b.y1 - b.y0) / natural[1]!, (b.z1 - b.z0) / natural[2]!);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }

    this.notes = level.dock.notes.map((n, i) => {
      const s = new Sign(0.72, 0.92, lit);
      s.mesh.position.set(n.x, n.y + 0.04, n.z + 0.012);
      s.mesh.rotation.z = [0.035, -0.02, 0.05][i]!;
      this.group.add(s.mesh);
      return s;
    });
    this.tin = new Sign(1.1, 0.85, lit);
    this.tin.mesh.position.set(DOCK.x + 2.75, 1.5, z0 + 0.03);
    const warning = new Sign(1.1, 0.85, lit);
    warning.mesh.position.set(DOCK.x - 2.75, 1.5, z0 + 0.03);
    warning.mesh.rotation.z = -0.025;
    warning.write('days', (g, w, h) => {
      slate(g, w, h);
      g.font = `italic ${h * 0.115}px Georgia`;
      g.fillText('Days since anyone', w / 2, h * 0.24);
      g.fillText('was last drowned', w / 2, h * 0.38);
      g.font = `bold ${h * 0.42}px Georgia`;
      g.fillText('0', w / 2, h * 0.8);
    });
    const glass = new Sign(mw, mh, lit);
    glass.mesh.position.set(mx, my, z0 + 0.045);
    glass.write('glass', tarnished);
    const above = new Sign(1.0, 0.26, lit);
    above.mesh.position.set(mx, my + mh / 2 + 0.25, z0 + 0.03);
    above.mesh.rotation.z = 0.03;
    above.write('above', (g, w, h) => {
      slate(g, w, h);
      g.font = `italic ${h * 0.42}px Georgia`;
      g.fillText('Is that really you?', w / 2, h * 0.63);
    });
    this.group.add(this.tin.mesh, warning.mesh, glass.mesh, above.mesh);

    this.wing = new Wing(assets, boards, lit, TIDE);
    this.group.add(this.wing.group);
    this.field = new Field(assets, boards, lit);
    this.group.add(this.field.group);

    this.stall = new Stall(boards, lit);
    this.group.add(this.stall.group);

    this.trades = new TradesBoard(boards, lit, { x: DOCK.x + 4.42, y: 2.14, z: z0 + 0.01 });
    this.group.add(this.trades.group);

    this.sub = sub;
    sub.position.set(DOCK.x, -4.1, 8.4);
    sub.traverse((o) => { o.userData.wet = { y: TIDE + 0.25 }; });
    this.group.add(sub, ...this.night());
  }

  /** The harbour after dark, painted once: sky, moon, and the town with its windows lit. And the water, which mirrors it. */
  private night(): THREE.Mesh[] {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [4096, Math.round((4096 * (NIGHT.high - NIGHT.low)) / (NIGHT.far * NIGHT.arc))];
    paintNight(canvas.getContext('2d')!, canvas.width, canvas.height);
    const picture = new THREE.CanvasTexture(canvas);
    picture.colorSpace = THREE.SRGBColorSpace;
    const back = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false });
    const { far, high, low, arc } = NIGHT;
    // Seen from inside, so it runs from right to left.
    const view = (way: THREE.Node<'vec3'>) => {
      const across = atan(way.x, way.z).div(arc).negate().add(0.5);
      const up = way.y.div(way.xz.length().max(0.001)).mul(far).sub(low).div(high - low);
      return texture(picture, vec2(across, up.clamp(0.01, 0.995))).rgb;
    };
    back.colorNode = view(positionWorld.sub(vec3(this.about, 1, 0))).mul(1.15);
    const sky = this.sky = new THREE.Mesh(new THREE.CylinderGeometry(far, far, high * 1.3, 48, 1, true, -arc / 2, arc), back);
    sky.position.set(DOCK.x, low + high * 0.65, 0);

    const water = new THREE.MeshBasicNodeMaterial({ fog: false });
    const p = positionWorld;
    const wave = (scale: number, drift: number) => texture(noiseTexture(), p.xz.mul(vec2(scale, scale * 2.2)).add(vec2(this.time.mul(drift), this.time.mul(drift * -0.7))));
    const [a, b] = [wave(0.035, 0.008), wave(0.13, -0.013)];
    const sight = normalize(p.sub(cameraPosition));
    // Far ripples flatten out, or they would sparkle.
    const rough = float(0.34).div(p.sub(cameraPosition).length().mul(0.09).add(1));
    const n = normalize(vec3(a.r.sub(0.5).add(b.r.sub(0.5).mul(0.7)).mul(rough), 1, a.b.sub(0.5).add(b.b.sub(0.5).mul(0.7)).mul(rough)));
    const bounced = reflect(sight, n);
    const mirror = vec3(bounced.x, bounced.y.abs(), bounced.z);
    const shine = sight.dot(n).negate().clamp(0, 1).oneMinus().pow(3).mul(0.85).add(0.08);
    let seen: THREE.Node<'vec3'> = mix(color('#03141a'), view(mirror), shine);
    const glints: [number, number, number, THREE.Node<'vec3'>][] = [
      ...this.lanterns.map((l): [number, number, number, THREE.Node<'vec3'>] => [l.group.position.x, l.group.position.y - 0.6, l.group.position.z, vec3(1, 0.55, 0.2).mul(5)]),
      [DOCK.x + 11.4, -3.1 + 1, 8.4, vec3(1, 0.5, 0.17).mul(1.6)],
    ];
    for (const [x, y, z, tint] of glints) seen = seen.add(tint.mul(mirror.dot(normalize(vec3(x, y, z).sub(p))).max(0).pow(220)));
    // Paler where it laps at the posts.
    water.colorNode = seen.add(color('#1d4a4c').mul(smoothstep(0.55, 0.8, b.g).mul(smoothstep(7, 3, p.z)).mul(0.25)));
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(92, 56).rotateX(-Math.PI / 2), water);
    plane.position.set(DOCK.x, TIDE, 24);
    return [sky, plane];
  }

  /** `primping` while the player is at the mirror. `code` is the crew's, for the slate, and `practice` the player's own, for the board. */
  update(trip: Trip, eye: THREE.Vector3, time: number, primping = false, code = '', practice: Practice = unpractised()): void {
    const here = trip.phase === 'dock';
    this.group.visible = here;
    if (!here) {
      for (const { light, home } of this.borrowed) light.position.copy(home);
      return;
    }
    this.time.value = time;
    for (const [i, l] of this.lanterns.entries()) {
      // Taking a job lights that gangplank, and dims the others.
      const dim = MISSIONS.some((m) => m !== trip.mission && i === GUIDES[m]);
      l.update(time, dim ? 0.15 : 1);
      // The boathouse and the flying wing are never seen at once, so the same two lights do for both.
      const beyond = i > 3;
      if (i < 2 && eye.x >= CHANGE || beyond && eye.x < CHANGE) continue;
      const { light } = this.borrowed[i % 4]!;
      light.intensity = l.light.intensity * (i < 2 || beyond ? THREE.MathUtils.smoothstep(Math.abs(eye.x - CHANGE), 0, 3) : 1);
      light.position.copy(light.parent!.worldToLocal(l.flame.clone()));
    }
    // Nor can Mungo's lamp be seen from the far gangplank, so one light does for both.
    const near = 1 - THREE.MathUtils.smoothstep(eye.x, 203, 206);
    this.over.update(time, 1);
    const far = this.borrowed[3]!.light;
    if (near > 0) {
      far.intensity = this.over.light.intensity * near;
      far.position.copy(far.parent!.worldToLocal(this.over.flame.clone()));
    } else far.intensity *= THREE.MathUtils.smoothstep(eye.x, 206, 210);
    if (primping) {
      // Someone has left a candle on the ledge by the mirror. Its light is the far gangplank's, which cannot be seen from here.
      const { light } = this.borrowed[3]!;
      light.intensity = 5.5 + Math.sin(time * 9) * 0.15 + Math.sin(time * 23) * 0.1;
      light.position.copy(light.parent!.worldToLocal(CANDLE.clone()));
    }
    this.wing.update(trip, eye, time);
    this.field.update(trip);
    // The painted night keeps its distance from whoever walks out along the wings.
    this.about.value = DOCK.x + Math.max(0, eye.x - WING.x);
    this.sky.position.x = this.about.value;
    this.stall.update(trip);
    this.trades.update(practice);
    fitOut(this.sub, trip.owned);
    this.sub.position.y = -4.1 + Math.sin(time * 0.6) * 0.035;
    this.sub.rotation.x = Math.sin(time * 0.47) * 0.008;
    for (const [i, note] of this.notes.entries()) {
      const at = trip.offers[i]!;
      const job = JOBS[at]!;
      const taken = trip.mission === 'dive' && trip.job === at;
      note.write(`${at},${taken}`, (g, w, h) => paintNote(g, w, h, { ...job, place: PLACES[job.site].title }, i, taken));
    }
    this.tin.write(`${trip.bank},${trip.trips},${code}`, (g, w, h) => {
      slate(g, w, h);
      g.font = `italic ${h * 0.12}px Georgia`;
      g.fillText('Brass in the tin', w / 2, h * 0.22);
      g.font = `bold ${h * 0.32}px Georgia`;
      g.fillText(String(trip.bank), w / 2, h * 0.54);
      g.font = `italic ${h * 0.1}px Georgia`;
      g.fillText(trip.trips ? `from ${trip.trips} ${trip.trips === 1 ? 'trip' : 'trips'}` : 'nobody has been yet', w / 2, h * 0.69);
      if (code) g.fillText(`Kept under the code ${code}`, w / 2, h * 0.85);
    });
  }
}

/** A job on a torn piece of paper. `index` says which of the papers. */
export function paintNote(g: CanvasRenderingContext2D, w: number, h: number, job: Pick<Job, 'title' | 'ask' | 'from' | 'pay'> & { purse?: number; place?: string }, index: number, taken: boolean): void {
  // Paper with torn edges.
  g.fillStyle = ['#e6d3a4', '#efe2c0', '#c9b48a'][index]!;
  g.beginPath();
  const jag = (i: number) => Math.abs(Math.sin(i * 12.9 + index * 7)) * w * 0.02;
  for (let i = 0; i <= 14; i++) g.lineTo((i / 14) * w, jag(i));
  for (let i = 0; i <= 14; i++) g.lineTo(w - jag(i + 20), (i / 14) * h);
  for (let i = 14; i >= 0; i--) g.lineTo((i / 14) * w, h - jag(i + 40));
  for (let i = 14; i >= 0; i--) g.lineTo(jag(i + 60), (i / 14) * h);
  g.fill();
  g.fillStyle = 'rgba(110,70,30,0.13)';
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.arc(w * Math.abs(Math.sin(i * 5.1 + index)), h * Math.abs(Math.sin(i * 3.3 + index * 2)), w * (0.05 + i * 0.03), 0, 7);
    g.fill();
  }
  g.textAlign = 'center';
  g.fillStyle = '#3a2418';
  g.font = `bold ${w * 0.125}px Georgia`;
  let y = h * 0.17;
  for (const line of wrapped(g, job.title, w * 0.88)) { g.fillText(line, w / 2, y); y += w * 0.13; }
  g.font = `${w * 0.082}px Georgia`;
  y += w * 0.03;
  for (const line of wrapped(g, job.ask, w * 0.82)) { g.fillText(line, w / 2, y); y += w * 0.103; }
  g.font = `italic ${w * 0.066}px Georgia`;
  g.fillText(job.from, w / 2, h * (job.place ? 0.73 : 0.755));
  if (job.place) {
    // Where it is, as that is what the crew has to steer by.
    g.font = `bold ${w * 0.078}px Georgia`;
    g.fillText(job.place, w / 2, h * 0.805);
  }
  g.font = `bold ${w * 0.13}px Georgia`;
  g.fillStyle = '#8c3b17';
  g.fillText(job.purse ? `${job.pay} + ${job.purse} brass` : `${job.pay} brass`, w / 2, h * 0.91);
  g.fillStyle = '#7d2f22';
  g.beginPath();
  g.arc(w / 2, h * 0.045, w * 0.03, 0, 7);
  g.fill();
  if (!taken) return;
  g.translate(w / 2, h * 0.5);
  g.rotate(-0.3);
  g.strokeStyle = g.fillStyle = 'rgba(168,28,20,0.9)';
  g.lineWidth = w * 0.018;
  g.strokeRect(-w * 0.37, -w * 0.13, w * 0.74, w * 0.26);
  g.font = `bold ${w * 0.18}px Georgia`;
  g.fillText('TAKEN', 0, w * 0.065);
}

function paintNight(g: CanvasRenderingContext2D, w: number, h: number): void {
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const horizon = h * (1 - (TIDE - NIGHT.low) / (NIGHT.high - NIGHT.low)) - h * 0.035;
  const air = g.createLinearGradient(0, 0, 0, horizon);
  for (const [at, c] of [[0, '#0b0a1c'], [0.45, '#171536'], [0.75, '#33244e'], [0.93, '#6a3f58'], [1, '#93585a']] as const) air.addColorStop(at, c);
  g.fillStyle = air;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(230,235,255,${random() ** 3 * 0.9})`;
    const r = 0.6 + random() ** 4 * 1.7;
    g.fillRect(random() * w, random() * horizon * 0.72, r, r);
  }
  const [mx, my, r] = [w * 0.4, h * 0.36, h * 0.062];
  const halo = g.createRadialGradient(mx, my, r * 0.8, mx, my, r * 7);
  halo.addColorStop(0, 'rgba(255,226,170,0.42)');
  halo.addColorStop(0.3, 'rgba(210,150,150,0.14)');
  halo.addColorStop(1, 'rgba(160,110,160,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffeccb';
  g.beginPath();
  g.arc(mx, my, r, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(214,180,140,0.45)';
  for (const [x, y, s] of [[-0.3, -0.2, 0.25], [0.25, 0.25, 0.33], [0.3, -0.4, 0.14], [-0.25, 0.45, 0.17]] as const) {
    g.beginPath();
    g.arc(mx + x * r, my + y * r, s * r, 0, 7);
    g.fill();
  }
  // Long clouds in loose strokes, lit from below by the town.
  for (let i = 0; i < 150; i++) {
    const y = horizon * (0.3 + random() * 0.62);
    const low = y / horizon;
    g.fillStyle = random() < 0.5 ? `rgba(24,18,44,${0.12 + random() * 0.16})` : `rgba(${90 + low * 90},${60 + low * 40},100,${0.05 + random() * 0.07})`;
    g.beginPath();
    g.ellipse(random() * w, y, 90 + random() * 300, 3 + random() * 12, -0.03 + random() * 0.05, 0, 7);
    g.fill();
  }
  // Crooked houses in three rows, nearer ones darker, all leaning on each other.
  for (const [row, dark] of [[0, '#3b2745'], [1, '#231832'], [2, '#110c1b']] as const) {
    for (let x = -20; x < w;) {
      const wide = 26 + random() * 44;
      const tall = (h * (0.05 + random() ** 2 * 0.075)) * (1 - row * 0.18) * (0.6 + 0.8 * Math.abs(Math.sin(x * 0.0043 + row)));
      const base = horizon + 4 + row * 5;
      const lean = (random() - 0.5) * 9;
      g.fillStyle = dark;
      g.beginPath();
      g.moveTo(x, base);
      g.lineTo(x + lean, base - tall);
      g.lineTo(x + wide * 0.02 + lean - 5, base - tall);
      g.lineTo(x + wide * (0.35 + random() * 0.3) + lean * 1.5, base - tall - wide * (0.22 + random() ** 2 * 0.6));
      g.lineTo(x + wide + lean + 5, base - tall);
      g.lineTo(x + wide + lean, base - tall);
      g.lineTo(x + wide, base);
      g.fill();
      if (random() < 0.5) g.fillRect(x + wide * 0.72 + lean, base - tall - wide * 0.45, 5, wide * 0.5);
      for (let k = 0; k < tall / 15; k++) for (let j = 0; j < wide / 15; j++) if (random() < 0.17 + row * 0.05) {
        g.fillStyle = random() < 0.85 ? `rgba(255,${165 + random() * 50},84,${0.55 + random() * 0.45})` : 'rgba(130,240,200,0.8)';
        g.fillRect(x + 5 + j * 13 + random() * 5 + lean * 0.5, base - 11 - k * 14 + random() * 5, 3.5, 4.5);
      }
      x += wide * (0.72 + random() * 0.35);
    }
  }
  g.fillStyle = '#0c0a16';
  g.fillRect(0, horizon + 12, w, h);
}

/** Old silvered glass: night in it, a lamp somewhere, spots, and the crack that made it cheap. */
function tarnished(g: CanvasRenderingContext2D, w: number, h: number): void {
  const deep = g.createLinearGradient(0, 0, w, h);
  for (const [at, ink] of [[0, '#5d7480'], [0.35, '#2d3f4e'], [0.7, '#1f2838'], [1, '#41505a']] as const) deep.addColorStop(at, ink);
  g.fillStyle = deep;
  g.fillRect(0, 0, w, h);
  const lamp = g.createRadialGradient(w * 0.66, h * 0.2, 0, w * 0.66, h * 0.2, w * 0.5);
  lamp.addColorStop(0, 'rgba(255,190,110,0.75)');
  lamp.addColorStop(0.15, 'rgba(255,160,80,0.3)');
  lamp.addColorStop(1, 'rgba(255,150,70,0)');
  g.fillStyle = lamp;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(225,240,240,0.13)';
  for (const [at, wide] of [[0.1, 0.2], [0.42, 0.07]] as const) {
    g.beginPath();
    g.moveTo(w * at, h);
    g.lineTo(w * (at + wide), h);
    g.lineTo(w * (at + wide + 0.75), 0);
    g.lineTo(w * (at + 0.75), 0);
    g.fill();
  }
  // Silvering gone from the edges.
  for (let i = 0; i < 90; i++) {
    const [along, side] = [((i * 0.618) % 1), i % 4];
    const [x, y] = side < 2 ? [side * w, along * h] : [along * w, (side - 2) * h];
    g.fillStyle = `rgba(40,30,28,${0.1 + (i % 5) * 0.05})`;
    g.beginPath();
    g.arc(x, y, w * (0.03 + ((i * 0.37) % 1) * 0.09), 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(235,245,245,0.75)';
  g.lineWidth = w * 0.006;
  const [cx, cy] = [w * 0.27, h * 0.72];
  for (const [x, y] of [[0, 0.6], [0.05, 1], [0.62, 0.55], [0.5, 0.9], [0.12, 0.5]] as const) {
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo((cx + x * w) / 2 + w * 0.02, (cy + y * h) / 2 - h * 0.01);
    g.lineTo(x * w, y * h);
    g.stroke();
  }
}
