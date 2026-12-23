import * as THREE from 'three/webgpu';
import { type Box, type Level, ROOM } from '../../sim/level.ts';
import { seeded, Timber, timberMaterial } from './timber.ts';

const FLOOR = '#75573c';
const WALL = '#664c3a';
const CEILING = '#544138';
const BEAM = '#4d3827';
const CRATE = '#94714a';
const IRON = '#2a2830';

const { halfX: X, halfZ: Z, height: H } = ROOM;

/** Everything solid in the room. Shapes come from the same boxes goblins collide with. */
export function buildRoom(level: Level): THREE.Group {
  const group = new THREE.Group();
  const timber = new Timber(11);
  const random = seeded(5);
  shell(timber, random);
  const iron = new THREE.MeshStandardNodeMaterial({ color: IRON, roughness: 0.5, metalness: 0.7 });

  for (const b of level.boxes) {
    if (b.kind === 'deck' || b.kind === 'step' || b.kind === 'tabletop') slab(timber, b);
    else if (b.kind === 'crate') crate(timber, b);
    else if (b.kind === 'barrel') group.add(barrel(b, iron));
    else if (b.kind === 'post' || b.kind === 'leg') timber.plank(middle(b), size(b), BEAM, 0.01);
  }
  group.add(timber.build());

  // Pitch-dark behind the planks, so gaps between them read as shadow.
  const dark = new THREE.Mesh(
    new THREE.BoxGeometry(X * 2 + 0.3, H + 0.3, Z * 2 + 0.3),
    new THREE.MeshBasicNodeMaterial({ color: '#050304', side: THREE.BackSide }),
  );
  dark.position.y = H / 2;
  group.add(dark);
  return group;
}

const size = (b: Box): [number, number, number] => [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0];
const middle = (b: Box): [number, number, number] => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2];

function shell(timber: Timber, random: () => number): void {
  const T = 0.08;
  // Floorboards along the room, each run broken at a different place.
  for (let z = -Z; z < Z - 0.01; z += 0.28) {
    const split = -X + (0.25 + random() * 0.5) * X * 2;
    for (const [from, to] of [[-X, split], [split, X]] as const) {
      timber.plank([(from + to) / 2, -T / 2, z + 0.14], [to - from - 0.012, T, 0.268], FLOOR, 0.0012);
    }
  }
  // Walls: heavy horizontal courses.
  const courses = 8;
  const tall = H / courses;
  for (let i = 0; i < courses; i++) {
    const y = (i + 0.5) * tall;
    for (const side of [-1, 1]) {
      const splitX = (random() - 0.5) * X;
      const splitZ = (random() - 0.5) * Z;
      for (const [from, to] of [[-X, splitX], [splitX, X]] as const) {
        timber.plank([(from + to) / 2, y, side * (Z + T / 2)], [to - from - 0.012, tall - 0.012, T], WALL, 0.003);
      }
      for (const [from, to] of [[-Z, splitZ], [splitZ, Z]] as const) {
        timber.plank([side * (X + T / 2), y, (from + to) / 2], [T, tall - 0.012, to - from - 0.012], WALL, 0.003);
      }
    }
  }
  for (let x = -X; x < X - 0.01; x += 0.4) {
    timber.plank([x + 0.2, H + T / 2, 0], [0.388, T, Z * 2], CEILING, 0.002);
  }
  // Ribs: a frame every couple of metres, with a crooked brace in each upper corner.
  for (const x of [-4.86, -1.7, 1.7, 4.86]) {
    timber.plank([x, H - 0.1, 0], [0.26, 0.22, Z * 2], BEAM, 0.006);
    for (const side of [-1, 1]) {
      timber.plank([x, H / 2, side * (Z - 0.03)], [0.24, H, 0.14], BEAM, 0.006);
      timber.plank([x, H - 0.42, side * (Z - 0.36)], [0.18, 0.86, 0.17], BEAM, 0.03, -side * Math.PI / 4);
    }
  }
}

function slab(timber: Timber, b: Box): void {
  const [w, h, d] = size(b);
  const [x, , z] = middle(b);
  const thick = Math.min(0.08, h);
  // Boards run along the longer side.
  const alongX = w > d;
  const span = alongX ? d : w;
  const count = Math.max(1, Math.round(span / 0.27));
  const wide = span / count;
  for (let i = 0; i < count; i++) {
    const offset = -span / 2 + (i + 0.5) * wide;
    if (alongX) timber.plank([x, b.y1 - thick / 2, z + offset], [w, thick, wide - 0.01], FLOOR, 0.002);
    else timber.plank([x + offset, b.y1 - thick / 2, z], [wide - 0.01, thick, d], FLOOR, 0.002);
  }
  if (h > thick + 0.02) timber.plank([x, b.y0 + (h - thick) / 2, z], [w - 0.05, h - thick, d - 0.05], WALL, 0);
}

function crate(timber: Timber, b: Box): void {
  const [w, h, d] = size(b);
  const [x, y, z] = middle(b);
  const t = 0.05;
  timber.plank([x, y, z], [w - t, h - t, d - t], '#664b32', 0);
  // Edge battens on every side.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    timber.plank([x + sx * (w - 0.1) / 2, y, z + sz * (d - 0.1) / 2], [0.1, h, 0.1], CRATE, 0.004);
  }
  for (const sy of [-1, 1]) {
    for (const s of [-1, 1]) {
      timber.plank([x, y + sy * (h - 0.1) / 2, z + s * (d - 0.09) / 2], [w - 0.02, 0.1, 0.08], CRATE, 0.004);
      timber.plank([x + s * (w - 0.09) / 2, y + sy * (h - 0.1) / 2, z], [0.08, 0.1, d - 0.02], CRATE, 0.004);
    }
  }
}

function barrel(b: Box, iron: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const [w, h] = size(b);
  const radius = w / 2;
  const bulge = (t: number) => radius * (0.84 + 0.16 * Math.sin(t * Math.PI));
  group.add(new THREE.Mesh(staves(radius, h, bulge), timberMaterial()));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, h - 0.06, 20), new THREE.MeshStandardNodeMaterial({ color: '#5a3820', roughness: 0.9 }));
  lid.position.y = h / 2;
  group.add(lid);
  for (const t of [0.1, 0.36, 0.64, 0.9]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(bulge(t) + 0.008, bulge(t) + 0.008, 0.05, 28, 1, true), iron);
    hoop.position.y = t * h;
    group.add(hoop);
  }
  group.position.set((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2);
  group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return group;
}

/** A barrel's curved side, tinted stave by stave with a dark seam between them. */
function staves(radius: number, h: number, bulge: (t: number) => number): THREE.BufferGeometry {
  const count = 14;
  const across = 6;
  const g = new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => new THREE.Vector2(bulge(i / 12), (i / 12) * h)), count * across);
  const random = seeded(Math.round(radius * 1000));
  const shades = Array.from({ length: count }, () => new THREE.Color(CRATE).multiplyScalar(0.7 + random() * 0.45));
  const uv = g.getAttribute('uv');
  const tint = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) {
    const place = Math.round(uv.getX(i) * count * across);
    const stave = Math.floor(place / across) % count;
    const seam = place % across === 0 ? 0.25 : 1;
    shades[stave]!.clone().multiplyScalar(seam).toArray(tint, i * 3);
    uv.setXY(i, uv.getY(i) * h + stave * 7, uv.getX(i) * radius * Math.PI * 2);
  }
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  return g;
}
