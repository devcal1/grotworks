import * as THREE from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import { JOBS } from '../../sim/salvage.ts';
import { GULF, landAt, RIFTS, ROADS, START } from '../../sim/seafloor.ts';
import { CHORES, GEYSERS, PLACES, type Site, SITES } from '../../sim/sites.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import { Pointer } from './pointer.ts';

const [WIDE, HIGH] = [1024, 512];
/** What of the world is on a sheet, in metres. There is one for each place, and they differ in how far north they lie. */
const EAST = { from: -60, to: 670 };
const SCALE = WIDE / (EAST.to - EAST.from);
const NORTH: Record<Site, number> = { wreck: -130, sump: -336, kettles: -28 };
const across = (x: number) => (x - EAST.from) * SCALE;
const down = (z: number, site: Site) => (z - NORTH[site]) * SCALE;
const INK = '#2b1a10';
/** The little lamp over it. */
const LAMP = [0.34, 0.27, 0.17] as const;

/**
 * The sonar operator's chart: an old survey of the sea floor, roughly right, which every ping inks in
 * properly. A brass arrow shows the sub. The survey leaves out the rocks that stand in the way.
 */
export class Chart {
  readonly mesh: THREE.Mesh;
  static readonly size = [1.3, 0.65] as const;
  private readonly surveys = Object.fromEntries(SITES.map((s) => [s, sheet()])) as Record<Site, HTMLCanvasElement>;
  private site: Site = 'wreck';
  /** The survey of where they are bound, with what this dive's pings and its own track have added. */
  private readonly canvas = sheet();
  private readonly map: THREE.CanvasTexture;
  private readonly arrow = new Pointer(...Chart.size, WIDE, '#c2391c', LAMP);
  private dive = 0;
  private ping = 0;
  private was: { x: number; z: number } | null = null;

  constructor() {
    for (const site of SITES) drawSurvey(pen(this.surveys[site]), site);
    pen(this.canvas).drawImage(this.surveys.wreck, 0, 0);
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const paper = new THREE.MeshStandardNodeMaterial({ map: this.map, roughness: 0.9 });
    // Lit by a little lamp of its own, or it could not be read down here.
    paper.emissiveNode = texture(this.map).rgb.mul(vec3(...LAMP));
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(...Chart.size), paper);
    this.mesh.receiveShadow = true;
    this.mesh.add(this.arrow.group);
  }

  /** Only what is new is drawn, as doing the whole sheet again takes long enough to be felt. */
  update({ craft: c, dive, trip }: Sub): void {
    const site = JOBS[trip.job]?.site ?? 'wreck';
    this.arrow.put(across(c.x) / WIDE, down(c.z, site) / HIGH, c.heading);
    const ink = pen(this.canvas);
    let fresh = false;
    if (dive !== this.dive || site !== this.site) {
      ink.drawImage(this.surveys[site], 0, 0);
      fresh = true;
      Object.assign(this, { dive, site, ping: 0, was: null });
    }
    if (!this.was || Math.hypot(c.x - this.was.x, c.z - this.was.z) > 7) {
      this.was = { x: c.x, z: c.z };
      fresh = true;
      ink.fillStyle = '#8f2f1c';
      dot(ink, across(c.x), down(c.z, site), 2.2);
    }
    const { ping } = c;
    // Once the last echo is home.
    if (ping && ping.id !== this.ping && ping.age > TUNING.sonar.range / TUNING.sonar.speed) {
      this.ping = ping.id;
      fresh = true;
      for (const [i, echo] of ping.echoes.entries()) {
        if (!echo) continue;
        const way = ping.heading + (i / ping.echoes.length) * Math.PI * 2;
        const [x, y] = [across(ping.x + Math.cos(way) * Math.abs(echo)), down(ping.z + Math.sin(way) * Math.abs(echo), site)];
        // Rock to steer round is solid, rock to rise over is hollow, as on the glass.
        ink.fillStyle = INK;
        ink.strokeStyle = '#a3581c';
        ink.lineWidth = 2;
        if (echo > 0) dot(ink, x, y, 3.4);
        else {
          ink.beginPath();
          ink.arc(x, y, 3.4, 0, Math.PI * 2);
          ink.stroke();
        }
      }
    }
    if (fresh) this.map.needsUpdate = true;
  }
}

function sheet(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDE, HIGH];
  return canvas;
}
const pen = (canvas: HTMLCanvasElement) => canvas.getContext('2d', { willReadFrequently: true })!;
function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

