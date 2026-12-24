import * as THREE from 'three/webgpu';
import { float, length, positionLocal, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { halfAt, HULL, inwardAt, type Mount, radiusAt } from '../../sim/hull.ts';
import { type Box, DOOR, type Hatch, type Level, LOW, MID, type Room, THICK } from '../../sim/level.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { BRASS, IRON, type Rect, type Side, type Skin, Timber, WOOD } from './timber.ts';

/** Every room but the helm, in plain timber on the round hull, built from src/sim/level.ts. */

/** Colours of the hull's boards, with a few salvaged from elsewhere, and of the floor. */
const COLOURS: Record<string, { wall: string[]; floor: string }> = {
  hold: { wall: ['#64544e', '#64544e', '#6e5c4c', '#4f5a52'], floor: '#83705a' },
  engine: { wall: ['#4d4040', '#4d4040', '#5c4438', '#3f3c42'], floor: '#59493f' },
  lock: { wall: ['#4d5058', '#4d5058', '#45535a', '#5f5650'], floor: '#5c5b58' },
  stores: { wall: ['#5b5145', '#5b5145', '#4c5344', '#6b5a48'], floor: '#6f604f' },
  sonar: { wall: ['#46504e', '#46504e', '#3f5654', '#585048'], floor: '#5d5a50' },
  loft: { wall: ['#6b5446', '#6b5446', '#7c5a44', '#565058'], floor: '#7d6a55' },
};
/** Where the hull's frames stand, clear of windows and of anywhere that leaks. */
const RIBS: Record<string, number[]> = {
  hold: [-1.98, -1.12, 2.82, 3.78], engine: [-9.18, -7.7, -6.1, -2.52], lock: [-1.98, 1.95, 2.48], stores: [3.02, 6.15, 7.4, 8.48], sonar: [-7.48, -5.75, -2.52], loft: [-1.98, -0.95, 4.12, 5.3, 6.4, 7.28],
};
const BEAM = '#574840';
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** One clock for everything that glows. */
const time = uniform(0);

export const setGlowTime = (now: number) => { time.value = now; };

/**
 * One stretch of hull in a room, from floor to ceiling: port, starboard, or right over the top.
 * `v` runs from 0 to `girth` in metres, as measured at the room's middle.
 */
function stretch(room: Room, part: 'port' | 'starboard' | 'over'): { skin: Skin; girth: number; vAt: (x: number, y: number) => number } {
  const angle = (x: number, y: number) => Math.asin(Math.max(-1, Math.min(1, (y - HULL.axis) / Math.max(radiusAt(x), 0.1))));
  const ends = (x: number): [number, number] => {
    const [low, high] = [angle(x, room.floor), angle(x, room.ceiling)];
    return part === 'port' ? [low, high] : part === 'starboard' ? [Math.PI - low, Math.PI - high] : [low, Math.PI - low];
  };
  const middle = Math.max(room.x0, Math.min(room.x1, 0));
  const [from, to] = ends(middle);
  const girth = Math.abs(to - from) * radiusAt(middle);
  return {
    girth,
    skin: (x, v, sunk) => {
      const [a, b] = ends(x);
      const turn = a + ((b - a) * v) / girth;
      const r = radiusAt(x) + sunk;
      return at(x, HULL.axis + Math.sin(turn) * r, -Math.cos(turn) * r);
    },
    vAt: (x, y) => {
      const [a, b] = ends(x);
      return ((angle(x, y) - (part === 'starboard' ? Math.PI - a : a)) / Math.abs(b - a)) * girth;
    },
  };
}

export function buildQuarters(level: Level, index: number, assets: Assets, painted: THREE.Material): THREE.Group {
  const room = level.rooms[index]!;
  const { wall, floor } = COLOURS[room.name]!;
  const group = new THREE.Group();
  const t = new Timber(index + 3);
  const { x0, x1, floor: bottom, ceiling: top } = room;
  const open = top > HULL.axis + radiusAt(0) - 0.1;
  const pick = () => wall[Math.floor(t.random() * wall.length)]!;

  // Decks, whose ends lie hidden behind the hull.
  const wide = 4.3;
  const deck = (y: number, up: 1 | -1, from: number, to: number, holes: Rect[], colour: string, boards = {}) => {
    const inside = (u0: number, u1: number, v0: number, v1: number) => Math.min(Math.abs(v0), Math.abs(v1)) < Math.max(halfAt(u0, y), halfAt(u1, y), halfAt((u0 + u1) / 2, y)) + 0.1;
    t.planks({ at: at(0, y, 0), u: at(1, 0, 0), v: at(0, 0, 1), out: at(0, up, 0) }, { u0: from, u1: to, v0: -wide, v1: wide }, holes, colour, { ...boards, shown: inside });
  };
  const overhead = { wide: [0.26, 0.42] as [number, number], long: [1.6, 3.4] as [number, number] };
  const holes = (end: 0 | 1) => level.openings.filter((o) => o.rooms[end] === index && o.rooms[1 - end] !== index).map((o) => ({ u0: o.x0, u1: o.x1, v0: o.z0, v1: o.z1 }));
  deck(bottom, 1, x0, x1, holes(1), floor);
  if (!open) deck(top, -1, x0, x1, holes(0), '#443a3a', overhead);
  if (room.name === 'engine') gallery(t, level, index, deck);

  // Walls across the sub, with their doorways.
  for (const [where, out] of [[x0, 1], [x1, -1]] as const) {
    const side: Side = { at: at(where, 0, 0), u: at(0, 0, 1), v: at(0, 1, 0), out: at(out, 0, 0) };
    const doors = level.hatches.filter((h) => h.rooms.includes(index) && Math.min(Math.abs(h.x0 - where), Math.abs(h.x1 - where)) < 0.01).map((h) => ({ u0: h.z0, u1: h.z1, v0: h.y0, v1: h.y1 }));
    const high = open ? HULL.axis + radiusAt(where) : top;
    const half = (y: number) => halfAt(where, y);
    t.planks(side, { u0: -wide, u1: wide, v0: bottom, v1: high }, doors, wall[0]!, {
      shown: (u0, u1, v0, v1) => Math.min(Math.abs(u0), Math.abs(u1)) < Math.max(half(v0), half(v1)) + 0.1 || u0 * u1 < 0,
    });
    for (const y of open ? [bottom + 0.07] : [bottom + 0.07, top - 0.07]) {
      const cut = doors.find((d) => Math.abs(d.v0 - y) < 0.3);
      const end = half(y) - 0.02;
      if (end < 0.3) continue;
      for (const [a, b] of cut ? [[-end, cut.u0 - 0.1], [cut.u1 + 0.1, end]] : [[-end, end]]) {
        t.beam(at(where + out * 0.02, y, (a! + b!) / 2), at(0, 0, 1), at(out, 0, 0), [b! - a!, 0.07, 0.15], BEAM);
      }
    }
  }

  for (const d of level.drains) if (d.rooms.includes(index)) {
    const [face, out] = d.rooms[0] === index ? [d.x0, -1] : [d.x1, 1];
    // In front of the beam along the foot of the wall.
    const x = face + out * 0.11;
    t.block([Math.min(face, x), d.y0, d.z0 - 0.05], [Math.max(face, x), d.y1 + 0.05, d.z1 + 0.05], '#4a4650', IRON);
    grating(t, x + (out > 0 ? -0.002 : -0.008), d.y0 + 0.01, d.y1, d.z0, d.z1);
  }

  // The hull itself, cut for windows.
  for (const part of open ? ['over'] as const : ['port', 'starboard'] as const) {
    const { skin, girth, vAt } = stretch(room, part);
    const windows = level.fittings.portholes.flatMap((p) => {
      if (p.x < x0 || p.x > x1 || p.y < bottom || p.y > top || (!open && (p.z < 0) !== (part === 'port'))) return [];
      windowFrame(t, p, p.radius);
      const v = open && p.z > 0 ? girth - vAt(p.x, p.y) : vAt(p.x, p.y);
      return [{ u0: p.x - p.radius, u1: p.x + p.radius, v0: v - p.radius, v1: v + p.radius }];
    });
    t.curve(skin, { u0: x0, u1: x1, v0: 0, v1: girth }, windows, pick, { long: [0.9, 1.9] });
    // Heavy timbers where it meets the decks, and frames round it.
    const run = (v: number, tall: number) => {
      const steps = Math.ceil((x1 - x0) / 1.1);
      for (let i = 0; i < steps; i++) {
        const [a, b] = [i, i + 1].map((n) => skin(x0 + ((x1 - x0) * n) / steps, v, -0.03)) as [THREE.Vector3, THREE.Vector3];
        const middle = a.clone().add(b).multiplyScalar(0.5);
        const n = inwardAt(middle.x, middle.y, middle.z);
        t.beam(middle, b.clone().sub(a), at(n.x, n.y, n.z), [a.distanceTo(b) + 0.02, 0.09, tall], BEAM);
      }
    };
    run(0.08, 0.2);
    run(girth - 0.08, 0.2);
    if (open) for (const share of [0.32, 0.68]) run(girth * share, 0.13);
    for (const x of RIBS[room.name] ?? []) {
      const pieces = Math.max(3, Math.round(girth / 0.62));
      for (let i = 0; i < pieces; i++) {
        const [a, b] = [i, i + 1].map((n) => skin(x, (girth * n) / pieces, -0.06)) as [THREE.Vector3, THREE.Vector3];
        const middle = a.clone().add(b).multiplyScalar(0.5);
        const n = inwardAt(x, middle.y, middle.z);
        t.beam(middle, b.clone().sub(a), at(0, n.y, n.z), [a.distanceTo(b) + 0.045, 0.16, 0.2], BEAM);
        if (i && i < pieces) t.shape(new THREE.SphereGeometry(0.022, 6, 4), new THREE.Matrix4().setPosition(skin(x, (girth * (i + 0.15)) / pieces, -0.14)), '#2b2a30', IRON, 0.7);
      }
    }
  }
  if (!open) for (const x of RIBS[room.name] ?? []) {
    const end = halfAt(x, top - 0.1);
    if (!level.openings.some((o) => o.rooms[0] === index && x > o.x0 - 0.15 && x < o.x1 + 0.15)) t.beam(at(x, top - 0.09, 0), at(0, 0, 1), at(0, 1, 0), [end * 2, 0.2, 0.2], BEAM);
  }

  for (const b of level.boxes) {
    const mid = at((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    if (b.kind === 'shell' || mid.x < x0 || mid.x > x1 || b.y0 < bottom - 0.01 || b.y0 > top) continue;
    furnish(t, group, b, assets, painted);
  }
  if (room.name === 'lock') {
    // The pump's pipe comes down here and through both walls.
    t.shape(new THREE.CylinderGeometry(0.06, 0.06, MID - LOW, 12), place(-1.62, (MID + LOW) / 2, 1.95), '#6d6a50', BRASS, 0.3);
    t.shape(new THREE.CylinderGeometry(0.11, 0.13, 0.2, 12), place(-1.62, LOW + 0.1, 1.95), '#33323a', IRON, 0.5);
  }
  if (room.name !== 'sonar') pipes(t, room, open);

  const shell = new THREE.Mesh(t.geometry(), painted);
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);
  return group;
}

/** The half-deck over the forward end of the engine room. */
function gallery(t: Timber, level: Level, index: number, deck: (y: number, up: 1 | -1, from: number, to: number, holes: Rect[], colour: string, boards?: object) => void): void {
  const o = level.openings.find((q) => q.rooms[0] === index && q.rooms[1] === index)!;
  const edge = level.boxes.find((b) => b.kind === 'rail')!.x0;
  const { x1 } = level.rooms[index]!;
  const hole = [{ u0: o.x0, u1: o.x1, v0: o.z0, v1: o.z1 }];
  deck(MID, 1, edge, x1, hole, '#6a5546');
  deck(MID - THICK, -1, edge, x1, hole, '#443a3a');
  const half = halfAt(edge, MID - 0.1);
  t.beam(at(edge, MID - THICK / 2, 0), at(0, 0, 1), at(1, 0, 0), [half * 2, 0.14, THICK + 0.05], BEAM);
  for (const z of [-2, 0.4, 2.55]) t.beam(at(edge + 0.1, (MID + LOW) / 2 - 0.1, z), at(0, 1, 0), at(1, 0, 0), [MID - LOW - THICK, 0.15, 0.15], '#5f5046');
}

/** Ladders, and the timbers and iron round the holes they go through. */
export function buildLadders(level: Level, painted: THREE.Material): THREE.Mesh {
  const t = new Timber(171);
  for (const l of level.ladders) {
    const x = l.x - 0.4;
    for (const z of [-0.27, 0.27]) {
      const top = l.y1 + 0.78;
      t.beam(at(x, (l.y0 + top) / 2, l.z + z), at(0, 1, 0), at(1, 0, 0), [top - l.y0, 0.07, 0.065], '#7d6246');
      t.shape(new THREE.SphereGeometry(0.048, 12, 8), place(x, top + 0.02, l.z + z), '#8f6330', BRASS, 0.6);
    }
    const rungs = Math.round((l.y1 - l.y0) / 0.29);
    for (let i = 1; i < rungs; i++) {
      const y = l.y0 + ((l.y1 - l.y0) * i) / rungs;
      t.beam(at(x + 0.012, y, l.z), at(0, 0, 1), at(0, 1, 0), [0.5, 0.04, 0.055], '#96784f', { crooked: 0.004 });
    }
  }
  for (const o of level.openings) {
    const [cx, cz, w] = [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, o.x1 - o.x0];
    for (const side of [-1, 1]) {
      // Linings, then a worn iron-shod lip that stands a finger's width proud of the deck.
      t.beam(at(cx + (side * w) / 2, (o.y0 + o.y1) / 2, cz), at(0, 0, 1), at(1, 0, 0), [w + 0.08, 0.05, o.y1 - o.y0 + 0.06], '#5f5046');
      t.beam(at(cx, (o.y0 + o.y1) / 2, cz + (side * w) / 2), at(1, 0, 0), at(0, 0, 1), [w + 0.08, 0.05, o.y1 - o.y0 + 0.06], '#5f5046');
      t.beam(at(cx + side * (w / 2 + 0.06), o.y1 + 0.008, cz), at(0, 0, 1), at(0, 1, 0), [w + 0.24, 0.03, 0.12], '#a08a6c');
      t.beam(at(cx, o.y1 + 0.007, cz + side * (w / 2 + 0.06)), at(1, 0, 0), at(0, 1, 0), [w, 0.03, 0.12], '#a08a6c');
      for (const end of [-1, 1]) t.block([cx + side * (w / 2 + 0.06) - 0.07, o.y1 + 0.02, cz + end * (w / 2 + 0.06) - 0.07], [cx + side * (w / 2 + 0.06) + 0.07, o.y1 + 0.032, cz + end * (w / 2 + 0.06) + 0.07], '#2b2a30', IRON);
    }
  }
  const mesh = new THREE.Mesh(t.geometry(), painted);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function windowFrame(t: Timber, m: Mount, r: number): void {
  // Built facing +Z at the origin, then stood on the hull.
  const stand = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-m.tilt, m.yaw, 0, 'YXZ')).setPosition(m.x, m.y, m.z);
  const on = (geometry: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, colour: string, finish: typeof IRON, wear: number) =>
    t.shape(geometry, stand.clone().multiply(place(x, y, z, rx)), colour, finish, wear);
  on(new THREE.TorusGeometry(r + 0.03, 0.05, 8, 32), 0, 0, 0.02, 0, '#8f6330', BRASS, 0.4);
  on(new THREE.CylinderGeometry(r + 0.14, r + 0.16, 0.06, 32, 1, true), 0, 0, 0, Math.PI / 2, '#2d2a30', IRON, 0.4);
  on(new THREE.RingGeometry(r + 0.03, r + 0.14, 32), 0, 0, 0.03, 0, '#2d2a30', IRON, 0.3);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    on(new THREE.SphereGeometry(0.018, 6, 4), Math.cos(a) * (r + 0.1), Math.sin(a) * (r + 0.1), 0.03, 0, '#3a3840', IRON, 0.7);
  }
  // Inside of the tube the glass sits in, and darkness in the corners of the opening.
  on(new THREE.CylinderGeometry(r, r, 0.2, 32, 1, true).scale(-1, 1, 1), 0, 0, -0.07, Math.PI / 2, '#5d4122', BRASS, 0.1);
  on(new THREE.RingGeometry(r, r * 1.5, 32), 0, 0, -0.05, 0, '#0a0709', WOOD, 0);
}

