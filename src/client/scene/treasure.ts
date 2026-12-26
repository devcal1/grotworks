import * as THREE from 'three/webgpu';
import { cameraPosition, exp, length, positionLocal, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Pose } from '../../sim/diving.ts';
import { type Place, toLocal } from '../../sim/diving.ts';
import { type Kind, SALVAGE, type Shape } from '../../sim/salvage.ts';
import { heldAt, type Trip } from '../../sim/voyage.ts';
import type { Player } from '../../sim/world.ts';
import { seaTime } from './sea.ts';
import { BRASS, type Finish, IRON, Timber, WOOD } from './timber.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lathe = (line: [number, number][], sides = 20) => new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), sides);
const ball = (r: number, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz);
const rod = (r0: number, r1: number, long: number, sides = 14) => new THREE.CylinderGeometry(r0, r1, long, sides);
const ring = (r: number, thick: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, thick, 8, 26, arc);

const GOLD = '#d79a2c';
const SILVER = '#b9bdc0';
const PEARL: Finish = [0, 0.45, 1];
const GEM: Finish = [0.3, 0.12, 1];

/** How each piece is made, about its own middle. `rich` is the better sort of a thing there are two of. */
const MAKE: Record<Shape, (t: Timber, rich: boolean) => void> = {
  fittings(t) {
    // An open crate, with what it holds sticking out of the top.
    for (const y of [-0.24, -0.11, 0.02]) {
      for (const z of [-0.2, 0.2]) t.beam(v3(0, y, z), v3(1, 0, 0), v3(0, 0, 1), [0.6, 0.025, 0.115], '#8a6c4a');
      for (const x of [-0.29, 0.29]) t.beam(v3(x, y, 0), v3(0, 0, 1), v3(1, 0, 0), [0.4, 0.025, 0.115], '#7a5b40');
    }
    for (const x of [-0.28, 0.28]) for (const z of [-0.18, 0.18]) t.block([x - 0.025, -0.28, z - 0.025], [x + 0.025, 0.09, z + 0.025], '#5f4836');
    t.block([-0.28, -0.28, -0.19], [0.28, -0.25, 0.19], '#5f4836');
    for (const [x, lean] of [[-0.2, 0.12], [-0.12, 0.04], [-0.05, -0.06]] as const) t.beam(v3(x, 0.05, -0.05 + x * 0.3), v3(lean, 1, 0.1), v3(1, 0, 0), [0.56, 0.035, 0.15], '#9a7a54');
    for (const x of [0.06, 0.11]) t.beam(v3(x, 0, 0.02), v3(0.1, 1, 0), v3(1, 0, 0.1), [0.38, 0.02, 0.32], '#6a6f79', { finish: IRON });
    t.shape(rod(0.08, 0.08, 0.12, 16), place(0.2, 0.08, 0.05, 0.3, 0, 0.3), '#d9803f', BRASS, 0.6);
    for (const s of [-1, 1]) t.shape(rod(0.1, 0.1, 0.02, 16), place(0.2 - s * 0.02, 0.08 + s * 0.067, 0.05 + s * 0.02, 0.3, 0, 0.3), '#7a5638', WOOD, 0.4);
  },
  kettle(t) {
    t.shape(lathe([[0, -0.2], [0.19, -0.2], [0.25, -0.08], [0.22, 0.08], [0.12, 0.17], [0, 0.18]]), place(0, 0, 0), '#9c5b38', BRASS, 0.5);
    t.shape(rod(0.03, 0.055, 0.3), place(0.27, 0.05, 0, 0, 0, -0.85), '#9c5b38', BRASS, 0.5);
    t.shape(ring(0.18, 0.02, Math.PI), place(0, 0.12, 0), '#34333b', IRON, 0.4);
    t.shape(ball(0.04), place(0, 0.21, 0), '#34333b', IRON, 0.6);
  },
  lamp(t, rich) {
    const metal = rich ? GOLD : '#7d6a3c';
    t.shape(lathe([[0, -0.26], [0.17, -0.26], [0.18, -0.2], [0.1, -0.15], [0.12, -0.12], [0, -0.12]]), place(0, 0, 0), metal, BRASS, 0.5);
    t.shape(rod(0.09, 0.11, 0.26), place(0, 0.01, 0), rich ? '#fff0b0' : '#8fb0a0', PEARL, 0.1);
    for (let i = 0; i < 6; i++) t.shape(rod(0.012, 0.012, 0.3, 6), place(Math.cos(i * 1.047) * 0.125, 0.01, Math.sin(i * 1.047) * 0.125), metal, BRASS, 0.6);
    t.shape(lathe([[0.15, 0.14], [0.13, 0.19], [0.05, 0.25], [0.04, 0.29], [0, 0.29]]), place(0, 0, 0), metal, BRASS, 0.6);
    t.shape(ring(0.08, 0.014), place(0, 0.36, 0, 0, 0.4), metal, BRASS, 0.6);
  },
  clock(t, rich) {
    const wood = rich ? GOLD : '#6a4330';
    const finish = rich ? BRASS : WOOD;
    t.block([-0.22, -0.28, -0.1], [0.22, -0.2, 0.1], wood, finish);
    t.block([-0.17, -0.2, -0.08], [0.17, 0.12, 0.08], wood, finish);
    t.shape(rod(0.2, 0.2, 0.17, 28), place(0, 0.08, 0, Math.PI / 2), wood, finish, 0.5);
    t.shape(rod(0.155, 0.155, 0.185, 28), place(0, 0.08, 0, Math.PI / 2), '#e6dcc0', PEARL, 0.1);
    t.shape(ring(0.165, 0.02), place(0, 0.08, 0.09), GOLD, BRASS, 0.7);
    t.block([-0.008, 0.08, 0.092], [0.008, 0.19, 0.1], '#1d1a1c', IRON);
    t.block([0, 0.072, 0.092], [0.085, 0.088, 0.1], '#1d1a1c', IRON);
    if (rich) for (const x of [-0.17, 0, 0.17]) t.shape(ball(0.035), place(x, x ? 0.2 : 0.33, 0), GOLD, BRASS, 0.8);
  },
  plates(t) {
    for (let i = 0; i < 7; i++) t.shape(lathe([[0, 0], [0.12, 0], [0.2, 0.03], [0.21, 0.04], [0.12, 0.016], [0, 0.014]], 26), place(t.random(-0.02, 0.02), -0.26 + i * 0.045, t.random(-0.02, 0.02), t.random(-0.05, 0.05), 0, t.random(-0.05, 0.05)), i % 3 ? '#d6d0c0' : '#7f9fb0', PEARL, 0.3);
  },
  boot(t) {
    t.shape(ball(0.13, 1.75, 0.75, 0.85), place(0.1, -0.17, 0), '#5a3726', PEARL, 0.4);
    t.shape(lathe([[0.1, -0.15], [0.115, 0], [0.14, 0.2], [0.15, 0.22], [0.12, 0.2], [0.09, 0]]), place(-0.06, 0, 0, 0, 0, 0.08), '#5a3726', PEARL, 0.5);
    t.block([-0.17, -0.28, -0.1], [0.32, -0.24, 0.1], '#2e2320');
    for (const y of [-0.05, 0.06]) t.shape(ring(0.125, 0.016), place(-0.06, y, 0, Math.PI / 2), '#8f6330', BRASS, 0.6);
  },
  flask(t) {
    t.shape(rod(0.15, 0.15, 0.4, 20), place(0, 0, 0, 0, 0, Math.PI / 2), '#3f7f7a', IRON, 0.5);
    for (const x of [-0.2, 0.2]) t.shape(ball(0.15, 0.6, 1, 1), place(x, 0, 0), '#3f7f7a', IRON, 0.5);
    for (const x of [-0.12, 0.12]) t.shape(ring(0.155, 0.02), place(x, 0, 0, 0, Math.PI / 2), GOLD, BRASS, 0.6);
    t.shape(rod(0.03, 0.04, 0.12), place(0.32, 0, 0, 0, 0, Math.PI / 2), GOLD, BRASS, 0.6);
    t.shape(ring(0.055, 0.014), place(0.37, 0, 0, 0, Math.PI / 2), '#a3412c', IRON, 0.6);
  },
  cup(t, rich) {
    const metal = rich ? SILVER : '#7c7f80';
    t.shape(lathe([[0, -0.24], [0.12, -0.24], [0.11, -0.21], [0.03, -0.17], [0.03, -0.05], [0.12, 0.02], [0.16, 0.14], [0.15, 0.22], [0.13, 0.22], [0.12, 0.08], [0, 0.03]]), place(0, 0, 0), metal, BRASS, rich ? 0.3 : 0.7);
    for (const s of [-1, 1]) t.shape(ring(0.07, 0.014, Math.PI), place(s * 0.15, 0.1, 0, 0, 0, s * -Math.PI / 2), metal, BRASS, 0.5);
    if (rich) for (let i = 0; i < 6; i++) t.shape(ball(0.022), place(Math.cos(i * 1.047) * 0.155, 0.13, Math.sin(i * 1.047) * 0.155), '#3a6fd0', GEM, 0);
  },
  skull(t) {
    t.shape(ball(0.21, 0.92, 0.95, 1.08), place(0, 0.03, -0.02), '#e2d3aa', PEARL, 0.4);
    t.shape(ball(0.12, 1, 0.8, 0.9), place(0, -0.15, 0.1), '#d8c79c', PEARL, 0.5);
    for (const s of [-1, 1]) {
      t.shape(ball(0.062), place(s * 0.08, 0.01, 0.165), '#120d10', PEARL, 0);
      t.shape(new THREE.OctahedronGeometry(0.05), place(s * 0.08, 0.01, 0.205), '#e8263e', GEM, 0);
      // Goblin skulls keep their ears.
      t.shape(new THREE.ConeGeometry(0.06, 0.3, 8).scale(1, 1, 0.4), place(s * 0.27, 0.1, -0.02, 0, 0, s * -1.15), '#d8c79c', PEARL, 0.5);
    }
    for (let i = 0; i < 5; i++) t.shape(new THREE.ConeGeometry(0.018, 0.05, 6), place(-0.06 + i * 0.03, -0.2, 0.19, Math.PI), '#f0e6c4', PEARL, 0.2);
    t.shape(new THREE.OctahedronGeometry(0.045), place(0, 0.16, 0.17), '#29c37a', GEM, 0);
  },
  crown(t) {
    t.shape(new THREE.CylinderGeometry(0.24, 0.21, 0.15, 28, 1, true), place(0, -0.12, 0), GOLD, BRASS, 0.6);
    t.shape(new THREE.CylinderGeometry(0.235, 0.205, 0.15, 28, 1, true).scale(-1, 1, 1), place(0, -0.12, 0), GOLD, BRASS, 0.4);
    for (const [y, r] of [[-0.2, 0.215], [-0.045, 0.245]] as const) t.shape(ring(r, 0.02), place(0, y, 0, Math.PI / 2), GOLD, BRASS, 0.8);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.8976;
      t.shape(new THREE.ConeGeometry(0.055, 0.24, 4), place(Math.cos(a) * 0.245, 0.07, Math.sin(a) * 0.245, 0, -a), GOLD, BRASS, 0.6);
      t.shape(ball(0.03), place(Math.cos(a) * 0.245, 0.2, Math.sin(a) * 0.245), '#f3e9d0', PEARL, 0);
      t.shape(new THREE.OctahedronGeometry(0.042), place(Math.cos(a + 0.45) * 0.24, -0.12, Math.sin(a + 0.45) * 0.24), ['#e8263e', '#3a6fd0', '#29c37a'][i % 3]!, GEM, 0);
    }
  },
  capstan(t) {
    t.shape(lathe([[0, -0.4], [0.5, -0.4], [0.5, -0.3], [0.3, -0.24], [0.24, 0.1], [0.38, 0.2], [0.42, 0.24], [0.42, 0.38], [0.34, 0.43], [0, 0.43]], 24), place(0, 0, 0), '#6d4b34', WOOD, 0.5);
    for (let i = 0; i < 8; i++) t.block([-0.03, -0.3, 0.22], [0.03, 0.16, 0.34], '#7d5a3e');
    for (const y of [-0.35, 0.31]) t.shape(ring(y < 0 ? 0.5 : 0.425, 0.03), place(0, y, 0, Math.PI / 2), '#34333b', IRON, 0.6);
    for (let i = 0; i < 3; i++) t.beam(v3(Math.cos(i * 2.09) * 0.68, 0.31, Math.sin(i * 2.09) * 0.68), v3(Math.cos(i * 2.09), 0, Math.sin(i * 2.09)), v3(0, 1, 0), [0.62, 0.08, 0.08], '#8a6a48');
  },
  figurehead(t) {
    // Lying on her back, her tail to -X. The paint has mostly stayed on.
    const line = (x: number, y: number, r: number, sx: number, colour: string) => t.shape(ball(r, sx, 1, 1), place(x, y, 0), colour, PEARL, 0.5);
    for (let i = 0; i < 8; i++) line(-0.95 + i * 0.12, -0.1 + Math.sin(i * 0.5) * 0.1, 0.09 + i * 0.022, 1.2, i % 2 ? '#2f7f78' : '#3b9a88');
    for (const s of [-1, 1]) t.shape(ball(0.2, 1.3, 0.25, 0.55), place(-1.12, -0.08, s * 0.14, 0, s * 0.6), '#3b9a88', PEARL, 0.6);
    line(0.08, 0.02, 0.23, 1.25, '#dcb394');
    line(0.27, 0.05, 0.26, 0.9, '#a93a35');
    line(0.66, 0.1, 0.2, 1.05, '#e4bd9d');
    line(0.74, -0.02, 0.23, 1.1, '#c4772c');
    for (const s of [-1, 1]) {
      t.shape(rod(0.05, 0.065, 0.5), place(0.18, 0.2, s * 0.17, 0, s * 0.35, Math.PI / 2 - 0.25), '#e4bd9d', PEARL, 0.4);
      t.shape(ball(0.026), place(0.68, 0.29, s * 0.075), '#1b1518', PEARL, 0);
      t.shape(rod(0.05, 0.02, 0.75), place(0.42, -0.02, s * 0.24, 0, s * 0.15, Math.PI / 2), '#c4772c', PEARL, 0.5);
    }
    t.shape(ring(0.05, 0.012, Math.PI), place(0.6, 0.29, 0, Math.PI / 2, 0, Math.PI / 2), '#a93a35', PEARL, 0);
    t.block([-0.25, -0.34, -0.12], [0.75, -0.18, 0.12], '#5a4334');
  },
  cannon(t) {
    const bronze = '#a7793c';
    t.shape(lathe([[0, -0.85], [0.07, -0.84], [0.05, -0.76], [0.2, -0.7], [0.23, -0.62], [0.2, -0.56], [0.2, -0.2], [0.17, -0.16], [0.16, 0.3], [0.13, 0.62], [0.17, 0.7], [0.17, 0.76], [0.08, 0.77], [0.08, 0.4], [0, 0.4]]), place(0, 0, 0, 0, 0, -Math.PI / 2), bronze, BRASS, 0.5);
    for (const x of [-0.56, -0.18, 0.32]) t.shape(ring(x > 0 ? 0.16 : 0.205, 0.025), place(x, 0, 0, 0, Math.PI / 2), bronze, BRASS, 0.8);
    t.shape(rod(0.06, 0.06, 0.56), place(-0.08, -0.03, 0, Math.PI / 2), bronze, BRASS, 0.6);
    for (const s of [-1, 1]) t.shape(ring(0.07, 0.018, Math.PI), place(-0.08, 0.17, s * 0.06, 0, Math.PI / 2), bronze, BRASS, 0.7);
  },
  strongbox(t) {
    t.block([-0.48, -0.34, -0.32], [0.48, 0.12, 0.32], '#4a2f28');
    t.shape(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 20, 1, false, 0, Math.PI), place(0, 0.12, 0, 0, 0, Math.PI / 2), '#5b3a2e', WOOD, 0.4);
    for (const x of [-0.4, 0, 0.4]) {
      t.shape(new THREE.CylinderGeometry(0.335, 0.335, 0.09, 20, 1, false, 0, Math.PI), place(x, 0.12, 0, 0, 0, Math.PI / 2), '#34333b', IRON, 0.7);
      t.block([x - 0.045, -0.35, -0.335], [x + 0.045, 0.12, 0.335], '#34333b', IRON);
    }
    t.block([-0.11, -0.08, 0.32], [0.11, 0.16, 0.38], GOLD, BRASS);
    t.shape(ball(0.03, 1, 1.4, 0.6), place(0, 0.04, 0.38), '#140f10', IRON, 0);
    for (const s of [-1, 1]) t.shape(ring(0.09, 0.02), place(s * 0.51, -0.04, 0, 0, Math.PI / 2), GOLD, BRASS, 0.6);
    // It did not shut properly the last time.
    for (let i = 0; i < 7; i++) t.shape(rod(0.05, 0.05, 0.012, 14), place(-0.2 + i * 0.07, 0.13, 0.33 + (i % 2) * 0.03, 1.2, i, 0), GOLD, BRASS, 0.8);
  },
  nephew(t) {
    // A barrel, with two eyes at the bung hole and a hat on the lid.
    t.shape(lathe([[0, -0.36], [0.22, -0.36], [0.28, -0.16], [0.295, 0], [0.28, 0.16], [0.22, 0.34], [0, 0.34]], 22), place(0, 0, 0), '#7d5b3c', WOOD, 0.4);
    for (const [y, r] of [[-0.28, 0.255], [-0.11, 0.292], [0.11, 0.292], [0.27, 0.255]] as const) t.shape(ring(r, 0.016), place(0, y, 0, Math.PI / 2), '#34333b', IRON, 0.6);
    t.shape(ball(0.1, 1.5, 0.75, 0.4), place(0, 0.02, 0.275), '#0d0a0c', PEARL, 0);
    for (const s of [-1, 1]) {
      t.shape(ball(0.045), place(s * 0.06, 0.025, 0.3), '#f4e27a', PEARL, 0);
      t.shape(ball(0.019), place(s * 0.055, 0.025, 0.34), '#120d10', PEARL, 0);
      // His ears would not go in.
      t.shape(new THREE.ConeGeometry(0.07, 0.34, 8).scale(1, 1, 0.35), place(s * 0.34, 0.33, 0, 0, 0, s * -1.05), '#6f9a4a', PEARL, 0.4);
    }
    t.shape(rod(0.24, 0.26, 0.03, 20), place(0.02, 0.37, 0, 0.05, 0, 0.09), '#8f3a30', PEARL, 0.4);
    t.shape(rod(0.11, 0.15, 0.17, 16), place(0.03, 0.46, 0, 0.05, 0, 0.09), '#8f3a30', PEARL, 0.4);
    t.shape(ring(0.145, 0.016), place(0.025, 0.4, 0, Math.PI / 2 + 0.05, 0.09), GOLD, BRASS, 0.5);
  },
  bell(t) {
    // On its side, as it fell, with a bite out of the lip.
    const lying = (g: THREE.BufferGeometry, x: number, y: number, z: number, colour: string, finish: Finish, worn: number) => t.shape(g, place(x, y, z, 0, 0, Math.PI / 2 - 0.12), colour, finish, worn);
    lying(lathe([[0, 0.38], [0.2, 0.3], [0.24, -0.08], [0.3, -0.3], [0.39, -0.47], [0.45, -0.48], [0.45, -0.44], [0.36, -0.32], [0.29, -0.1], [0.26, 0.2], [0.22, 0.4], [0.13, 0.48], [0, 0.5]], 30), 0, 0.04, 0, '#9c7a3a', BRASS, 0.6);
    for (const [along, r] of [[0.2, 0.268], [-0.14, 0.305], [-0.36, 0.395]] as const) t.shape(ring(r, 0.018), place(-along * 0.993, 0.04 + along * 0.12, 0, 0, Math.PI / 2, 0.12), '#b8923e', BRASS, 0.8);
    t.shape(ring(0.1, 0.035), place(-0.58, 0.1, 0), '#8a6a34', BRASS, 0.6);
    t.shape(rod(0.03, 0.03, 0.5), place(0.18, -0.08, 0.02, 0, 0, Math.PI / 2 + 0.2), '#34333b', IRON, 0.5);
    t.shape(ball(0.09), place(0.44, -0.16, 0.02), '#34333b', IRON, 0.6);
  },
  heart(t) {
    // What made it all go: a copper vessel with a glow at its seams, and the stumps of its pipes.
    t.shape(ball(0.36, 1.05, 1.1, 0.9), place(0.06, -0.02, 0), '#b5613a', BRASS, 0.5);
    t.shape(ball(0.28, 1, 1.15, 0.95), place(-0.2, 0.08, 0.05), '#a5553a', BRASS, 0.5);
    t.shape(ball(0.2, 1.1, 1, 1), place(0.1, -0.28, 0.02), '#8c452f', BRASS, 0.5);
    for (const [x, y, z, r, turn] of [[0.06, -0.02, 0, 0.37, 0.3], [-0.2, 0.08, 0.05, 0.29, -0.4]] as const) t.shape(ring(r, 0.026), place(x, y, z, 0, turn), '#ff9a4a', GEM, 0);
    for (const [x, y, z, lean, long, r] of [[0.14, 0.42, 0, -0.25, 0.34, 0.09], [-0.12, 0.44, 0.06, 0.3, 0.26, 0.075], [-0.42, 0.22, 0.05, 1.1, 0.24, 0.07], [0.42, 0.16, -0.04, -1.2, 0.26, 0.08]] as const) {
      t.shape(rod(r, r, long), place(x, y, z, 0, 0, lean), '#6a4a3a', IRON, 0.5);
      t.shape(ring(r + 0.02, 0.025), place(x - Math.sin(lean) * long * 0.5, y + Math.cos(lean) * long * 0.5, z, Math.PI / 2, -lean), GOLD, BRASS, 0.7);
    }
    for (let i = 0; i < 9; i++) t.shape(ball(0.024), place(0.06 + Math.cos(i * 0.7) * 0.25, -0.02 + Math.sin(i * 0.7) * 0.26, 0.24), '#d9a24a', BRASS, 0.8);
  },
  tooth(t) {
    // A back tooth, with three roots, and what is left of a very old meal.
    const [ivory, old] = ['#d8cba4', '#a08a5c'];
    t.shape(ball(0.4, 1.05, 0.72, 0.92), place(0, 0.12, 0), ivory, PEARL, 0.7);
    for (const [x, z] of [[-0.21, -0.17], [0.21, -0.17], [-0.2, 0.18], [0.22, 0.17]] as const) t.shape(ball(0.2, 1, 0.75, 1), place(x, 0.33, z), '#e6dbb8', PEARL, 0.6);
    for (const [x, z, lean, tip] of [[-0.24, -0.05, 0.35, 0.3], [0.24, -0.08, -0.35, 0.3], [0.02, 0.2, 0, 0.34]] as const) t.shape(new THREE.ConeGeometry(0.15, 0.46, 10).rotateX(Math.PI), place(x, -0.14, z, z * 1.2, 0, lean * tip), old, PEARL, 0.8);
    t.shape(ring(0.37, 0.035), place(0, -0.03, 0, Math.PI / 2), '#6f5f40', WOOD, 0.8);
    t.shape(ball(0.07, 1, 0.5, 1), place(0.02, 0.4, 0.01), '#3a3026', WOOD, 0.6);
  },
  pearl(t) {
    // In the only oyster that would have it.
    const shell = (tilt: number, y: number) => {
      t.shape(ball(0.3, 1, 0.3, 0.85), place(0, y, 0, tilt), '#5d5a63', PEARL, 0.6);
      // Ridges, each a slice of a slightly larger shell.
      for (let i = -3; i <= 3; i++) {
        const part = Math.sqrt(1 - (i * 0.27) ** 2);
        t.shape(ball(0.3, 0.05, 0.33 * part, 0.88 * part), place(i * 0.081, y, 0, tilt), '#7d7884', PEARL, 0.5);
      }
    };
    shell(0, -0.16);
    shell(-0.75, 0.13);
    t.shape(ball(0.24, 1, 0.2, 0.8), place(0, -0.09, 0.02), '#d9c6d4', PEARL, 0);
    t.shape(ball(0.115), place(0, 0.02, 0.06), '#1c1930', GEM, 0);
    t.shape(ball(0.03), place(-0.035, 0.1, 0.12), '#a99cff', GEM, 0);
  },
  idol(t) {
    const jade = '#4fae86';
    t.shape(rod(0.4, 0.44, 0.14, 8), place(0, -0.4, 0), GOLD, BRASS, 0.6);
    t.shape(ball(0.34, 1.05, 0.95, 0.95), place(0, -0.12, 0), jade, GEM, 0.4);
    t.shape(ball(0.3, 1.15, 0.9, 0.95), place(0, 0.32, 0.02), jade, GEM, 0.4);
    for (const s of [-1, 1]) {
      t.shape(new THREE.ConeGeometry(0.12, 0.5, 10).scale(1, 1, 0.4), place(s * 0.5, 0.42, 0, 0, 0, s * -1.25), jade, GEM, 0.6);
      t.shape(ball(0.07), place(s * 0.12, 0.4, 0.24), GOLD, BRASS, 0.2);
      t.shape(ball(0.03), place(s * 0.12, 0.4, 0.305), '#0f1512', GEM, 0);
      t.shape(ball(0.12, 1, 0.8, 1.3), place(s * 0.24, -0.33, 0.24), jade, GEM, 0.5);
      t.shape(ball(0.09, 1.3, 0.8, 0.9), place(s * 0.2, -0.06, 0.29, 0, 0, s * 0.5), jade, GEM, 0.5);
    }
    t.shape(ring(0.17, 0.028, 2.3), place(0, 0.32, 0.245, 0, 0, Math.PI + 0.42), GOLD, BRASS, 0.3);
    t.shape(new THREE.OctahedronGeometry(0.06), place(0, 0.56, 0.18), '#e8263e', GEM, 0);
  },
};

