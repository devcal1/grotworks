import * as THREE from 'three/webgpu';
import type { DOCK } from '../../sim/dock.ts';
import { type Practice, type Trade, TRADES } from '../../sim/trades.ts';
import { Sign, wrapped } from './signs.ts';
import { BRASS, Timber, WOOD } from './timber.ts';

/** What says that a goblin has learned something: a medal each on its chest, and the board in the boathouse. */

/** The two colours of each trade's ribbon. */
const RIBBONS: Record<Trade, [string, string]> = {
  ears: ['#2f7f78', '#d9e6cf'], pilot: ['#2d4f8f', '#e8dcb8'], stoker: ['#25232a', '#d4622a'], carpenter: ['#4f7a35', '#d9b45c'], sparks: ['#e0a92e', '#33303a'], frogman: ['#a5302a', '#e6dcc4'],
};

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

let struck: THREE.BufferGeometry[] | null = null;
/** One for each trade, pinned at the origin, hanging down and facing -Z as goblins do. */
export function medals(painted: THREE.Material): THREE.Mesh[] {
  struck ??= TRADES.map(({ key }, i) => {
    const t = new Timber(960 + i);
    const [a, b] = RIBBONS[key];
    t.block([-0.017, -0.036, -0.004], [0.017, 0, 0.004], a);
    t.block([-0.005, -0.0365, -0.0055], [0.005, 0.0005, 0.004], b);
    t.shape(new THREE.CylinderGeometry(0.0045, 0.0045, 0.04, 6), place(0, 0.001, -0.003, 0, 0, Math.PI / 2), '#b9802f', BRASS, 0.8);
    t.shape(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 20), place(0, -0.055, -0.003, Math.PI / 2), '#c08a35', BRASS, 0.8);
    t.shape(new THREE.TorusGeometry(0.0195, 0.003, 6, 22), place(0, -0.055, -0.006), '#e0ac50', BRASS, 0.9);
    t.shape(new THREE.SphereGeometry(0.008, 8, 6).scale(1, 1, 0.5), place(0, -0.055, -0.006), '#e0ac50', BRASS, 0.9);
    return t.geometry();
  });
  return struck.map((g) => {
    const m = new THREE.Mesh(g, painted);
    m.castShadow = m.receiveShadow = true;
    return m;
  });
}

const SIZE = { wide: 1.85, high: 1.42 };

/** The board of trades, which shows whoever is looking at it their own. */
export class TradesBoard {
  readonly group = new THREE.Group();
  private readonly sign: Sign;

  constructor(painted: THREE.Material, lit: THREE.Light[], at: { x: number; y: number; z: (typeof DOCK)['z0'] }) {
    const { wide, high } = SIZE;
    this.group.position.set(at.x, at.y, at.z);
    const t = new Timber(958);
    for (const s of [-1, 1]) {
      t.beam(new THREE.Vector3(0, s * (high / 2 + 0.02), 0.03), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), [wide + 0.16, 0.08, 0.07], '#8a6c4a');
      t.beam(new THREE.Vector3(s * (wide / 2 + 0.02), 0, 0.03), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), [high, 0.08, 0.06], '#7d6246');
      for (const u of [-1, 1]) t.shape(new THREE.SphereGeometry(0.022, 10, 8), place(s * (wide / 2 + 0.02), u * (high / 2 + 0.02), 0.068), '#b9802f', BRASS, 0.8);
    }
    t.shape(new THREE.TorusGeometry(0.05, 0.012, 6, 18), place(0, high / 2 + 0.1, 0.03), '#a08c62', WOOD, 0.4);
    const frame = new THREE.Mesh(t.geometry(), painted);
    frame.castShadow = frame.receiveShadow = true;
    this.sign = new Sign(wide, high, lit, 620, 0.2);
    this.sign.mesh.position.z = 0.025;
    this.group.add(frame, this.sign.mesh);
  }

  update(practice: Practice): void {
    const parts = practice.map((n) => (n >= 1 ? 100 : Math.floor(n * 50) * 2));
    this.sign.write(parts.join(), (g, w, h) => paintBoard(g, w, h, parts));
  }
}

