import * as THREE from 'three/webgpu';
import { cameraFar, cameraNear, cameraPosition, exp, float, Fn, length, Loop, pass, perspectiveDepthToViewZ, positionLocal, positionView, positionWorld, screenCoordinate, screenUV, smoothstep, uniform, vec3, vec4, viewportDepthTexture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { type Pose, toWorld } from '../../sim/diving.ts';
import { HULL } from '../../sim/hull.ts';
import type { Player } from '../../sim/world.ts';
import { Bubbles } from './bubbles.ts';
import { Specks } from './drifters.ts';
import { grade } from './grade.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { daylight, openSea, seaFog, setWater, shafts, worldly } from './sea.ts';
import type { Seabed } from './seabed.ts';

const LAMP = '#ffbe7c';

/** How far away what has been drawn already is. One node for all: each would copy the whole depth buffer again. */
const drawn = viewportDepthTexture();

/** A lantern's glow in the water round it, and how strong it is. */
export function glowing(tint = new THREE.Color(1, 0.62, 0.28), fades = 0.03): { glow: THREE.Sprite; strength: THREE.UniformNode<'float', number> } {
  const strength = uniform(0);
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false });
  // The haze is a ball, not the flat card that draws it, so things show through as much of it as they stand in.
  const behind = smoothstep(-0.6, 0.6, positionView.z.sub(perspectiveDepthToViewZ(drawn.sample(screenUV).r, cameraNear, cameraFar)));
  const r = length(positionLocal.xy).mul(2);
  const far = length(positionWorld.sub(cameraPosition));
  m.colorNode = vec3(tint.r, tint.g, tint.b).mul(exp(r.mul(-5.5)).sub(exp(-5.5)).max(0)).mul(strength).mul(exp(far.mul(-fades))).mul(smoothstep(0.8, 2.5, far)).mul(behind);
  const glow = new THREE.Sprite(m as unknown as THREE.SpriteMaterial);
  glow.scale.setScalar(4);
  glow.renderOrder = 7;
  return { glow, strength };
}

/**
 * The open sea about a vessel, as its own scene: the water, its light, the divers' lamps and the sea bed.
 * It keeps the vessel's coordinates, so the vessel stands still at the origin and the world is moved past
 * it; `world` holds whatever belongs to the world.
 */