/** What some earlier hand put in the empty part of each, and the words under it. */
const DOODLES: Record<Site, { draw(c: CanvasRenderingContext2D): void; words: [string, number, number] }> = {
  // Something with coils, drawn by a steady hand.
  wreck: {
    draw(c) {
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(700 + i * 27, 452, 13 - i * 1.7, Math.PI, 0);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(687, 452); c.quadraticCurveTo(684, 424, 668, 428); c.quadraticCurveTo(655, 432, 660, 440); c.lineTo(676, 440);
      c.moveTo(671, 433); c.lineTo(672, 433);
      c.stroke();
    },
    words: ['we are not alone', 742, 482],
  },
  // A fish that is mostly teeth, and what it carries in front of it.
  sump: {
    draw(c) {
      c.beginPath();
      c.moveTo(800, 330); c.quadraticCurveTo(770, 290, 726, 322); c.lineTo(738, 332); c.lineTo(728, 344); c.quadraticCurveTo(772, 372, 800, 330);
      c.lineTo(826, 312); c.lineTo(822, 348); c.lineTo(800, 330);
      c.moveTo(752, 305); c.quadraticCurveTo(736, 270, 706, 292);
      for (let i = 0; i < 4; i++) { c.moveTo(729 + i * 5, 321 + i); c.lineTo(733 + i * 5, 329); }
      c.moveTo(764, 318); c.lineTo(766, 318);
      c.stroke();
      c.beginPath();
      c.arc(702, 295, 5, 0, 7);
      c.stroke();
    },
    words: ['they come to light', 770, 388],
  },
  // A kettle, which is what they were named for.
  kettles: {
    draw(c) {
      c.beginPath();
      c.moveTo(196, 330); c.quadraticCurveTo(182, 284, 222, 280); c.quadraticCurveTo(262, 284, 248, 330); c.closePath();
      c.moveTo(250, 312); c.lineTo(280, 290);
      c.moveTo(204, 284); c.quadraticCurveTo(222, 246, 240, 284);
      for (let i = 0; i < 3; i++) { c.moveTo(286 + i * 11, 280 - i * 6); c.quadraticCurveTo(278 + i * 13, 266 - i * 6, 288 + i * 13, 254 - i * 7); }
      c.stroke();
    },
    words: ['count, then go', 236, 356],
  },
};

