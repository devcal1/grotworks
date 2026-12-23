import * as THREE from 'three/webgpu';

const WARM = '#ffb067';

/** A hanging lantern that sways and flickers. Only some cast live shadows; they are costly. */
export class Lantern {
  readonly group = new THREE.Group();
  private readonly light: THREE.PointLight;
  private readonly glass: THREE.MeshBasicNodeMaterial;
  private readonly power: number;
  private readonly phase: number;

  constructor(options: { at: [number, number, number]; rope: number; power: number; shadows: boolean }) {
    this.power = options.power;
    this.phase = options.at[0] * 3.7;
    this.group.position.set(...options.at);
    const iron = new THREE.MeshStandardNodeMaterial({ color: '#2a2830', roughness: 0.5, metalness: 0.7 });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = y - options.rope;
      this.group.add(mesh);
      return mesh;
    };
    const rope = add(new THREE.CylinderGeometry(0.012, 0.012, options.rope - 0.14, 6), new THREE.MeshStandardNodeMaterial({ color: '#7a6040' }), 0);
    rope.position.y = -(options.rope - 0.14) / 2;
    add(new THREE.ConeGeometry(0.12, 0.09, 8), iron, 0.15);
    add(new THREE.CylinderGeometry(0.1, 0.11, 0.035, 8), iron, -0.11);
    for (let i = 0; i < 4; i++) {
      const bar = add(new THREE.BoxGeometry(0.012, 0.22, 0.012), iron, 0);
      bar.position.x = Math.cos(i * Math.PI / 2) * 0.085;
      bar.position.z = Math.sin(i * Math.PI / 2) * 0.085;
    }
    this.glass = new THREE.MeshBasicNodeMaterial();
    add(new THREE.SphereGeometry(0.055, 14, 10), this.glass, 0).scale.y = 1.3;

    this.light = new THREE.PointLight(WARM, this.power, 0, 2);
    this.light.position.y = -options.rope;
    if (options.shadows) {
      this.light.castShadow = true;
      this.light.shadow.mapSize.set(1024, 1024);
      // Starts outside the lantern's own frame.
      this.light.shadow.camera.near = 0.2;
      this.light.shadow.camera.far = 12;
      this.light.shadow.bias = -0.002;
      this.light.shadow.normalBias = 0.03;
      this.light.shadow.radius = 4;
    }
    this.group.add(this.light);
  }

  update(time: number): void {
    const t = time + this.phase;
    this.group.rotation.x = Math.sin(t * 1.1) * 0.035;
    this.group.rotation.z = Math.sin(t * 0.83 + 1) * 0.045;
    const flicker = 1 + Math.sin(t * 9.1) * 0.025 + Math.sin(t * 14.7 + 2) * 0.02 + Math.sin(t * 3.3) * 0.03;
    this.light.intensity = this.power * flicker;
    this.glass.color.set(WARM).multiplyScalar(9 * flicker);
  }
}
