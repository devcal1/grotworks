import * as THREE from 'three/webgpu';
import type { Player } from '../../sim/world.ts';

/** Four looks told apart by skin, cloth and ears. */
const LOOKS = [
  { skin: '#7fa636', cloth: '#b3402c', ear: 1.0, droop: 0.15 },
  { skin: '#4f9a78', cloth: '#d79a2b', ear: 1.3, droop: -0.2 },
  { skin: '#b59a3c', cloth: '#3f74a8', ear: 0.8, droop: 0.5 },
  { skin: '#8a6aa0', cloth: '#5d8a3c', ear: 1.15, droop: -0.45 },
];

/** Smoothly approach a value regardless of frame rate. */
const ease = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/** A stand-in goblin made of simple shapes. Stage 3 replaces it with a rigged model. */
export class Goblin {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private readonly ears: THREE.Group[] = [];
  private readonly lids: THREE.Mesh[] = [];
  private readonly droop: number;
  private stride = 0;
  private squat = 0;
  private sleep = 0;
  private swing = 0;
  private air = 0;

  constructor(look: number) {
    const { skin, cloth, ear, droop } = LOOKS[look % LOOKS.length]!;
    this.droop = droop;
    const paint = (color: string, roughness = 0.75) => new THREE.MeshStandardNodeMaterial({ color, roughness });
    const skinned = paint(skin, 0.6);
    const clothed = paint(cloth, 0.9);
    const leather = paint('#3a241a', 0.7);
    const shirt = paint('#b9a083', 0.95);
    const put = (parent: THREE.Object3D, shape: THREE.BufferGeometry, material: THREE.Material, at: number[], scale = [1, 1, 1]) => {
      const mesh = new THREE.Mesh(shape, material);
      mesh.position.set(at[0]!, at[1]!, at[2]!);
      mesh.scale.set(scale[0]!, scale[1]!, scale[2]!);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const ball = new THREE.SphereGeometry(1, 20, 14);

    // Faces -Z, like yaw 0. Feet at the origin.
    this.group.add(this.body);
    put(this.body, ball, clothed, [0, 0.4, 0.03], [0.2, 0.17, 0.18]);
    put(this.body, ball, shirt, [0, 0.58, 0.0], [0.19, 0.2, 0.15]);
    put(this.body, new THREE.BoxGeometry(0.2, 0.2, 0.05), clothed, [0, 0.56, -0.135]);
    put(this.body, new THREE.TorusGeometry(0.185, 0.026, 8, 24), leather, [0, 0.45, 0.02], [1, 0.9, 1]).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) put(this.body, new THREE.BoxGeometry(0.045, 0.3, 0.33), clothed, [s * 0.1, 0.63, 0]);

    // Head slung low and forward: the hunch.
    this.head.position.set(0, 0.82, -0.1);
    this.body.add(this.head);
    put(this.head, ball, skinned, [0, 0.09, 0], [0.17, 0.165, 0.17]);
    put(this.head, ball, skinned, [0, -0.015, -0.045], [0.125, 0.085, 0.13]);
    const nose = put(this.head, new THREE.ConeGeometry(0.042, 0.2, 10), skinned, [0, 0.055, -0.22]);
    nose.rotation.x = -Math.PI / 2 - 0.35;
    put(this.head, ball, paint('#3b1c1a'), [0, -0.035, -0.145], [0.075, 0.013, 0.035]);
    const white = new THREE.MeshStandardNodeMaterial({ color: '#f3dc7a', roughness: 0.25, emissive: '#6b4c10', emissiveIntensity: 0.5 });
    for (const s of [-1, 1]) {
      put(this.head, ball, white, [s * 0.07, 0.115, -0.138], [0.04, 0.036, 0.03]);
      put(this.head, ball, paint('#120a08', 0.2), [s * 0.066, 0.112, -0.163], [0.014, 0.018, 0.01]);
      const lid = put(this.head, ball, skinned, [s * 0.07, 0.118, -0.138], [0.046, 0.042, 0.037]);
      this.lids.push(lid);
      const brow = put(this.head, new THREE.CapsuleGeometry(0.018, 0.075, 4, 8), skinned, [s * 0.07, 0.162, -0.15]);
      brow.rotation.z = Math.PI / 2 + s * 0.3;

      const pivot = new THREE.Group();
      pivot.position.set(s * 0.145, 0.1, 0.01);
      this.head.add(pivot);
      const flap = put(pivot, new THREE.ConeGeometry(0.085, 0.36 * ear, 12), skinned, [s * 0.16 * ear, 0, 0], [1, 1, 0.3]);
      flap.rotation.z = -s * Math.PI / 2;
      const inner = put(pivot, new THREE.ConeGeometry(0.055, 0.27 * ear, 12), paint('#a5574a'), [s * 0.14 * ear, 0, -0.018], [1, 1, 0.22]);
      inner.rotation.z = -s * Math.PI / 2;
      this.ears.push(pivot);

      const arm = new THREE.Group();
      arm.position.set(s * 0.2, 0.7, -0.02);
      arm.rotation.z = s * 0.22;
      this.body.add(arm);
      put(arm, new THREE.CapsuleGeometry(0.045, 0.3, 4, 10), skinned, [0, -0.18, 0]);
      put(arm, ball, leather, [0, -0.4, -0.01], [0.07, 0.085, 0.075]);
      this.arms.push(arm);

      const leg = new THREE.Group();
      leg.position.set(s * 0.1, 0.36, 0.03);
      this.group.add(leg);
      put(leg, new THREE.CapsuleGeometry(0.065, 0.14, 4, 10), clothed, [0, -0.12, 0]);
      put(leg, new THREE.CylinderGeometry(0.085, 0.08, 0.13, 12), leather, [0, -0.24, 0]);
      put(leg, ball, leather, [0, -0.305, -0.055], [0.09, 0.06, 0.16]);
      this.legs.push(leg);
    }
  }

