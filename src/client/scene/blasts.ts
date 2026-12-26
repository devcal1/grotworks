import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, exp, float, Fn, If, Break, instanceIndex, int, interleavedGradientNoise, Loop, max, min, mix, modelViewMatrix, normalize, positionGeometry, positionWorld, screenCoordinate, smoothstep, texture3D, uniform, uniformArray, uv, varying, vec3, vec4 } from 'three/tsl';
import { DRIFT } from '../../sim/clouds.ts';
import { billows } from './billows.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;
type Four = THREE.Node<'vec4'>;

/** The most explosions drawn at once. */
export const BLASTS = 8;
/** Metres a second, for the bang and for the wind in front of it. */
export const SOUND = 340;
/** For how long one is drawn. */
const LASTS = 80;

/** One bomb that has gone off. */
export interface Blast { x: number; z: number; /** When, by the mission's clock. */ at: number; /** 0 to 1. */ seed: number; /** 1 for the plain bomb. */ big: number }

/** Low over the city in the late afternoon. */
export const DAY = new THREE.Vector3(0.62, 0.56, -0.67).normalize();
export const DAYWARD = vec3(DAY.x, DAY.y, DAY.z);
/** Where the smoke leans: metres a second, high up. */
export { DRIFT };

/** How much the camera magnifies: the number its projection stretches heights by. */
export const zoomed = uniform(1);
/** 1 through the bomb sight, whose glass is ground to see through smoke once the fire has gone out of it. */
export const glasses = uniform(0);
const four = () => Array.from({ length: BLASTS }, () => new THREE.Vector4());
/** Where each is, as x and z, then how many seconds old it is, or less than 0 for none, then its seed. */
const spots = four();
/** Height of its head, the ring that rolls round that, how thick the ring is, and the stem's radius. */
const forms = four();
/** How far the dust along the ground has got, how dense the smoke is, how hot, and how fast the head rolls over, in radians a second. */
const moods = four();
/** What light it throws, and from how high up. */
const glows = four();
export const spot = uniformArray<'vec4'>(spots, 'vec4');
const form = uniformArray<'vec4'>(forms, 'vec4');
const mood = uniformArray<'vec4'>(moods, 'vec4');
const glow = uniformArray<'vec4'>(glows, 'vec4');
const size = uniformArray<'float'>(new Array<number>(BLASTS).fill(1), 'float');
/** How many there are. They come first in the lists. */
export const going = uniform(0, 'int');
export const formAt = (i: THREE.Node<'int'>): Four => form.element(i);
export const spotAt = (i: THREE.Node<'int'>): Four => spot.element(i);

/** How much larger than life the plain bomb is, across. From this high a true one is a spark. */
const GRAND = 2;
/** Seconds over which billows in the head are followed before being let go for new ones. */
const TURN = 2.6;

/** How the head of the smoke stands at some age. */
export function shapeAt(age: number, big: number): { high: number; ring: number; thick: number; stem: number } {
  const burst = 1 - Math.exp(-age * 5);
  const s = GRAND * Math.cbrt(big);
  return {
    high: s * 40 * burst + 960 * Math.cbrt(big) * (1 - Math.exp(-age / 11)),
    ring: s * (34 * burst + 125 * (1 - Math.exp(-age / 8))),
    thick: s * (66 * burst + 62 * (1 - Math.exp(-age / 7))),
    stem: s * (24 * burst + 28 * (1 - Math.exp(-age / 9))),
  };
}

