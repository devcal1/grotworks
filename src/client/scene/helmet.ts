import * as THREE from 'three/webgpu';
import { abs, atan, color, exp, floor, fract, length, max, min, mix, screenSize, screenUV, sin, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Pair = THREE.Node<'vec2'>;
type Vec = THREE.Node<'vec3'>;

/** The inside of a brass diving helmet, painted round the edge of the picture. All one shader. */
export const helmet = {
  /** 1 with a helmet on. */
  worn: uniform(0),
  /** How far the head has swung ahead of it. */
  lag: uniform(new THREE.Vector2()),
  /** Air left in the suit, 0 to 1, and how steamed up the glass is. */
  air: uniform(1),
  steam: uniform(0),
  /** Light falling on the brass: from the sea or the room, and from the hand lantern. */
  glow: uniform(new THREE.Color('#223')),
  lamp: uniform(0),
  time: uniform(0),
};

/** Where on the picture to look through the glass: bent a little at its edge. */
export function throughGlass(): Pair {
  const p = screenUV.sub(0.5).mul(2);
  const edge = smoothstep(0.55, 1.05, length(p.mul(vec2(0.98, 1))));
  return screenUV.sub(p.mul(edge).mul(edge).mul(0.035).mul(helmet.worn));
}

export function wearHelmet(scene: Vec): Vec {
  const { worn, lag, air, steam, lamp, time } = helmet;
  // Mostly the brightness of the light round about: brass stays brass even in green water.
  const tint = helmet.glow as unknown as Vec;
  const glow = mix(tint, vec3(tint.dot(vec3(0.3, 0.5, 0.2))), 0.55).toVar();
  const noise = noiseTexture();
  const aspect = screenSize.x.div(screenSize.y);
  // From the middle, in half-heights of the screen.
  const p = vec2(screenUV.x.sub(0.5).mul(aspect), screenUV.y.sub(0.5).negate()).mul(2).add(lag).toVar();
  const half = vec2(aspect.sub(0.13), 0.9);
  // A window between a circle and a square, wider than it is high, a little flat on top.
  const q = p.sub(vec2(0, 0.0)).abs().div(half).toVar();
  const size = q.x.pow(3.4).add(q.y.pow(2.9)).pow(1 / 3.1).toVar();
  /** How far past the edge of the glass, roughly in half-heights. */
  const out = size.sub(1).mul(min(half.x, half.y)).toVar();
  const turn = atan(p.y, p.x).toVar();

  // Rolled brass lip, a groove, then the broad inner face going off into the dark.
  const lip = smoothstep(-0.005, 0.0, out).mul(smoothstep(0.075, 0.07, out)).toVar();
  const across = out.sub(0.035).div(0.036).clamp(-1, 1);
  // Which way the metal faces there: across the roll, turned to point away from the middle.
  const away = p.div(half).normalize();
  const n = vec3(away.x.mul(across), away.y.mul(across), across.mul(across).oneMinus().max(0).sqrt()).toVar();
  const strokes = texture(noise, vec2(turn.mul(0.8), size.mul(0.7))).b.mul(0.45).add(texture(noise, p.mul(0.5)).b.mul(0.35)).add(texture(noise, p.mul(1.7)).b.mul(0.2)).toVar();
  const blotch = texture(noise, p.mul(0.32)).toVar();
  const dent = blotch.b.sub(0.5).mul(0.35);
  const sky = n.y.mul(0.5).add(0.5).add(dent).clamp(0, 1);
  const flame = n.dot(vec3(-0.62, -0.62, 0.48)).add(dent).clamp(0, 1).pow(2).mul(smoothstep(1.6, 0.1, length(p.sub(vec2(aspect.mul(-0.55), -0.75))))).mul(lamp);
  const shine = n.dot(vec3(0.2, 0.86, 0.47)).clamp(0, 1).pow(18);
  const brass = mix(color('#6d441f'), color('#bd8740'), smoothstep(0.2, 0.8, strokes)).toVar();
  const verdigris = smoothstep(0.66, 0.84, blotch.r.add(strokes.mul(0.15)));
  const metal = mix(brass, color('#3f6d5c'), verdigris.mul(0.35)).toVar();
  const lit = (much: Scalar): Vec => metal.mul(glow.mul(much).add(color('#ffab5a').mul(flame.mul(1.1))));
  let rim: Vec = lit(sky.mul(1.5).add(0.12)).add(glow.mul(shine).mul(0.8));

  // The face behind the lip, with a ring of rivets.
  const spokes = turn.mul(26 / (Math.PI * 2));
  const rivet = vec2(fract(spokes).sub(0.5).mul(0.26), out.sub(0.135)).toVar();
  const head = smoothstep(0.027, 0.021, length(rivet));
  const gleam = smoothstep(0.02, 0.0, length(rivet.sub(vec2(0, 0.007))));
  const depth = exp(out.sub(0.075).max(0).mul(-7.5));
  const face = metal.mul(glow.mul(0.5).add(color('#ffab5a').mul(flame.mul(0.4))).add(0.004)).mul(depth).mul(strokes.mul(0.5).add(0.6))
    .mul(smoothstep(0.075, 0.1, out).mul(0.75).add(0.25))
    .add(metal.mul(glow.mul(0.9).add(color('#ffab5a').mul(lamp.mul(0.12)))).mul(head).mul(gleam.mul(1.4).add(0.35)).mul(depth.add(0.25)));
  rim = mix(face, rim, lip);

  // The glass: wet beads that the sea bends upside down, old scratches, steam from each breath.
  let glass: Vec = scene;
  const g = p.toVar();
  const steamed = steam.mul(smoothstep(0.35, 1.0, size).mul(0.75).add(smoothstep(0.2, -1, g.y).mul(0.35))).mul(texture(noise, g.mul(0.21)).r.mul(0.7).add(0.5)).clamp(0, 0.8);
  glass = mix(glass, glow.mul(0.75).add(scene.mul(0.35)), steamed.mul(0.7));
  const scratch = (angle: number, shift: number): Scalar => {
    const line = g.x.mul(Math.cos(angle)).add(g.y.mul(Math.sin(angle)));
    const along = g.y.mul(Math.cos(angle)).sub(g.x.mul(Math.sin(angle)));
    return smoothstep(0.0024, 0.0004, abs(line.sub(shift).add(along.mul(along).mul(0.16)))).mul(smoothstep(0.55, 0.7, texture(noise, vec2(along.mul(0.3), shift)).b));
  };
  glass = glass.add(glow.mul(scratch(0.6, 1.02).add(scratch(0.9, -1.13)).add(scratch(-1.1, 0.8))).mul(0.16));
  const cell = g.mul(4.2).add(vec2(0, time.mul(0.012))).toVar();
  const luck = fract(sin(vec2(floor(cell).dot(vec2(127.1, 311.7)), floor(cell).dot(vec2(269.5, 183.3)))).mul(43758.545)).toVar();
  const spot = fract(cell).sub(luck.mul(0.5).add(0.25)).toVar();
  const wide = luck.x.mul(0.055).add(0.025);
  const bead = smoothstep(wide, wide.mul(0.7), length(spot.mul(vec2(1.2, 0.85)))).mul(smoothstep(0.7, 0.75, luck.y)).mul(smoothstep(0.55, 0.95, size));
  glass = mix(glass, glass.mul(0.6).add(glow.mul(smoothstep(0.03, -0.05, spot.y).mul(0.6))), bead);
  // Shade where the glass meets the brass.
  glass = glass.mul(smoothstep(1.0, 0.86, size).mul(0.6).add(0.4));

  // The air gauge, let into the brass low on the right.
  const at = p.sub(vec2(aspect.sub(0.36), -0.735)).div(0.17).toVar();
  const r = length(at).toVar();
  const hand = air.mul(1.5).sub(0.75).mul(Math.PI);
  const pointing = atan(at.x, at.y).toVar();
  const low = smoothstep(-0.36 * Math.PI, -0.38 * Math.PI, pointing).mul(smoothstep(-0.77 * Math.PI, -0.75 * Math.PI, pointing));
  const ticks = smoothstep(0.1, 0.04, abs(fract(pointing.div(Math.PI * 0.15)).sub(0.5))).mul(smoothstep(0.62, 0.65, r)).mul(smoothstep(0.79, 0.76, r)).mul(smoothstep(0.78 * Math.PI, 0.75 * Math.PI, abs(pointing)));
  const along = at.x.mul(sin(hand)).add(at.y.mul(sin(hand.add(Math.PI / 2))));
  const aside = abs(at.x.mul(sin(hand.add(Math.PI / 2))).sub(at.y.mul(sin(hand))));
  const needle = smoothstep(0.055, 0.03, aside.add(along.max(0).mul(0.035))).mul(smoothstep(-0.16, -0.12, along)).mul(smoothstep(0.68, 0.64, along)).max(smoothstep(0.12, 0.09, r));
  // Luminous paint, so it can be read in the dark.
  let dial: Vec = (color('#cdbb8a') as unknown as Vec).mul(glow.mul(0.9).add(0.05).add(color('#ffab5a').mul(lamp.mul(0.12)))).mul(blotch.r.mul(0.4).add(0.75));
  dial = mix(dial, color('#ff4a22').mul(0.32), low.mul(smoothstep(0.55, 0.6, r)).mul(smoothstep(0.84, 0.8, r)).mul(0.85));
  dial = mix(dial, vec3(0.008, 0.006, 0.005), ticks.max(needle));
  dial = dial.add(color('#9dffc4').mul(ticks.mul(0.05).add(needle.mul(0.12))));
  const bezel = metal.mul(glow.mul(at.y.div(max(r, 0.1)).mul(0.6).add(0.8)).add(color('#ffab5a').mul(lamp.mul(0.1))));
  const gauge = mix(dial, bezel, smoothstep(0.84, 0.87, r));

  const inside = mix(glass, rim, smoothstep(-0.004, 0.002, out));
  return mix(scene, mix(inside, gauge, smoothstep(1.03, 1.0, r)), worn);
}