function paintBoard(g: CanvasRenderingContext2D, w: number, h: number, parts: number[]): void {
  g.fillStyle = '#26352f';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 22; i++) {
    g.fillStyle = `rgba(200,220,200,${0.01 + (i % 4) * 0.005})`;
    g.fillRect(0, (h * ((i * 37) % 100)) / 100, w, h * 0.03);
  }
  g.textAlign = 'center';
  g.fillStyle = '#efd694';
  g.font = `900 ${h * 0.085}px Georgia`;
  g.fillText('YOUR TRADES', w / 2, h * 0.105);
  g.fillStyle = '#c9cbb2';
  g.font = `italic ${h * 0.041}px Georgia`;
  g.fillText('Learned by doing, aboard the sub. Drowning does not count against you.', w / 2, h * 0.16);
  for (const [i, { key, title, by, does }] of TRADES.entries()) {
    const part = parts[i]!;
    const has = part >= 100;
    const y = h * (0.195 + i * 0.133);
    const row = h * 0.12;
    g.fillStyle = has ? 'rgba(217,182,94,0.17)' : 'rgba(0,0,0,0.2)';
    g.fillRect(w * 0.025, y, w * 0.95, row);
    medal(g, w * 0.07, y + row * 0.1, row * 0.8, RIBBONS[key], has);
    g.textAlign = 'left';
    g.fillStyle = has ? '#ffe09a' : '#e9e4d2';
    g.font = `bold ${h * 0.052}px Georgia`;
    g.fillText(title, w * 0.125, y + row * 0.43);
    g.font = `${h * 0.038}px Georgia`;
    g.fillStyle = has ? '#f3e4bd' : '#c9cbb2';
    // What it is for comes first, since that is why anybody would bother.
    for (const [k, line] of wrapped(g, `${does}.`, w * 0.47).slice(0, 2).entries()) g.fillText(line, w * 0.36, y + row * (0.4 + k * 0.36));
    g.fillStyle = '#bcc4ab';
    g.font = `italic ${h * 0.03}px Georgia`;
    if (!has) for (const [k, line] of wrapped(g, `By ${by}`, w * 0.225).slice(0, 2).entries()) g.fillText(line, w * 0.125, y + row * (0.68 + k * 0.24));
    const [x0, long] = [w * 0.845, w * 0.115];
    if (has) {
      g.textAlign = 'center';
      g.fillStyle = '#ffd070';
      g.font = `bold ${h * 0.031}px Georgia`;
      g.fillText('LEARNED', x0 + long / 2, y + row * 0.6);
      continue;
    }
    g.strokeStyle = '#d8d3bd';
    g.lineWidth = h * 0.004;
    g.strokeRect(x0, y + row * 0.34, long, row * 0.32);
    g.fillStyle = '#e6b44e';
    g.fillRect(x0 + h * 0.005, y + row * 0.34 + h * 0.005, (long - h * 0.01) * (part / 100), row * 0.32 - h * 0.01);
  }
}

function medal(g: CanvasRenderingContext2D, x: number, y: number, high: number, [a, b]: [string, string], has: boolean): void {
  g.save();
  // Only its shape is on the board until it is earned.
  g.globalAlpha = has ? 1 : 0.32;
  const wide = high * 0.36;
  g.fillStyle = a;
  g.fillRect(x - wide / 2, y, wide, high * 0.5);
  g.fillStyle = b;
  g.fillRect(x - wide * 0.14, y, wide * 0.28, high * 0.5);
  g.fillStyle = has ? '#d9a13c' : '#8a8f80';
  g.beginPath();
  g.arc(x, y + high * 0.73, high * 0.27, 0, 7);
  g.fill();
  g.strokeStyle = has ? '#ffe09a' : '#aab09c';
  g.lineWidth = high * 0.05;
  g.beginPath();
  g.arc(x, y + high * 0.73, high * 0.2, 0, 7);
  g.stroke();
  g.restore();
}