/** Pipes along both sides, following the hull. */
function pipes(t: Timber, room: Room, open: boolean): void {
  const run = (r: number, y: number, side: number, off: number, colour: string) => {
    const spot = (x: number) => at(x, y, side * (halfAt(x, y) - off));
    const steps = 8;
    const path = Array.from({ length: steps + 1 }, (_, i) => spot(room.x0 + ((room.x1 - room.x0) * i) / steps));
    t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 24, r, 10), new THREE.Matrix4(), colour, BRASS, 0.2);
    for (let x = room.x0 + 0.9; x < room.x1; x += 2.1) {
      const way = spot(x + 0.05).sub(spot(x - 0.05)).normalize();
      t.shape(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.07, 12), new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(at(0, 1, 0), way)).setPosition(spot(x)), colour, BRASS, 0.6);
    }
  };
  const high = open ? room.floor + 1.75 : room.ceiling - 0.3;
  run(0.055, high, -1, 0.17, '#6d6a50');
  run(0.035, high + 0.1, 1, 0.12, '#33323a');
}

/** How much fire there is under the boiler, 0 to 1. */
export const fireGlow = uniform(1);
/** Something that glows by itself. */
function glowing(geometry: THREE.BufferGeometry, colour: THREE.Node<'vec3'>): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = colour;
  return new THREE.Mesh(geometry, material);
}

