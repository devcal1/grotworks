import * as THREE from 'three/webgpu';
import { positionLocal, smoothstep, texture, vec3 } from 'three/tsl';
import type { Craft } from '../../sim/craft.ts';
import { depthOf } from '../../sim/craft.ts';
import { HULL } from '../../sim/hull.ts';
import { fromSub } from '../../sim/hunter.ts';
import type { Level } from '../../sim/level.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { BRASS, IRON, Timber } from './timber.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** The parts of the sub that drive it and listen: levers, dials, the flywheel and the sonar's glass. */
export class Works {
  readonly group = new THREE.Group();
  private readonly arms: Record<'throttle' | 'ballast', THREE.Group>;
  private readonly flywheel: THREE.Mesh;
  private readonly depth: Dial;
  private readonly compass: Dial;
  private readonly keel: Dial;
  private readonly noise: Dial;
  private readonly scope: Scope;

  constructor(level: Level, assets: Assets, painted: THREE.Material) {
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

    const deepest = 200;
    // The pilot's dials hang from a beam over the great window.
    const { x: pilot } = level.posts.find((p) => p.kind === 'helm')!;
    const bow = pilot + 1.45;
    const board = new Timber(155);
    board.block([bow + 0.02, 1.7, -0.72], [bow + 0.09, 2.06, 0.72], '#6b5642');
    board.block([bow - 0.02, 2.06, -0.8], [bow + 0.13, 2.13, 0.8], '#7a6048');
    for (const z of [-0.66, 0.66]) board.block([bow + 0.03, 2.1, z - 0.04], [bow + 0.1, level.rooms[0]!.ceiling, z + 0.04], '#33323a', IRON);
    for (const z of [-0.66, -0.12, 0.2, 0.66]) for (const y of [1.75, 2.01]) board.shape(new THREE.SphereGeometry(0.016, 8, 6), place(bow + 0.015, y, z), '#8f6330', BRASS, 0.7);
    this.group.add(mesh(board));
    this.depth = new Dial(assets, painted, 0.2, { title: 'DEPTH', marks: [0, 50, 100, 150, 200], most: deepest, red: TUNING.craft.crushDepth });
    this.depth.group.position.set(bow - 0.02, 1.86, -0.39);
    this.compass = new Dial(assets, painted, 0.15, { title: '', marks: [], most: 1, compass: true });
    this.compass.group.position.set(bow - 0.02, 1.87, 0.02);
    for (const d of [this.depth, this.compass]) d.group.rotation.y = -Math.PI / 2;

    const console = level.boxes.find((b) => b.kind === 'console')!;
    const z = (console.z0 + console.z1) / 2;
    this.scope = new Scope();
    this.scope.mesh.position.set(console.x0 + 0.41, console.y1 + 0.42, z);
    this.keel = new Dial(assets, painted, 0.16, { title: 'UNDER KEEL', marks: [0, 10, 20, 30, 40], most: 40 });
    this.keel.group.position.set(console.x0 + 0.07, console.y1 + 0.45, z + 0.8);
    this.noise = new Dial(assets, painted, 0.16, { title: 'OUR NOISE', marks: [], most: 1, red: 0.65, green: TUNING.hunter.quiet });
    this.noise.group.position.set(console.x0 + 0.07, console.y1 + 0.45, z - 0.8);
    for (const o of [this.scope.mesh, this.keel.group, this.noise.group]) o.rotation.y = Math.PI / 2;
    this.group.add(this.depth.group, this.compass.group, this.scope.mesh, this.keel.group, this.noise.group);
  }

  /** `eye` is where the camera is; the sonar is only drawn for someone near it. */
  update(sub: Sub, eye: THREE.Vector3, time: number, dt: number): void {
    const c = sub.craft;
    this.arms.throttle.rotation.z = -c.throttle * 0.75;
    // Pulled back to rise.
    this.arms.ballast.rotation.z = c.ballast * 0.75;
    this.flywheel.rotation.x = c.turns * Math.PI * 2;
    const shiver = Math.sin(time * 27) * 0.004;
    this.depth.point(depthOf(c) / 200 + shiver * (0.3 + c.strain), dt);
    // North is towards -Z in the world.
    this.compass.turn(-Math.PI / 2 - c.heading + Math.sin(time * 0.9) * 0.02);
    this.keel.point(c.ping ? Math.min(1.03, c.ping.under / 40) : 0, dt);
    this.noise.point(Math.min(1.03, c.noise) + shiver * 2, dt);
    if (this.scope.mesh.position.distanceTo(eye) < 11) this.scope.update(c, time);
  }
}

interface Face { title: string; marks: number[]; most: number; /** From here on is painted red. */ red?: number; /** Up to here is painted green. */ green?: number; compass?: boolean }

/** A brass dial with a painted face. */
class Dial {
  readonly group = new THREE.Group();
  private readonly needle: THREE.Mesh;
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
    const plate = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), card);
    plate.position.z = 0.008;
    this.needle = new THREE.Mesh(assets.props.get('needle')!, painted);
    this.needle.scale.setScalar(radius / 0.11);
    this.needle.position.z = 0.02;
    this.group.add(rim, plate, this.needle);
  }

  /** 0 to 1 round the dial. */
  point(value: number, dt: number): void {
    this.shown = ease(this.shown, value, 5, dt);
    this.needle.rotation.z = Math.PI * (0.75 - this.shown * 1.5);
  }

  /** Radians clockwise from straight up. */
  turn(angle: number): void {
    this.needle.rotation.z = -angle;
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
    for (let i = 0; i < 24; i++) tick((i / 12) * Math.PI, i % 6 ? 16 : 34, i % 6 ? 5 : 10);
    // The bow, straight up.
    c.beginPath();
    c.moveTo(0, -128); c.lineTo(26, -76); c.lineTo(-26, -76);
    c.fill();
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
  if (face.green !== undefined) band(0, face.green, '#4d7a3a');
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

  constructor() {
    this.canvas.width = this.canvas.height = SIZE;
    // A canvas nobody has drawn on cannot be sent to the graphics card.
    this.canvas.getContext('2d', { willReadFrequently: true })!.fillRect(0, 0, SIZE, SIZE);
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicNodeMaterial();
    const away = positionLocal.xy.length().div(0.34);
    material.colorNode = texture(this.map).rgb.mul(1.15).mul(smoothstep(1.12, 0.7, away));
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 48), material);
  }

  update(craft: Craft, time: number): void {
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
      const spread = 0.34 - Math.min(0.2, voice.loud * 0.4);
      const middle = voice.bearing + Math.sin(time * 0.7 + i * 2) * 0.07 - Math.PI / 2;
      for (let layer = 1; layer <= 4; layer++) {
        c.strokeStyle = beast ? `rgba(${beast.tint},${(0.09 + Math.min(0.16, voice.loud * 0.25)) * pulse})` : bell ? `rgba(255,214,120,${(0.1 + Math.min(0.3, voice.loud)) * pulse})` : `rgba(90,200,190,${(0.06 + voice.loud * 0.5) * pulse})`;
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
