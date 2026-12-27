import * as THREE from 'three/webgpu';
import { Break, exp, float, Fn, If, int, interleavedGradientNoise, Loop, max, min, mix, normalize, screenCoordinate, screenUV, smoothstep, texture, texture3D, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { billows } from './billows.ts';
import { CLOUDS, DRIFT } from '../../sim/clouds.ts';
import { blastLight, DAY, DAYWARD, formAt, going, SOUND, spotAt } from './blasts.ts';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;

/** Where the floor of cloud lies, and how high its towers go. She flies at `fly`. */
export { CLOUDS };
/** The mission's clock, for whatever drifts. */
export const time = uniform(0);
const breeze = vec3(DRIFT.x, 0, DRIFT.z).mul(time);

/** The colour of the open sky, looking some way. */
export function openSky(way: Vec): Vec {
  const up = way.y;
  const near = way.dot(DAYWARD).max(0);
  const level = normalize(vec3(way.x, 0.001, way.z)).dot(vec3(DAY.x, 0, DAY.z).normalize()).mul(0.5).add(0.5);
  const low = mix(vec3(0.36, 0.33, 0.47), vec3(1.05, 0.64, 0.34), level.mul(level));
  const high = vec3(0.075, 0.15, 0.36);
  return mix(low, high, smoothstep(-0.02, 0.55, up).pow(0.7))
    .add(vec3(1, 0.62, 0.3).mul(near.pow(9).mul(0.4).add(near.pow(90).mul(0.9))))
    .add(vec3(1, 0.85, 0.6).mul(smoothstep(0.9988, 0.9994, near)).mul(14));
}
/** What the air puts in front of something this far off, and how much. */
export function hazed(seen: Vec, way: Vec, far: Scalar): Vec {
  const thick = exp(far.div(-19000)).oneMinus();
  return mix(seen, openSky(vec3(way.x, 0.015, way.z).normalize()).mul(vec3(0.5, 0.6, 0.85)), thick);
}

/** How much cloud there is over a place, 0 for open sky to 1 for the heart of a tower. In step with src/sim/clouds.ts, which hides her in them. */
const cover = (at: THREE.Node<'vec2'>): Scalar => {
  const p = at.sub(breeze.xz);
  const wide = texture(noiseTexture(), p.div(11000).add(vec2(0.13, 0.4))).level(float(0)).r;
  const patch = texture(noiseTexture(), p.div(5200)).level(float(0)).b;
  return smoothstep(0.43, 0.84, wide.mul(0.6).add(patch.mul(0.4)));
};
/** How much of the sun gets through the clouds to a place on the ground. */
export const shade = (at: Vec): Scalar => smoothstep(0.02, 0.3, cover(at.xz.add(vec2(DAY.x, DAY.z).div(DAY.y).mul(CLOUDS.floor + 100)))).mul(0.55).oneMinus();

/** How thick the cloud is at a place, 0 to 1. `fine` is whether to trouble with the small billows. */
const cloudy = (p: Vec, less: Scalar, fine: boolean): Scalar => {
  const at = p.sub(breeze.mul(1.4));
  const big = texture3D(billows(), at.div(1900), float(0)).r;
  // Edges wander as they go up, or towers would be as straight as curtains.
  const much = cover(p.xz.add(vec2(big, texture3D(billows(), at.div(1500).add(0.37), float(0)).r).sub(0.5).mul(480)));
  const tall = much.mul(much).mul(CLOUDS.top - CLOUDS.floor - 220).add(220);
  const up = p.y.sub(CLOUDS.floor).div(tall);
  // Flat underneath, and rounded over the top.
  const heap = smoothstep(0, 0.1, up).mul(up.max(0).pow(2.4).oneMinus().max(-0.6));
  const mid = texture3D(billows(), at.div(610), float(0)).r;
  const lumps = big.mul(0.55).add(mid.mul(0.45)).sub(0.5);
  const whole = heap.mul(much.mul(0.5).add(0.5)).mul(smoothstep(0, 0.12, much)).mul(less).add(lumps.mul(1.15)).sub(0.4);
  if (!fine) return whole.mul(3).clamp(0, 1);
  const small = texture3D(billows(), at.div(176), float(0)).g;
  return whole.sub(small.oneMinus().mul(0.17)).mul(4).clamp(0, 1);
};

/** What the drawing of the air needs to know of the camera, since it is drawn on a flat sheet. */
export const camera = { at: uniform(new THREE.Vector3()), turn: uniform(new THREE.Matrix4()), flat: uniform(new THREE.Matrix4()), ahead: uniform(new THREE.Vector3()) };
export function setCamera(c: THREE.PerspectiveCamera): void {
  c.updateMatrixWorld();
  camera.at.value.setFromMatrixPosition(c.matrixWorld);
  camera.turn.value.copy(c.matrixWorld);
  camera.flat.value.copy(c.projectionMatrixInverse);
  c.getWorldDirection(camera.ahead.value);
}
/** The way the eye looks through this dot of the screen. */
export const lookOut = (): Vec => {
  const flat = vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), 0.5, 1);
  const seen = camera.flat.mul(flat);
  return normalize(camera.turn.mul(vec4(seen.xyz.div(seen.w), 0)).xyz);
};

