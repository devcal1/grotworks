import * as THREE from 'three/webgpu';
import { attribute, color, Fn, length, mix, normalView, positionLocal, positionViewDirection, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { daylight, seaTime } from './sea.ts';

type Vec = THREE.Node<'vec3'>;
type Scalar = THREE.Node<'float'>;

/** Paint for one kind of thing that art/growth.py made: its shadows, its lights, and its second colour. */
type Paints = readonly [dark: string, light: string, second: string];
interface Look {
  shallow: Paints;
  /** What it turns to further down, and the depths between which it turns. */
  deep: Paints;
  turns: readonly [number, number];
  /** Its own light is some mixture of these two, coming on between two depths. */
  glow: readonly [string, string];
  lights: readonly [number, number];
  bright: number;
  /** How far it leans with the swell, and how fast it glows and dims. */
  sway?: number;
  pace?: number;
  /** Now and then, very deep, one shines a colour that does not belong. */
  wrong?: boolean;
  move?: 'creep' | 'crawl' | 'hide' | 'withdraw';
}

/** Where the diver's eye is in the world, for whatever is shy. */
export const watcher = uniform(new THREE.Vector3(0, 1e4, 0));

const inks = attribute<'vec4'>('_tint', 'vec4');
const kind = attribute<'vec4'>('_mat', 'vec4');
/** For each copy: a number of its own from 0 to 1, how high it stands in the world, and its size; and where it stands. */
const luck = attribute<'vec3'>('luck', 'vec3');
const spot = attribute<'vec3'>('spot', 'vec3');
const [value, second, loose] = [inks.x.mul(inks.x), inks.y.mul(inks.y), inks.z.mul(inks.z)];
const between = ([from, to]: readonly [number, number]): Scalar => smoothstep(-from, -to, luck.y) as Scalar;

export function growthMaterial(look: Look): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.62 });
  const { sway = 0, pace = 0.8, move } = look;
  m.positionNode = Fn(() => {
    // `positionLocal` already has each one's own place in it here.
    let p: Vec = positionLocal;
    const size = luck.z;
    const far = length(watcher.sub(spot));
    if (move === 'creep' || move === 'crawl') {
      // Runs, stops to think, and runs back.
      const quick = move === 'creep' ? 0.16 : 0.05;
      const t = seaTime.mul(quick).add(luck.x.mul(20));
      const run = smoothstep(0.35, 0.65, t.fract().mul(2).sub(1).abs());
      const going = smoothstep(0.02, 0.1, run.mul(run.oneMinus()));
      const step = sin(seaTime.mul(move === 'creep' ? 17 : 8).add(kind.x.mul(6.28))).mul(loose).mul(going);
      const along = run.sub(0.5).mul(size).mul(move === 'creep' ? 5 : 3);
      const swing = step.mul(size).mul(0.12);
      p = p.add(move === 'creep' ? vec3(along, step.max(0).mul(size).mul(0.22), swing) : vec3(0, step.max(0).mul(size).mul(0.05), along.add(swing)));
    } else if (move === 'withdraw') {
      // The plume goes back down its tube: `uv` is how far each corner is from the middle of the mouth, `loose` how high that is.
      const gone = second.mul(smoothstep(4.6, 2.4, far.add(sin(luck.x.mul(90).add(kind.x.mul(40))).mul(0.8))));
      const high = p.y.sub(spot.y);
      p = p.sub(vec3(uv().x.mul(0.93).mul(size), high.sub(loose.mul(size)).add(size.mul(0.05)), uv().y.mul(0.93).mul(size)).mul(gone));
      p = p.add(vec3(uv().x, 0, uv().y).mul(size).mul(sin(seaTime.mul(1.3).add(kind.x.mul(20)).add(luck.x.mul(9))).mul(0.16)).mul(second).mul(gone.oneMinus()));
    } else if (move === 'hide') {
      const gone = smoothstep(6.4, 3.4, far.add(sin(luck.x.mul(77)).mul(0.9)));
      const t = seaTime.mul(0.8).add(luck.x.mul(3)).add(spot.x.mul(0.35));
      const bend = loose.mul(loose).mul(size).mul(gone.oneMinus());
      p = p.add(vec3(sin(t.add(loose.mul(2.6))).mul(0.16).add(0.1), 0, sin(t.mul(0.73).add(loose.mul(3))).mul(0.12)).mul(bend)).sub(vec3(0, gone.mul(size).mul(1.05), 0));
    }
    if (sway) {
      const t = seaTime.mul(0.9).add(luck.x.mul(6.3));
      p = p.add(vec3(sin(t.add(loose.mul(1.8))), 0, sin(t.mul(0.77).add(kind.x.mul(3)).add(loose.mul(2.3)))).mul(loose).mul(size).mul(sway));
    }
    return p;
  })();
  const laid = ([dark, light, other]: Paints): Vec => mix(mix(color(dark), color(light), value), color(other), second);
  const paint = mix(laid(look.shallow), laid(look.deep), between(look.turns)).mul(luck.x.mul(0.4).add(0.8)).mul(value.mul(0.5).add(0.5)).toVarying();
  m.colorNode = paint;
  let tint: Vec = mix(color(look.glow[0]), color(look.glow[1]), smoothstep(0.35, 0.65, luck.x));
  if (look.wrong) tint = mix(tint, color('#ff5a2a'), smoothstep(0.86, 0.88, luck.x).mul(between([135, 160])));
  const beat = sin(seaTime.mul(luck.x.mul(0.5).add(0.6).mul(pace)).add(kind.x.mul(6.3)).add(luck.x.mul(50))).mul(0.32).add(0.68);
  const shine = inks.w.mul(inks.w).mul(beat).mul(between(look.lights)).mul(look.bright).toVarying();
  // Brightest where one looks straight into it, so that it seems full of light and not painted on.
  const facing = normalView.dot(positionViewDirection).abs().mul(0.8).add(0.3);
  const thin = paint.mul(color('#8fe0c4')).mul(daylight.mul(0.2)).mul(value.toVarying());
  m.emissiveNode = tint.toVarying().mul(shine).mul(facing).add(thin);
  return m;
}

