import * as THREE from 'three/webgpu';
import { abs, atan, color, exp, float, floor, fract, length, max, min, mix, screenSize, screenUV, sin, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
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
  /** The last breath out on the glass: how far it has spread, and how thick it still is. */
  puff: uniform(0),
  mist: uniform(0),
  /** Light falling on the brass: from the sea or the room, and from the hand lantern. */
  glow: uniform(new THREE.Color('#223')),
  lamp: uniform(0),
  time: uniform(0),
};

/** From the middle of the picture, in half-heights of the screen, moving with the helmet. */
const onGlass = (): Pair => vec2(screenUV.x.sub(0.5).mul(screenSize.x.div(screenSize.y)), screenUV.y.sub(0.5).negate()).mul(2).add(helmet.lag);
const hash = (p: Pair): Pair => fract(sin(vec2(p.dot(vec2(127.1, 311.7)), p.dot(vec2(269.5, 183.3)))).mul(43758.545));

/**
 * The wet on the inside of the glass: beads that sit there, and drops that gather, stick, and run down it.
 * `lens` is which way each bends the light and how much, `drop` where they are, and `trail` what they have wiped.
 */
function wet(g: Pair): { lens: Pair; drop: Scalar; trail: Scalar } {
  const { time, steam } = helmet;
  // Thickest round the edge, where it is coldest, and out of the middle of what one is looking at.
  const outward = smoothstep(0.72, 1.12, length(g.mul(vec2(0.6, 0.98)))).toVar();
  const beads = (scale: number, share: number, seed: number): { at: Pair; on: Scalar } => {
    const cell = g.mul(scale).add(seed).toVar();
    const luck = hash(floor(cell)).toVar();
    const wide = luck.x.mul(0.17).add(0.07).mul(outward.mul(0.6).add(0.4));
    const at = fract(cell).sub(luck.yx.mul(0.4).add(0.3)).mul(vec2(1.15, 0.9)).div(wide).toVar();
    return { at, on: smoothstep(1, 0.8, length(at)).mul(smoothstep(share, share - 0.05, fract(luck.x.add(luck.y).mul(7.3)))).mul(smoothstep(0.02, 0.2, outward)) };
  };
  const [big, small] = [beads(7.5, 0.26, 3.7), beads(19, 0.3, 11.3)];
  // Each strip of glass has a drop of its own that sets off from the top, stops, and goes on.
  const strip = g.x.mul(3.1).toVar();
  const luck = hash(vec2(floor(strip), 4.7)).toVar();
  const t = time.mul(luck.x.mul(0.035).add(0.03)).add(luck.y.mul(9)).toVar();
  const run = fract(t);
  const y = float(1.05).sub(run.add(sin(run.mul(37)).mul(0.021)).mul(2.3)).toVar();
  const wander = (h: Scalar): Scalar => sin(h.mul(5.3).add(luck.x.mul(30))).mul(0.13).add(sin(h.mul(13).add(luck.y.mul(20))).mul(0.045)).add(0.5);
  const side = fract(strip).sub(wander(g.y)).div(3.1).toVar();
  const above = g.y.sub(y).toVar();
  const on = smoothstep(steam.mul(0.9).add(0.12), steam.mul(0.9).add(0.07), luck.y);
  const at = vec2(side, above.mul(mix(float(1), float(0.55), smoothstep(-0.005, 0.01, above)))).div(0.015).toVar();
  const runner = smoothstep(1, 0.78, length(at)).mul(on);
  const trail = smoothstep(0.011, 0.005, abs(side)).mul(smoothstep(0, 0.02, above)).mul(smoothstep(1.1, 0.1, above)).mul(on);
  return { lens: big.at.mul(big.on).mul(1.6).add(small.at.mul(small.on).mul(0.6)).add(at.mul(runner).mul(1.8)), drop: big.on.max(small.on).max(runner), trail };
}

/** Where on the picture to look through the glass: bent a little at its edge, and upside down through a drop. */
export function throughGlass(): Pair {
  const p = screenUV.sub(0.5).mul(2);
  const edge = smoothstep(0.55, 1.05, length(p.mul(vec2(0.98, 1))));
  const { lens } = wet(onGlass());
  return screenUV.sub(p.mul(edge).mul(edge).mul(0.035).add(lens.mul(vec2(0.022, -0.036))).mul(helmet.worn)).clamp(0.001, 0.999);
}

