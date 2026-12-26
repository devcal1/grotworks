import * as THREE from 'three/webgpu';
import { positionLocal, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import type { Craft } from '../../sim/craft.ts';
import { depthOf, powerOf } from '../../sim/craft.ts';
import { HULL, inwardAt, mountAt } from '../../sim/hull.ts';
import { fromSub } from '../../sim/hunter.ts';
import { BINNACLE, type SubLevel, LOW } from '../../sim/level.ts';
import { live, SONAR } from '../../sim/power.ts';
import { JOBS } from '../../sim/salvage.ts';
import { voiceOf } from '../../sim/sites.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { Chart } from './chart.ts';
import { DRY_AT } from '../prompt.ts';
import { ease } from './ease.ts';
import { fireGlow } from './quarters.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** Where the rods on the engine rest. */
const engineTop = LOW + 1.42;

/** The parts of the sub that drive it and listen: levers, dials, the flywheel and the sonar's glass. */
export class Works {
  readonly group = new THREE.Group();
  private readonly arms: Record<'throttle' | 'ballast', THREE.Group>;
  private readonly flywheel: THREE.Mesh;
  /** Gears on the wall, and how many times each turns for one of the engine's; and the rods on its cylinders. */
  private readonly cogs: { mesh: THREE.Mesh; rate: number; start: number }[];
  private readonly rods: THREE.Mesh[];
  private readonly depth: Dial;
  /** Over the window, beside the wheel, and at the sonar. */
  private readonly compasses: Dial[];
  /** For the engineer: how deep, how far to the bottom, and how good a fire. */
  private readonly below: Dial;
  private readonly bottom: Dial;
  private readonly steam: Dial;
  private readonly chart = new Chart();
  private readonly keel: Dial;
  private readonly noise: Dial;
  private readonly scope: Scope;
  /** On each pump: how much it is lifting, and a lamp that says whether that is any good. */
  private readonly pumps: { flow: Dial; lamp: THREE.UniformNode<'color', THREE.Color> }[];

  constructor(level: SubLevel, assets: Assets, painted: THREE.Material) {
    const mesh = (t: Timber) => {
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const lever = (name: 'throttle' | 'ballast', knob: string) => {
      const { x, y, z } = level.levers[name];
      const stand = new Timber(name.length + 120);
      stand.block([x - 0.1, y, z - 0.07], [x + 0.1, y + 0.62, z + 0.07], '#7a5b40');
      stand.block([x - 0.14, y, z - 0.1], [x + 0.14, y + 0.06, z + 0.1], '#5f5046');
      // A toothed quarter-wheel that the lever clicks along.
      stand.shape(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 24, 1, false, 0, Math.PI), place(x, y + 0.6, z, Math.PI / 2, 0, Math.PI / 2), '#8f6330', BRASS, 0.5);
      for (let i = -4; i <= 4; i++) stand.shape(new THREE.BoxGeometry(0.02, 0.026, 0.055), place(x + Math.sin(i * 0.2) * 0.175, y + 0.6 + Math.cos(i * 0.2) * 0.175, z, 0, 0, -i * 0.2), i ? '#2d2a30' : '#c98a3a', i ? IRON : BRASS, 0.7);
      const arm = new Timber(name.length + 140);
      for (const side of [-0.04, 0.04]) arm.shape(new THREE.BoxGeometry(0.035, 0.46, 0.012), place(0, 0.2, side), '#33323a', IRON, 0.5);
      arm.shape(new THREE.CylinderGeometry(0.014, 0.018, 0.16, 10), place(0, 0.47, 0), '#33323a', IRON, 0.4);
      arm.shape(new THREE.SphereGeometry(0.05, 16, 12), place(0, 0.57, 0), knob, name === 'throttle' ? IRON : BRASS, 0.5);
      const group = new THREE.Group();
      group.position.set(x, y + 0.6, z);
      group.add(mesh(arm));
      this.group.add(mesh(stand), group);
      return group;
    };
    this.arms = { throttle: lever('throttle', '#a3412c'), ballast: lever('ballast', '#b98532') };

    const wheel = new Timber(150);
    wheel.shape(new THREE.TorusGeometry(0.5, 0.07, 8, 32), place(0, 0, 0, 0, Math.PI / 2), '#2d2a30', IRON, 0.5);
    for (let i = 0; i < 3; i++) wheel.shape(new THREE.BoxGeometry(0.05, 0.96, 0.06), place(0, 0, 0, (i * Math.PI) / 3), '#2d2a30', IRON, 0.4);
    // One bright spoke end, so its turning can be seen.
    wheel.shape(new THREE.SphereGeometry(0.06, 12, 8), place(0.05, 0.36, 0), '#b98532', BRASS, 0.6);
    this.flywheel = mesh(wheel);
    this.flywheel.position.set(level.flywheel.x - 0.04, level.flywheel.y - 0.14, level.flywheel.z);
    this.group.add(this.flywheel);

    // A train of gears on the hull behind the engine, whose teeth mesh.
    const train = new THREE.Group();
    const wall = mountAt(-6.85, 0.35, -1);
    const inward = inwardAt(wall.x, wall.y, wall.z);
    train.rotation.set(-wall.tilt, wall.yaw, 0, 'YXZ');
    train.position.set(wall.x + inward.x * 0.2, wall.y + inward.y * 0.2, wall.z + inward.z * 0.2);
    this.cogs = ([['cog_large', 0, 0, 1, 0], ['cog_middle', 0.56, 0.68, -28 / 18, 0.09], ['cog_small', -0.36, 0.62, -28 / 10, 0.2], ['cog_small', 0.62, -0.36, -28 / 10, 0.1]] as const).map(([name, x, y, rate, start]) => {
      const cog = new THREE.Mesh(assets.props.get(name)!, painted);
      cog.position.set(x, y, 0);
      train.add(cog);
      return { mesh: cog, rate, start };
    });
    const engine = level.boxes.find((b) => b.kind === 'engine')!;
    const long = engine.x1 - engine.x0;
    this.rods = [0, 1, 2].map((i) => {
      const rod = new THREE.Mesh(assets.props.get('rod')!, painted);
      rod.position.set((engine.x0 + engine.x1) / 2 + long * (-0.27 + 0.25 * i), engineTop, (engine.z0 + engine.z1) / 2);
      return rod;
    });
    this.group.add(train, ...this.rods);

    const deepest = 250;
    // The pilot's dials hang from a beam over the great window.
    const { x: pilot } = level.posts.find((p) => p.kind === 'helm')!;
    const bow = pilot + 1.45;
    const board = new Timber(155);
    board.block([bow + 0.02, 1.7, -0.72], [bow + 0.09, 2.06, 0.72], '#6b5642');
    board.block([bow - 0.02, 2.06, -0.8], [bow + 0.13, 2.13, 0.8], '#7a6048');
    for (const z of [-0.66, 0.66]) board.block([bow + 0.03, 2.1, z - 0.04], [bow + 0.1, level.rooms[0]!.ceiling, z + 0.04], '#33323a', IRON);
    for (const z of [-0.66, 0.4, 0.66]) for (const y of [1.75, 2.01]) board.shape(new THREE.SphereGeometry(0.016, 8, 6), place(bow + 0.015, y, z), '#8f6330', BRASS, 0.7);
    this.group.add(mesh(board));
    this.depth = new Dial(assets, painted, 0.2, { title: 'DEPTH', marks: [0, 50, 100, 150, 200, 250], most: deepest, red: TUNING.craft.crushDepth });
    this.depth.group.position.set(bow - 0.02, 1.86, -0.39);
    const compass = (radius: number) => new Dial(assets, painted, radius, { title: '', marks: [], most: 1, compass: true });
    this.compasses = [compass(0.19), compass(0.25), compass(0.22)];
    const [high, near, aft] = this.compasses as [Dial, Dial, Dial];
    high.group.position.set(bow - 0.02, 1.87, 0.12);
    for (const d of [this.depth, high]) d.group.rotation.y = -Math.PI / 2;

    const console = level.boxes.find((b) => b.kind === 'console')!;
    const z = (console.z0 + console.z1) / 2;
    this.scope = new Scope();
    this.scope.mesh.position.set(console.x0 + 0.41, console.y1 + 0.42, z);
    this.keel = new Dial(assets, painted, 0.16, { title: 'UNDER KEEL', marks: [0, 10, 20, 30, 40], most: 40 });
    this.keel.group.position.set(console.x0 + 0.07, console.y1 + 0.45, z + 0.8);
    this.noise = new Dial(assets, painted, 0.16, { title: 'OUR NOISE', marks: [], most: 1, red: 0.65, green: [0, TUNING.hunter.quiet] });
    this.noise.group.position.set(console.x0 + 0.07, console.y1 + 0.45, z - 0.8);
    for (const o of [this.scope.mesh, this.keel.group, this.noise.group]) o.rotation.y = Math.PI / 2;

    // The binnacle, tipped towards whoever steers.
    const stands = new Timber(161);
    const { x: bx, y: by, z: bz } = BINNACLE;
    stands.shape(new THREE.CylinderGeometry(0.09, 0.14, by - 0.1, 10), place(bx, (by - 0.1) / 2, bz), '#7a5b40', WOOD);
    stands.shape(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 16), place(bx, 0.025, bz), '#5f5046', WOOD);
    near.group.position.set(bx, by + 0.12, bz);
    near.group.lookAt(pilot + 0.05, 1.5, 0);
    const bowl = new Timber(167);
    bowl.shape(new THREE.SphereGeometry(0.27, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.8, 1), place(0, 0, -0.03, Math.PI / 2), '#a8742f', BRASS, 0.5);
    near.group.add(mesh(bowl));

    // The chart and the compass stand either side of the operator, turned to face them.
    const { x: ox, y: oy } = level.posts.find((p) => p.kind === 'sonar')!;
    const eye = [ox, oy + 1.1, 0] as const;
    const desk = new THREE.Group();
    desk.position.set(level.chart.x, oy + 1.08, level.chart.z);
    desk.lookAt(...eye);
    const [w, h] = Chart.size;
    const frame = new Timber(163);
    frame.block([-w / 2 - 0.04, -h / 2 - 0.04, -0.05], [w / 2 + 0.04, h / 2 + 0.04, -0.012], '#6b5642');
    for (const s of [-1, 1]) {
      frame.block([-w / 2 - 0.06, (s * (h + 0.05)) / 2 - 0.03, -0.03], [w / 2 + 0.06, (s * (h + 0.05)) / 2 + 0.03, 0.02], '#8a6c4c');
      frame.block([(s * (w + 0.05)) / 2 - 0.03, -h / 2 - 0.05, -0.03], [(s * (w + 0.05)) / 2 + 0.03, h / 2 + 0.05, 0.02], '#8a6c4c');
    }
    desk.add(mesh(frame), this.chart.mesh);
    stands.block([level.chart.x - 0.08, oy, level.chart.z - 0.12], [level.chart.x, desk.position.y, level.chart.z - 0.04], '#5f5046');
    aft.group.position.set(console.x0 + 0.32, oy + 1.12, 1.22);
    aft.group.lookAt(...eye);
    stands.shape(new THREE.CylinderGeometry(0.035, 0.05, 1.1, 10), place(console.x0 + 0.29, oy + 0.55, 1.25), '#33323a', IRON, 0.4);

    // The engineer's dials: two on a board over the ballast lever, one on top of the firebox.
    const { x: lx, y: ly, z: lz } = level.levers.ballast;
    const [front, up] = [lx - 0.32, ly + 1.4];
    stands.block([front - 0.08, up - 0.24, lz - 0.46], [front - 0.02, up + 0.24, lz + 0.44], '#6b5642');
    for (const z of [lz - 0.4, lz + 0.38]) stands.block([front - 0.1, ly, z - 0.035], [front - 0.03, up + 0.3, z + 0.035], '#33323a', IRON);
    this.below = new Dial(assets, painted, 0.18, { title: 'DEPTH', marks: [0, 50, 100, 150, 200, 250], most: deepest, red: TUNING.craft.crushDepth });
    this.below.group.position.set(front + 0.03, up, lz - 0.22);
    this.bottom = new Dial(assets, painted, 0.17, { title: 'UNDER KEEL', marks: [0, 10, 20, 30, 40], most: 40 });
    this.bottom.group.position.set(front + 0.03, up, lz + 0.22);
    this.steam = new Dial(assets, painted, 0.17, { title: 'FIRE', marks: [], most: 1, green: [TUNING.craft.fullSteam, TUNING.craft.roarAt], red: TUNING.craft.roarAt });
    this.steam.group.position.set(level.firebox.x - 0.16, level.firebox.y + 0.66, level.firebox.z);
    for (const d of [this.below, this.bottom, this.steam]) d.group.rotation.y = Math.PI / 2;
    this.pumps = level.pumps.map((p) => {
      const flow = new Dial(assets, painted, 0.13, { title: 'FLOW', marks: [], most: 1, green: [0.25, 1] });
      const lamp = uniform(new THREE.Color());
      const glass = new THREE.MeshBasicNodeMaterial({ fog: false });
      glass.colorNode = lamp;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), glass);
      bulb.position.set(0.21, 0, 0.02);
      const back = new Timber(171);
      back.block([-0.18, -0.17, -0.09], [0.29, 0.17, -0.05], '#6b5642');
      back.block([-0.02, -0.5, -0.1], [0.04, -0.15, -0.06], '#33323a', IRON);
      back.shape(new THREE.TorusGeometry(0.05, 0.014, 8, 20), place(0.21, 0, 0), '#a8742f', BRASS, 0.6);
      // It faces whoever is at the crank, over the top of the pump.
      const stand = new THREE.Group();
      stand.position.set(p.x + Math.sin(p.yaw) * -0.42, p.y + 0.4, p.z + Math.cos(p.yaw) * -0.42);
      stand.rotation.y = p.yaw;
      stand.add(flow.group, bulb, mesh(back));
      this.group.add(stand);
      return { flow, lamp };
    });
    this.group.add(mesh(stands), desk, this.depth.group, this.scope.mesh, this.keel.group, this.noise.group, this.below.group, this.bottom.group, this.steam.group, ...this.compasses.map((c) => c.group));
  }

  /** How brightly the sonar's glass shines, 0 to 1. */
  get glass(): number {
    return this.scope.lit;
  }

  /** `eye` is where the camera is; the sonar is only drawn for someone near it, and with its nest in sight. */
  update(sub: Sub, eye: THREE.Vector3, sonar: boolean, time: number, dt: number): void {
    const c = sub.craft;
    this.arms.throttle.rotation.z = -c.throttle * 0.75;
    // Pulled back to rise, by somebody facing aft.
    this.arms.ballast.rotation.z = -c.ballast * 0.75;
    fireGlow.value = c.fire;
    this.flywheel.rotation.x = c.turns * Math.PI * 2;
    for (const { mesh, rate, start } of this.cogs) mesh.rotation.z = c.turns * rate * Math.PI + start;
    for (const [i, rod] of this.rods.entries()) rod.position.y = engineTop + Math.sin(c.turns * Math.PI * 2 + (i * Math.PI * 2) / 3) * 0.07;
    const shiver = Math.sin(time * 27) * 0.004;
    this.depth.point(depthOf(c) / 200 + shiver * (0.3 + c.strain), dt);
    // North is towards -Z in the world.
    for (const [i, d] of this.compasses.entries()) d.turn(Math.PI / 2 + c.heading + Math.sin(time * 0.9 + i) * 0.02);
    for (const d of [this.keel, this.bottom]) d.point(c.ping ? Math.min(1.03, c.ping.under / 40) : 0, dt);
    this.below.point(depthOf(c) / 200 + shiver * 0.3, dt);
    this.steam.point(c.fire + shiver * powerOf(c), dt);
    const hears = live(sub.grid, SONAR);
    this.noise.point(hears ? Math.min(1.03, c.noise) + shiver * 2 : 0, dt);
    this.scope.warm(hears, dt);
    for (const [i, { flow, lamp }] of this.pumps.entries()) {
      const p = sub.pumps[i]!;
      const wet = p.flow > DRY_AT;
      flow.point(p.on ? Math.max(0.02, p.flow) + (wet ? shiver * 5 : 0) : 0, dt);
      // Green while water moves, red on air, and amber when there is something waiting to be pumped.
      const [tint, bright] = p.on ? (wet ? ['#35ff6a', 2.2] : ['#ff2a18', 1.6 + Math.sin(time * 14)]) : p.left > 1 ? ['#ffa320', 0.9 + Math.sin(time * 3) * 0.5] : ['#241c18', 1];
      lamp.value.set(tint as string).multiplyScalar(bright as number);
    }
    const near = sonar && this.scope.mesh.position.distanceTo(eye) < 11;
    if (near) this.scope.update(c, time, voiceOf(JOBS[sub.trip.job]?.site));
    this.chart.update(sub);
  }
}