/** Every kind, by its name in growth.glb. */
export const LOOKS: Record<string, Look> = {
  sponge: { shallow: ['#5a231f', '#d07a4c', '#f0c9a0'], deep: ['#231238', '#7d4a8c', '#d9a8d0'], turns: [50, 85], glow: ['#ff6fae', '#8d6bff'], lights: [42, 75], bright: 0.85 },
  lamps: { shallow: ['#1f3226', '#5f8a52', '#9fc0a0'], deep: ['#15122c', '#4a3f74', '#35606e'], turns: [40, 80], glow: ['#28e0e6', '#6f63ff'], lights: [30, 80], bright: 1.5, sway: 0.09, wrong: true },
  fan: { shallow: ['#6a1a1c', '#d8492f', '#f0a040'], deep: ['#2a1244', '#7a3a96', '#4a78b0'], turns: [85, 135], glow: ['#ff8a5a', '#7f8bff'], lights: [62, 110], bright: 0.9, sway: 0.07 },
  antler: { shallow: ['#6b4a38', '#d9a06a', '#fff0d0'], deep: ['#2a2348', '#6d6fb0', '#c0d0ff'], turns: [45, 80], glow: ['#7fe8ff', '#b08bff'], lights: [40, 75], bright: 0.5 },
  anemone: { shallow: ['#6a2230', '#d8705a', '#ffd9a8'], deep: ['#1f1840', '#5a4a9c', '#a8e8e0'], turns: [60, 110], glow: ['#58f0d0', '#e070ff'], lights: [55, 100], bright: 0.9, sway: 0.1 },
  whip: { shallow: ['#5a3020', '#c08040', '#ffe0a0'], deep: ['#1c1230', '#5c3f78', '#9fd8e0'], turns: [60, 110], glow: ['#38d8f0', '#9a70ff'], lights: [70, 110], bright: 1.7, sway: 0.1, pace: 1.6, wrong: true },
  feather: { shallow: ['#7a3a28', '#e09a60', '#ffe0b8'], deep: ['#241a48', '#6a58a8', '#b8a0f0'], turns: [70, 115], glow: ['#7f8bff', '#40e0c8'], lights: [70, 110], bright: 0.8, sway: 0.13, pace: 2.2 },
  worms: { shallow: ['#6a6254', '#d8ccb0', '#c03028'], deep: ['#3f3b48', '#a8a4a8', '#a81f2c'], turns: [80, 130], glow: ['#ff4a4a', '#ff3a78'], lights: [90, 140], bright: 0.7, move: 'withdraw' },
  eel: { shallow: ['#5a4a34', '#d8c090', '#7a5030'], deep: ['#3a3a4c', '#b8c0c8', '#4a3a5c'], turns: [70, 120], glow: ['#a8f0ff', '#a8f0ff'], lights: [40, 90], bright: 1.2, move: 'hide' },
  urchin: { shallow: ['#16101c', '#5a3050', '#a86a90'], deep: ['#120c20', '#3a2860', '#6a70c0'], turns: [60, 100], glow: ['#8070ff', '#40c0ff'], lights: [70, 110], bright: 0.7 },
  star: { shallow: ['#7a2a1c', '#e0703a', '#ffd080'], deep: ['#3a1a40', '#a04a80', '#d8b0e0'], turns: [70, 120], glow: ['#50f0c0', '#60a0ff'], lights: [75, 120], bright: 0.6 },
  crab: { shallow: ['#5c1f16', '#cf5a34', '#e8c090'], deep: ['#5a5a66', '#d0d4d0', '#a08a90'], turns: [100, 140], glow: ['#ffe9a0', '#ffe9a0'], lights: [0, 1], bright: 0.8, move: 'creep' },
  louse: { shallow: ['#4a4438', '#a89a80', '#d8c8a0'], deep: ['#4a4450', '#b8a8a8', '#e0c8c0'], turns: [80, 120], glow: ['#e8ffd0', '#e8ffd0'], lights: [60, 100], bright: 0.8, move: 'crawl' },
  clam: { shallow: ['#4a4338', '#b8ac90', '#2a4fae'], deep: ['#38343f', '#9a94a0', '#7a35a8'], turns: [40, 110], glow: ['#9ff5e4', '#c0c8ff'], lights: [0, 1], bright: 1.9, pace: 0.9 },
};
