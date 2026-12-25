import * as THREE from 'three/webgpu';
import { attribute, color, float, Fn, mix, normalLocal, normalWorld, positionGeometry, positionLocal, sin, smoothstep, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import { HULL } from '../../sim/hull.ts';
import { STEP } from '../../sim/movement.ts';
import { type Octopus, octopusAt, SEATS } from '../../sim/octopus.ts';
import type { Lampjaw } from '../../sim/pack.ts';
import { SPOTS, type Tick, tickAt } from '../../sim/ticks.ts';
import type { Dart } from '../../sim/world.ts';
import type { Shark } from '../../sim/sharks.ts';
import { TUNING } from '../../tuning.ts';
import { swallow } from './board.ts';
import { ball, both, Flesh, lit } from './creatures.ts';
import { ease } from './ease.ts';
import { noiseTexture } from './noise.ts';
import { daylight, openSea, seaTime, through } from './sea.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

/** Octopuses on the hull and their arms across the windows, ticks beside them, sharks and lampjaws, and the harpoon. */

type Vec = THREE.Node<'vec3'>;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ARMS = 8;
/** From the middle of one down to the timbers it holds. */
const SITS = 0.3;

/**
 * An octopus, its head up +Y. Every corner has two places: with its arms spread over the hull, and with
 * them trailing behind it as it swims. The hull's curve falls away on both sides along Z.
 */
function octopus(): THREE.BufferGeometry {
  const [spread, trail, tint, nature, index]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  const [back, pale] = [new THREE.Color('#c8431f'), new THREE.Color('#f3c9a4')];
  const tube = (steps: number, around: number, a: (t: number) => THREE.Vector3, b: (t: number) => THREE.Vector3, r: (t: number) => number, along: number, unders: [THREE.Vector3, THREE.Vector3], phase: number) => {
    const first = spread.length / 3;
    for (const [path, into, down] of [[a, spread, unders[0]], [b, trail, unders[1]]] as const) for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const way = path(Math.min(1, t + 0.01)).sub(path(Math.max(0, t - 0.01))).normalize();
      const side = v3(0, 0, 0).crossVectors(way, down).normalize();
      const up = v3(0, 0, 0).crossVectors(side, way);
      const at = path(t);
      for (let k = 0; k <= around; k++) {
        const q = (k / around) * Math.PI * 2;
        const p = at.clone().addScaledVector(side, Math.cos(q) * r(t)).addScaledVector(up, Math.sin(q) * r(t) * 0.8);
        into.push(p.x, p.y, p.z);
        if (path !== a) continue;
        const under = THREE.MathUtils.smoothstep(Math.sin(q), 0.1, 0.7);
        const c = back.clone().lerp(pale, along ? under : 0);
        tint.push(c.r, c.g, c.b);
        // How far along an arm, which arm, and how much of a sucker or ring it is.
        nature.push(t * along, phase, along ? under : 0);
        if (i && k) {
          const n = first + i * (around + 1) + k;
          index.push(n, n - 1, n - around - 2, n, n - around - 2, n - around - 1);
        }
      }
    }
  };
  // The head: a tall bag that leans back, over a knot of arms.
  const girth = (t: number) => (t < 0.62 ? THREE.MathUtils.lerp(0.31, 0.5, THREE.MathUtils.smoothstep(t, 0.2, 0.62)) : 0.5 * Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2)) + 0.004);
  tube(44, 30, (t) => v3(-t * t * 0.55, -0.12 + t * 1.15, 0), (t) => v3(0, -0.1 + t * 1.45, 0), girth, 0, [v3(0, 0, 1), v3(0, 0, 1)], 0);
  for (let i = 0; i < ARMS; i++) {
    const a = ((i + 0.5) / ARMS) * Math.PI * 2;
    const long = 1.55 + (i % 3) * 0.28;
    const bend = 0.5 * Math.sin(i * 2.4 + 0.6);
    const over = (t: number) => {
      const q = a + bend * t * t * 1.4;
      const d = 0.12 + t * long;
      const [x, z] = [Math.cos(q) * d, Math.sin(q) * d];
      // Tight to the planks, which curve away.
      return v3(x, -SITS + 0.1 * (1 - t) + 0.05 + 0.16 * Math.exp(-t * 9) - (z * z) / (2 * HULL.radius), z);
    };
    const behind = (t: number) => v3(Math.cos(a) * (0.22 + 0.2 * Math.sin(t * 3)), -0.1 - t * long * 1.15, Math.sin(a) * (0.22 + 0.2 * Math.sin(t * 3)));
    tube(26, 9, over, behind, (t) => 0.135 * (1 - t) ** 0.8 + 0.018, long, [v3(0, -1, 0), v3(-Math.cos(a), 0, -Math.sin(a))], i + 1);
  }
  for (const s of both) for (const [r, out, high, paint, glow] of [[0.13, 0.27, 0.27, '#ffc93a', 9], [0.085, 0.315, 0.335, '#080406', 10]] as const) {
    const g = new THREE.SphereGeometry(r, 14, 10).scale(paint === '#080406' ? 0.45 : 1, 1, 1);
    const p = g.getAttribute('position');
    const first = spread.length / 3;
    const c = new THREE.Color(paint);
    for (let i = 0; i < p.count; i++) {
      spread.push(p.getX(i) + 0.14, p.getY(i) + high, p.getZ(i) + s * out);
      trail.push(p.getX(i) + 0.14, p.getY(i) + high, p.getZ(i) + s * out);
      tint.push(c.r, c.g, c.b);
      nature.push(0, glow, 0);
    }
    for (let i = 0; i < g.index!.count; i++) index.push(first + g.index!.getX(i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spread, 3));
  g.setAttribute('trail', new THREE.Float32BufferAttribute(trail, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute('nature', new THREE.Float32BufferAttribute(nature, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const tint = attribute<'vec3'>('tint', 'vec3');
const nature = attribute<'vec3'>('nature', 'vec3');

interface Body { group: THREE.Group; id: number; grip: THREE.UniformNode<'float', number>; pain: THREE.UniformNode<'float', number>; hurt: number }

/** `grip` is 1 with its arms spread and 0 with them trailing. `pain` is a flash of white. */
function octopusSkin(grip: THREE.UniformNode<'float', number>, pain: THREE.UniformNode<'float', number>): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.positionNode = Fn(() => {
    const { x: along, y: arm } = nature;
    const wave = sin(seaTime.mul(1.6).add(arm.mul(2.1)).sub(along.mul(2.6)));
    const body = mix(attribute<'vec3'>('trail', 'vec3'), positionGeometry, grip);
    // Trailing arms ripple. Holding on, only their tips lift and feel about, and the bag of the head breathes.
    const loose = along.mul(mix(float(0.13), smoothstep(1.0, 1.9, along).mul(0.07), grip));
    const breath = sin(seaTime.mul(2)).mul(0.03).mul(smoothstep(0.1, 0.7, body.y)).mul(arm.equal(0).select(1, 0));
    return body.add(vec3(wave.mul(loose), wave.abs().mul(loose).mul(grip), sin(seaTime.mul(1.3).add(arm.mul(3)).sub(along.mul(2))).mul(loose))).add(normalLocal.mul(breath));
  })();
  const p = varying(positionGeometry).toVar();
  const own = varying(tint).toVar();
  const kind = varying(nature).toVar();
  const eye = smoothstep(8.5, 8.6, kind.y);
  const mottle = texture(noiseTexture(), vec2(p.x.add(p.y.mul(0.6)).mul(0.55), p.z.mul(0.55).add(p.y.mul(0.3)))).toVar();
  // Colour crawls over it, darker and lighter.
  const crawl = sin(mottle.r.mul(5).add(seaTime.mul(1.4)).add(p.y.mul(3))).mul(0.5).add(0.5);
  const skin0 = own.mul(mix(vec3(0.5, 0.34, 0.42), vec3(1.15, 0.95, 0.8), crawl)).mul(mottle.a.mul(0.7).add(0.6));
  const suckers = smoothstep(0.2, 0.75, sin(kind.x.mul(34))).mul(kind.z);
  const paint = mix(mix(skin0, vec3(1, 0.86, 0.74), suckers.mul(0.6)), own, eye) as Vec;
  const { skin, far, way } = lit(paint);
  // Rings of its own blue light, brighter as the day goes.
  const rings = smoothstep(0.12, 0.03, sin(p.x.mul(13).add(1)).mul(sin(p.y.mul(12))).mul(sin(p.z.mul(13).add(2))).sub(0.42).abs()).mul(eye.oneMinus()).mul(kind.z.oneMinus());
  const dark = smoothstep(0.55, 0.1, daylight).mul(0.7).add(0.3);
  const glow = color('#1f9dff').mul(rings).mul(sin(seaTime.mul(2.6).sub(kind.x.mul(3))).mul(0.4).add(0.6)).mul(dark).mul(0.7);
  const seen = skin.add(glow).add(own.mul(eye).mul(dark).mul(0.7)).add(vec3(1.4, 1.1, 1).mul(pain));
  m.colorNode = mix(openSea(way), seen, through(far, 0.6));
  return m;
}

/** Nose towards +X, and about three and a half metres of it. */
function shark(): Flesh {
  const f = new Flesh().loft([[1.77, 0.06, 0.004, 0.004], [1.73, 0.06, 0.06, 0.08], [1.5, 0.05, 0.19, 0.22], [1.0, 0.02, 0.34, 0.33], [0.3, 0, 0.44, 0.38], [-0.5, 0.02, 0.35, 0.27], [-1.3, 0.06, 0.16, 0.11], [-1.75, 0.08, 0.08, 0.05]], '#3f5563', '#dbe2da', 0, 24);
  f.fin([[0.35, 0.36, 0], [-0.35, 0.28, 0]], [[-0.42, 1.04, 0], [-0.47, 1.0, 0]], '#364a57');
  f.fin([[-0.95, 0.18, 0], [-1.2, 0.14, 0]], [[-1.26, 0.36, 0], [-1.29, 0.34, 0]], '#364a57');
  f.fin([[-1.6, 0.16, 0], [-1.82, 0.02, 0]], [[-2.42, 0.92, 0], [-2.45, 0.9, 0]], '#364a57');
  f.fin([[-1.62, 0.06, 0], [-1.8, 0.02, 0]], [[-2.16, -0.46, 0], [-2.18, -0.45, 0]], '#364a57');
  for (const s of both) {
    f.fin([[0.75, -0.16, s * 0.3], [0.2, -0.18, s * 0.3]], [[-0.32, -0.52, s * 1.32], [-0.37, -0.52, s * 1.29]], '#3a4f5c', s * 0.35);
    f.fin([[-0.75, -0.2, s * 0.14], [-1.0, -0.16, s * 0.1]], [[-1.18, -0.38, s * 0.42], [-1.21, -0.37, s * 0.41]], '#3a4f5c');
    for (let i = 0; i < 5; i++) f.fin([[0.78 - i * 0.085, 0.15, s * 0.34], [0.745 - i * 0.085, 0.15, s * 0.346]], [[0.72 - i * 0.085, -0.13, s * 0.368], [0.69 - i * 0.085, -0.13, s * 0.376]], '#101a20');
    f.shape(ball(0.05, 1.32, 0.12, s * 0.235), '#050505', 1);
    f.shape(ball(0.018, 1.34, 0.14, s * 0.278), '#ffffff', 1);
  }
  // A mouth like a bad day, and two rows of teeth.
  f.shape(new THREE.SphereGeometry(0.28, 22, 12).scale(0.98, 0.34, 0.9).translate(1.2, -0.17, 0), '#5a0f12');
  for (const [row, up] of [[0, -1], [1, 1]] as const) for (let i = 0; i < 17; i++) {
    const a = (i / 16 - 0.5) * 2.9;
    f.shape(new THREE.ConeGeometry(0.024, 0.09, 4).rotateX(up > 0 ? 0 : Math.PI).translate(1.2 + Math.cos(a) * 0.262, row ? -0.215 : -0.135, Math.sin(a) * 0.238), '#fbf6e6', 0.3);
  }
  return f;
}

function sharkSkin(keen: THREE.UniformNode<'float', number>): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.positionNode = Fn(() => {
    const p = positionGeometry;
    // The tail sweeps, and faster when it means it.
    const back = smoothstep(1.2, -2.3, p.x);
    const beat = sin(p.x.mul(1.5).add(seaTime.mul(4.2)).add(keen.mul(sin(seaTime.mul(11)).mul(1.6))));
    // Whatever is below the lip of the mouth drops open as it charges.
    const jaw = smoothstep(0.75, 1.3, p.x).mul(smoothstep(-0.14, -0.2, p.y)).mul(keen);
    return vec3(p.x, p.y.sub(jaw.mul(0.17)), p.z.add(beat.mul(back.mul(back)).mul(0.34)));
  })();
  const p = varying(positionGeometry).toVar();
  const own = varying(tint).toVar();
  const kind = varying(nature).toVar();
  const mottle = texture(noiseTexture(), vec2(p.x.mul(0.4), p.y.add(p.z).mul(0.5)));
  const { skin, far, way } = lit(own.mul(mottle.a.mul(0.5).add(0.75)) as Vec);
  const eyes = smoothstep(0.9, 1, kind.y);
  m.colorNode = mix(openSea(way), skin.add(own.mul(kind.y).mul(0.35)).add(color('#ff3018').mul(eyes).mul(keen).mul(2.5)), through(far, 0.7));
  return m;
}

/** Nose towards +X, and rather over a metre of it, most of which is mouth. */
function lampjaw(): Flesh {
  const f = new Flesh().loft([[0.42, 0.09, 0.05, 0.07], [0.36, 0.1, 0.14, 0.13], [0.2, 0.08, 0.21, 0.17], [-0.05, 0.05, 0.2, 0.14], [-0.35, 0.03, 0.11, 0.07], [-0.62, 0.03, 0.045, 0.025]], '#b9c4b4', '#f0dcc4', 0.06, 20);
  // The lower jaw, slung far out in front, with the gullet behind it.
  f.loft([[0.68, -0.05, 0.015, 0.05], [0.6, -0.09, 0.035, 0.12], [0.35, -0.13, 0.05, 0.17], [0.08, -0.12, 0.06, 0.13], [-0.12, -0.08, 0.03, 0.06]], '#a9a88f', '#d9b79c', 0, 14);
  f.shape(new THREE.SphereGeometry(0.15, 16, 10).scale(1.5, 0.5, 0.95).translate(0.3, -0.045, 0), '#7a1420', 0.15);
  // Teeth like a broken comb: the lower ones too long to shut away.
  for (let i = 0; i < 13; i++) {
    const a = (i / 12 - 0.5) * 2.5;
    const long = 0.1 + ((i * 5) % 4) * 0.032;
    f.shape(new THREE.ConeGeometry(0.013, long, 4).rotateZ(0.12).translate(0.42 + Math.cos(a) * 0.2, -0.06 + long / 2, Math.sin(a) * 0.145), '#fff8e2', 0.25);
    if (i % 2) f.shape(new THREE.ConeGeometry(0.011, 0.085, 4).rotateX(Math.PI).translate(0.28 + Math.cos(a) * 0.13, 0.0, Math.sin(a) * 0.125), '#fff8e2', 0.25);
  }
  // A ragged sail down its back, and a forked tail.
  for (let i = 0; i < 6; i++) f.fin([[0.12 - i * 0.09, 0.26 - i * 0.025, 0], [0.04 - i * 0.09, 0.24 - i * 0.026, 0]], [[-0.02 - i * 0.1, 0.45 - i * 0.035, 0], [-0.05 - i * 0.1, 0.42 - i * 0.034, 0]], '#d9694a', 0.2, 0.25);
  for (const up of both) f.fin([[-0.56, 0.03 + up * 0.03, 0], [-0.66, 0.03, 0]], [[-0.93, 0.03 + up * 0.26, 0], [-0.9, 0.03 + up * 0.2, 0]], '#d9694a', 0, 0.2);
  for (const s of both) {
    f.fin([[0.1, 0, s * 0.15], [-0.02, -0.02, s * 0.14]], [[-0.16, -0.1, s * 0.4], [-0.2, -0.09, s * 0.34]], '#d9694a', s * 0.5, 0.2);
    // Eyes that throw back whatever light finds them.
    f.shape(ball(0.075, 0.24, 0.17, s * 0.125), '#ffcf5a', 1).shape(ball(0.036, 0.275, 0.185, s * 0.172), '#080503');
  }
  return f;
}

/** `keen` opens its mouth and quickens its tail. */
function lampjawSkin(keen: THREE.UniformNode<'float', number>): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.positionNode = Fn(() => {
    const p = positionGeometry;
    const back = smoothstep(0.25, -0.9, p.x);
    const beat = sin(p.x.mul(5).add(seaTime.mul(9)).add(keen.mul(sin(seaTime.mul(23)).mul(1.4))));
    const jaw = smoothstep(-0.12, 0.6, p.x).mul(smoothstep(0.03, -0.03, p.y)).mul(keen.mul(0.85).add(sin(seaTime.mul(31)).abs().mul(0.14)));
    return vec3(p.x, p.y.sub(jaw.mul(0.24)).add(sin(seaTime.mul(5).add(p.x.mul(8))).mul(nature.x.abs()).mul(0.06)), p.z.add(beat.mul(back.mul(back)).mul(0.16)));
  })();
  const p = varying(positionGeometry).toVar();
  const own = varying(tint).toVar();
  const kind = varying(nature).toVar();
  const mottle = texture(noiseTexture(), vec2(p.x.mul(1.1), p.y.add(p.z).mul(1.4)));
  const eyes = smoothstep(0.9, 1, kind.y);
  // Thin enough over the ribs for the light to show pink through it.
  const paint = mix(own.mul(mottle.a.mul(0.6).add(0.65)), own.mul(vec3(1.1, 0.62, 0.55)), smoothstep(0.55, 0.95, sin(p.x.mul(46)).mul(0.5).add(0.5)).mul(smoothstep(-0.45, -0.1, p.x)).mul(smoothstep(0.16, 0.05, p.x)).mul(0.6).mul(eyes.oneMinus())) as Vec;
  const { skin, far, way } = lit(paint);
  const shine = mix(color('#ffd27a'), color('#ff5a24'), keen).mul(eyes).mul(keen.mul(1.8).add(1.3)).mul(sin(seaTime.mul(2.3).add(p.z.mul(9))).mul(0.12).add(0.9));
  // The eyes carry further than the rest of it.
  m.colorNode = mix(openSea(way), skin.mul(1.15).add(own.mul(kind.y).mul(0.4)), through(far, 0.75)).add(shine.mul(through(far, 0.4)));
  return m;
}

/** A tick, +Y straight out from the planks it sits on. Its bag swells with what it has drunk. */
function tick(): Flesh {
  const f = new Flesh();
  // The bag, which is what glows, over a neck driven into the wood.
  f.shape(new THREE.SphereGeometry(0.5, 48, 32).scale(1.18, 0.84, 1).translate(-0.12, 0.12, 0), '#6b2a3c', 1);
  f.shape(new THREE.CylinderGeometry(0.1, 0.045, 0.5, 12).translate(0.36, -0.28, 0), '#3b2a2c');
  // Plates of shell lapped over the front of it, for turning harpoons.
  for (let i = 0; i < 4; i++) {
    const [size, lean] = [0.36 - i * 0.045, -0.62 - i * 0.2];
    const lay = (g: THREE.BufferGeometry) => g.scale(1, 0.72, 1.12).rotateZ(lean).translate(0.17 + i * 0.105, 0.14 - i * 0.05, 0);
    f.shape(lay(new THREE.SphereGeometry(size, 26, 10, 0, Math.PI * 2, 0, 1.25)), i % 2 ? '#39323f' : '#2a2632');
    // A pale worn lip to each, and thorns along the ridge.
    f.shape(lay(new THREE.TorusGeometry(size * 0.95, 0.017, 6, 34).rotateX(Math.PI / 2).translate(0, size * 0.315, 0)), '#8d7a68');
    for (const k of [-0.55, 0, 0.55]) f.shape(lay(new THREE.ConeGeometry(0.03, 0.15, 6).translate(0, size + 0.05, 0).rotateX(k)), '#a8937a');
  }
  for (const s of both) {
    f.shape(ball(0.05, 0.59, 0.0, s * 0.14), '#b6ff6a', 2);
    f.shape(new THREE.TorusGeometry(0.13, 0.032, 7, 14, 2.4).rotateX(Math.PI / 2).rotateY(s * 1.1).translate(0.47, -0.3, s * 0.12), '#2a2224');
    for (let i = 0; i < 4; i++) {
      const a = 0.45 + i * 0.62;
      const [x, z] = [Math.cos(a), Math.sin(a) * s];
      // Up from the shell, over a knee, and down to a hook in the planks.
      const bend = new THREE.CatmullRomCurve3([v3(x * 0.28 + 0.1, 0.02, z * 0.3), v3(x * 0.62 + 0.08, 0.3, z * 0.68), v3(x * 0.92 + 0.06, 0.02, z * 1.0), v3(x * 1.0 + 0.05, -0.46 - (z * z) / (2 * HULL.radius), z * 1.1)]);
      const flap = s * 0.2 * (i + 1);
      // Thick at the shell, thin at the hook, and lumpy at each joint.
      const leg = new THREE.TubeGeometry(bend, 24, 1, 9);
      const at = leg.getAttribute('position');
      for (let k = 0; k < at.count; k++) {
        const u = Math.floor(k / 10) / 24;
        const mid = bend.getPointAt(u);
        const thick = 0.082 * (1 - u * 0.78) * (1 + 0.42 * Math.exp(-(((u - 0.36) / 0.045) ** 2)) + 0.3 * Math.exp(-(((u - 0.7) / 0.04) ** 2)));
        const p = v3(at.getX(k), at.getY(k), at.getZ(k)).sub(mid).multiplyScalar(thick).add(mid);
        at.setXYZ(k, p.x, p.y, p.z);
      }
      f.shape(leg, i % 2 ? '#332b38' : '#46303a', 0, flap);
      // Bristles down the back of it.
      for (let k = 0; k < 7; k++) {
        const on = bend.getPointAt(0.2 + k * 0.1);
        f.shape(new THREE.ConeGeometry(0.011, 0.11, 4).translate(0, 0.07, 0).rotateZ(-x * 0.5).rotateX(z * 0.5).translate(on.x, on.y, on.z), '#a8937a', 0, flap);
      }
    }
  }
  return f;
}

/** `fat` is how full it is, `gulp` one swallow going down, and `loose` how far it has been pulled away. */
function tickSkin(fat: THREE.UniformNode<'float', number>, gulp: THREE.UniformNode<'float', number>, loose: THREE.UniformNode<'float', number>): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  const bag = smoothstep(0.9, 1, nature.y).mul(smoothstep(1.1, 1, nature.y));
  m.positionNode = Fn(() => {
    const p = positionGeometry;
    const swell = fat.mul(0.75).add(0.55).add(gulp.mul(0.07));
    // It fills upwards and back, not down into the planks.
    const full = vec3(p.x.sub(0.25).mul(swell).add(0.25), p.y.add(0.31).mul(swell).sub(0.31), p.z.mul(swell));
    const kick = sin(seaTime.mul(19).add(nature.x.mul(31))).mul(nature.x.abs()).mul(smoothstep(0.02, 0.2, loose)).mul(0.13);
    return mix(p, full, bag).add(vec3(0, kick, kick.mul(0.6)));
  })();
  const p = varying(positionGeometry).toVar();
  const own = varying(tint).toVar();
  const is = varying(bag).toVar();
  const eyes = smoothstep(1.5, 1.9, varying(nature.y));
  const mottle = texture(noiseTexture(), vec2(p.x.add(p.z.mul(0.5)).mul(0.9), p.y.add(p.z).mul(0.8))).toVar();
  const { skin, far, way } = lit(own.mul(mottle.a.mul(0.8).add(0.5)) as Vec);
  // Stretched thin, the stolen current shows through it, with dark veins across.
  const veins = smoothstep(0.42, 0.0, sin(p.x.mul(6).add(mottle.r.mul(11)).add(p.z.mul(4))).abs());
  // It glows from the middle, and is only hide round the edges and in the creases between its rings.
  const core = normalWorld.normalize().dot(way).abs().pow(1.6);
  const rings = smoothstep(0.0, 0.35, sin(p.x.mul(24)).abs()).mul(0.65).add(0.35);
  const flow = sin(p.x.mul(7).add(seaTime.mul(6.5))).mul(0.5).add(0.5);
  const glow = mix(color('#ff5a1c'), color('#ffd76a'), flow.mul(0.5).add(gulp.mul(0.5))).mul(veins.mul(1.1).add(core.mul(0.3))).mul(rings).mul(is).mul(fat.mul(0.75).add(0.2)).mul(gulp.mul(1.3).add(0.5));
  m.colorNode = mix(openSea(way), skin.mul(mix(float(1), rings, is)), through(far, 0.65)).add(glow.add(color('#b6ff6a').mul(eyes).mul(0.9)).mul(through(far, 0.45)));
  return m;
}

/** Everything that raids the sub, seen from outside. `clingers` go in the sub's coordinates and `sharks` in the world's. */
export class Raiders {
  readonly clingers = new THREE.Group();
  readonly sharks = new THREE.Group();
  private readonly holding: Body[];
  private readonly hunting: { mesh: THREE.Mesh; id: number; keen: THREE.UniformNode<'float', number> }[];
  private readonly pack: { mesh: THREE.Mesh; id: number; keen: THREE.UniformNode<'float', number> }[];
  private readonly ticks: { mesh: THREE.Mesh; id: number; fat: THREE.UniformNode<'float', number>; gulp: THREE.UniformNode<'float', number>; loose: THREE.UniformNode<'float', number> }[];

  constructor() {
    const g = octopus();
    this.holding = Array.from({ length: 4 }, () => {
      const [grip, pain] = [uniform(0), uniform(0)];
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(g, octopusSkin(grip, pain));
      mesh.frustumCulled = false;
      group.add(mesh);
      group.visible = false;
      this.clingers.add(group);
      return { group, id: 0, grip, pain, hurt: 0 };
    });
    const s = shark().build();
    this.hunting = Array.from({ length: 4 }, () => {
      const keen = uniform(0);
      const mesh = new THREE.Mesh(s, sharkSkin(keen));
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.sharks.add(mesh);
      return { mesh, id: 0, keen };
    });
    const j = lampjaw().build();
    this.pack = Array.from({ length: Math.max(...TUNING.pack.many) }, () => {
      const keen = uniform(0);
      const mesh = new THREE.Mesh(j, lampjawSkin(keen));
      mesh.frustumCulled = mesh.visible = false;
      this.sharks.add(mesh);
      return { mesh, id: 0, keen };
    });
    const t = tick().build();
    this.ticks = Array.from({ length: 2 }, () => {
      const [fat, gulp, loose] = [uniform(0), uniform(0), uniform(0)];
      const mesh = new THREE.Mesh(t, tickSkin(fat, gulp, loose));
      mesh.frustumCulled = mesh.visible = false;
      this.clingers.add(mesh);
      return { mesh, id: 0, fat, gulp, loose };
    });
  }

  /** Harpoons thrown, point first until they have no go left in them. */
  fly(darts: Dart[], painted: THREE.Material): void {
    for (const [id, mesh] of this.thrown) if (!darts.some((d) => d.id === id)) {
      mesh.removeFromParent();
      this.thrown.delete(id);
    }
    for (const d of darts) {
      let mesh = this.thrown.get(d.id);
      if (!mesh) {
        mesh = harpoon(painted);
        this.thrown.set(d.id, mesh);
        this.sharks.add(mesh);
      }
      mesh.position.set(d.x, d.y, d.z);
      mesh.quaternion.setFromUnitVectors(v3(0, 0, -1), v3(d.vx, d.vy, d.vz).normalize());
    }
  }
  private readonly thrown = new Map<number, THREE.Mesh>();

  /** Those that came for the light, and those that came for the current. */
  swarm(pack: Lampjaw[], ticks: Tick[], time: number, dt: number): void {
    for (const slot of this.pack) if (!pack.some((f) => f.id === slot.id)) [slot.id, slot.mesh.visible] = [0, false];
    for (const f of pack) {
      const slot = this.pack.find((h) => h.id === f.id) ?? this.pack.find((h) => !h.id);
      if (!slot) break;
      if (!slot.id) [slot.id, slot.mesh.visible, slot.keen.value] = [f.id, true, 0];
      slot.mesh.position.set(f.x, f.y, f.z);
      slot.mesh.rotation.set(0, -f.heading, f.pitch, 'YZX');
      slot.keen.value = ease(slot.keen.value, f.mood === 'darting' ? 1 : f.mood === 'turning' ? 0.6 : 0, 6, dt);
    }
    for (const slot of this.ticks) if (!ticks.some((t) => t.id === slot.id)) [slot.id, slot.mesh.visible] = [0, false];
    for (const t of ticks) {
      const slot = this.ticks.find((h) => h.id === t.id) ?? this.ticks.find((h) => !h.id);
      if (!slot) break;
      if (!slot.id) [slot.id, slot.mesh.visible] = [t.id, true];
      const { mesh } = slot;
      const { out } = SPOTS[t.spot]!;
      const up = v3(out.x, out.y, out.z);
      const fore = v3(1, 0, 0).addScaledVector(up, -out.x).normalize();
      // Its middle is higher the fatter it is, but its feet stay where they are.
      mesh.position.copy(tickAt({ ...t, fat: 0 }) as THREE.Vector3);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fore, up, v3(0, 0, 0).crossVectors(fore, up)));
      if (t.mood === 'leaving') mesh.rotateZ(t.far * 0.9);
      else if (t.loose > 0) mesh.rotateX(Math.sin(time * 17) * 0.09).rotateZ(Math.sin(time * 5.5) * 0.12 * (0.4 + t.loose));
      slot.fat.value = t.fat;
      slot.loose.value = t.mood === 'coming' ? 0.1 : t.loose;
      slot.gulp.value = t.mood === 'feeding' ? swallow(time) : 0;
    }
  }

  update(octopuses: Octopus[], sharks: Shark[], dt: number): void {
    for (const slot of this.holding) if (!octopuses.some((o) => o.id === slot.id)) [slot.id, slot.group.visible] = [0, false];
    for (const o of octopuses) {
      let slot = this.holding.find((h) => h.id === o.id);
      if (!slot) {
        slot = this.holding.find((h) => !h.id);
        if (!slot) break;
        Object.assign(slot, { id: o.id, hurt: o.hurt }).group.visible = true;
        slot.grip.value = o.mood === 'clinging' ? 1 : 0;
        slot.pain.value = 0;
      }
      const { group, grip, pain } = slot;
      group.position.copy(octopusAt(o) as THREE.Vector3);
      const { out } = SEATS[o.seat]!;
      const up = v3(out.x, out.y, out.z);
      const fore = v3(1, 0, 0).addScaledVector(up, -out.x).normalize();
      group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fore, up, v3(0, 0, 0).crossVectors(fore, up)));
      // It swims head first, so on its way in it is the other way up until the last moment.
      if (o.mood === 'coming') group.rotateZ(Math.PI * THREE.MathUtils.smoothstep(o.far, 1.2, 4));
      grip.value = ease(grip.value, o.mood === 'clinging' || (o.mood === 'coming' && o.far < 1.2) ? 1 : 0, 5, dt);
      if (o.hurt > slot.hurt) pain.value = 1;
      slot.hurt = o.hurt;
      pain.value = ease(pain.value, 0, 6, dt);
      group.scale.setScalar(1 + pain.value * 0.12);
    }
    for (const slot of this.hunting) if (!sharks.some((s) => s.id === slot.id)) [slot.id, slot.mesh.visible] = [0, false];
    for (const s of sharks) {
      let slot = this.hunting.find((h) => h.id === s.id);
      if (!slot) {
        slot = this.hunting.find((h) => !h.id);
        if (!slot) break;
        slot.id = s.id;
        slot.mesh.visible = true;
        slot.keen.value = 0;
      }
      slot.mesh.position.set(s.x, s.y, s.z);
      slot.mesh.rotation.set(0, -s.heading, s.pitch, 'YZX');
      slot.keen.value = ease(slot.keen.value, s.mood === 'lunging' ? 1 : s.mood === 'turning' ? 0.55 : 0, 4, dt);
    }
  }
}

