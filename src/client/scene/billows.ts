import * as THREE from 'three/webgpu';

const SIZE = 64;
let shared: THREE.Data3DTexture | undefined;

/**
 * A repeating block of cloud, 64 each way, which clouds and smoke are carved from.
 * Red: heaped-up billows, large and small. Green: finer billows alone.
 */
export function billows(): THREE.Data3DTexture {
  if (shared) return shared;
  const hash = (x: number, y: number, z: number, k: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(k, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 15), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  /** 1 in the middle of each of n × n × n lumps, falling to 0 between them. */
  const lumps = (n: number, k: number) => {
    const seeds = new Float32Array(n * n * n * 3);
    for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) seeds[i++] = hash(x, y, z, k + c);
    const out = new Float32Array(SIZE ** 3);
    for (let z = 0, i = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) {
      const [u, v, w] = [(x / SIZE) * n, (y / SIZE) * n, (z / SIZE) * n];
      const [a, b, c] = [Math.floor(u), Math.floor(v), Math.floor(w)];
      let near = 9;
      for (let dz = -1; dz < 2; dz++) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
        const at = (((c + dz + n) % n) * n * n + ((b + dy + n) % n) * n + ((a + dx + n) % n)) * 3;
        const [ex, ey, ez] = [a + dx + seeds[at]! - u, b + dy + seeds[at + 1]! - v, c + dz + seeds[at + 2]! - w];
        const d = ex * ex + ey * ey + ez * ez;
        if (d < near) near = d;
      }
      out[i] = Math.max(0, 1 - Math.sqrt(near));
    }
    return out;
  };
  /** Soft noise, to keep the lumps from being all alike. */
  const soft = (n: number, k: number, x: number, y: number, z: number) => {
    const [u, v, w] = [(x / SIZE) * n, (y / SIZE) * n, (z / SIZE) * n];
    const [a, b, c] = [Math.floor(u), Math.floor(v), Math.floor(w)];
    const ease = (t: number) => t * t * (3 - 2 * t);
    const [f, g, h] = [ease(u - a), ease(v - b), ease(w - c)];
    const at = (i: number, j: number, l: number) => hash((a + i) % n, (b + j) % n, (c + l) % n, k);
    const row = (j: number, l: number) => at(0, j, l) * (1 - f) + at(1, j, l) * f;
    const sheet = (l: number) => row(0, l) * (1 - g) + row(1, l) * g;
    return sheet(0) * (1 - h) + sheet(1) * h;
  };
  const [big, mid, small] = [lumps(4, 1), lumps(8, 11), lumps(16, 21)];
  const data = new Uint8Array(SIZE ** 3 * 2);
  for (let z = 0, i = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) {
    const heap = big[i]! * 0.5 + mid[i]! * 0.3 + small[i]! * 0.2;
    const rough = soft(4, 31, x, y, z) * 0.6 + soft(8, 32, x, y, z) * 0.4;
    data[i * 2] = Math.max(0, Math.min(1, (heap * 0.75 + rough * 0.25 - 0.18) * 1.65)) * 255;
    data[i * 2 + 1] = Math.max(0, Math.min(1, (mid[i]! * 0.55 + small[i]! * 0.45 - 0.12) * 1.45)) * 255;
  }
  shared = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  shared.format = THREE.RGFormat;
  shared.wrapS = shared.wrapT = shared.wrapR = THREE.RepeatWrapping;
  shared.magFilter = shared.minFilter = THREE.LinearFilter;
  shared.unpackAlignment = 1;
  shared.needsUpdate = true;
  return shared;
}