function furnish(t: Timber, group: THREE.Group, b: Box, assets: Assets, painted: THREE.Material): void {
  const [w, h, d] = [b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0];
  const [x, z] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const model = (name: string, natural: [number, number, number], turn = 0) => {
    const mesh = new THREE.Mesh(assets.props.get(name)!, painted);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, b.y0, z);
    mesh.scale.set(w / natural[0], h / natural[1], d / natural[2]);
    mesh.rotation.y = turn;
    group.add(mesh);
  };
  switch (b.kind) {
    case 'crate': return model('crate', [0.8, 0.8, 0.8]);
    case 'barrel': return model('cask', [0.62, 0.85, 0.62], x * 3);
    case 'rail': {
      const end = halfAt(x, b.y0 + 0.5) - 0.05;
      for (const y of [0.36, h - 0.035]) t.beam(at(x, b.y0 + y, 0), at(0, 0, 1), at(0, 1, 0), [end * 2, 0.07, 0.08], y < 0.5 ? '#6b5642' : '#96784f');
      for (let i = 0; i <= 5; i++) t.beam(at(x, b.y0 + h / 2, -end + 0.1 + ((end * 2 - 0.2) * i) / 5), at(0, 1, 0), at(1, 0, 0), [h, 0.08, 0.08], '#6b5642');
      return;
    }
    case 'bunk': {
      for (const e of [b.x0 + 0.04, b.x1 - 0.04]) t.block([e - 0.04, b.y0, b.z0], [e + 0.04, b.y1 + 0.18, b.z1], '#6b5642');
      for (const e of [b.z0 + 0.025, b.z1 - 0.025]) t.block([b.x0, b.y0 + 0.16, e - 0.025], [b.x1, b.y0 + 0.32, e + 0.025], '#7a6048');
      // A lumpy mattress, a blanket slept in by many, and something to put a head on.
      const cloth = (x0: number, x1: number, y: number, colour: string, over: number) => {
        const g = new THREE.BoxGeometry(x1 - x0, 0.16, d - 0.06 + over, 14, 3, 10);
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.sin(p.getX(i) * 7 + x0) * Math.sin(p.getZ(i) * 9) * 0.02 - (Math.abs(p.getZ(i)) * 2 / d) ** 6 * 0.04);
        g.computeVertexNormals();
        t.shape(g, place((x0 + x1) / 2, y, z), colour, [0, 0.95, 1], 0.1);
      };
      cloth(b.x0 + 0.08, b.x1 - 0.08, b.y0 + 0.31, '#8a7d66', 0);
      cloth(b.x0 + 0.6, b.x1 - 0.12, b.y0 + 0.35, x > 2 ? '#7c3f34' : '#40605c', 0.07);
      cloth(b.x0 + 0.12, b.x0 + 0.5, b.y0 + 0.42, '#a39678', -0.25);
      return;
    }
    case 'rack': {
      for (const e of [b.z0 + 0.05, b.z1 - 0.05]) t.block([b.x0, b.y0, e - 0.05], [b.x1, b.y1, e + 0.05], BEAM);
      for (const y of [0.3, 0.8, 1.3]) t.block([b.x0, b.y0 + y, b.z0 + 0.1], [b.x1, b.y0 + y + 0.05, b.z1 - 0.1], '#7a6852');
      return;
    }
    case 'console': {
      for (let i = 0; i < 6; i++) t.block([b.x0, b.y0, b.z0 + (d * i) / 6 + 0.005], [b.x1 - 0.06, b.y1 - 0.05, b.z0 + (d * (i + 1)) / 6 - 0.005], '#4f4a44');
      t.block([b.x0, b.y1 - 0.05, b.z0 - 0.04], [b.x1, b.y1, b.z1 + 0.04], '#75634e');
      // The case for the sonar's glass, which works.ts draws.
      const [y, r] = [b.y1 + 0.42, 0.34];
      t.shape(new THREE.CylinderGeometry(r + 0.06, r + 0.1, 0.34, 28), place(b.x0 + 0.22, y, z, 0, 0, -Math.PI / 2), '#33323a', IRON, 0.3);
      t.shape(new THREE.TorusGeometry(r + 0.02, 0.045, 8, 32), place(b.x0 + 0.4, y, z, 0, Math.PI / 2), '#8f6330', BRASS, 0.5);
      return;
    }
    case 'engine': {
      const y = b.y0;
      t.block([b.x0, y, b.z0], [b.x1, y + 0.22, b.z1], BEAM);
      t.block([b.x0 + 0.15, y + 0.22, b.z0 + 0.15], [b.x1 - 0.15, y + 0.75, b.z1 - 0.15], '#37353c', IRON);
      for (let i = 0; i < 3; i++) {
        const cx = b.x0 + w * (0.25 + i * 0.25);
        t.shape(new THREE.CylinderGeometry(0.2, 0.22, 0.42, 16), place(cx, y + 0.95, z), '#4a464c', IRON, 0.3);
        t.shape(new THREE.CylinderGeometry(0.235, 0.235, 0.05, 16), place(cx, y + 1.15, z), '#8f6330', BRASS, 0.6);
      }
      return;
    }
    case 'boiler': {
      t.shape(new THREE.CylinderGeometry(d * 0.48, d * 0.5, h, 22), place(x, b.y0 + h / 2, z), '#3b3436', IRON, 0.25);
      for (const y of [0.12, 0.9, 1.7, 2.6]) t.shape(new THREE.TorusGeometry(d * 0.5, 0.035, 6, 26), place(x, b.y0 + y, z, Math.PI / 2), '#54402e', BRASS, 0.5);
      t.shape(new THREE.CylinderGeometry(0.16, 0.16, 1.95, 14), place(x, b.y1 + 0.95, z), '#2d2a30', IRON, 0.3);
      // The fire door, facing the engine.
      const front = x + d * 0.49;
      t.shape(new THREE.TorusGeometry(0.21, 0.04, 6, 20), place(front, b.y0 + 0.5, z, 0, Math.PI / 2), '#2d2a30', IRON, 0.5);
      const flicker = sin(time.mul(7)).mul(0.12).add(sin(time.mul(11.3)).mul(0.1)).add(0.9);
      const bars = smoothstep(0.25, 0.4, sin(positionLocal.x.mul(70)).abs());
      const fire = glowing(new THREE.CircleGeometry(0.2, 24), vec3(3.4, 0.95, 0.16).mul(flicker).mul(smoothstep(0, 0.7, fireGlow).mul(0.95).add(0.05)).mul(bars).mul(smoothstep(0.24, 0.02, length(positionLocal.xy)).add(float(0.12))));
      fire.position.set(front + 0.015, b.y0 + 0.5, z);
      fire.rotation.y = Math.PI / 2;
      group.add(fire);
      return;
    }
    case 'firebox': {
      const y = b.y0;
      t.block([b.x0, y, b.z0], [b.x1, y + 0.12, b.z1], '#2b2a30', IRON);
      t.block([b.x0 + 0.03, y + 0.12, b.z0 + 0.03], [b.x1 - 0.03, b.y1 - 0.06, b.z1 - 0.03], '#3f3a3f', IRON);
      t.block([b.x0 - 0.02, b.y1 - 0.06, b.z0 - 0.02], [b.x1 + 0.03, b.y1, b.z1 + 0.02], '#2d2a30', IRON);
      // A flue across to the boiler.
      t.beam(at((b.x0 + x - 3) / 2, b.y1 - 0.22, z + 0.02), at(1, 0, 0), at(0, 1, 0), [3 - w / 2, 0.2, 0.2], '#2d2a30', { finish: IRON });
      const [face, mid] = [b.x1 - 0.02, y + 0.6];
      const [half, tall] = [0.23, 0.17];
      for (const s of [-1, 1]) {
        t.block([face, mid - tall - 0.06, z + s * (half + 0.03) - 0.035], [face + 0.05, mid + tall + 0.06, z + s * (half + 0.03) + 0.035], '#8f6330', BRASS);
        t.block([face, mid + s * (tall + 0.03) - 0.035, z - half - 0.06], [face + 0.05, mid + s * (tall + 0.03) + 0.035, z + half + 0.06], '#8f6330', BRASS);
      }
      // The door hangs open, flat against the front.
      t.block([face + 0.01, mid - tall - 0.42, z - half], [face + 0.04, mid - tall - 0.08, z + half], '#33323a', IRON);
      // Coals, banked higher and brighter as there are more of them, with flames licking over the top.
      const p = positionLocal.xy.div(vec2(half, tall));
      const lump = sin(p.x.mul(9).add(sin(p.y.mul(7)).mul(2))).mul(sin(p.y.mul(8).add(p.x.mul(3)))).mul(0.5).add(0.5);
      const lick = sin(p.x.mul(8).add(time.mul(5))).mul(0.16).add(sin(p.x.mul(17).sub(time.mul(9))).mul(0.1));
      const banked = fireGlow.mul(1.25).sub(1);
      const coals = smoothstep(0.05, -0.05, p.y.sub(banked));
      const flames = smoothstep(0.75, 0, p.y.sub(banked).add(lick)).mul(smoothstep(0, 0.12, fireGlow));
      const beat = sin(time.mul(3).add(lump.mul(6))).mul(0.2).add(0.85);
      const glow = vec3(3.6, 0.85, 0.12).mul(lump.mul(0.8).add(0.35)).mul(beat).mul(coals).add(vec3(3.2, 1.35, 0.25).mul(flames).mul(coals.oneMinus())).mul(smoothstep(0, 0.25, fireGlow));
      const fire = glowing(new THREE.PlaneGeometry(half * 2, tall * 2), glow.add(vec3(0.012, 0.008, 0.01)));
      fire.position.set(face + 0.012, mid, z);
      fire.rotation.y = Math.PI / 2;
      group.add(fire);
      // The heap it comes from, against the hull, and a shovel stuck in it.
      for (let i = 0; i < 46; i++) {
        const [u, v] = [Math.abs(Math.sin(i * 12.99) * 43758.5) % 1, Math.abs(Math.sin(i * 78.2) * 12543.1) % 1];
        const [cx, cz] = [b.x1 + 0.1 + u * 0.95, b.z0 - 0.38 + v * 0.42];
        const heap = 0.3 * Math.max(0, 1 - Math.abs(u - 0.5) * 1.7) * (1 - v * 0.8);
        t.shape(new THREE.IcosahedronGeometry(0.055 + (i % 5) * 0.013, 0), place(cx, y + 0.03 + heap * ((i % 7) / 6), cz, i, i * 2), i % 6 ? '#17151b' : '#2a2833', IRON, 0.35);
      }
      t.beam(at(b.x1 + 0.62, y + 0.5, b.z0 - 0.22), at(0.16, 1, -0.12).normalize(), at(1, 0, 0), [0.95, 0.04, 0.04], '#96784f');
      return;
    }
    case 'pump': {
      t.shape(new THREE.CylinderGeometry(0.17, 0.2, h, 14), place(x, b.y0 + h / 2, z), '#4c5148', IRON, 0.35);
      t.shape(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14), place(x, b.y1, z), '#8f6330', BRASS, 0.6);
      // Its pipe goes down through the deck; from the lowest deck, along the wall and out overhead.
      const low = b.y0 === LOW;
      const [px, pz] = low ? [x + 0.1, z - 0.42] : [x - 0.42, z];
      t.shape(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10), low ? place(px, b.y0 + 0.5, z - 0.22, Math.PI / 2) : place(x - 0.22, b.y0 + 0.5, z, 0, 0, Math.PI / 2), '#6d6a50', BRASS, 0.3);
      const tall = low ? MID - THICK - LOW : 0.5;
      t.shape(new THREE.CylinderGeometry(0.05, 0.05, tall, 10), place(px, b.y0 + tall / 2, pz), '#6d6a50', BRASS, 0.3);
    }
  }
}

