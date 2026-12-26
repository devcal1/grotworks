import * as THREE from 'three/webgpu';
import { billow, hash } from '../../sim/clouds.ts';

const SIZE = 256;
let shared: THREE.DataTexture | undefined;

/**
 * One small repeating texture that moving effects read instead of computing noise per pixel.
 * Red: soft clouds. Green: cells, 0 at the centres and 1 at their borders.
 * Blue: finer clouds. Alpha: clouds stretched 6 to 1 along the first axis, like brush strokes.
 */
export function noiseTexture(): THREE.DataTexture {
  if (shared) return shared;
  const cells = (x: number, y: number, n: number) => {
    let near = 9, next = 9;
    const u = x * n, v = y * n;
    const i = Math.floor(u), j = Math.floor(v);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const p = (i + a + n) % n, q = (j + b + n) % n;
      const d = Math.hypot(i + a + hash(p, q, 50) - u, j + b + hash(p, q, 51) - v);
      if (d < near) [near, next] = [d, near];
      else if (d < next) next = d;
    }
    return 1 - Math.min(1, (next - near) * 1.6);
  };
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE;
    data.set([billow(u, v, 6, 6, 1), cells(u, v, 9), billow(u, v, 19, 19, 9), billow(u, v, 4, 24, 20)].map((n) => n * 255), (y * SIZE + x) * 4);
  }
  shared = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.magFilter = THREE.LinearFilter;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}