/** The same octopuses from inside: pale arms and suckers pressed against the glass. */
export class Graspers {
  readonly group = new THREE.Group();
  private readonly panes: { group: THREE.Group; held: THREE.UniformNode<'float', number> }[];

  constructor() {
    this.panes = SEATS.map((seat, n) => {
      const held = uniform(0);
      const f = new Flesh();
      const r = seat.radius;
      const disc = (x: number, y: number, size: number) => f.shape(new THREE.TorusGeometry(size, size * 0.36, 6, 14).translate(x, y, 0.028), '#ffe3c8', 0, 1).shape(new THREE.CircleGeometry(size * 0.75, 12).translate(x, y, 0.026), '#8c3a35', 0, 1);
      for (let i = 0; i < 4; i++) {
        const a = n * 1.3 + (i / 4) * Math.PI * 2;
        const curl = i % 2 ? 0.9 : -0.8;
        const at = (t: number) => {
          const q = a + curl * t;
          const d = r * (1.35 - 1.2 * t);
          return v3(Math.cos(q) * d, Math.sin(q) * d, 0);
        };
        const steps = 14;
        for (let k = 0; k < steps; k++) {
          const [p, q] = [at(k / steps), at((k + 1) / steps)];
          const side = v3(0, 0, 0).crossVectors(q.clone().sub(p).normalize(), v3(0, 0, 1));
          const [w0, w1] = [k, k + 1].map((j) => r * 0.24 * (1 - (j / steps) * 0.82)) as [number, number];
          f.fin([[p.x + side.x * w0, p.y + side.y * w0, 0.012], [p.x - side.x * w0, p.y - side.y * w0, 0.012]], [[q.x + side.x * w1, q.y + side.y * w1, 0.012], [q.x - side.x * w1, q.y - side.y * w1, 0.012]], '#c46a52', 1);
          if (k % 2) for (const s of both) disc(p.x + side.x * w0 * 0.42 * s, p.y + side.y * w0 * 0.42 * s, w0 * 0.3);
        }
      }
      const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.35 });
      m.positionNode = Fn(() => {
        const g = positionGeometry;
        // They slide in from the rim, and never quite keep still.
        const d = g.xy.length();
        const pull = held.oneMinus().mul(r * 1.5).add(sin(seaTime.mul(0.9).add(g.x.mul(7))).mul(r * 0.025));
        return vec3(g.xy.add(g.xy.div(d.max(0.01)).mul(pull)), g.z);
      })();
      m.colorNode = varying(tint).mul(texture(noiseTexture(), positionLocal.xy.mul(1.7)).a.mul(0.6).add(0.6));
      m.emissiveNode = varying(tint).mul(0.09);
      const group = new THREE.Group();
      group.position.set(seat.x, seat.y, seat.z);
      group.rotation.set(-seat.tilt, seat.yaw, 0, 'YXZ');
      const mesh = new THREE.Mesh(f.build(), m);
      mesh.position.z = -0.125;
      group.add(mesh);
      group.visible = false;
      this.group.add(group);
      return { group, held };
    });
  }

  update(octopuses: Octopus[], dt: number): void {
    for (const [i, { group, held }] of this.panes.entries()) {
      const on = octopuses.some((o) => o.seat === i && (o.mood === 'clinging' || (o.mood === 'coming' && o.far < 0.6)));
      held.value = ease(held.value, on ? 1 : 0, on ? 2.5 : 5, dt);
      group.visible = held.value > 0.02;
    }
  }
}