  update(p: Player, time: number, dt: number): void {
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = p.yaw;

    const speed = Math.hypot(p.vx, p.vz);
    const ahead = -Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz;
    this.stride += (ahead < -0.1 ? -speed : speed) * dt * 4.2;
    this.swing = ease(this.swing, p.grounded ? Math.min(speed / 3, 1) : 0, 12, dt);
    this.squat = ease(this.squat, p.crouched ? 1 : 0, 14, dt);
    this.sleep = ease(this.sleep, p.awake ? 0 : 1, 5, dt);
    this.air = ease(this.air, p.grounded ? 0 : 1, 12, dt);

    const step = Math.sin(this.stride);
    const breath = Math.sin(time * 2 + p.id) * 0.006;
    this.body.position.y = breath - this.squat * 0.24 + Math.abs(step) * 0.035 * this.swing - this.sleep * 0.05;
    this.body.rotation.x = -0.12 - this.squat * 0.45 - this.swing * 0.1 - this.sleep * 0.15;
    this.body.rotation.z = Math.cos(this.stride) * 0.05 * this.swing;
    this.head.rotation.x = p.pitch * 0.7 * (1 - this.sleep) + 0.12 + this.squat * 0.45 - this.sleep * 0.6;

    [-1, 1].forEach((s, i) => {
      const leg = this.legs[i]!;
      leg.rotation.x = step * s * 0.75 * this.swing + this.air * s * 0.4;
      leg.scale.y = 1 - this.squat * 0.45;
      leg.position.y = 0.36 * leg.scale.y;
      const arm = this.arms[i]!;
      arm.rotation.x = -step * s * 0.7 * this.swing + 0.15 + this.squat * 0.5;
      arm.rotation.z = s * (0.22 + this.air * 1.3);
      const ear = this.ears[i]!;
      const twitch = Math.max(0, Math.sin(time * 0.9 + p.id * 2 + i * 1.7) - 0.96) * 5;
      ear.rotation.z = s * (0.3 - this.droop + twitch - this.sleep * 0.9 + this.air * 0.5);
      ear.rotation.y = s * -0.35;
      this.lids[i]!.position.y = 0.118 + (1 - this.sleep) * 0.03;
      this.lids[i]!.visible = this.sleep > 0.3 || Math.sin(time * 1.3 + p.id * 5) > 0.995;
    });
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      o.material.dispose();
    });
  }
}
