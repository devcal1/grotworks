import * as THREE from 'three/webgpu';
import { color, float, mix, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { type Flash, lightning, WAVES } from '../../sim/ocean.ts';
import type { Ship } from '../../sim/race.ts';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;

/** The weather as every part of the picture sees it, all from one moment of the ship's state. */
export const storm = uniform(0);
export const clock = uniform(0);
/** How bright the sky is lit by lightning, and the way it lies, level. */
export const flash = uniform(0);
const flashWay = uniform(new THREE.Vector3(1, 0, 0));
/** The low sun, and at night whatever light gets through the cloud. In the sea's own directions. */
export const SUN = new THREE.Vector3(0.62, 0.2, -0.62).normalize();
/** The same for shaders. */
export const SUNWARD = vec3(SUN.x, SUN.y, SUN.z);
const LEVEL_SUN = new THREE.Vector2(SUN.x, SUN.z).normalize();
/** The way the wind blows: with the longest waves. */
export const WIND = new THREE.Vector3(WAVES[0]!.x, 0, WAVES[0]!.z);

/** The lightning now, once the uniforms are set from it. */
export function setWeather(ship: Ship): Flash | null {
  storm.value = ship.storm;
  clock.value = ship.clock;
  const struck = lightning(ship.clock, ship.storm);
  flash.value = struck?.bright ?? 0;
  if (struck) flashWay.value.set(Math.cos(struck.way), 0, Math.sin(struck.way));
  return struck;
}

/** Colours of the sky, fair and foul. */
const GLOW = color('#d08c62');
const DUSK = color('#33456e');
const MURK = color('#46565c');
const NIGHT = color('#0c1218');

/** What colour the sky is, looking some way. `blurred` is for its reflection, which has no fine cloud in it. */
export function sky(way: Vec, blurred = false): Vec {
  const up = way.y.max(0);
  const side = way.xz.div(way.xz.length().max(0.001));
  // Cloud on a flat ceiling, drawn out towards the horizon.
  const at = way.xz.div(up.add(0.16));
  const drift = vec2(WIND.x, WIND.z).mul(clock.mul(mix(0.0012, 0.006, storm)));
  const broad = texture(noiseTexture(), at.mul(0.055).sub(drift)).level(float(blurred ? 3 : 0)).r;
  const ragged = texture(noiseTexture(), at.mul(vec2(0.19, 0.15)).sub(drift.mul(2.3))).level(float(0)).b;
  const cloud = blurred ? broad : broad.mul(0.66).add(ragged.mul(0.34));

  const sunward = side.dot(vec2(LEVEL_SUN.x, LEVEL_SUN.y)).max(0);
  const fair = mix(mix(GLOW, color('#93708a'), sunward.oneMinus().mul(0.75)), DUSK, smoothstep(-0.03, 0.5, up)).mul(0.62)
    .add(vec3(1, 0.5, 0.22).mul(way.dot(SUNWARD).max(0).pow(18)).mul(0.42))
    .add(vec3(1, 0.72, 0.42).mul(smoothstep(0.9988, 0.9995, way.dot(SUNWARD))).mul(blurred ? 0 : 5))
    .add(vec3(0.75, 0.36, 0.26).mul(smoothstep(0.5, 0.8, cloud)).mul(smoothstep(0, 0.14, up)).mul(sunward.mul(0.7).add(0.15)).mul(0.55));
  const foul = mix(MURK, NIGHT, smoothstep(-0.05, 0.42, up)).mul(mix(0.35, 1.75, smoothstep(0.25, 0.75, cloud))).mul(0.5);
  // Lightning lights the clouds from within, most of all where it is.
  const near = side.dot(flashWay.xz).mul(0.5).add(0.5).pow(5);
  const lit = vec3(0.62, 0.72, 1).mul(flash).mul(cloud.mul(cloud).mul(1.5).add(0.05)).mul(near.mul(1.05).add(0.16));
  return mix(fair, foul, smoothstep(0, 0.75, storm)).add(lit);
}

/** How much of the sky's own colour the air puts between the eye and something this far off. */
export function haze(far: Scalar): Scalar {
  return far.div(mix(420, 135, storm)).negate().exp().oneMinus().max(smoothstep(420, 660, far));
}

/** The sky itself, which goes wherever the eye does. `sight` is the way from the eye, in the sea's directions. */
export function buildSky(sight: Vec): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  material.colorNode = sky(sight);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(720, 48, 32), material);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

/** A fork of lightning, crooked in a new way each time. */
export class Bolt {
  readonly mesh: THREE.Mesh;
  private readonly bright = uniform(0);
  private struck = -1;
  private static readonly PARTS = 44;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Bolt.PARTS * 18), 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    material.colorNode = vec3(0.75, 0.84, 1).mul(this.bright).mul(9);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(flash: Flash | null): void {
    this.mesh.visible = !!flash && flash.bright > 0.04;
    if (!flash) return;
    this.bright.value = flash.bright;
    if (flash.id === this.struck) return;
    this.struck = flash.id;
    const at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    // Crooked for the look of it only, so it need not be the same for everyone.
    const across = new THREE.Vector3(-Math.sin(flash.way), 0, Math.cos(flash.way));
    const out = new THREE.Vector3(Math.cos(flash.way), 0, Math.sin(flash.way)).multiplyScalar(flash.far);
    const spot = (aside: number, y: number) => out.clone().addScaledVector(across, aside).setY(y);
    let n = 0;
    const piece = (a: THREE.Vector3, b: THREE.Vector3, w0: number, w1: number) => {
      const corners = [a.clone().addScaledVector(across, -w0), a.clone().addScaledVector(across, w0), b.clone().addScaledVector(across, w1), b.clone().addScaledVector(across, -w1)];
      for (const i of [0, 1, 2, 0, 2, 3]) at.setXYZ(n++, corners[i]!.x, corners[i]!.y, corners[i]!.z);
    };
    const wide = flash.far * 0.0022;
    const run = (aside: number, y: number, steps: number, lean: number, w: number, forks: boolean) => {
      const drop = y / steps;
      for (let i = 0; i < steps && y > 0 && n < Bolt.PARTS * 6; i++) {
        const [wasAside, wasY] = [aside, y];
        aside += (Math.random() - 0.5) * drop * 1.5 + lean * drop;
        y -= drop * (forks ? 1 : 0.75);
        const thin = w * (1 - (i / steps) * (forks ? 0.35 : 0.9));
        piece(spot(wasAside, wasY), spot(aside, y), thin, thin);
        if (forks && i > 2 && Math.random() < 0.3) run(aside, y, 7, Math.random() < 0.5 ? -0.9 : 0.9, thin * 0.5, false);
      }
    };
    at.array.fill(0);
    run(0, 60 + flash.far * 0.42, 17, 0, wide, true);
    at.needsUpdate = true;
  }
}