interface Face { title: string; marks: number[]; most: number; /** From here on is painted red. */ red?: number; /** This much of it is painted green. */ green?: [number, number]; compass?: boolean }

/** A brass dial with a painted face. */
export class Dial {
  readonly group = new THREE.Group();
  private readonly needle: THREE.Mesh;
  private readonly plate: THREE.Mesh;
  private shown = 0;

  constructor(assets: Assets, painted: THREE.Material, radius: number, face: Face) {
    const t = new Timber(Math.round(radius * 1000) + face.title.length);
    t.shape(new THREE.CylinderGeometry(radius * 1.08, radius * 1.16, 0.07, 32), place(0, 0, -0.03, Math.PI / 2), '#33323a', IRON, 0.3);
    t.shape(new THREE.TorusGeometry(radius * 1.05, radius * 0.11, 10, 36), place(0, 0, 0.005), '#a8742f', BRASS, 0.6);
    const rim = new THREE.Mesh(t.geometry(), painted);
    rim.castShadow = rim.receiveShadow = true;
    const map = new THREE.CanvasTexture(drawFace(face));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const card = new THREE.MeshStandardNodeMaterial({ map, roughness: 0.8 });
    // A lick of glowing paint, so it can be read in the gloom.
    card.emissiveNode = texture(map).rgb.mul(vec3(0.16, 0.13, 0.08));
    const plate = this.plate = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), card);
    plate.position.z = 0.008;
    this.needle = new THREE.Mesh(assets.props.get('needle')!, painted);
    this.needle.scale.setScalar(radius / 0.11);
    this.needle.position.z = 0.02;
    this.group.add(rim, plate);
    if (!face.compass) {
      this.group.add(this.needle);
      return;
    }
    // The card turns under a fixed red pointer: whatever letter it touches is where the bow points.
    const lubber = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.17, 3), new THREE.MeshBasicNodeMaterial({ color: '#d8401f' }));
    lubber.rotation.z = -Math.PI / 2;
    lubber.position.set(0, radius * 0.93, 0.016);
    this.group.add(lubber);
  }

  /** 0 to 1 round the dial. */
  point(value: number, dt: number): void {
    this.shown = ease(this.shown, value, 5, dt);
    this.needle.rotation.z = Math.PI * (0.75 - this.shown * 1.5);
  }

  /** Swing a compass card to a bearing, in radians clockwise from north. */
  turn(bearing: number): void {
    this.plate.rotation.z = bearing;
  }
}