/** Sets what every shader sees, for a moment on the mission's clock and a place the eye is at. */
export function setBlasts(all: Blast[], clock: number, eye: THREE.Vector3): void {
  const live = all.filter((b) => clock >= b.at && clock < b.at + LASTS)
    // The furthest is drawn first, and the oldest go if there are too many.
    .slice(-BLASTS).map((b) => ({ b, far: (b.x - eye.x) ** 2 + (b.z - eye.z) ** 2 })).sort((p, q) => q.far - p.far);
  going.value = live.length;
  for (let i = 0; i < BLASTS; i++) {
    const b = live[i]?.b;
    if (!b) {
      spots[i]!.set(0, 0, -1, 0);
      glows[i]!.set(0, 0, 0, 1);
      moods[i]!.set(0, 0, 0, 0);
      continue;
    }
    const age = clock - b.at;
    const f = shapeAt(age, b.big);
    const s = GRAND * Math.cbrt(b.big);
    spots[i]!.set(b.x, b.z, age, b.seed);
    forms[i]!.set(f.high, f.ring, f.thick, f.stem);
    const gone = Math.max(0, 1 - Math.max(0, age - 34) / (LASTS - 34));
    moods[i]!.set(s * (50 + 270 * (1 - Math.exp(-age / 3.2))), gone * gone, 1.1 * Math.exp(-age / 0.5) + 1.3 * Math.exp(-age / 11), 1.0 * Math.exp(-age / 7) + 0.12);
    (size.array as number[])[i] = s;
    const flicker = 1 + 0.2 * Math.sin(clock * 23 + b.seed * 40) * Math.sin(clock * 9.1 + b.seed * 9);
    const white = 90 * Math.exp(-age / 0.13);
    const fire = (15 * Math.exp(-age / 1.7) + 3.4 * Math.exp(-age / 8)) * flicker;
    const e = b.big * 1.7;
    glows[i]!.set((white + fire) * e, (white * 0.9 + fire * 0.44) * e, (white * 0.78 + fire * 0.12) * e, 30 + f.high * 0.8);
  }
}

/** The light that falls on something from every explosion there is. Without a `normal`, from all round. */
export const blastLight = (at: Vec, normal?: Vec): Vec => Fn(() => {
  const total = vec3(0).toVar();
  Loop({ start: int(0), end: going, type: 'int', condition: '<' }, ({ i }) => {
    const s = spot.element(i);
    const g = glow.element(i);
    const to = vec3(s.x, g.w, s.y).sub(at).toVar();
    const far = to.length().toVar();
    const falls = float(1).div(far.div(190).pow(2).add(1));
    const faces = normal ? normal.dot(to.div(far)).mul(0.75).add(0.25).max(0) : float(0.6);
    total.addAssign(g.xyz.mul(falls).mul(faces));
  });
  return total;
})() as Vec;

/** Colours of fire by how hot it is, from 0 to rather more than 1. */
const fire = (heat: Scalar): Vec => {
  const h = heat.max(0);
  return vec3(h.pow(1.4).mul(6.5), h.pow(2.25).mul(2.55), h.pow(5.5).mul(0.55)).mul(h.mul(h).mul(0.9).add(0.5));
};

/**
 * How far outside the smoke a place is, before any billows are put on it. `q` is from the blast's own spot.
 * The second is which part of it that is: 0 for the head, 1 for the stem, 2 for dust along the ground.
 */
const bare = Fn(([q, f, m, s]: [Vec, Four, Four, Scalar]) => {
  const rad = q.xz.length().toVar();
  const y = q.y.sub(f.x).toVar();
  const ring = vec3(rad.sub(f.y), y.mul(1.12), 0).length().sub(f.z);
  // The ring's middle is stuffed, and heaped a little higher than its edge.
  const crown = vec3(q.x, y.sub(f.z.mul(0.28)).mul(f.y.add(f.z).div(f.z.mul(1.05))), q.z).length().sub(f.y.add(f.z.mul(0.5))).mul(0.6);
  const head = min(ring, crown);
  const flare = exp(q.y.max(0).div(s.mul(-45))).mul(1.3).add(smoothstep(0.55, 1, q.y.div(f.x.max(1))).mul(0.9)).add(0.8);
  const stem = max(rad.sub(f.w.mul(flare)).mul(0.8), y);
  const dust = vec3(rad.sub(m.x), q.y.mul(1.7), 0).length().sub(s.mul(12).add(m.x.mul(0.1)));
  const near = min(min(head, stem), dust);
  const which = near.lessThan(head).select(near.lessThan(stem).select(float(2), float(1)), float(0));
  return vec3(near, which, rad);
});

/**
 * The fire and smoke of every explosion: a box round each, through which the eye's ray is followed. Drawn into
 * a picture of its own, smaller than the screen. `solid` is how far off whatever is behind it is.
 */