const made = new Map<Kind, THREE.BufferGeometry>();
/** The shape of something out of a wreck. */
export function treasureOf(kind: Kind): THREE.BufferGeometry {
  let g = made.get(kind);
  if (g) return g;
  const t = new Timber(500 + made.size);
  MAKE[kind.shape](t, SALVAGE.some((k) => k.shape === kind.shape && k.worth < kind.worth));
  made.set(kind, g = t.geometry());
  return g;
}

/** Everything there is to bring up, out in the sea, and the winch's rope. In the vessel's coordinates, like the divers. */
export class Treasures {
  readonly group = new THREE.Group();
  private readonly pieces: THREE.Mesh[];
  private readonly glints: { sprite: THREE.Sprite; strength: THREE.UniformNode<'float', number> }[];
  private readonly reel: Reel;
  private readonly kinds: Kind[];

  constructor(painted: THREE.Material, kinds: Kind[]) {
    this.kinds = kinds;
    this.reel = new Reel(painted);
    this.pieces = kinds.map((k) => {
      const m = new THREE.Mesh(treasureOf(k), painted);
      m.userData.wet = DRY;
      this.group.add(m);
      return m;
    });
    this.glints = kinds.map((k, i) => {
      const strength = uniform(0);
      const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const p = positionLocal.xy.mul(2);
      const far = length(positionWorld.sub(cameraPosition));
      // A four-pointed glint over a soft glow, and mostly asleep.
      const star = exp(p.x.abs().mul(-30)).mul(exp(p.y.abs().mul(-5))).add(exp(p.y.abs().mul(-30)).mul(exp(p.x.abs().mul(-5))));
      const wink = sin(seaTime.mul(0.9 + (i % 5) * 0.13).add(i * 1.9)).max(0).pow(6);
      const edge = smoothstep(1, 0.6, length(p));
      m.colorNode = vec3(1, 0.78, 0.36).mul(star.mul(wink.mul(3.4).add(0.5)).add(exp(length(p).mul(-6)).mul(0.8))).mul(edge).mul(strength).mul(exp(far.mul(-0.02))).mul(smoothstep(1.2, 4, far));
      const sprite = new THREE.Sprite(m as unknown as THREE.SpriteMaterial);
      sprite.scale.setScalar(1.1 + Math.min(1.8, k.worth / 70));
      sprite.renderOrder = 7;
      this.group.add(sprite);
      return { sprite, strength };
    });
    this.group.add(this.reel.group);
  }