function drawSurvey(c: CanvasRenderingContext2D, site: Site): void {
  const road = ROADS[site];
  const { beacon } = PLACES[site];
  c.fillStyle = '#cdb98a';
  c.fillRect(0, 0, WIDE, HIGH);
  // Washes of colour by depth, with a line every twenty metres, as somebody once sounded it.
  const fine = 2;
  const wash = c.createImageData(WIDE / fine, HIGH / fine);
  // Sounded every few metres, and guessed at between, as surveys are.
  const lead = 4;
  const [cols, rows] = [wash.width / lead + 1, wash.height / lead + 1];
  const cast = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cast[j * cols + i] = -landAt(EAST.from + (i * lead * fine) / SCALE, NORTH[site] + (j * lead * fine) / SCALE);
  const depths = new Float32Array(wash.width * wash.height);
  for (let j = 0; j < wash.height; j++) for (let i = 0; i < wash.width; i++) {
    const [a, b] = [Math.floor(i / lead), Math.floor(j / lead)];
    const [u, v, n] = [i / lead - a, j / lead - b, b * cols + a];
    depths[j * wash.width + i] = (cast[n]! * (1 - u) + cast[n + 1]! * u) * (1 - v) + (cast[n + cols]! * (1 - u) + cast[n + cols + 1]! * u) * v;
  }
  const [light, dark] = [[205, 196, 150], [104, 138, 134]] as const;
  for (let j = 0; j < wash.height; j++) for (let i = 0; i < wash.width; i++) {
    const at = j * wash.width + i;
    const deep = Math.min(1, Math.max(0, (depths[at]! - 40) / 170));
    const band = (n: number) => Math.floor(Math.min(depths[n]!, 225) / 20);
    const line = (i && band(at) !== band(at - 1)) || (j && band(at) !== band(at - wash.width)) ? 0.72 : 1;
    for (let k = 0; k < 3; k++) wash.data[at * 4 + k] = (light[k]! + (dark[k]! - light[k]!) * deep) * line;
    wash.data[at * 4 + 3] = 255;
  }
  const small = document.createElement('canvas');
  [small.width, small.height] = [wash.width, wash.height];
  small.getContext('2d')!.putImageData(wash, 0, 0);
  c.imageSmoothingEnabled = true;
  c.drawImage(small, 0, 0, WIDE, HIGH);
  // The way somebody went before, and came back from.
  c.strokeStyle = '#5a3a2288';
  c.lineWidth = 3;
  c.setLineDash([12, 10]);
  c.beginPath();
  if (site !== 'wreck') c.moveTo(across(START.x), down(START.z, site));
  for (const m of road) if (m.x >= START.x) c.lineTo(across(m.x), down(m.z, site));
  c.stroke();
  c.setLineDash([]);
  // Rifts are hatched across, as ditches are.
  c.lineWidth = 2;
  c.strokeStyle = '#2b1a10aa';
  if (site === 'wreck') for (const r of RIFTS) for (let u = -r.long / 2 + 8; u < r.long / 2 - 8; u += 5) {
    const v = -Math.sin(u / 11) * 4;
    const at = (w: number) => [across(r.x + Math.cos(r.way) * u - Math.sin(r.way) * w), down(r.z + Math.sin(r.way) * u + Math.cos(r.way) * w, site)] as const;
    c.beginPath();
    c.moveTo(...at(v - 4));
    c.lineTo(...at(v + 4));
    c.stroke();
  }
  c.strokeStyle = INK;
  c.lineWidth = 3;
  DOODLES[site].draw(c);

  c.fillStyle = INK;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'italic 700 21px Georgia, serif';
  for (let i = 12; i < road.length - 12; i += 21) {
    const m = road[i]!;
    c.fillText(String(Math.round(-m.floor / 5) * 5), across(m.x), down(m.z, site) + 17);
  }
  c.font = 'italic 700 23px Georgia, serif';
  c.fillText(...DOODLES[site].words);
  c.font = '700 27px Georgia, serif';
  c.fillText('HOME', across(START.x), down(START.z, site) + (site === 'kettles' ? 62 : -56));
  // Whoever sounded it ran out of line here.
  if (site === 'kettles') {
    c.font = 'italic 700 20px Georgia, serif';
    c.fillText('no bottom', across((GULF.x0 + GULF.x1) / 2), down((GULF.z0 + GULF.z1) / 2, site));
    c.font = '700 27px Georgia, serif';
  }
  const name = { wreck: 'THE BELL', sump: 'THE ORGAN', kettles: 'THE HAMMER' }[site];
  c.fillText(name, across(beacon.x) - 6, down(beacon.z, site) + { wreck: -104, sump: -62, kettles: -78 }[site]);
  // What they are steering by, where they say it is.
  const cross = (x: number, z: number, r: number) => {
    for (const way of [-1, 1]) {
      c.beginPath();
      c.moveTo(across(x) - r, down(z, site) - r * way);
      c.lineTo(across(x) + r, down(z, site) + r * way);
      c.stroke();
    }
  };
  c.strokeStyle = '#8f2f1c';
  c.lineWidth = 6;
  cross(beacon.x, beacon.z, 13);
  if (site === 'kettles') {
    // Where the ground blows, and where somebody wants soundings.
    c.strokeStyle = '#a3581c';
    c.lineWidth = 2;
    for (const g of GEYSERS) for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      c.beginPath();
      c.moveTo(across(g.x) + Math.cos(a) * 3, down(g.z, site) + Math.sin(a) * 3);
      c.lineTo(across(g.x) + Math.cos(a) * 8, down(g.z, site) + Math.sin(a) * 8);
      c.stroke();
    }
    c.strokeStyle = c.fillStyle = '#1f4f6e';
    c.lineWidth = 4;
    c.font = 'italic 700 20px Georgia, serif';
    for (const [i, s] of CHORES.filter((k) => k.kind === 'sounding').entries()) {
      cross(s.x, s.z, 9);
      c.beginPath();
      c.arc(across(s.x), down(s.z, site), 17, 0, Math.PI * 2);
      c.stroke();
      c.fillText(['i', 'ii', 'iii'][i]!, across(s.x) + 28, down(s.z, site));
    }
    c.fillStyle = INK;
    c.font = '700 27px Georgia, serif';
  }
  // Which way is north, and how far is far. Home is in the way on one of them.
  if (site === 'sump') c.translate(570, 0);
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(72, 470); c.lineTo(72, 380); c.lineTo(58, 404); c.moveTo(72, 380); c.lineTo(86, 404);
  c.moveTo(140, 456); c.lineTo(140, 468); c.lineTo(140 + 100 * SCALE, 468); c.lineTo(140 + 100 * SCALE, 456);
  c.stroke();
  c.fillText('N', 72, 356);
  c.font = '700 21px Georgia, serif';
  c.fillText('100 metres', 140 + 50 * SCALE, 442);
  c.setTransform(1, 0, 0, 1, 0, 0);
  // Old damp, and darker edges.
  const stain = c.createRadialGradient(WIDE / 2, HIGH / 2, HIGH * 0.4, WIDE / 2, HIGH / 2, WIDE * 0.62);
  stain.addColorStop(0, '#0000');
  stain.addColorStop(1, '#4a2c1299');
  c.fillStyle = stain;
  c.fillRect(0, 0, WIDE, HIGH);
}