/** With more steps of a stab left than this, the point is on its way out. */
export const JABBING = Math.round((TUNING.harpoon.rest - TUNING.harpoon.out * 0.6) / STEP);

let made: THREE.BufferGeometry | null = null;
/** A harpoon, held at the origin and pointing along -Z. */
export function harpoon(painted: THREE.Material): THREE.Mesh {
  if (!made) {
    const t = new Timber(640);
    const flat = (x: number, y: number, z: number, rx = Math.PI / 2, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    t.shape(new THREE.CylinderGeometry(0.02, 0.023, 1.3, 10), flat(0, 0, -0.1), '#a97b46', WOOD, 0.4);
    t.shape(new THREE.CylinderGeometry(0.028, 0.026, 0.14, 12), flat(0, 0, -0.74), '#a8742f', BRASS, 0.6);
    t.shape(new THREE.CylinderGeometry(0.011, 0.014, 0.3, 8), flat(0, 0, -0.93), '#6a6c74', IRON, 0.7);
    t.shape(new THREE.ConeGeometry(0.036, 0.2, 4).scale(1, 1, 0.45), flat(0, 0, -1.16, -Math.PI / 2), '#c9ccd2', IRON, 0.9);
    for (const s of both) t.shape(new THREE.ConeGeometry(0.012, 0.13, 5), flat(s * 0.03, 0, -1.04, Math.PI / 2, 0, s * 0.5), '#c9ccd2', IRON, 0.9);
    // Cord whipped round it where hands go.
    for (let i = 0; i < 9; i++) t.shape(new THREE.TorusGeometry(0.021, 0.0065, 6, 16), flat(0, 0, -0.06 + i * 0.013, 0), i % 3 ? '#d9c79a' : '#b3392a', WOOD, 0.3);
    t.shape(new THREE.SphereGeometry(0.03, 12, 8), flat(0, 0, 0.56), '#a8742f', BRASS, 0.6);
    made = t.geometry();
  }
  const m = new THREE.Mesh(made, painted);
  m.castShadow = m.receiveShadow = true;
  return m;
}
