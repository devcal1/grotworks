import * as THREE from 'three/webgpu';
import { attribute, color, float, Fn, mix, modelWorldMatrix, normalize, positionGeometry, positionWorld, reflect, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { PEAKED, swelled, WAVES } from '../../sim/ocean.ts';
import { TUNING } from '../../tuning.ts';
import { BULWARK, DECKS, ENDS, KEEL, narrowTo, WIDEST } from '../../sim/ship.ts';
import type { Ship } from '../../sim/race.ts';
import { noiseTexture } from './noise.ts';
import { clock, flash, haze, sky, storm, SUNWARD, WIND } from './weather.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;

/** Out to here the sea is drawn. The air hides the rest. */
const EDGE = 700;
/** Where each wave stands now at the ship, kept small so that the graphics card does not lose count. */
const phases = WAVES.map(() => uniform(0));
const heights = WAVES.map((w) => mix(w.calm, w.storm, storm));

/** The great wave, if one is about: the way it goes, where its crest is ahead of her and its middle beside her, and how high. As in ocean.ts. */
const rogue = { way: uniform(new THREE.Vector2(1, 0)), ahead: uniform(0), aside: uniform(0), high: uniform(0) };
const { long: LONG, broad: BROAD, speed: SPEED } = TUNING.ocean.rogue;
/** Its height at a place, and how that changes along its way. */
function rogueHere(p: THREE.Node<'vec2'>): { high: Scalar; steep: Scalar; crest: Scalar } {
  const ahead = p.dot(rogue.way).add(rogue.ahead).div(LONG).toVar();
  const aside = p.dot(vec2(rogue.way.y.negate(), rogue.way.x)).add(rogue.aside).div(BROAD);
  const across = aside.mul(aside).negate().exp().mul(rogue.high).toVar();
  const crest = ahead.mul(ahead).negate().exp().toVar();
  const before = ahead.sub(1.9).toVar();
  const trough = before.mul(before).negate().exp().mul(0.3).toVar();
  return { high: crest.sub(trough).mul(across), steep: ahead.mul(crest).sub(before.mul(trough)).mul(-2 / LONG).mul(across), crest: crest.mul(across) };
}

/** Where the ship is in the world, for whatever must stay behind as she goes. */
const home = uniform(new THREE.Vector2());
/** A squall: how far its front has got past her, along the wind, and how strong it is. */
const gust = { past: uniform(-1e4), strong: uniform(0) };
const G = TUNING.sailing.gust;
/** How much of it is blowing over a place, 0 to 1. Its edge is ragged. */
function gustHere(p: THREE.Node<'vec2'>, rag: Scalar): Scalar {
  const behind = gust.past.sub(p.dot(vec2(WIND.x, WIND.z))).add(rag.sub(0.5).mul(30));
  return smoothstep(0, 9, behind).mul(smoothstep(G.speed * G.seconds, G.speed * G.seconds - 40, behind)).mul(gust.strong);
}
/** Roughly how high the sea stands at a place, for what stands in it. As it is far out, where only the longer waves are drawn. */
export const swellAt = (p: THREE.Node<'vec2'>, waves = 3): Scalar => WAVES.slice(0, waves).reduce<Scalar>((sum, w, i) => sum.add(p.dot(vec2(w.x, w.z)).mul(w.k).add(phases[i]!).cos().mul(heights[i]!)), rogueHere(p).high);

/** Half the ship's width at a place on her, as in ship.ts. Below nothing where there is no ship. */
export function beamHere(p: Vec): Scalar {
  const fore = p.x.div(ENDS.fore).clamp(0, 1);
  const aft = p.x.div(ENDS.aft).clamp(0, 1);
  const beam = p.x.lessThan(0).select(float(WIDEST).sub(aft.pow(2.6).mul(1.5)), float(WIDEST).mul(fore.pow(2.4).oneMinus().max(1e-5).pow(1 / 1.7)));
  const low = p.y.sub(KEEL).div(narrowTo - KEEL).clamp(1e-4, 1).pow(0.38);
  const past = p.x.lessThan(ENDS.aft - 0.1).or(p.x.greaterThan(ENDS.fore));
  return past.select(float(-1), beam.mul(low));
}

/** Rings of points about the ship, close together near her and wide apart far out. */
function rings(): THREE.BufferGeometry {
  const around = 320;
  const at: number[] = [];
  const faces: number[] = [];
  let count = 0;
  for (let r = 0.05; ; r += Math.max(0.36, r * 0.026)) {
    const out = Math.min(r, EDGE);
    // Every other ring is turned half a step, which hides the pattern.
    for (let i = 0; i < around; i++) {
      const a = ((i + (count % 2) / 2) / around) * Math.PI * 2;
      at.push(Math.cos(a) * out, 0, Math.sin(a) * out);
    }
    count++;
    if (r >= EDGE) break;
  }
  for (let ring = 0; ring < count - 1; ring++) for (let i = 0; i < around; i++) {
    const [a, b] = [ring * around + i, ring * around + ((i + 1) % around)];
    const [c, d] = [a + around, b + around];
    if (ring % 2) faces.push(a, b, d, a, d, c);
    else faces.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(faces);
  return g;
}

/**
 * The sea round the ship. It is built in directions that stay put, about the point she floats over,
 * and its parent tips it the other way from her. `eye` is the camera in those same directions.
 */
export class Swell {
  readonly mesh: THREE.Mesh;

  constructor(eye: Vec) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const flat = positionGeometry;
    const angleAt = (i: number, p: THREE.Node<'vec2'>): Scalar => p.dot(vec2(WAVES[i]!.x, WAVES[i]!.z)).mul(WAVES[i]!.k).add(phases[i]!);
    // Far out, waves too short for the wide mesh are left to the shading.
    const spread = flat.xz.length();
    const moved = Fn(() => {
      const sum = vec3(0).toVar();
      for (const [i, w] of WAVES.entries()) {
        const a = heights[i]!.mul(smoothstep(w.long * 7, w.long * 13, spread).oneMinus());
        const angle = angleAt(i, flat.xz).toVar();
        const pull = angle.sin().mul(a).mul(-PEAKED);
        sum.addAssign(vec3(pull.mul(w.x), angle.cos().mul(a), pull.mul(w.z)));
      }
      return sum.add(vec3(0, rogueHere(flat.xz).high, 0));
    })();
    const spot = flat.add(moved);
    material.positionNode = spot;
    const p = varying(spot) as Vec;
    const rest = varying(flat.xz) as THREE.Node<'vec2'>;
    // The scene is in the ship's coordinates, so this is where the water is on her.
    const beam = beamHere(positionWorld);
    const clear = positionWorld.z.abs().sub(beam);
    // None of it is in her, but what stands higher than her sides goes right over her.
    const brim = positionWorld.x.lessThan(-5).select(float(DECKS.wheel + BULWARK), float(DECKS.top + BULWARK)).add(0.12);
    material.maskNode = beam.lessThan(0).or(clear.greaterThan(0.04)).or(positionWorld.y.greaterThan(brim));

    material.colorNode = Fn(() => {
      const toSea = p.sub(eye).toVar();
      const far = toSea.length().toVar();
      const sight = toSea.div(far).toVar();

      // The slope of all the waves at this spot, and how hard they press together there.
      const tilt = vec2(0).toVar();
      const press = float(0).toVar();
      const wake = float(0).toVar();
      for (const [i, w] of WAVES.entries()) {
        const angle = angleAt(i, rest).toVar();
        const steep = heights[i]!.mul(w.k).mul(smoothstep(w.long * 16, w.long * 42, far).oneMinus()).toVar();
        tilt.addAssign(vec2(w.x, w.z).mul(angle.sin().mul(steep)));
        press.addAssign(angle.cos().mul(steep));
        // The back of each crest, where it has just broken.
        wake.addAssign(angle.add(0.95).cos().mul(steep));
      }
      const great = rogueHere(rest);
      tilt.subAssign(rogue.way.mul(great.steep));
      press.mulAssign(PEAKED);
      wake.mulAssign(PEAKED);

      const drift = vec2(WIND.x, WIND.z).mul(clock);
      const lie = rest.add(home).toVar();
      const chop = texture(noiseTexture(), lie.mul(0.085).sub(drift.mul(0.045)));
      const ripple = texture(noiseTexture(), lie.mul(vec2(0.31, 0.27)).sub(drift.mul(0.09)).add(0.37));
      const close = texture(noiseTexture(), lie.mul(vec2(0.83, 0.97)).add(drift.mul(0.11)).add(0.71));
      const blown = gustHere(rest, texture(noiseTexture(), lie.mul(0.011)).r).toVar();
      const rough = mix(0.36, 0.66, storm).add(blown.mul(0.5)).div(far.mul(0.022).add(1));
      const small = vec2(chop.b.sub(0.5).mul(0.6).add(ripple.r.sub(0.5).mul(0.55)).add(close.r.sub(0.5).mul(0.6)), chop.r.sub(0.5).mul(0.6).add(ripple.b.sub(0.5).mul(0.55)).add(close.b.sub(0.5).mul(0.5))).mul(rough);
      const n = normalize(vec3(tilt.x.add(small.x), press.oneMinus().max(0.25), tilt.y.add(small.y))).toVar();

      const facing = sight.dot(n).negate().clamp(0, 1).toVar();
      const shine = facing.oneMinus().pow(5).mul(0.86).add(0.035);
      const bounced = reflect(sight, n);
      const mirrored = sky(normalize(vec3(bounced.x, bounced.y.abs().add(0.03), bounced.z)), true);

      // Light comes through the thin tops of waves, most of all looking towards it.
      const tall = heights.reduce<Scalar>((sum, h) => sum.add(h), float(0));
      const lift = p.y.div(tall).mul(0.5).add(0.5).clamp(0, 1).toVar();
      const toward = sight.dot(SUNWARD).max(0).pow(3);
      const deep = mix(color('#06222d'), color('#07222a'), storm);
      const thin = mix(color('#1c7a70'), color('#1d5a55'), storm);
      const glow = lift.pow(2.5).mul(press.mul(1.1).add(0.3).clamp(0, 1)).mul(toward.mul(mix(1.6, 0.6, storm)).add(0.55));
      const body = deep.add(thin.mul(glow.mul(mix(0.75, 0.95, storm)))).add(vec3(0.05, 0.16, 0.19).mul(flash).mul(lift.add(0.3)));
      // Troughs are dark and tops catch the sky, which is what gives waves their size.
      // Dark water, racing in: its broken surface throws back none of the sky.
      const water = mix(body, mirrored, shine.mul(blown.mul(0.8).oneMinus())).mul(mix(1, lift.mul(lift).mul(1.05).add(0.42), storm.mul(0.85).add(0.15))).toVar();
      const spark = bounced.dot(SUNWARD).max(0).pow(180).mul(smoothstep(0.45, 0, storm)).mul(3.2);
      water.addAssign(vec3(1, 0.62, 0.32).mul(spark));
      water.mulAssign(blown.mul(0.42).oneMinus());

      // Foam: solid on breaking crests, torn into lace behind them, drawn out in streaks by the wind.
      // Its holes are pulled about, or they would look like a giraffe.
      const pulled = lie.add(vec2(ripple.r, ripple.b).sub(0.5).mul(1.7)).add(vec2(chop.b, chop.r).sub(0.5).mul(2.6));
      const lace = texture(noiseTexture(), pulled.mul(0.17).sub(drift.mul(0.012)));
      const fine = texture(noiseTexture(), pulled.mul(0.52).add(0.2));
      // Only some of a crest is breaking at any time.
      const patchy = texture(noiseTexture(), lie.mul(0.019).sub(drift.mul(0.006))).b.sub(0.5).mul(mix(0.1, 0.42, storm));
      // The great one is breaking all along its top.
      const break_ = press.add(great.crest.mul(0.075)).add(patchy).add(chop.r.sub(0.5).mul(0.24)).add(fine.b.sub(0.5).mul(0.16));
      const solid = smoothstep(0.38, 0.6, break_);
      const net = smoothstep(0.45, 0.95, lace.g.mul(0.62).add(fine.g.mul(0.5)));
      const torn = smoothstep(0.1, 0.42, wake.add(patchy.mul(0.7)).add(chop.r.sub(0.5).mul(0.24))).mul(net);
      const along = vec2(lie.dot(vec2(WIND.x, WIND.z)), lie.dot(vec2(-WIND.z, WIND.x)));
      const streaks = smoothstep(0.66, 0.86, texture(noiseTexture(), along.mul(vec2(0.012, 0.03))).a).mul(fine.r).mul(smoothstep(0.35, 1, storm)).mul(0.5);
      // Where she sits in it, it is never still.
      // Over her, as she goes under, there is only a ring of it.
      const washed = clear.lessThan(0).select(clear.mul(-1.6), clear.sub(0.16).max(0));
      const beside = beam.greaterThan(0).select(washed.mul(mix(-1.9, -0.8, storm)).exp(), float(0));
      const wash = smoothstep(0.52, 0.8, beside.mul(0.75).add(fine.g.mul(0.2)).add(fine.r.mul(0.24))).mul(mix(0.6, 0.95, storm));
      const foam = solid.max(torn.mul(0.75)).max(streaks).max(wash).max(smoothstep(0.62, 0.82, fine.g.mul(0.5).add(chop.b.mul(0.5))).mul(blown).mul(0.45)).mul(smoothstep(520, 90, far)).clamp(0, 1);
      const lit = mix(vec3(0.62, 0.5, 0.46), vec3(0.33, 0.42, 0.44), smoothstep(0, 0.7, storm)).mul(n.y.mul(0.5).add(0.5)).mul(fine.r.mul(0.5).add(0.72)).add(vec3(0.62, 0.72, 0.95).mul(flash.mul(0.8)));
      water.assign(mix(water, lit, foam.mul(0.93)));

      return mix(water, sky(normalize(vec3(sight.x, 0.012, sight.z))), haze(far));
    })();
    this.mesh = new THREE.Mesh(rings(), material);
    this.mesh.frustumCulled = false;
  }

  update(ship: Ship): void {
    setSwell(ship);
  }
}

/** Put every wave where it is now about the ship, for all that is drawn by them. */
export function setSwell(ship: Ship): void {
  const turn = Math.PI * 2;
  for (const [i, w] of WAVES.entries()) phases[i]!.value = (w.k * (w.x * ship.x + w.z * ship.z) - w.w * ship.clock + w.phase) % turn;
  home.value.set(ship.x, ship.z);
  gust.strong.value = ship.gust ? 1 : 0;
  if (ship.gust) gust.past.value = (ship.clock - ship.gust.at) * G.speed;
  const r = ship.rogue;
  rogue.high.value = r ? r.high * swelled(r, ship.clock) : 0;
  if (!r) return;
  const [cos, sin] = [Math.cos(r.way), Math.sin(r.way)];
  rogue.way.value.set(cos, sin);
  rogue.ahead.value = (ship.x - r.x) * cos + (ship.z - r.z) * sin - SPEED * (ship.clock - r.at);
  rogue.aside.value = (ship.z - r.z) * cos - (ship.x - r.x) * sin;
}

const DROPS = 9000;
/** Metres across and up of the block of rain that follows the eye. */
const BLOCK = { wide: 26, tall: 15 };

/** Rain, driven by the wind. It falls true, whatever the ship is doing, and not under her decks. */
export function buildRain(eye: Vec): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: DROPS * 4 }, () => Math.random()), 4));
  g.instanceCount = DROPS;
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const seed = attribute<'vec4'>('seed', 'vec4');
  const fall = vec3(WIND.x * 7.5, -13, WIND.z * 7.5);
  const placed = Fn(() => {
    const size = vec3(BLOCK.wide, BLOCK.tall, BLOCK.wide);
    const free = seed.xyz.mul(size).add(fall.mul(clock.mul(seed.w.mul(0.3).add(0.85)))).sub(eye).sub(vec3(home.x, 0, home.y));
    // Wrapped round the eye, so there is always a blockful.
    const about = free.sub(free.div(size).floor().mul(size)).sub(size.mul(0.5)).toVar();
    const way = normalize(fall);
    const across = normalize(way.cross(about)).mul(about.length().mul(0.00055).add(0.0009));
    return eye.add(about).add(across.mul(positionGeometry.x)).add(way.mul(positionGeometry.y.mul(seed.w.mul(0.4).add(0.4))));
  })();
  material.positionNode = placed;
  const aboard = modelWorldMatrix.mul(vec4(placed, 1)).xyz;
  // Under the main deck, or under the wheel's.
  const roof = aboard.x.lessThan(-5).select(float(DECKS.wheel), float(DECKS.top));
  const wet = aboard.y.greaterThan(roof).or(aboard.z.abs().greaterThan(beamHere(aboard).add(0.1))).select(float(1), float(0));
  const near = smoothstep(0.5, 2, placed.sub(eye).length()).mul(smoothstep(13, 7, placed.sub(eye).length()));
  material.opacityNode = varying(wet.mul(near)).mul(smoothstep(0.25, 0.85, storm)).mul(flash.mul(0.5).add(0.2));
  material.colorNode = mix(vec3(0.42, 0.52, 0.56), vec3(0.9, 0.95, 1.1), flash);
  const rain = new THREE.Mesh(g, material);
  rain.frustumCulled = false;
  rain.renderOrder = 7;
  return rain;
}
