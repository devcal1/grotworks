import * as THREE from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import { BERTH, buoysOf, GATES, MARKS, ROCKS, TURN } from '../../sim/course.ts';
import type { Ship } from '../../sim/race.ts';
import { WRECK } from '../../sim/shallows.ts';
import { Pointer } from './pointer.ts';
import { Timber } from './timber.ts';

const SIZE = 768;
const INK = '#2b1a10';
const spots = [BERTH, ...GATES, TURN];
const [south, north, west, east] = [Math.min(...spots.map((s) => s.x)), Math.max(...spots.map((s) => s.x)), Math.min(...spots.map((s) => s.z)), Math.max(...spots.map((s) => s.z))];
const SCALE = (SIZE - 170) / Math.max(north - south, east - west);
/** Where a place in the world is on the sheet. North is +X, as on every compass here, and up. */
const spot = (p: { x: number; z: number }): [number, number] => [SIZE / 2 + (p.z - (west + east) / 2) * SCALE, SIZE / 2 - (p.x - (south + north) / 2) * SCALE];
const share = (p: { x: number; z: number }): [number, number] => [spot(p)[0] / SIZE, spot(p)[1] / SIZE];
/** The lamp over it. */
const LAMP = [0.22, 0.17, 0.1] as const;

/** The chart propped up on the cabin table: the whole course, and where the ship is on it. North is up the sheet. */
export class SeaChart {
  readonly mesh: THREE.Mesh;
  static readonly wide = 0.96;
  private readonly canvas = document.createElement('canvas');
  private readonly under = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  private readonly us = new Pointer(SeaChart.wide, SeaChart.wide, SIZE, '#c2391c', LAMP);
  private readonly them = new Pointer(SeaChart.wide, SeaChart.wide, SIZE, '#2f6a4c', LAMP, 0.8);
  /** The marks passed when it was last drawn. */
  private passed = -1;

  constructor(painted: THREE.Material) {
    for (const c of [this.canvas, this.under]) c.width = c.height = SIZE;
    drawCourse(pen(this.under));
    pen(this.canvas).drawImage(this.under, 0, 0);
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const paper = new THREE.MeshStandardNodeMaterial({ map: this.map, roughness: 0.9 });
    paper.emissiveNode = texture(this.map).rgb.mul(vec3(...LAMP));
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SeaChart.wide, SeaChart.wide), paper);
    this.mesh.receiveShadow = true;
    this.them.group.visible = false;
    this.mesh.add(this.us.group, this.them.group);
    const board = new Timber(941);
    const half = SeaChart.wide / 2 + 0.05;
    board.block([-half, -half, -0.05], [half, half, -0.012], '#6b5642');
    for (const s of [-1, 1]) board.beam(new THREE.Vector3(s * half * 0.8, -half * 0.3, -0.2), new THREE.Vector3(0, -1, -0.62), new THREE.Vector3(1, 0, 0), [0.62, 0.05, 0.05], '#5f5046');
    this.mesh.add(new THREE.Mesh(board.geometry(), painted));
  }

  /** The sheet is only drawn again when there is another mark to make for. */
  update(ship: Ship): void {
    this.us.put(...share(ship), ship.heading - Math.PI / 2);
    if (ship.gnomes) this.them.put(...share(ship.gnomes), ship.gnomes.heading - Math.PI / 2);
    this.them.group.visible &&= !!ship.gnomes;
    if (ship.passed === this.passed) return;
    this.passed = ship.passed;
    const p = pen(this.canvas);
    p.drawImage(this.under, 0, 0);
    const mark = MARKS[ship.passed];
    if (mark !== undefined) {
      const at = GATES[mark] ?? TURN;
      p.strokeStyle = '#c2391c';
      p.lineWidth = 4;
      p.beginPath();
      p.arc(...spot(at), 27, 0, Math.PI * 2);
      p.stroke();
    }
    this.map.needsUpdate = true;
  }
}

const pen = (canvas: HTMLCanvasElement) => canvas.getContext('2d', { willReadFrequently: true })!;

function drawCourse(c: CanvasRenderingContext2D): void {
  c.fillStyle = '#cdb98a';
  c.fillRect(0, 0, SIZE, SIZE);
  const stain = c.createRadialGradient(SIZE * 0.45, SIZE * 0.4, SIZE * 0.2, SIZE / 2, SIZE / 2, SIZE * 0.75);
  stain.addColorStop(0, '#0000');
  stain.addColorStop(1, '#5a3a1880');
  c.fillStyle = stain;
  c.fillRect(0, 0, SIZE, SIZE);
  const dot = (x: number, z: number, r: number) => {
    c.beginPath();
    c.arc(...spot({ x, z }), r, 0, Math.PI * 2);
    c.fill();
  };
  c.strokeStyle = '#5a3a2299';
  c.lineWidth = 3;
  c.setLineDash([10, 9]);
  c.beginPath();
  for (const s of spots) c.lineTo(...spot(s));
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = '#4f4238';
  for (const r of ROCKS) if (r.x !== TURN.x) dot(r.x, r.z, Math.max(3.5, r.r * SCALE * 1.3));
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const [i, g] of GATES.entries()) {
    for (const { side, x, z } of buoysOf(g)) {
      c.fillStyle = side < 0 ? '#9c2f1c' : '#2f6a40';
      dot(x, z, 6);
    }
    c.fillStyle = INK;
    c.font = 'italic 700 23px Georgia, serif';
    // Clear of its rocks, to one side of the way.
    const [x, y] = spot(g);
    c.fillText(i ? String(i) : 'Start and finish', x + (i ? 40 : 110), y + (i ? 30 : 16));
  }
  c.save();
  c.translate(...spot(TURN));
  c.fillStyle = '#9c2f1c';
  c.beginPath();
  for (let i = 0; i < 16; i++) c.lineTo(Math.cos(i * Math.PI / 8) * (i % 2 ? 8 : 19), Math.sin(i * Math.PI / 8) * (i % 2 ? 8 : 19));
  c.fill();
  c.restore();
  c.fillStyle = INK;
  c.font = 'italic 700 23px Georgia, serif';
  c.fillText('The light', spot(TURN)[0], spot(TURN)[1] - 36);
  // Somebody has been here before, with a wetter pen.
  const [wx, wy] = spot(WRECK);
  c.strokeStyle = '#1c1210';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(wx - 11, wy - 10); c.lineTo(wx + 11, wy + 11);
  c.moveTo(wx + 11, wy - 11); c.lineTo(wx - 10, wy + 10);
  c.stroke();
  c.fillText('Wreck!', wx, wy + 34);

  // Which way is up, and which way the weather comes from.
  const [x, y] = [104, 130];
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(x, y + 48); c.lineTo(x, y - 40);
  c.moveTo(x - 12, y - 24); c.lineTo(x, y - 44); c.lineTo(x + 12, y - 24);
  c.moveTo(x - 30, y + 6); c.lineTo(x + 30, y + 6);
  c.stroke();
  c.font = '700 30px Georgia, serif';
  c.fillText('N', x, y - 64);
  c.font = 'italic 21px Georgia, serif';
  c.fillText('Wind from the north', x + 6, y + 82);
}