function drawFace(face: Face): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.translate(192, 192);
  c.fillStyle = '#d8c79c';
  c.fillRect(-192, -192, 384, 384);
  // Old varnish, darker at the edge.
  const stain = c.createRadialGradient(-30, -40, 40, 0, 0, 200);
  stain.addColorStop(0, '#0000');
  stain.addColorStop(1, '#5a3a1899');
  c.fillStyle = stain;
  c.fillRect(-192, -192, 384, 384);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineCap = 'round';
  const angle = (part: number) => (part * 1.5 - 0.75) * Math.PI;
  const tick = (a: number, long: number, wide: number) => {
    c.lineWidth = wide;
    c.beginPath();
    c.moveTo(Math.sin(a) * 176, -Math.cos(a) * 176);
    c.lineTo(Math.sin(a) * (176 - long), -Math.cos(a) * (176 - long));
    c.stroke();
  };
  c.strokeStyle = c.fillStyle = '#2b1a10';
  if (face.compass) {
    for (let i = 0; i < 24; i++) tick((i / 12) * Math.PI, i % 3 ? 14 : 26, i % 3 ? 5 : 9);
    for (const [i, name] of ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].entries()) {
      c.save();
      c.rotate((i / 4) * Math.PI);
      c.fillStyle = i ? '#2b1a10' : '#a3301c';
      c.font = `700 ${i % 2 ? 36 : 74}px Georgia, serif`;
      c.fillText(name, 0, i % 2 ? -122 : -108);
      c.restore();
    }
    // A star in the middle.
    for (let i = 0; i < 8; i++) {
      c.save();
      c.rotate((i / 4) * Math.PI);
      const long = i % 2 ? 34 : 62;
      c.fillStyle = i ? '#2b1a10' : '#a3301c';
      c.beginPath();
      c.moveTo(0, -long); c.lineTo(11, -9); c.lineTo(-11, -9);
      c.fill();
      c.restore();
    }
    return canvas;
  }
  const band = (from: number, to: number, paint: string) => {
    c.strokeStyle = paint;
    c.lineWidth = 26;
    c.lineCap = 'butt';
    c.beginPath();
    c.arc(0, 0, 160, angle(from / face.most) - Math.PI / 2, angle(to / face.most) - Math.PI / 2);
    c.stroke();
    c.strokeStyle = '#2b1a10';
  };
  if (face.red !== undefined) band(face.red, face.most, '#a3301c');
  if (face.green !== undefined) band(...face.green, '#4d7a3a');
  for (let i = 0; i <= 20; i++) tick(angle(i / 20), i % 5 ? 14 : 30, i % 5 ? 5 : 9);
  c.font = '700 48px Georgia, serif';
  for (const m of face.marks) {
    const a = angle(m / face.most);
    c.fillText(String(m), Math.sin(a) * 114, -Math.cos(a) * 114);
  }
  c.font = `700 ${face.title.length > 7 ? 27 : 36}px Georgia, serif`;
  c.fillText(face.title, 0, 128);
  return canvas;
}

