import * as THREE from 'three/webgpu';

const SIZE = 256;
let shared: THREE.DataTexture | undefined;

/**
 * One small repeating texture that moving effects read instead of computing noise per pixel.
 * Red: soft clouds. Green: cells, 0 at the centres and 1 at their borders.
 * Blue: finer clouds. Alpha: clouds stretched 6 to 1 along the first axis, like brush strokes.
 */
export function noiseTexture(): THREE.DataTexture {
  if (shared) return shared;
  const hash = (x: number, y: number, k: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const clouds = (x: number, y: number, cellsX: number, cellsY: number, k: number) => {
    let total = 0;
    let size = 0.55;
    for (let o = 0; o < 3; o++) {
      const u = x * cellsX, v = y * cellsY;
      const i = Math.floor(u), j = Math.floor(v);
      const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
      const f = ease(u - i), g = ease(v - j);
      const at = (a: number, b: number) => hash((i + a) % cellsX, (j + b) % cellsY, k + o);
      total += size * ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g);
      cellsX *= 2; cellsY *= 2; size *= 0.5;
    }
    return Math.min(1, Math.max(0, (total / 0.9625 - 0.5) * 1.5 + 0.5));
  };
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
    data.set([clouds(u, v, 6, 6, 1), cells(u, v, 9), clouds(u, v, 19, 19, 9), clouds(u, v, 4, 24, 20)].map((n) => n * 255), (y * SIZE + x) * 4);
  }
  shared = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.magFilter = THREE.LinearFilter;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}
