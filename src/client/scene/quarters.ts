import * as THREE from 'three/webgpu';
import { float, length, mix, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Box, Hatch, Level, Room } from '../../sim/level.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { BRASS, IRON, type Rect, type Side, Timber, WOOD } from './timber.ts';

/** Every room aft of the helm, in plain timber, built from src/sim/level.ts. */

const LOW_CEILING: Record<string, number> = { gangway: 2.1 };
const COLOURS: Record<string, { wall: string; floor: string }> = {
  hold: { wall: '#64544e', floor: '#83705a' },
  sonar: { wall: '#46504e', floor: '#5d5a50' },
  gangway: { wall: '#5a4a46', floor: '#6f604f' },
  lock: { wall: '#4d5058', floor: '#5c5b58' },
  engine: { wall: '#4d4040', floor: '#59493f' },
};
const RIBS: Record<string, number[]> = { hold: [-14.36, -11.7, -8.3, -5.64], engine: [-26.36, -24.5, -21.5, -19.64] };
const BEAM = '#574840';
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** One clock for everything that glows. */
const time = uniform(0);

export const setGlowTime = (now: number) => { time.value = now; };

export function buildQuarters(level: Level, index: number, assets: Assets, painted: THREE.Material): THREE.Group {
  const room = level.rooms[index]!;
  const { wall, floor } = COLOURS[room.name]!;
  const group = new THREE.Group();
  const t = new Timber(index + 3);
  const { x0, x1, z0, z1 } = room;
  const bottom = room.floors[0]!.y;
  const top = LOW_CEILING[room.name] ?? room.ceiling;

  const flat = (y: number, up: number): Side => ({ at: at(0, y, 0), u: at(1, 0, 0), v: at(0, 0, 1), out: at(0, up, 0) });
  const area = { u0: x0, u1: x1, v0: z0, v1: z1 };
  t.planks(flat(bottom, 1), area, [], floor);
  t.planks(flat(top, -1), area, [], '#443a3a', { wide: [0.26, 0.42], long: [1.6, 3.4] });

  // Four walls, with openings for doorways and windows.
  const sides: { axis: 'x' | 'z'; where: number; out: number }[] = [
    { axis: 'z', where: z0, out: 1 }, { axis: 'z', where: z1, out: -1 }, { axis: 'x', where: x0, out: 1 }, { axis: 'x', where: x1, out: -1 },
  ];
  for (const { axis, where, out } of sides) {
    const along = axis === 'z' ? 'x' : 'z';
    const side: Side = axis === 'z'
      ? { at: at(0, 0, where), u: at(1, 0, 0), v: at(0, 1, 0), out: at(0, 0, out) }
      : { at: at(where, 0, 0), u: at(0, 0, 1), v: at(0, 1, 0), out: at(out, 0, 0) };
    const holes: Rect[] = level.hatches
      .filter((h) => h.axis === axis && h.rooms.includes(index) && Math.min(Math.abs(h[`${axis}0`] - where), Math.abs(h[`${axis}1`] - where)) < 0.01)
      .map((h) => ({ u0: h[`${along}0`], u1: h[`${along}1`], v0: h.y0, v1: h.y1 }));
    if (axis === 'z' && out === 1 && where < -3) {
      for (const p of level.fittings.portholes) {
        if (p.faces !== '+z' || p.x < x0 || p.x > x1) continue;
        holes.push({ u0: p.x - p.radius, u1: p.x + p.radius, v0: p.y - p.radius, v1: p.y + p.radius });
        windowFrame(t, p.x, p.y, where, p.radius);
      }
    }
    const span = axis === 'z' ? { u0: x0, u1: x1 } : { u0: z0, u1: z1 };
    t.planks(side, { ...span, v0: bottom, v1: top }, holes, wall);
    // Skirting and a rail under the ceiling.
    for (const [y, tall] of [[bottom + 0.07, 0.15], [top - 0.07, 0.14]] as const) {
      const breaks = y < 0.5 ? holes.filter((h) => h.v0 < 0.2) : [];
      let from = span.u0;
      for (const to of [...breaks.map((h) => h.u0), span.u1]) {
        t.beam(side.at.clone().addScaledVector(side.u, (from + to) / 2).add(at(0, y, 0)).addScaledVector(side.out, 0.02), side.u, side.out, [to - from, 0.07, tall], BEAM);
        from = breaks[0]?.u1 ?? to;
      }
    }
  }

  for (const x of RIBS[room.name] ?? []) {
    for (const [z, inward] of [[z0, 1], [z1, -1]] as const) {
      t.beam(at(x, (bottom + top) / 2, z + inward * 0.06), at(0, 1, 0), at(0, 0, 1), [top - bottom, 0.15, 0.22], BEAM);
      // A knee, in two straight pieces.
      t.beam(at(x, top - 0.36, z + inward * 0.27), at(0, 1, inward * 0.75), at(0, -0.75, inward), [0.72, 0.13, 0.15], BEAM);
      t.block([x - 0.125, bottom + 0.3, z + (inward > 0 ? 0.12 : -0.15)], [x + 0.125, bottom + 0.37, z + (inward > 0 ? 0.15 : -0.12)], '#2b2a30', IRON);
    }
    t.beam(at(x, top - 0.09, 0), at(0, 0, 1), at(0, 1, 0), [z1 - z0, 0.2, 0.22], BEAM);
  }

  for (const b of level.boxes) {
    const mid = at((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    if (b.kind === 'shell' || mid.x < x0 - 0.5 || mid.x > x1 + 0.01 || mid.z < z0 || mid.z > z1) continue;
    furnish(t, group, b, assets, painted);
  }
  if (room.name === 'lock') divingHatch(t, -16.6, bottom, 2.35);
  if (room.name === 'engine' || room.name === 'hold') pipes(t, room, top);

  const shell = new THREE.Mesh(t.geometry(), painted);
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);
  return group;
}

function windowFrame(t: Timber, x: number, y: number, wall: number, r: number): void {
  t.shape(new THREE.TorusGeometry(r + 0.03, 0.05, 8, 32), place(x, y, wall + 0.015), '#8f6330', BRASS, 0.4);
  t.shape(new THREE.RingGeometry(r + 0.03, r + 0.13, 32), place(x, y, wall + 0.02), '#2d2a30', IRON, 0.3);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    t.shape(new THREE.SphereGeometry(0.018, 6, 4), place(x + Math.cos(a) * (r + 0.1), y + Math.sin(a) * (r + 0.1), wall + 0.02), '#3a3840', IRON, 0.7);
  }
  // Inside of the tube the glass sits in, and darkness in the corners of the opening.
  t.shape(new THREE.CylinderGeometry(r, r, 0.18, 32, 1, true).scale(-1, 1, 1), place(x, y, wall - 0.08, Math.PI / 2), '#5d4122', BRASS, 0.1);
  t.shape(new THREE.RingGeometry(r, r * 1.5, 32), place(x, y, wall - 0.05), '#0a0709', WOOD, 0);
}