/**
 * Everything in the air, drawn on a flat sheet smaller than the screen: the clouds, with the picture of the
 * smoke set in among them at its proper distance. The last number is how much of what is behind is hidden.
 */
export function airNode(smoke: THREE.Texture, solid: Scalar): THREE.Node<'vec4'> {
  return Fn(() => {
    const eye = camera.at;
    const way = lookOut().toVar();
    const burnt = texture(smoke, screenUV).toVar();
    // Which explosion this is the smoke of, and so how far off that is.
    const smoky = float(1e9).toVar();
    const best = float(1e9).toVar();
    Loop({ start: int(0), end: going, type: 'int', condition: '<' }, ({ i }) => {
      const [s, f] = [spotAt(i), formAt(i)];
      const to = vec3(s.x, f.x.mul(0.7), s.y).sub(eye).toVar();
      const along = to.dot(way).toVar();
      const aside = to.sub(way.mul(along)).length().div(f.y.add(f.z));
      If(aside.lessThan(best), () => {
        best.assign(aside);
        smoky.assign(along.max(1));
      });
    });

    // Only between the floor and the tops is there anything to look for.
    const down = way.y.abs().max(0.0002).mul(way.y.lessThan(0).select(float(-1), float(1)));
    const a = float(CLOUDS.floor - 30).sub(eye.y).div(down);
    const b = float(CLOUDS.top).sub(eye.y).div(down);
    const from = min(a, b).max(0);
    const to = max(a, b).max(0).min(solid).min(21000).toVar();
    const jitter = interleavedGradientNoise(screenCoordinate).toVar();
    const t = from.toVar();
    const colour = vec3(0).toVar();
    const clear = float(1).toVar();
    const mixed = float(0).toVar();
    // Clouds are bright towards the sun, and brightest at their edges.
    const facing = way.dot(DAYWARD);
    const shine = facing.mul(0.5).add(0.5).pow(6).mul(1.5).add(facing.max(0).pow(40).mul(2.6)).add(0.72).toVar();
    // Short steps close to, or a cloud she is in comes out in rings, and longer ones the further off it is.
    const stepped = (t: Scalar) => t.mul(0.056).clamp(15, 420);
    t.addAssign(stepped(t).mul(jitter));
    Loop(96, () => {
      If(t.greaterThan(to).or(clear.lessThan(0.012)), () => { Break(); });
      If(mixed.lessThan(0.5).and(t.greaterThan(smoky)), () => {
        mixed.assign(1);
        colour.addAssign(burnt.rgb.mul(clear));
        clear.mulAssign(burnt.a.oneMinus());
      });
      const p = eye.add(way.mul(t)).toVar();
      const stride = stepped(t).toVar();
      // How much explosions have left of it.
      const left = float(1).toVar();
      // Each explosion blows a hole in the floor of cloud, and heaps it up round the edge.
      Loop({ start: int(0), end: going, type: 'int', condition: '<' }, ({ i }) => {
        const s = spotAt(i);
        const wide = smoothstep(2.6, 13, s.z).mul(560).add(1);
        const off = p.xz.sub(s.xy).length().div(wide);
        left.mulAssign(mix(float(1), smoothstep(0.62, 1.12, off).add(smoothstep(0.75, 1.1, off).mul(smoothstep(1.7, 1.1, off)).mul(0.28)), smoothstep(2.6, 4.5, s.z)));
      });
      If(smoothstep(0, 0.01, cover(p.xz)).add(cover(p.xz.add(260))).add(cover(p.xz.sub(260))).lessThan(0.01).or(left.lessThan(0.01)), () => { t.addAssign(stride.mul(1.5)); }).Else(() => {
        const dense = cloudy(p, left, true).toVar();
        If(dense.greaterThan(0.008), () => {
          // How much cloud is between here and the sun.
          const over = float(0).toVar();
          for (const far of [55, 160, 380]) {
            const q = p.add(DAYWARD.mul(far));
            over.addAssign(cloudy(q, left, false).mul(far));
          }
          const beam = exp(over.div(-95)).mul(0.92).add(exp(over.div(-430)).mul(0.16));
          const powder = exp(dense.mul(-3.4)).oneMinus().mul(0.62).add(0.38);
          const height = p.y.sub(CLOUDS.floor).div(900).clamp(0, 1);
          const sky = mix(vec3(0.15, 0.125, 0.23), vec3(0.24, 0.3, 0.55), height.pow(0.6));
          const bang = blastLight(p).mul(0.42);
          const lit = vec3(2.3, 1.45, 0.82).mul(beam).mul(powder).mul(shine).add(sky).add(bang);
          const seen = hazed(lit, way, t.mul(0.8));
          const through = exp(dense.mul(stride).div(-62));
          colour.addAssign(seen.mul(clear).mul(through.oneMinus()));
          clear.mulAssign(through);
        });
        t.addAssign(stride);
      });
    });
    If(mixed.lessThan(0.5), () => {
      colour.addAssign(burnt.rgb.mul(clear));
      clear.mulAssign(burnt.a.oneMinus());
    });
    return vec4(colour, clear.oneMinus());
  })() as THREE.Node<'vec4'>;
}