export abstract class Depths {
  readonly scene = new THREE.Scene();
  readonly bubbles = new Bubbles();
  protected readonly world = new THREE.Group();
  private readonly seabed: Seabed;
  private readonly specks = new Specks();
  private readonly sky: THREE.Mesh;
  private readonly sun = new THREE.DirectionalLight('#a9ecdc', 1);
  private readonly air = new THREE.HemisphereLight('#6fb9c4', '#1a2438', 1);
  /** One for each suit: the light a diver carries, and the glow round it in the water. */
  private readonly lamps: { light: THREE.PointLight; glow: THREE.Sprite; strength: THREE.UniformNode<'float', number> }[];
  private readonly pipeline: THREE.RenderPipeline;
  readonly look: THREE.PassNode;
  private readonly inverse = uniform(new THREE.Matrix4());
  private readonly stand = uniform(new THREE.Matrix4());
  protected readonly eye = new THREE.Vector3();
  private readonly from = uniform(this.eye);

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, seabed: Seabed, suits: number) {
    this.seabed = seabed;
    const water = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false });
    water.colorNode = openSea(positionWorld.sub(cameraPosition).normalize());
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 20), water);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.fogNode = seaFog;
    this.sun.position.set(-0.42, 1, -0.2);
    this.lamps = Array.from({ length: suits }, () => {
      const light = new THREE.PointLight(LAMP, 0, 22, 1);
      const { glow, strength } = glowing();
      this.scene.add(light, glow);
      return { light, glow, strength };
    });
    this.world.add(this.seabed.group, this.bubbles.mesh);
    this.scene.add(this.sky, this.sun, this.air, this.world, this.specks.mesh);

    // Light from the waves, gathered up along each line of sight until it meets something.
    const view = this.look = pass(this.scene, camera);
    const picture = view.getTextureNode();
    const seen = picture.sample(throughGlass());
    const depth = view.getViewZNode();
    const beams = Fn(() => {
      const flat = vec4(screenUV.x.mul(2).sub(1), screenUV.y.oneMinus().mul(2).sub(1), 0.5, 1);
      const ray = this.inverse.mul(flat).toVar();
      const forward = ray.xyz.div(ray.w).toVar();
      const way = this.stand.mul(vec4(forward.normalize(), 0)).xyz.toVar();
      const reach = depth.negate().div(forward.normalize().z.negate().max(0.05)).min(26).toVar();
      // Here the camera is the one that draws the finished picture, so the diver's eye is passed in.
      const start = this.from.toVar();
      const swing = worldly(way).sub(worldly(vec3(0))).toVar();
      const jitter = screenCoordinate.x.mul(12.9898).add(screenCoordinate.y.mul(78.233)).sin().mul(43758.545).fract();
      const total = float(0).toVar();
      const STEPS = 20;
      Loop(STEPS, ({ i }) => {
        const along = float(i).add(jitter).div(STEPS).mul(reach).toVar();
        const p = start.add(swing.mul(along)).toVar();
        total.addAssign(shafts(p).mul(exp(p.y.div(24))).mul(exp(along.mul(-0.075))).mul(smoothstep(0.4, 3, along)));
      });
      // Pushed apart, so that they read as beams and not as haze.
      return total.div(STEPS).mul(5).min(1.2).pow(1.8);
    })();
    this.pipeline = new THREE.RenderPipeline(renderer);
    const lit = vec4(seen.rgb.add(vec3(0.42, 0.86, 0.72).mul(beams).mul(0.1).mul(daylight)), 1);
    this.pipeline.outputNode = grade(wearHelmet(lit.add(bloom(picture, 0.45, 0.75, 1)).rgb));
  }

  /** Put the water and the world about a vessel that is here. `light` is how much gets into the sea at all, by day 1. */
  protected surround(craft: Pose, divers: Player[], camera: THREE.PerspectiveCamera, lampAt: (p: Player) => THREE.Vector3, light: number, time: number, dt: number): void {
    this.eye.copy(toWorld(craft, camera.position) as THREE.Vector3);
    setWater(craft, this.eye.y, time, dt, light);
    // Turning the world about the vessel's middle is the same as turning the vessel in the world.
    this.world.rotation.y = craft.heading;
    this.world.position.set(-craft.x, -craft.y, -craft.z).applyAxisAngle(UP, craft.heading).y += HULL.axis;
    this.sky.position.copy(camera.position);
    this.sun.position.set(-0.42, 1, -0.2).applyAxisAngle(UP, craft.heading).multiplyScalar(20);
    const day = daylight.value;
    this.sun.intensity = 3.4 * day ** 1.5;
    this.air.intensity = 0.14 + 1.5 * day;
    this.air.color.set('#3a4a9a').lerp(BRIGHT, Math.min(1, day));
    this.seabed.update(this.eye);
    this.bubbles.update(time, dt);
    let own = 0;
    for (const [i, lamp] of this.lamps.entries()) {
      const p = divers.find((d) => d.suit === i && d.lamp && !d.dead && d.out);
      const shine = p ? 1 + Math.sin(time * 9.1 + i) * 0.03 + Math.sin(time * 3.3) * 0.04 : 0;
      lamp.light.intensity = shine * 6;
      lamp.strength.value = shine * 0.6;
      if (!p) continue;
      lamp.light.position.copy(lampAt(p));
      lamp.glow.position.copy(lamp.light.position);
      // Our own would only fog the glass.
      if (lamp.light.position.distanceTo(camera.position) > 1.6) continue;
      own = shine;
      lamp.strength.value = 0;
    }
    this.specks.update(this.eye, craft.heading, own);
    this.inverse.value.copy(camera.projectionMatrixInverse);
    camera.updateMatrixWorld();
    this.stand.value.copy(camera.matrixWorld);
  }

  /** Let breath go from a mouth, given in the vessel's coordinates. */
  breathe(craft: Pose, mouth: { x: number; y: number; z: number }, count: number, spread?: number): void {
    const at = toWorld(craft, mouth);
    this.bubbles.blow(at, Math.min(-0.05, at.y + 7), count, spread);
  }

  render(): void {
    this.pipeline.render();
  }
}
const UP = new THREE.Vector3(0, 1, 0);
const BRIGHT = new THREE.Color('#7fd0cc');
