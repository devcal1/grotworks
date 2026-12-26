import * as THREE from 'three/webgpu';
import { HULL, radiusAt } from '../../sim/hull.ts';

/**
 * The shape of the sub's glass nose. `u` goes round it: 0 to 1 forward along the port side, 1 to 2 across the
 * front, and 2 to 3 aft along starboard. art/grot/round.py has the same, for the frame inside and the teeth outside.
 */

/** Where the bars between its panes stand. The two at the corners are the stoutest. */
export const BARS = [0.5, 1, 1.32, 1.68, 2, 2.5];

/** A place on it at a height, `out` metres outside the hull's inner face. `front` is how far forward it ends, and `x0` where it starts. */
export function bowSpot(u: number, y: number, out: number, front: number, x0: number): THREE.Vector3 {
  const wide = (x: number) => Math.sqrt(Math.max(0, (radiusAt(x) + out) ** 2 - (y - HULL.axis) ** 2));
  if (u >= 1 && u <= 2) return new THREE.Vector3(front, y, (u * 2 - 3) * wide(front));
  const x = x0 + (front - x0) * (u < 1 ? u : 3 - u);
  return new THREE.Vector3(x, y, (u < 1 ? -1 : 1) * wide(x));
}

/**
 * All its panes as one. `uv` is metres round it and up. `pane` is where a corner lies in its own pane, -1 to 1 each way, and
 * half that pane's size. It faces into the room, or `outward`.
 */
export function bowGlass(out: number, front: number, { x0, y0, y1 }: { x0: number; y0: number; y1: number }, outward = false): THREE.BufferGeometry {
  const [position, metres, pane, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  const middle = (y0 + y1) / 2;
  const [across, up] = [8, 12];
  let gone = 0;
  const edges = [0, ...BARS, 3];
  for (const [n, from] of edges.slice(0, -1).entries()) {
    const to = edges[n + 1]!;
    const wide = bowSpot(from, middle, out, front, x0).distanceTo(bowSpot(to, middle, out, front, x0));
    const first = position.length / 3;
    for (let i = 0; i <= across; i++) for (let k = 0; k <= up; k++) {
      const y = y0 + ((y1 - y0) * k) / up;
      position.push(...bowSpot(from + ((to - from) * i) / across, y, out, front, x0).toArray());
      metres.push(gone + (wide * i) / across, y);
      pane.push((i / across) * 2 - 1, (k / up) * 2 - 1, wide / 2, (y1 - y0) / 2);
      if (i === across || k === up) continue;
      const a = first + i * (up + 1) + k;
      const [b, c, d] = [a + up + 1, a + 1, a + up + 2];
      index.push(...(outward ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
    gone += wide;
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(metres, 2));
  g.setAttribute('pane', new THREE.Float32BufferAttribute(pane, 4));
  g.computeVertexNormals();
  return g;
}
