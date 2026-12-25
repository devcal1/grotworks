import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, exp, float, length, normalLocal, normalView, positionLocal, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Level } from '../../sim/level.ts';
import type { Assets } from './assets.ts';

const WARM = '#ffc083';
/** Length of the rope `hang_0` was made for. */
const HANG_0_ROPE = 0.72;

/** A hanging lantern that sways and flickers. Live ones cast moving shadows; they are costly. */
export class Lantern {
  readonly group = new THREE.Group();
  readonly light: THREE.PointLight;
  /** Where the flame is, in the room. */
  readonly flame = new THREE.Vector3();
  /** Current brightness, around 1. */
  flicker = 1;
  /** When its shadows were last redrawn. */
  shaded = -Infinity;
  private readonly glow = uniform(1);
  private readonly power: number;
  private readonly rope: number;
  private readonly live: boolean;

  constructor(at: Level['fittings']['lanterns'][number], index: number, assets: Assets, painted: THREE.Material) {
    this.power = at.power ?? (at.live ? 15 : index < 3 ? 5 : 6);
    this.live = at.live;
    this.rope = at.rope;
    this.group.position.set(at.x, at.y, at.z);
    // The helm's have chains made to measure; the others stretch one of those.
    const made = assets.props.get(`hang_${index}`);
    const chain = made ?? assets.props.get('hang_0')!;
    const hang = new THREE.Mesh(chain, painted);
    if (!made) {
      chain.computeBoundingBox();
      const long = -chain.boundingBox!.min.y;
      hang.scale.y = (long - (HANG_0_ROPE - at.rope)) / long;
    }
    const cage = new THREE.Mesh(assets.props.get('lantern')!, cageMaterial(this.glow, at.tint));
    cage.position.y = -at.rope;
    cage.rotation.y = index * 2.1;
    cage.castShadow = hang.castShadow = at.live;

    // A teardrop flame, white-hot low down and orange at the tip.
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    const height = smoothstep(-0.03, 0.075, positionLocal.y);
    const core = normalView.z.clamp(0, 1);
    material.colorNode = vec3(1, float(0.72).sub(height.mul(0.42)), float(0.34).sub(height.mul(0.3))).mul(core.mul(14).add(8)).mul(this.glow);
    if (at.tint) material.colorNode = color(at.tint).mul(core.mul(9).add(5)).mul(this.glow);
    const profile = [[0, -0.035], [0.017, -0.03], [0.026, -0.012], [0.024, 0.01], [0.013, 0.042], [0.004, 0.07], [0, 0.082]];
    const flame = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 12), material);
    flame.position.y = -at.rope;
    this.flameShape = flame;

    this.light = new THREE.PointLight(at.tint ?? WARM, this.power, 11, 2);
    this.light.position.y = -at.rope;
    if (at.live) {
      this.light.castShadow = true;
      this.light.shadow.mapSize.set(1024, 1024);
      this.light.shadow.camera.near = 0.04;
      this.light.shadow.camera.far = 12;
      this.light.shadow.bias = -0.002;
      this.light.shadow.normalBias = 0.02;
      this.light.shadow.radius = 2.5;
      // The view decides when; see `shade` there.
      this.light.shadow.autoUpdate = false;
    }
    // A soft glow in the damp air about it.
    const haze = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const r = length(positionLocal.xy).mul(2);
    haze.colorNode = color(at.tint ?? '#ffb878').mul(exp(r.mul(r).mul(-5)).sub(0.0068).max(0)).mul(0.13).mul(this.glow).mul(smoothstep(0.2, 1, length(positionWorld.sub(cameraPosition))));
    const halo = new THREE.Sprite(haze as unknown as THREE.SpriteMaterial);
    halo.scale.setScalar(at.live ? 1.3 : 1);
    halo.position.y = -at.rope;
    halo.renderOrder = 9;
    this.group.add(hang, cage, flame, halo, this.light);
    this.phase = at.x * 3.7;
  }
  private readonly flameShape: THREE.Mesh;
  private readonly phase: number;

  /** `air` is 1 while flames have plenty to burn, and 0 when the tank is empty. `current` is how well they are fed otherwise: without it they only glimmer. */
  update(time: number, air = 1, swing = { x: 0, z: 0 }, current = 1): void {
    const t = time + this.phase;
    const sway = this.live ? 1 : 0.35;
    this.group.rotation.x = (Math.sin(t * 1.1) * 0.05 + Math.sin(t * 0.37) * 0.03) * sway + swing.x * 1.6;
    this.group.rotation.z = Math.sin(t * 0.83 + 1) * 0.07 * sway + swing.z * 1.6;
    this.flicker = 1 + Math.sin(t * 9.1) * 0.03 + Math.sin(t * 14.7 + 2) * 0.025 + Math.sin(t * 3.3) * 0.035;
    if (air < 1) {
      // Starved flames shrink, and gutter.
      const gutter = Math.max(0, Math.sin(t * 5.3) * Math.sin(t * 1.9 + 1)) * (1 - air) * 0.35;
      this.flicker *= 0.3 + 0.7 * air - gutter * (0.4 + 0.6 * air);
    }
    this.flicker *= 0.07 + 0.93 * current;
    this.light.intensity = this.power * this.flicker;
    this.glow.value = this.flicker;
    this.flameShape.scale.set(1, Math.max(0.35, 1 + (this.flicker - 1) * (air < 1 || current < 1 ? 0.9 : 3)), 1);
    this.flameShape.rotation.z = -this.group.rotation.z * 1.5;
    this.flame.set(0, -this.rope, 0).applyEuler(this.group.rotation).add(this.group.position);
  }
}

/**
 * The cage is so close to the flame that real lighting burns it out to white. Instead its
 * inside glows warmly and its outside stays dark iron.
 */
export function cageMaterial(glow: THREE.UniformNode<'float', number>, tint?: string): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  const paint = attribute<'vec4'>('_tint', 'vec4');
  const inward = normalLocal.dot(positionLocal.normalize().negate());
  const lit = smoothstep(-0.35, 0.9, inward).mul(2.6).add(0.12).mul(glow);
  const edge = paint.w.mul(0.05);
  material.colorNode = paint.xyz.mul(paint.xyz).add(edge).mul(vec3(...(tint ? new THREE.Color(tint).toArray() : [1, 0.6, 0.3] as const))).mul(lit);
  return material;
}