/** A dark slot barred with iron, on a wall across the sub. */
function grating(t: Timber, x: number, y0: number, y1: number, z0: number, z1: number): void {
  t.block([x, y0, z0], [x + 0.01, y1, z1], '#0b0c10');
  const bars = Math.round((z1 - z0) / 0.085);
  for (let i = 0; i <= bars; i++) {
    const z = z0 + ((z1 - z0) * i) / bars;
    t.block([x - 0.008, y0, z - 0.011], [x + 0.018, y1, z + 0.011], '#3a3840', IRON);
  }
}

/** A hatch that swings on its hinge as the simulation opens and shuts it. */
export class HatchDoor {
  readonly group = new THREE.Group();
  private readonly leaf = new THREE.Group();
  private readonly wheel: THREE.Mesh;
  private readonly wide: number;
  private readonly hatch: Hatch;
  private swing: number | null = null;

  constructor(hatch: Hatch, index: number, assets: Assets, painted: THREE.Material) {
    this.hatch = hatch;
    const { x0: a0, x1: a1, z0: d0, z1: d1 } = hatch;
    this.wide = d1 - d0;
    const tall = hatch.y1 - hatch.y0;

    // The frame lines the opening and stands proud of the wall on both sides.
    const t = new Timber(index + 40);
    const spot = (a: number, y: number, d: number): [number, number, number] => [a, y, d];
    const lip = 0.05;
    t.block(spot(a0 - lip, hatch.y0 - 0.12, d0 - 0.12), spot(a1 + lip, hatch.y0, d1 + 0.12), '#6b5a4c');
    // Slots in the lip that water runs through.
    for (const face of [a0 - lip - 0.006, a1 + lip - 0.004]) grating(t, face, hatch.y0 - DOOR.sill + 0.015, hatch.y0 - 0.02, d0 + 0.02, d1 - 0.02);
    t.block(spot(a0 - lip, hatch.y1, d0 - 0.14), spot(a1 + lip, hatch.y1 + 0.13, d1 + 0.14), '#6b5a4c');
    t.block(spot(a0 - lip, hatch.y0, d0 - 0.12), spot(a1 + lip, hatch.y1, d0 + 0.015), BEAM);
    t.block(spot(a0 - lip, hatch.y0, d1 - 0.015), spot(a1 + lip, hatch.y1, d1 + 0.12), BEAM);
    const frame = new THREE.Mesh(t.geometry(), painted);

    // The leaf, built along +X from its hinge with its outer face to +Z.
    const l = new Timber(index + 60);
    const boards = 5;
    for (let i = 0; i < boards; i++) {
      l.block([(this.wide * i) / boards + 0.012, 0.01, -0.045], [(this.wide * (i + 1)) / boards, tall - 0.01, 0.045], '#7a5b40');
    }
    for (const y of [0.3, tall - 0.3]) for (const face of [-0.06, 0.045]) l.block([0.02, y - 0.05, face], [this.wide - 0.02, y + 0.05, face + 0.015], '#2b2a30', IRON);
    const leaf = new THREE.Mesh(l.geometry(), painted);
    this.wheel = new THREE.Mesh(assets.props.get('handwheel')!, painted);
    this.wheel.scale.setScalar(1.5);
    this.wheel.position.set(this.wide / 2, tall / 2, 0.05);
    const back = this.wheel.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.05;
    this.leaf.add(leaf, this.wheel, back);
    this.leaf.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    frame.castShadow = frame.receiveShadow = true;

    const face = hatch.swings > 0 ? a1 - 0.05 : a0 + 0.05;
    this.leaf.position.set(...spot(face, hatch.y0, d0));
    this.group.add(frame, this.leaf);
  }

  update(open: boolean, dt: number): void {
    const target = open ? 1 : 0;
    this.swing = this.swing === null ? target : ease(this.swing, target, 5, dt);
    // Shut, the leaf lies along the doorway; open, it is folded back against the wall.
    this.leaf.rotation.y = -Math.PI / 2 + this.hatch.swings * this.swing * 2.95;
    this.wheel.rotation.z = this.swing * 5;
  }
}
