import * as THREE from 'three/webgpu';
import { cameraPosition, exp, float, Fn, length, max, mix, output, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Pose } from '../../sim/diving.ts';
import { HULL } from '../../sim/hull.ts';
import { ease } from './goblin.ts';
import { noiseTexture } from './noise.ts';

/** The open sea as a diver sees it: what colour the water is, and how it swallows everything in it. */

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;

/** Colours of the water by depth: looking up, ahead and down. Teal, then blue and violet, then almost nothing. */
const TONES = ([
  [4, '#7cc2b2', '#146a74', '#052a3a'],
  [18, '#37837f', '#0a4356', '#031626'],
  [40, '#1f4c80', '#0c2350', '#040a20'],
  [72, '#10183f', '#060a24', '#02030c'],
  [120, '#070a1e', '#02030c', '#010105'],
  [200, '#03040d', '#010106', '#000002'],
] as const).map(([depth, ...c]) => ({ depth, colours: c.map((hex) => new THREE.Color(hex)) }));

export const seaTime = uniform(0);
const over = uniform(new THREE.Color());
const ahead = uniform(new THREE.Color());
const below = uniform(new THREE.Color());
/** Share of each colour lost for every metre of water. */
const loss = uniform(new THREE.Vector3(0.1, 0.05, 0.045));
/** Daylight that gets this deep, 0 to 1. */
export const daylight = uniform(1);
/** Where the scene's origin is in the world, and which way it is turned. */
const where = uniform(new THREE.Vector3());
const turned = uniform(new THREE.Vector2(1, 0));

/** Something in the scene, as a place in the world. */
export const worldly = (p: Vec): Vec => vec3(p.x.mul(turned.x).sub(p.z.mul(turned.y)), p.y, p.x.mul(turned.y).add(p.z.mul(turned.x))).add(where);

/** What one sees of the water itself, looking some way. */
export function openSea(way: Vec): Vec {
  const up = way.y;
  return mix(mix(below, ahead, smoothstep(-0.75, 0.02, up)), over, smoothstep(0.0, 0.95, up).pow(1.3));
}

/** How much of each colour gets through this many metres. */
export const through = (metres: Scalar, share = 1): Vec => exp(loss.mul(metres.mul(-share)));

/** Water between the eye and a surface, for `Scene.fogNode`. */
export const seaFog = Fn(() => {
  const sight = positionWorld.sub(cameraPosition).toVar();
  const far = length(sight).toVar();
  return vec4(mix(openSea(sight.div(max(far, 0.001))), output.rgb, through(far)), output.a);
})();

/** Bars of light and shade that the waves throw down, slanting, at a place in the world. 0 to 1. */
export function shafts(p: Vec): Scalar {
  const at = p.xz.add(vec2(0.42, 0.2).mul(p.y));
  const broad = texture(noiseTexture(), at.mul(0.021).add(vec2(seaTime.mul(0.0035), seaTime.mul(0.002)))).level(float(0)).r;
  const fine = texture(noiseTexture(), at.mul(0.06).sub(vec2(seaTime.mul(0.006), 0))).level(float(0)).b;
  return smoothstep(0.54, 0.76, broad.mul(0.62).add(fine.mul(0.42)));
}

/** Bright wandering nets of light on anything near the surface. */
export function caustics(p: Vec): Scalar {
  const at = p.xz.add(vec2(0.42, 0.2).mul(p.y));
  const wobble = vec2(sin(seaTime.mul(0.7).add(at.y.mul(0.9))), sin(seaTime.mul(0.6).add(at.x.mul(0.8)))).mul(0.035);
  const a = texture(noiseTexture(), at.mul(0.055).add(wobble).add(seaTime.mul(0.006))).g;
  const b = texture(noiseTexture(), at.mul(0.047).sub(wobble).sub(seaTime.mul(0.005))).g;
  return smoothstep(0.62, 1.0, a.min(b).mul(1.25)).mul(smoothstep(-55, -4, p.y));
}

let depth: number | null = null;
/** Set the water for an eye at this height in the world, and the scene for a vessel that is here. `light` is how much gets in from above, by day 1. */
export function setWater(c: Pick<Pose, 'x' | 'y' | 'z' | 'heading'>, eye: number, time: number, dt: number, light = 1): void {
  seaTime.value = time;
  depth = depth === null || Math.abs(depth + eye) > 12 ? -eye : ease(depth, -eye, 3, dt);
  const i = Math.max(1, TONES.findIndex((t) => t.depth > depth!) === -1 ? TONES.length - 1 : TONES.findIndex((t) => t.depth > depth!));
  const [a, b] = [TONES[i - 1]!, TONES[i]!];
  const t = THREE.MathUtils.clamp((depth - a.depth) / (b.depth - a.depth), 0, 1);
  for (const [n, into] of [over, ahead, below].entries()) into.value.lerpColors(a.colours[n]!, b.colours[n]!, t).multiplyScalar(light);
  daylight.value = Math.min(1, 1.25 * Math.exp(-depth / 26)) * light;
  const thick = THREE.MathUtils.smoothstep(depth, 10, 170);
  loss.value.set(0.105, 0.052, 0.046).multiplyScalar(1 + thick * 0.55);
  // The hull's middle is not where goblins' heights are counted from.
  where.value.set(c.x, c.y - HULL.axis, c.z);
  turned.value.set(Math.cos(c.heading), Math.sin(c.heading));
}
