import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';

/** From tip to tail, half the width, and how deep the notch in the tail is. */
const [TIP, TAIL, HALF, NOTCH] = [21, -13.5, 11.5, -6.5];

/**
 * A little painted arrow that lies on a chart and is slid about on it. Painting it on the chart itself would mean sending
 * the whole sheet to the graphics card for every move, which is slow enough to be felt.
 */
export class Pointer {
  readonly group = new THREE.Group();
  private readonly wide: number;
  private readonly high: number;

  /** `wide` and `high` are the sheet's size in metres, `dots` how many dots it is across, and `glow` how brightly its lamp lights it. */
  constructor(wide: number, high: number, dots: number, colour: string, glow: readonly [number, number, number], size = 1) {
    [this.wide, this.high] = [wide, high];
    const dot = wide / dots;
    const layers: [string, number][] = [['#fff1cf', 2.4], [colour, 0]];
    for (const [i, [paint, more]] of layers.entries()) {
      const shape = new THREE.Shape([[TIP + more * 1.7, 0], [TAIL - more, -HALF - more], [NOTCH - more, 0], [TAIL - more, HALF + more]].map(([x, y]) => new THREE.Vector2(x!, y!)));
      const c = new THREE.Color(paint);
      const material = new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.9 });
      material.emissiveNode = vec3(c.r * glow[0], c.g * glow[1], c.b * glow[2]);
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).scale(dot * size, dot * size, 1), material);
      mesh.position.z = 0.0015 * (i + 1);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Where on the sheet, from its top left corner as a share of its size, and how far round clockwise from pointing right. */
  put(across: number, down: number, turn: number): void {
    this.group.visible = across > 0 && across < 1 && down > 0 && down < 1;
    this.group.position.set((across - 0.5) * this.wide, (0.5 - down) * this.high, 0);
    this.group.rotation.z = -turn;
  }
}