export function buildSmoke(solid: Scalar): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  const box = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0);
  g.setIndex(box.index);
  g.setAttribute('position', box.getAttribute('position'));
  g.instanceCount = BLASTS;
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true });
  const which = instanceIndex.toInt();
  const at = varying(spot.element(which)) as Four;
  const f = varying(form.element(which)) as Four;
  const m = varying(mood.element(which)) as Four;
  const s = varying(size.element(which)) as Scalar;
  const wind = vec3(DRIFT.x, 0, DRIFT.z);
  const lean = f.x.mul(0).add(at.z.mul(0.8)).min(40);
  const half = max(f.y.add(f.z.mul(1.6)), m.x.mul(1.15).add(s.mul(30))).add(lean.mul(6));
  const tall = f.x.add(f.z.mul(1.75)).add(s.mul(20));
  const placed = positionGeometry.mul(vec3(half, tall, half)).add(vec3(at.x, 0, at.y));
  // Those that are not going off are folded away to nothing.
  material.positionNode = at.z.lessThan(0).select(vec3(0, -9999, 0), placed);

  const noise = billows();
  material.fragmentNode = Fn(() => {
    const eye = cameraPosition;
    const way = normalize(positionWorld.sub(eye)).toVar();
    const inv = vec3(1).div(way);
    const base = vec3(at.x, 0, at.y);
    const a = base.sub(vec3(half, 0, half)).sub(eye).mul(inv);
    const b = base.add(vec3(half, tall, half)).sub(eye).mul(inv);
    const [lo, hi] = [min(a, b), max(a, b)];
    const start = max(max(lo.x, lo.y), lo.z).max(0);
    const end = min(min(hi.x, hi.y), hi.z).min(solid).toVar();
    const least = s.mul(3.6).max(tall.div(150)).toVar();
    const t = start.add(interleavedGradientNoise(screenCoordinate).mul(least)).toVar();
    const colour = vec3(0).toVar();
    const clear = float(1).toVar();
    const heat = m.z;
    const seed = at.w.mul(17);
    const phase = at.z.div(TURN).fract().toVar();
    const flash = exp(at.z.div(-0.17)).toVar();
    // The most that billows stand out from the bare shape.
    const swollen = f.z.mul(0.8).toVar();
    const shape = (p: Vec): Vec => {
      const up = p.y.div(f.x.max(1)).clamp(0, 1.2);
      return p.sub(base).sub(wind.mul(lean).mul(up.mul(up)));
    };
    Loop(96, () => {
      If(t.greaterThan(end).or(clear.lessThan(0.02)), () => { Break(); });
      const q = shape(eye.add(way.mul(t))).toVar();
      const d = bare(q, f, m, s).toVar();
      const room = d.x.sub(swollen);
      If(room.greaterThan(0), () => { t.addAssign(max(room.mul(0.9), least)); }).Else(() => {
        // The head turns over and over like a smoke ring; the stem streams upwards; the dust runs outwards.
        const y = q.y.sub(f.x);
        const off = d.z.sub(f.y);
        const isHead = d.y.lessThan(0.5);
        const outward = q.xz.div(d.z.max(1));
        const inStem = vec3(q.x, q.y.sub(at.z.mul(26)), q.z);
        const inDust = q.mul(m.x.reciprocal().mul(120).mul(s));
        const still = isHead.select(vec3(q.x, y, q.z), d.y.lessThan(1.5).select(inStem, inDust)).toVar();
        // Followed back along the turning for a little while only, twice over and faded from one to the other, or it would wind itself up.
        const back = vec3(outward.x.mul(y), off.negate(), outward.y.mul(y)).mul(m.w).mul(isHead.select(float(1), float(0))).toVar();
        // Billows grow with the head they are part of.
        const wide = isHead.select(f.z.max(40), s.mul(90)).toVar();
        const look = (part: Scalar, luck: number): Vec => {
          const w = still.sub(back.mul(part.sub(0.5).mul(TURN))).div(wide).toVar();
          const fine = texture3D(noise, w.div(0.95).add(seed.mul(3)).add(luck), float(0));
          return vec3(texture3D(noise, w.div(2.9).add(seed).add(luck), float(0)).r, fine.r, texture3D(noise, w.div(0.3).add(seed.mul(5)).add(luck), float(0)).g);
        };
        const share = phase.sub(0.5).abs().mul(2).oneMinus().toVar();
        const both = share.mul(share).add(share.oneMinus().pow(2)).sqrt();
        const seen = mix(look(phase.add(0.5).fract(), 0.41), look(phase, 0), share).sub(0.47).div(both).add(0.47).toVar();
        const lump = seen.x.mul(0.6).add(seen.y.mul(0.27)).add(seen.z.mul(0.13)).toVar();
        const swell = lump.sub(0.42).mul(swollen).mul(2.5).toVar();
        const depth = swell.sub(d.x).toVar();
        const isDust = smoothstep(1.4, 1.6, d.y);
        const dense = smoothstep(0, s.mul(11), depth).mul(m.y).mul(mix(float(1), float(0.007), glasses.mul(smoothstep(2, 5, at.z)))).mul(mix(float(1), exp(at.z.div(-13)).mul(0.5), isDust)).toVar();
        If(dense.greaterThan(0.01), () => {
          // What stands between here and the sun, guessed from how much deeper it gets that way.
          const sunward = bare(shape(eye.add(way.mul(t)).add(DAYWARD.mul(s.mul(38)))), f, m, s).x;
          const deeper = depth.mul(0.2).add(swell.mul(0.5).sub(sunward).max(0).mul(0.8));
          const lit = exp(deeper.max(0).div(s.mul(-24)));
          const hollow = smoothstep(0.3, 0.66, lump);
          const soot = mix(vec3(0.05, 0.042, 0.042), vec3(0.21, 0.185, 0.18), smoothstep(8, 32, at.z));
          const earth = vec3(0.36, 0.27, 0.19);
          const stuff = mix(soot, earth, isDust);
          const sky = mix(vec3(0.24, 0.2, 0.27), vec3(0.36, 0.45, 0.68), q.y.div(900).clamp(0, 1)).mul(hollow.mul(0.85).add(0.15));
          const sun = vec3(3.6, 2.15, 1.15).mul(lit).mul(hollow.mul(0.75).add(0.25));
          // Fire shows in the creases, where what is inside comes to the surface, and longest underneath.
          const crease = smoothstep(0.66, 0.24, lump.mul(0.45).add(seen.y.mul(0.32)).add(seen.z.mul(0.23)));
          const low = smoothstep(0.35, -0.7, y.div(f.z)).mul(d.y.lessThan(0.5).select(float(0.32), float(0.1)));
          const hot = heat.mul(crease.mul(1.15).add(0.12).add(low)).sub(smoothstep(0, 9, at.z).mul(0.27)).mul(isDust.oneMinus()).toVar();
          const burning = fire(hot).add(vec3(1, 0.93, 0.8).mul(flash.mul(28)).mul(isDust.oneMinus()));
          const round = blastLight(vec3(at.x, 0, at.y).add(q)).mul(isDust.mul(0.9).add(0.015));
          const c = stuff.mul(sun.add(sky).add(round)).add(burning);
          const step = max(least, depth.mul(0.2)).min(s.mul(16));
          const through = exp(dense.mul(step).div(s.mul(-13)));
          colour.addAssign(c.mul(clear).mul(through.oneMinus()));
          clear.mulAssign(through);
        });
        t.addAssign(max(least, d.x.sub(swell).mul(0.55)));
      });
    });
    return vec4(colour, clear.oneMinus());
  })();
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