/** How far the wall of air from each explosion bends the view, over a place on the ground. Its direction is out from the blast, on the screen. */
export const ripple = (ground: Vec): Scalar => Fn(() => {
  const total = float(0).toVar();
  Loop({ start: int(0), end: going, type: 'int', condition: '<' }, ({ i }) => {
    const s = spotAt(i);
    const off = ground.sub(vec3(s.x, 0, s.y)).length().sub(s.z.mul(SOUND).add(20)).div(38);
    total.addAssign(off.mul(exp(off.mul(off).negate())).mul(smoothstep(3.6, 0.4, s.z)).mul(smoothstep(0, 0.12, s.z)));
  });
  return total;
})() as Scalar;

/** The whole sky, behind everything. */
export function buildOpenSky(): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  // Thin stuff, miles above anything, drawn out by a wind that nobody down here has met.
  const way = lookOut();
  const over = way.xz.div(way.y.max(0.04)).add(breeze.xz.div(9000));
  const [combed, torn] = [texture(noiseTexture(), vec2(over.x.mul(0.05).add(over.y.mul(0.02)), over.y.mul(0.21))), texture(noiseTexture(), over.mul(0.035))];
  const wisps = smoothstep(0.42, 0.95, combed.r.mul(0.6).add(torn.b.mul(0.55))).mul(smoothstep(0.05, 0.3, way.y)).mul(0.5);
  material.colorNode = mix(openSky(way), vec3(1.15, 0.84, 0.66).add(vec3(1, 0.6, 0.3).mul(way.dot(DAYWARD).max(0).pow(6).mul(0.8))), wisps);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), material);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}