export function wearHelmet(scene: Vec): Vec {
  const { worn, air, steam, lamp, puff, mist } = helmet;
  // Mostly the brightness of the light round about: brass stays brass even in green water.
  const tint = helmet.glow as unknown as Vec;
  const glow = mix(tint, vec3(tint.dot(vec3(0.3, 0.5, 0.2))), 0.55).toVar();
  const noise = noiseTexture();
  const aspect = screenSize.x.div(screenSize.y);
  const p = onGlass().toVar();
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

  // The glass, and what is on it. The hand lantern shines on it from low on the left, and the day from above.
  let glass: Vec = scene;
  const g = p;
  const flameAt = vec2(aspect.mul(-0.62), -0.95);
  const warm = (color('#ffab5a') as unknown as Vec).mul(lamp).mul(exp(length(g.sub(flameAt)).mul(-1.15))).toVar();
  const { lens, drop, trail } = wet(g);
  // Steam creeps in from the rim, and each breath spreads over it from the mouth, ragged at the edge, and draws back.
  const clouds = texture(noise, g.mul(0.19)).r.mul(0.6).add(texture(noise, g.mul(0.47)).b.mul(0.4)).toVar();
  const rimmed = steam.mul(smoothstep(0.6, 1.08, size.add(clouds.mul(0.3)).sub(0.15)));
  const breath = g.sub(vec2(0.04, -1.0)).mul(vec2(0.62, 1));
  const spread = puff.mul(0.95).add(0.05);
  const bloom = smoothstep(spread, spread.mul(0.35), length(breath).add(clouds.sub(0.5).mul(0.5))).mul(mist);
  const grain = texture(noise, g.mul(2.3)).b.mul(0.3).add(0.8);
  const fogged = rimmed.mul(0.75).add(bloom).mul(grain).mul(trail.oneMinus()).mul(drop.mul(0.85).oneMinus()).clamp(0, 0.72).toVar();
  // It scatters whatever falls on it.
  glass = mix(glass, glow.mul(0.6).add(warm.mul(0.42)).add(scene.mul(0.4)), fogged);

  // Years of fine scratches, of which only those that lie across the light can be seen, so that they ring it round.
  const [toFlame, toDay] = [g.sub(flameAt).normalize().toVar(), g.sub(vec2(0.3, 2.2)).normalize().toVar()];
  let [byFlame, byDay]: [Scalar, Scalar] = [float(0) as Scalar, float(0) as Scalar];
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI + 0.21 * (i % 2);
    const way = vec2(Math.cos(turn), Math.sin(turn));
    const q = vec2(g.dot(way), g.dot(vec2(-Math.sin(turn), Math.cos(turn))));
    // One in each cell of a grid, somewhere across it, a little bowed, and faint at both ends.
    const cell = q.mul(vec2(1.3, 9)).add(vec2(i * 3.3, i * 7.1)).toVar();
    const luck = hash(floor(cell)).toVar();
    const along = fract(cell.x).sub(0.5).toVar();
    const line = abs(fract(cell.y).sub(luck.y.mul(0.5).add(0.25)).add(along.mul(along).sub(0.1).mul(luck.x.sub(0.5))).add(along.mul(luck.y.sub(0.5)).mul(0.3)));
    const mark = smoothstep(0.02, 0.003, line).mul(smoothstep(0.5, 0.15, abs(along).add(luck.x.mul(0.15)))).mul(smoothstep(0.35, 0.9, luck.x)).toVar();
    byFlame = byFlame.add(mark.mul(toFlame.dot(way).abs().oneMinus().pow(3)));
    byDay = byDay.add(mark.mul(toDay.dot(way).abs().oneMinus().pow(3)));
  }
  glass = glass.add(warm.mul(byFlame).mul(0.4)).add(glow.mul(byDay).mul(0.13));
  // And a few deep ones that always show.
  const scratch = (angle: number, shift: number): Scalar => {
    const line = g.x.mul(Math.cos(angle)).add(g.y.mul(Math.sin(angle)));
    const along = g.y.mul(Math.cos(angle)).sub(g.x.mul(Math.sin(angle)));
    return smoothstep(0.0028, 0.0004, abs(line.sub(shift).add(along.mul(along).mul(0.16)))).mul(smoothstep(0.55, 0.7, texture(noise, vec2(along.mul(0.3), shift)).b));
  };
  glass = glass.add(glow.add(warm).mul(scratch(0.6, 1.02).add(scratch(0.9, -1.13)).add(scratch(-1.1, 0.8))).mul(0.2));
  // A chip, high on the right, from something nobody talks about.
  const chip = g.sub(vec2(aspect.mul(0.6), 0.56)).toVar();
  const far = length(chip).toVar();
  const star = abs(sin(atan(chip.y, chip.x).mul(3.5).add(texture(noise, chip.mul(1.5)).b.mul(2.5))));
  glass = glass.add(glow.add(warm.mul(2)).mul(smoothstep(0.1, 0.0, star.mul(far.mul(14).add(0.35))).mul(smoothstep(0.13, 0.02, far)).add(smoothstep(0.014, 0.008, far).mul(0.5))).mul(0.4));

  // Drops are dark above and light below, as lenses are, with a glint towards the flame.
  const curve = lens.div(length(lens).add(0.35)).toVar();
  glass = mix(glass, glass.mul(curve.y.mul(-0.3).add(0.82)).add(glow.mul(smoothstep(0.1, -0.7, curve.y)).mul(0.28)).add(warm.mul(smoothstep(0.25, 0.8, curve.dot(vec2(-0.7, -0.7)))).mul(1.5)), drop);
  glass = glass.add(glow.mul(0.05).add(warm.mul(0.1)).mul(trail));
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