/** Burning things flung out of each, some with tails of fire after them. No state is kept: where each is comes from its number and its blast's age. */
const STREAMERS = 46;
const TAIL = 22;
const SPARKS = 700;
export function buildSparks(): THREE.Mesh {
  const each = STREAMERS * TAIL + SPARKS;
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.setIndex(quad.index);
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  const luck = new Float32Array(each * BLASTS * 4);
  const part = new Float32Array(each * BLASTS * 2);
  for (let i = 0; i < each * BLASTS; i++) {
    const n = i % each;
    const head = n < STREAMERS * TAIL;
    if (head && n % TAIL) luck.copyWithin(i * 4, (i - 1) * 4, i * 4);
    else for (let k = 0; k < 4; k++) luck[i * 4 + k] = Math.random();
    part[i * 2] = Math.floor(i / each);
    part[i * 2 + 1] = head ? (n % TAIL) / TAIL : -1;
  }
  g.setAttribute('luck', new THREE.InstancedBufferAttribute(luck, 4));
  g.setAttribute('part', new THREE.InstancedBufferAttribute(part, 2));
  g.instanceCount = each * BLASTS;
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const l = attribute<'vec4'>('luck', 'vec4');
  const p = attribute<'vec2'>('part', 'vec2');
  const own = p.x.toInt();
  const at = spot.element(own);
  const s = size.element(own);
  const isTail = p.y.greaterThanEqual(0);
  // The tail is where the head of it was, a little earlier.
  const age = at.z.sub(isTail.select(p.y.mul(at.z.mul(0.35).min(1.1)), float(0)));
  const round = l.x.mul(Math.PI * 2);
  const up = isTail.select(l.y.mul(1.05).add(0.32), l.y.mul(1.2).add(0.1));
  const speed = isTail.select(l.z.mul(150).add(140), l.z.mul(l.z).mul(190).add(25)).mul(s);
  const drag = isTail.select(float(0.42), float(0.85));
  const thrown = exp(age.mul(drag).negate()).oneMinus().div(drag);
  const place = vec3(at.x, 14, at.y).add(vec3(round.cos().mul(up.cos()), up.sin(), round.sin().mul(up.cos())).mul(speed).mul(thrown)).sub(vec3(0, age.mul(age).mul(isTail.select(float(4.6), float(2.4))), 0));
  const life = isTail.select(l.w.mul(4).add(4), l.w.mul(6).add(1.5));
  const left = age.div(life).oneMinus().clamp(0, 1).mul(age.greaterThan(0).select(float(1), float(0))).mul(smoothstep(-1, 3, place.y));
  const seen = modelViewMatrix.mul(vec4(place, 1));
  // Never so small as to flicker between one dot of the screen and the next.
  const wide = s.mul(isTail.select(p.y.oneMinus().mul(7).add(1.6), l.w.mul(2.2).add(1.6)));
  const shown = max(wide, seen.z.negate().mul(3).div(zoomed).div(1000));
  material.vertexNode = cameraProjectionMatrix.mul(seen.add(vec4(positionGeometry.xy.mul(shown).mul(left.greaterThan(0).select(float(1), float(0))), 0, 0)));
  const strength = varying(left.mul(isTail.select(p.y.oneMinus().pow(1.5).mul(1.1), float(1))).mul(wide.div(shown).pow(1.2))) as Scalar;
  const cool = varying(left.mul(isTail.select(p.y.oneMinus(), float(0.85)))) as Scalar;
  const spotty = smoothstep(1, 0, uv().sub(0.5).length().mul(2));
  material.fragmentNode = vec4(fire(cool.mul(0.7).add(0.32)).mul(strength).mul(spotty.mul(spotty)).mul(2.4), 0);
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** The wall of squeezed air that runs out from each: a bubble of mist, seen where the eye looks along it. */
export function buildFronts(): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  const ball = new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  g.setIndex(ball.index);
  g.setAttribute('position', ball.getAttribute('position'));
  g.instanceCount = BLASTS;
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const at = spot.element(instanceIndex.toInt());
  const wide = at.z.mul(SOUND).add(20);
  material.positionNode = at.z.lessThan(0).or(at.z.greaterThan(3.4)).select(vec3(0, -9999, 0), positionGeometry.mul(wide).add(vec3(at.x, 0, at.y)));
  const out = varying(positionGeometry) as Vec;
  const left = varying(smoothstep(3.4, 0.2, at.z).mul(smoothstep(0, 0.1, at.z))) as Scalar;
  const edge = normalize(out).dot(normalize(positionWorld.sub(cameraPosition))).abs().oneMinus();
  material.opacityNode = edge.pow(5).mul(0.55).add(0.035).mul(left);
  material.colorNode = vec3(1.25, 1.1, 0.98);
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