  /** `self` is the player, whose own burden is drawn where its own hands are. `block` is what the rope runs over. */
  update(craft: Pose, trip: Trip, divers: Player[], self: Player | null, camera: THREE.Camera, block: Place): void {
    const by = new Map(divers.map((d) => [d.id, d]));
    for (const [i, p] of trip.pieces.entries()) {
      const mesh = this.pieces[i]!;
      const glint = this.glints[i]!;
      mesh.visible = p.at === 'sea';
      glint.sprite.visible = mesh.visible && !p.by.length;
      if (!mesh.visible) continue;
      const at = v3(0, 0, 0).copy(toLocal(craft, p) as THREE.Vector3);
      const kind = this.kinds[i]!;
      const hands = p.by.map((id) => by.get(id)).filter((d) => !!d);
      const heavy = !!kind.heavy;
      if (hands.length === (heavy ? 2 : 1)) {
        const own = !heavy && self !== null && hands[0] === self;
        if (own) at.set(0, -0.55, -1.0).applyQuaternion(camera.quaternion).add(camera.position);
        else {
          at.set(0, 0, 0);
          for (const d of hands) at.addScaledVector(heldAt(d) as THREE.Vector3, 1 / hands.length);
        }
        const [a, b] = hands;
        const turn = b ? Math.atan2(-(b.z - a!.z), b.x - a!.x) : a!.yaw + (own ? 0.5 : 0);
        mesh.rotation.set(0, turn, 0);
      } else mesh.rotation.set(Math.sin(i * 2.3) * 0.3, i * 1.7 - craft.heading * -1, Math.sin(i * 4.1) * 0.35);
      mesh.position.copy(at);
      glint.sprite.position.copy(at).y += 0.15;
      glint.strength.value = 0.35 + Math.min(1.4, kind.worth / 60);
    }
    // Where the rope's end is.
    const { rope } = trip;
    const holder = by.get(rope.by);
    const end = v3(0, 0, 0).copy(toLocal(craft, rope) as THREE.Vector3);
    if (rope.piece >= 0) end.copy(this.pieces[rope.piece]!.position).y += 0.4;
    else if (holder && holder === self) end.set(0.3, -0.42, -0.85).applyQuaternion(camera.quaternion).add(camera.position);
    else if (holder) end.copy(heldAt(holder) as THREE.Vector3);
    this.reel.lay(v3(block.x, block.y, block.z), end, rope.long, !holder && rope.piece < 0);
  }
}