/** How the hunter looks on the rim in each mood: slow violet, stuttering red, long fading blue. */
const BEAST: Partial<Record<Craft['heard'][number]['kind'], { tint: string; pulse(time: number): number }>> = {
  curious: { tint: '190,130,255', pulse: (t) => 0.25 + 0.75 * Math.max(0, Math.sin(t * 2)) },
  hunting: { tint: '255,32,20', pulse: (t) => (Math.sin(t * 19) > -0.2 ? 1 : 0.35) },
  // Off after somebody outside: a sickly green that throbs like a pulse.
  stalking: { tint: '170,255,70', pulse: (t) => Math.max(0.15, Math.sin(t * 7)) * (0.6 + 0.4 * Math.sin(t * 1.7)) },
  // Shaking a tin goblin: yellow, in time with the drum.
  fooled: { tint: '255,220,90', pulse: (t) => ([1, 0.2, 0.7, 0.7][Math.floor(t * 6) % 4]!) },
  // Not the hunter at all: a whale, slow and sea-green.
  song: { tint: '90,235,190', pulse: (t) => 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.7)) },
  // Nor this: lampjaws, chattering in bursts.
  pack: { tint: '255,150,40', pulse: (t) => (Math.sin(t * 27) > 0 && Math.sin(t * 3.1) > -0.3 ? 1 : 0.2) },
  // And something breathing, very slowly. It is only there while its eyes are open.
  giant: { tint: '226,226,255', pulse: (t) => 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.3)) ** 2 },
  // Two of the places she can be sent to: a street organ in waltz time, and a steam hammer.
  organ: { tint: '255,130,205', pulse: (t) => [1, 0.45, 0.45][Math.floor(t * 2.2) % 3]! * (1 - ((t * 2.2) % 1) * 0.6) },
  hammer: { tint: '255,120,60', pulse: (t) => Math.max(0.12, 1 - ((t / 2.6) % 1) * 2.6) },
  losing: { tint: '90,130,255', pulse: (t) => 1 - ((t * 0.3) % 1) * 0.85 },
};