function divingHatch(t: Timber, x: number, y: number, z: number): void {
  t.shape(new THREE.CylinderGeometry(0.58, 0.6, 0.05, 28), place(x, y + 0.01, z), '#3a393f', IRON, 0.4);
  t.shape(new THREE.TorusGeometry(0.58, 0.045, 8, 32), place(x, y + 0.035, z, Math.PI / 2), '#8f6330', BRASS, 0.5);
  t.shape(new THREE.TorusGeometry(0.2, 0.02, 6, 24), place(x, y + 0.075, z, Math.PI / 2), '#a3412c', IRON, 0.6);
  for (let i = 0; i < 4; i++) t.shape(new THREE.BoxGeometry(0.4, 0.02, 0.03), place(x, y + 0.065, z, 0, (i * Math.PI) / 4), '#a3412c', IRON, 0.5);
}

function pipes(t: Timber, room: Room, top: number): void {
  const run = (r: number, y: number, z: number, colour: string) => {
    const long = room.x1 - room.x0;
    t.shape(new THREE.CylinderGeometry(r, r, long, 12, 1, true), place((room.x0 + room.x1) / 2, y, z, 0, 0, Math.PI / 2), colour, BRASS, 0.2);
    for (let x = room.x0 + 0.9; x < room.x1; x += 2.1) t.shape(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.07, 12), place(x, y, z, 0, 0, Math.PI / 2), colour, BRASS, 0.6);
  };
  run(0.06, top - 0.36, room.z0 + 0.3, '#6d6a50');
  run(0.035, top - 0.24, room.z1 - 0.28, '#33323a');
}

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
    case 'post': return t.beam(at(x, b.y0 + h / 2, z), at(0, 1, 0), at(1, 0, 0), [h, w, d], '#5f5046');
    case 'step': return t.block([b.x0, b.y1 - 0.09, b.z0], [b.x1, b.y1, b.z1], '#7a6852');
    case 'rack': {
      for (const e of [b.z0 + 0.05, b.z1 - 0.05]) t.block([b.x0, b.y0, e - 0.05], [b.x1, b.y1, e + 0.05], BEAM);
      for (const y of [0.3, 0.8, 1.3]) t.block([b.x0, y, b.z0 + 0.1], [b.x1, y + 0.05, b.z1 - 0.1], '#7a6852');
      return;
    }
    case 'console': {
      for (let i = 0; i < 6; i++) t.block([b.x0, b.y0, b.z0 + (d * i) / 6 + 0.005], [b.x1 - 0.06, b.y1 - 0.05, b.z0 + (d * (i + 1)) / 6 - 0.005], '#4f4a44');
      t.block([b.x0, b.y1 - 0.05, b.z0 - 0.04], [b.x1, b.y1, b.z1 + 0.04], '#75634e');
      // The sonar's glass, asleep until stage 6.
      const [y, r] = [b.y1 + 0.42, 0.34];
      t.shape(new THREE.CylinderGeometry(r + 0.06, r + 0.1, 0.34, 28), place(b.x0 + 0.22, y, z, 0, 0, -Math.PI / 2), '#33323a', IRON, 0.3);
      t.shape(new THREE.TorusGeometry(r + 0.02, 0.045, 8, 32), place(b.x0 + 0.4, y, z, 0, Math.PI / 2), '#8f6330', BRASS, 0.5);
      const away = length(positionLocal.xy).div(r);
      const rings = smoothstep(0.06, 0.0, sin(away.mul(12.6)).abs().mul(0.3));
      const breath = sin(time.mul(0.9)).mul(0.2).add(0.8);
      const glass = glowing(new THREE.CircleGeometry(r, 40), mix(vec3(0.03, 0.22, 0.17), vec3(0.15, 0.95, 0.7), rings.mul(0.5)).mul(breath).mul(smoothstep(1.1, 0.4, away).add(0.3)));
      glass.position.set(b.x0 + 0.41, y, z);
      glass.rotation.y = Math.PI / 2;
      group.add(glass);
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
      t.shape(new THREE.TorusGeometry(0.5, 0.07, 8, 32), place(b.x1 - 0.02, y + 0.6, z, 0, Math.PI / 2), '#2d2a30', IRON, 0.5);
      for (let i = 0; i < 3; i++) t.shape(new THREE.BoxGeometry(0.05, 0.96, 0.06), place(b.x1 - 0.02, y + 0.6, z, (i * Math.PI) / 3), '#2d2a30', IRON, 0.4);
      return;
    }
    case 'boiler': {
      t.shape(new THREE.CylinderGeometry(d * 0.48, d * 0.5, h, 22), place(x, b.y0 + h / 2, z), '#3b3436', IRON, 0.25);
      for (const y of [0.12, 0.9, 1.7]) t.shape(new THREE.TorusGeometry(d * 0.5, 0.035, 6, 26), place(x, b.y0 + y, z, Math.PI / 2), '#54402e', BRASS, 0.5);
      t.shape(new THREE.CylinderGeometry(0.13, 0.13, 1, 12), place(x, b.y1 + 0.3, z), '#2d2a30', IRON, 0.3);
      // The fire door, facing the engine.
      const front = x + d * 0.49;
      t.shape(new THREE.TorusGeometry(0.21, 0.04, 6, 20), place(front, b.y0 + 0.5, z, 0, Math.PI / 2), '#2d2a30', IRON, 0.5);
      const flicker = sin(time.mul(7)).mul(0.12).add(sin(time.mul(11.3)).mul(0.1)).add(0.9);
      const bars = smoothstep(0.25, 0.4, sin(positionLocal.x.mul(70)).abs());
      const fire = glowing(new THREE.CircleGeometry(0.2, 24), vec3(3.4, 0.95, 0.16).mul(flicker).mul(bars).mul(smoothstep(0.24, 0.02, length(positionLocal.xy)).add(float(0.12))));
      fire.position.set(front + 0.015, b.y0 + 0.5, z);
      fire.rotation.y = Math.PI / 2;
      group.add(fire);
      return;
    }
    case 'pump': {
      t.shape(new THREE.CylinderGeometry(0.17, 0.2, h, 14), place(x, b.y0 + h / 2, z), '#4c5148', IRON, 0.35);
      t.shape(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14), place(x, b.y1, z), '#8f6330', BRASS, 0.6);
      t.shape(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 10), place(x + 0.12, b.y0 + 1.4, z + 0.12), '#6d6a50', BRASS, 0.3);
    }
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
    const across = hatch.axis === 'x';
    const [a0, a1, d0, d1] = across ? [hatch.x0, hatch.x1, hatch.z0, hatch.z1] : [hatch.z0, hatch.z1, hatch.x0, hatch.x1];
    this.wide = d1 - d0;
    const tall = hatch.y1 - hatch.y0;

    // The frame lines the opening and stands proud of the wall on both sides.
    const t = new Timber(index + 40);
    const spot = (a: number, y: number, d: number): [number, number, number] => (across ? [a, y, d] : [d, y, a]);
    const lip = 0.05;
    t.block(spot(a0 - lip, hatch.y0 - 0.12, d0 - 0.12), spot(a1 + lip, hatch.y0, d1 + 0.12), '#6b5a4c');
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
    const shut = this.hatch.axis === 'x' ? -Math.PI / 2 : 0;
    const way = this.hatch.axis === 'x' ? this.hatch.swings : -this.hatch.swings;
    this.leaf.rotation.y = shut + way * this.swing * 2.95;
    this.wheel.rotation.z = this.swing * 5;
  }
}