/** The winch's rope from its block to whoever or whatever has the end, with a hook and a glowing tag on it. */
export class Reel {
  readonly group = new THREE.Group();
  private readonly rope: THREE.Mesh;
  /** Where each corner of the rope is along it, and round it. */
  private readonly strand: { t: number; round: number }[];
  private readonly beacon: THREE.Sprite;
  private readonly hook: THREE.Mesh;

  constructor(painted: THREE.Material) {
    const t = new Timber(560);
    t.shape(new THREE.CylinderGeometry(ROPE, ROPE, 1, 7, 40, true), place(0, 0, 0), '#d9b878', WOOD, 0.3);
    this.rope = new THREE.Mesh(t.geometry(), painted);
    this.rope.frustumCulled = false;
    const spot = this.rope.geometry.getAttribute('position');
    this.strand = Array.from({ length: spot.count }, (_, i) => ({ t: 0.5 - spot.getY(i), round: Math.atan2(spot.getZ(i), spot.getX(i)) }));
    const h = new Timber(561);
    h.shape(ring(0.13, 0.036, 4.4), place(0, -0.2, 0, 0, 0, 2.4), '#a87434', BRASS, 0.8);
    h.shape(ball(0.095), place(0, 0, 0), '#c9402a', [0, 0.5, 1], 0.4);
    h.shape(ring(0.1, 0.02), place(0, 0, 0, Math.PI / 2), '#f0e6cc', WOOD, 0.2);
    this.hook = new THREE.Mesh(h.geometry(), painted);
    this.rope.userData.wet = this.hook.userData.wet = DRY;
    // A tag of glowing paint, so that the end can be found.
    const glow = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const off = length(positionLocal.xy).mul(2);
    const away = length(positionWorld.sub(cameraPosition));
    glow.colorNode = vec3(1, 0.42, 0.16).mul(exp(off.mul(-5)).sub(exp(-5)).max(0)).mul(sin(seaTime.mul(2.2)).mul(0.3).add(0.9)).mul(exp(away.mul(-0.03))).mul(smoothstep(0.8, 2.5, away));
    this.beacon = new THREE.Sprite(glow as unknown as THREE.SpriteMaterial);
    this.beacon.scale.setScalar(1.8);
    this.beacon.renderOrder = 7;
    this.group.add(this.rope, this.hook, this.beacon);
  }