const SIZE = 512;
/** Seconds an echo glows on the glass. */
const GLOW = 18;

/** The sonar's round glass. Straight up is the bow. */
class Scope {
  readonly mesh: THREE.Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  private next = 0;
  /** 0 while there is no current, and 1 once it has warmed up. */
  private readonly power = uniform(1);

  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
    // A canvas nobody has drawn on cannot be sent to the graphics card.
    this.canvas.getContext('2d', { willReadFrequently: true })!.fillRect(0, 0, SIZE, SIZE);
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicNodeMaterial();
    const away = positionLocal.xy.length().div(0.34);
    material.colorNode = texture(this.map).rgb.mul(1.15).mul(smoothstep(1.12, 0.7, away)).mul(this.power).mul(smoothstep(this.power.mul(1.7), this.power.mul(1.7).sub(0.35), away));
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 48), material);
  }

  /** The picture shrinks to a spot and is gone when the current goes, and opens again slowly. */
  warm(on: boolean, dt: number): void {
    this.power.value = ease(this.power.value, on ? 1 : 0, on ? 1.6 : 7, dt);
  }
  get lit(): number {
    return this.power.value;
  }

  /** `bound` is the voice of the place they were sent to. */
  update(craft: Craft, time: number, bound: Craft['heard'][number]['kind'] = 'bell'): void {
    if (time < this.next && this.next - time < 1) return;
    this.next = time + 1 / 20;
    const { range, speed } = TUNING.sonar;
    const c = this.canvas.getContext('2d', { willReadFrequently: true })!;
    const R = SIZE / 2 - 34;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#03201c';
    c.fillRect(0, 0, SIZE, SIZE);
    c.translate(SIZE / 2, SIZE / 2);
    c.strokeStyle = '#1c6654';
    c.lineWidth = 2;
    for (let ring = 25; ring <= range; ring += 25) {
      c.beginPath();
      c.arc(0, 0, (ring / range) * R, 0, Math.PI * 2);
      c.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 6) * Math.PI;
      c.beginPath();
      c.moveTo(Math.sin(a) * R, -Math.cos(a) * R);
      c.lineTo(Math.sin(a) * (R - (i % 3 ? 10 : 22)), -Math.cos(a) * (R - (i % 3 ? 10 : 22)));
      c.stroke();
    }

    c.globalCompositeOperation = 'lighter';
    // Voices: smears round the rim, wide when faint. Only roughly where they are.
    for (const [i, voice] of craft.heard.entries()) {
      const bell = voice.kind === 'bell';
      const beast = BEAST[voice.kind];
      const pulse = bell ? Math.max(0, Math.sin(time * 2.2)) ** 3 : beast ? beast.pulse(time) : 0.55 + 0.25 * Math.sin(time * 7 + i);
      // Wherever they are bound for stands out from the rest.
      const strong = voice.kind === bound ? 1.6 : voice.kind === 'bell' || voice.kind === 'organ' || voice.kind === 'hammer' ? 0.45 : 1;
      const spread = 0.34 - Math.min(0.2, voice.loud * 0.4);
      const middle = voice.bearing + Math.sin(time * 0.7 + i * 2) * 0.07 - Math.PI / 2;
      for (let layer = 1; layer <= 4; layer++) {
        c.strokeStyle = beast ? `rgba(${beast.tint},${(0.09 + Math.min(0.16, voice.loud * 0.25)) * pulse * strong})` : bell ? `rgba(255,214,120,${(0.1 + Math.min(0.3, voice.loud)) * pulse * strong})` : `rgba(90,200,190,${(0.06 + voice.loud * 0.5) * pulse})`;
        c.lineWidth = 17;
        c.beginPath();
        c.arc(0, 0, R + 14, middle - (spread * layer) / 4, middle + (spread * layer) / 4);
        c.stroke();
      }
    }

    const { ping } = craft;
    if (ping) {
      const front = ping.age * speed;
      if (front < range) {
        c.strokeStyle = `rgba(130,255,215,${0.75 * (1 - front / range)})`;
        c.lineWidth = 7;
        c.beginPath();
        c.arc(0, 0, (front / range) * R, 0, Math.PI * 2);
        c.stroke();
      }
      // Echoes stay where the rock is while the sub moves over them.
      const [cos, sin] = [Math.cos(craft.heading), Math.sin(craft.heading)];
      for (const [i, echo] of ping.echoes.entries()) {
        const far = Math.abs(echo);
        const glow = 1 - (ping.age - far / speed) / GLOW;
        if (!echo || front < far || glow <= 0) continue;
        const way = ping.heading + (i / ping.echoes.length) * Math.PI * 2;
        const [x, z] = [ping.x + Math.cos(way) * far - craft.x, ping.z + Math.sin(way) * far - craft.z];
        const [ahead, aside] = [x * cos + z * sin, -x * sin + z * cos];
        if (Math.hypot(ahead, aside) > range) continue;
        const [px, py] = [(aside / range) * R, (-ahead / range) * R];
        const size = 5 + far * 0.1;
        if (echo > 0) {
          const spot = c.createRadialGradient(px, py, 0, px, py, size * 1.7);
          spot.addColorStop(0, `rgba(150,255,215,${glow * 0.8})`);
          spot.addColorStop(0.45, `rgba(50,190,145,${glow * 0.4})`);
          spot.addColorStop(1, 'rgba(20,120,90,0)');
          c.fillStyle = spot;
          c.fillRect(px - size * 2, py - size * 2, size * 4, size * 4);
        } else {
          // Low rock, which the sub could rise over: hollow and amber.
          c.strokeStyle = `rgba(255,160,50,${glow})`;
          c.lineWidth = 4;
          c.beginPath();
          c.arc(px, py, size * 0.62, 0, Math.PI * 2);
          c.stroke();
        }
      }
    }
    // Living things: soft and green, longer for longer ones, and swimming on a little as they fade.
    for (const [i, w] of (ping?.life ?? []).entries()) {
      const glow = 1 - (ping!.age - Math.hypot(w.x - ping!.x, w.z - ping!.z) / speed) / 5;
      if (glow <= 0 || glow > 1) continue;
      const at = fromSub(craft, { ...w, y: craft.y });
      const [px, py] = [(at.aside / range) * R, (-at.ahead / range) * R];
      const size = 6 + w.size * 0.75;
      for (const [grow, bright] of [[1.7, 0.16], [1, 0.4]] as const) {
        c.fillStyle = `rgba(120,255,170,${glow * bright})`;
        c.beginPath();
        c.ellipse(px, py, size * grow, size * grow * 0.4, i * 1.9 + ping!.id + (1 - glow) * 0.7, 0, Math.PI * 2);
        c.fill();
      }
    }
    // Something that is not rock: one long pale smear, where it was when the ping reached it.
    if (ping?.shape) {
      const { shape } = ping;
      const glow = 1 - (ping.age - Math.hypot(shape.x - ping.x, shape.z - ping.z) / speed) / 7;
      if (glow > 0 && glow <= 1) {
        const at = fromSub(craft, { ...shape, y: craft.y });
        const [px, py] = [(at.aside / range) * R, (-at.ahead / range) * R];
        for (const [size, bright] of [[26, 0.25], [15, 0.5], [7, 1]] as const) {
          c.fillStyle = `rgba(235,205,255,${glow * bright})`;
          c.beginPath();
          c.ellipse(px, py, size, size * 0.55, Math.atan2(py, px) + Math.PI / 2, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    // Ourselves, to scale.
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#c9ffe9';
    c.beginPath();
    c.ellipse(0, 0, (HULL.radius / range) * R, (HULL.long / range) * R, 0, 0, Math.PI * 2);
    c.fill();
    this.map.needsUpdate = true;
  }
}
