import * as THREE from 'three/webgpu';
import {
  cameraFar, cameraNear, cameraPosition, color, exp, float, Fn, fract, length, max, mix, perspectiveDepthToViewZ,
  positionView, positionWorld, screenUV, sin, smoothstep, texture, uniform, vec2, vec3, viewportDepthTexture, viewportSharedTexture,
} from 'three/tsl';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Pair = THREE.Node<'vec2'>;

/** Where drips land, as fractions of the pool, with their own rhythm (seconds). */
const DRIPS = [[0.3, 0.32, 2.7], [0.72, 0.6, 3.9]] as const;

/** Standing floodwater: murky teal, with painted ripples and torn foam wherever it meets something. */
export class Flood {
  readonly mesh: THREE.Mesh;
  private readonly time = uniform(0);
  private readonly lamps = [0, 1].map(() => ({ at: uniform(new THREE.Vector3(0, 9, 0)), strength: uniform(0) }));

  constructor(area: { x0: number; z0: number; x1: number; z1: number; y: number }) {
    const wide = area.x1 - area.x0;
    const deep = area.z1 - area.z0;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2), this.water(area));
    this.mesh.position.set((area.x0 + area.x1) / 2, area.y, (area.z0 + area.z1) / 2);
    this.mesh.renderOrder = 5;
  }

  /** Height of the surface, so rising water only has to set this. */
  set level(y: number) {
    this.mesh.position.y = y;
  }

  update(time: number): void {
    this.time.value = time;
  }

  /** A nearby flame that glints on the water. `strength` is 1 at normal brightness. Two lamps at most. */
  setLamp(position: THREE.Vector3, strength: number, which: 0 | 1 = 0): void {
    this.lamps[which]!.at.value.copy(position);
    this.lamps[which]!.strength.value = strength;
  }

  private water(area: { x0: number; z0: number; x1: number; z1: number }): THREE.Material {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const noise = noiseTexture();
    const time = this.time;
    const flat = positionWorld.xz;

    const height = (p: Pair): Scalar => {
      const slow = texture(noise, p.mul(vec2(0.11, 0.13)).add(vec2(time.mul(0.011), time.mul(0.007)))).r;
      const ripple = texture(noise, p.mul(vec2(0.24, 0.2)).add(slow.mul(0.1)).add(vec2(time.mul(-0.011), time.mul(0.013)))).r;
      let h: Scalar = slow.mul(0.7).add(ripple.mul(0.24));
      for (const [fx, fz, every] of DRIPS) {
        const at = vec2(area.x0 + (area.x1 - area.x0) * fx, area.z0 + (area.z1 - area.z0) * fz);
        const age = fract(time.div(every).add(fx));
        const away = length(p.sub(at)).sub(age.mul(every * 0.34));
        const ring = sin(away.mul(52)).mul(exp(away.mul(away).mul(-160)));
        h = h.add(ring.mul(age.oneMinus().pow(1.6)).mul(0.05));
      }
      return h;
    };

    const surface = Fn(() => {
      const view = positionWorld.sub(cameraPosition).normalize().toVar();
      const stretch = positionWorld.distance(cameraPosition).div(positionView.z.negate()).toVar();
      const here = height(flat).toVar();
      const slope = vec2(height(flat.add(vec2(0.018, 0))).sub(here), height(flat.add(vec2(0, 0.018))).sub(here)).div(0.018).toVar();
      const normal = vec3(slope.x.mul(-0.11), 1, slope.y.mul(-0.11)).normalize().toVar();

      // How much water the eye looks through, straight ahead and then bent by the ripples.
      // One node sampled twice: each separate depth node would copy the whole depth buffer again.
      const depth = viewportDepthTexture();
      const reach = (uv: Pair): Scalar =>
        positionView.z.sub(perspectiveDepthToViewZ(depth.sample(uv).r, cameraNear, cameraFar)).mul(stretch);
      const straight = reach(screenUV).toVar();
      const bend = normal.xz.mul(smoothstep(0, 0.5, straight)).mul(0.13).div(max(positionView.z.negate(), 1));
      const bentUV = screenUV.add(bend).toVar();
      const bent = reach(bentUV).toVar();
      const inFront = bent.lessThan(0.01);
      const through = inFront.select(straight, bent).max(0).toVar();
      const below = viewportSharedTexture(inFront.select(screenUV, bentUV)).rgb;

      const steep = view.y.negate().max(0.05).toVar();
      const murk = exp(through.mul(steep.mul(1.9).add(0.7)).negate()).oneMinus().toVar();

      // Body colour, in a few loose tones as if laid down with a wide brush.
      const patch = texture(noise, flat.mul(vec2(0.07, 0.11)).add(slope.mul(0.01)).add(vec2(time.mul(0.003), 0))).r;
      const tone = smoothstep(0.38, 0.62, patch);
      let lit: THREE.Node<'vec3'> = vec3(0.16, 0.15, 0.24);
      let glint: THREE.Node<'vec3'> = vec3(0);
      const mirror = view.reflect(normal).toVar();
      const facing = vec2(view.x, view.z).normalize().toVar();
      const strokes = vec2(flat.dot(vec2(facing.y.negate(), facing.x)), flat.dot(facing));
      const broken = texture(noise, strokes.mul(vec2(0.42, 0.8)).add(slope.mul(0.05)).add(vec2(time.mul(0.009), time.mul(-0.012)))).a.toVar();
      for (const { at, strength } of this.lamps) {
        const to = at.sub(positionWorld);
        const far = length(to);
        const glow = strength.div(far.mul(far).mul(0.35).add(1));
        lit = lit.add(vec3(1.0, 0.72, 0.46).mul(glow));
        // The flame's reflection: long towards the eye, narrow across it, broken into loose strokes.
        const way = to.normalize().toVar();
        const miss = mirror.sub(way).toVar();
        const across = miss.dot(vec3(way.z.negate(), 0, way.x).normalize());
        const along = max(miss.dot(miss).sub(across.mul(across)), 0);
        const near = exp(across.mul(across).mul(90).add(along.mul(2.6)).negate());
        const streak = smoothstep(0.5, 0.62, near.mul(0.62).add(broken.mul(0.55)).sub(0.2)).mul(near);
        glint = glint.add(color('#ff9d4d').mul(streak.mul(0.75).add(near.mul(0.05))).mul(glow));
      }
      const deep = mix(color('#052a31'), color('#0e4c49'), tone).mul(lit);
      const thin = below.mul(mix(vec3(0.62, 0.95, 0.9), vec3(0.12, 0.5, 0.5), murk));
      let paint: THREE.Node<'vec3'> = mix(thin, deep, murk);

      // Dim air reflected at shallow angles: purple gloom, teal in the troughs.
      const graze = view.dot(normal).add(1).clamp(0, 1).pow(3);
      const sky = mix(color('#0e2b31'), color('#2c2842'), smoothstep(-0.5, 0.6, slope.x.add(slope.y)));
      paint = mix(paint, sky.mul(lit.add(0.12)), graze.mul(0.6)).add(glint);

      // A few loose strokes of paler teal, only where the swell lifts.
      const dab = texture(noise, flat.mul(vec2(0.16, 0.2)).add(slope.mul(0.03)).add(vec2(time.mul(0.006), time.mul(0.002)))).a;
      const stroke = smoothstep(0.7, 0.75, dab).mul(smoothstep(0.9, 0.8, dab)).mul(smoothstep(0.35, 0.6, patch));
      paint = paint.add(lit.mul(color('#2a7f7a')).mul(stroke).mul(0.3));

      // Foam: a torn line against anything solid, a fainter one further out, and drifting scraps.
      const lace = texture(noise, flat.mul(0.55).add(slope.mul(0.01)).add(vec2(time.mul(0.006), time.mul(-0.004))));
      const ragged = lace.b.mul(0.6).add(lace.g.mul(0.4)).toVar();
      const lap = sin(time.mul(1.1).add(lace.r.mul(9))).mul(0.012);
      // Measured downwards as well as ahead, so a step lying just under the surface stays clear.
      const edge = max(straight.mul(0.55), straight.mul(steep).mul(1.9)).add(lap).toVar();
      const hug = smoothstep(0.0, 0.01, ragged.sub(0.3).mul(0.055).sub(edge));
      const fine = texture(noise, flat.mul(0.42).add(slope.mul(0.015)).add(vec2(time.mul(-0.003), time.mul(0.004)))).b;
      // Contour lines of drifting clouds: thin, curling and never closed for long.
      const curl = smoothstep(0.045, 0.012, fine.sub(0.5).abs());
      const threads = curl.mul(smoothstep(0.24, 0.05, edge)).mul(smoothstep(0.35, 0.6, lace.b));
      const drift = texture(noise, flat.mul(0.16).add(vec2(time.mul(0.005), time.mul(0.003)))).r;
      const scraps = curl.mul(smoothstep(0.5, 0.7, lace.b)).mul(smoothstep(0.6, 0.78, drift));
      const foam = max(hug.mul(0.7), max(threads.mul(0.5), scraps.mul(0.25))).mul(ragged.mul(0.5).add(0.6));
      return mix(paint, lit.mul(0.85).add(vec3(0.03, 0.05, 0.06)).mul(color('#a9cfc4')), foam.clamp(0, 1));
    });
    material.colorNode = surface();
    material.opacityNode = float(1);
    return material;
  }
}