  /** `long` is how much of it is out, and it sags by as much as is slack. Is the end `free` to be taken? */
  lay(from: THREE.Vector3, end: THREE.Vector3, long: number, free: boolean): void {
    const far = from.distanceTo(end);
    const sag = Math.min(2.6, Math.sqrt(Math.max(0, long ** 2 - far ** 2)) * 0.3);
    const time = seaTime.value;
    const drift = Math.min(0.35, far * 0.02);
    const at = (t: number, into: THREE.Vector3) => {
      const belly = 4 * t * (1 - t);
      into.copy(from).lerp(end, t);
      into.x += Math.sin(time * 0.7 + t * 5) * drift * belly;
      into.y -= sag * belly;
      into.z += Math.cos(time * 0.55 + t * 4) * drift * belly;
      return into;
    };
    const [spot, way] = [this.rope.geometry.getAttribute('position'), this.rope.geometry.getAttribute('normal')];
    const [here, next, along, side, up] = [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)];
    let known = -1;
    for (const [i, { t, round }] of this.strand.entries()) {
      if (t !== known) {
        known = t;
        at(t, here);
        along.copy(at(Math.min(1, t + 0.02), next)).sub(at(Math.max(0, t - 0.02), up)).normalize();
        side.set(along.y, -along.x, 0.001).normalize();
        up.crossVectors(along, side);
      }
      // Twisted as it goes, so that it looks laid and not cast.
      const turn = round + t * far * 5;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [nx, ny, nz] = [side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s];
      const fat = ROPE * (1 + 0.22 * Math.cos(round * 3));
      spot.setXYZ(i, here.x + nx * fat, here.y + ny * fat, here.z + nz * fat);
      way.setXYZ(i, nx, ny, nz);
    }
    spot.needsUpdate = way.needsUpdate = true;
    this.hook.position.copy(end);
    this.beacon.position.copy(end);
    this.beacon.visible = free;
  }
}
/** Half as thick as the winch's rope. */
const ROPE = 0.04;
/** Outside, being under water does not make a thing look wet. */
export const DRY = { y: -1000 };
