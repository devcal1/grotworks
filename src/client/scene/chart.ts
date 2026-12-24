import * as THREE from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import { BELL, landAt, MARKS, RIFTS, START } from '../../sim/seafloor.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';

const [WIDE, HIGH] = [1024, 512];
/** What of the world is on the sheet, in metres. */
const EAST = { from: -60, to: 670 };
const SCALE = WIDE / (EAST.to - EAST.from);
const NORTH = -130;
const across = (x: number) => (x - EAST.from) * SCALE;
const down = (z: number) => (z - NORTH) * SCALE;
const INK = '#2b1a10';

/**
 * The sonar operator's chart: an old survey of the sea floor, roughly right, which every ping inks in
 * properly. A brass arrow shows the sub. The survey leaves out the rocks that stand in the way.
 */
export class Chart {
  readonly mesh: THREE.Mesh;
  static readonly size = [1.3, 0.65] as const;
  private readonly canvas = sheet();
  private readonly survey = sheet();
  /** What this dive's pings and its own track have added. */
  private readonly inked = sheet();
  private readonly map: THREE.CanvasTexture;
  private next = 0;
  private dive = 0;
  private ping = 0;
  private was: { x: number; z: number } | null = null;

  constructor() {
    drawSurvey(pen(this.survey));
    pen(this.canvas).drawImage(this.survey, 0, 0);
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const paper = new THREE.MeshStandardNodeMaterial({ map: this.map, roughness: 0.9 });
    // Lit by a little lamp of its own, or it could not be read down here.
    paper.emissiveNode = texture(this.map).rgb.mul(vec3(0.34, 0.27, 0.17));
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(...Chart.size), paper);
    this.mesh.receiveShadow = true;
  }

  /** Remembers wherever the sub goes; only redraws the sheet if it is `seen`. */
  update({ craft: c, dive }: Sub, time: number, seen: boolean): void {
    const ink = pen(this.inked);
    if (dive !== this.dive) {
      ink.clearRect(0, 0, WIDE, HIGH);
      Object.assign(this, { dive, ping: 0, was: null });
    }
    if (!this.was || Math.hypot(c.x - this.was.x, c.z - this.was.z) > 7) {
      this.was = { x: c.x, z: c.z };
      ink.fillStyle = '#8f2f1c';
      dot(ink, across(c.x), down(c.z), 2.2);
    }
    const { ping } = c;
    // Once the last echo is home.
    if (ping && ping.id !== this.ping && ping.age > TUNING.sonar.range / TUNING.sonar.speed) {
      this.ping = ping.id;
      for (const [i, echo] of ping.echoes.entries()) {
        if (!echo) continue;
        const way = ping.heading + (i / ping.echoes.length) * Math.PI * 2;
        const [x, y] = [across(ping.x + Math.cos(way) * Math.abs(echo)), down(ping.z + Math.sin(way) * Math.abs(echo))];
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
    if (!seen || (time < this.next && this.next - time < 1)) return;
    this.next = time + 1 / 8;
    const p = pen(this.canvas);
    p.drawImage(this.survey, 0, 0);
    p.drawImage(this.inked, 0, 0);
    p.save();
    p.translate(across(c.x), down(c.z));
    p.rotate(c.heading);
    p.fillStyle = '#c2391c';
    p.strokeStyle = '#fff1cf';
    p.lineWidth = 3;
    p.beginPath();
    p.moveTo(22, 0); p.lineTo(-14, -12); p.lineTo(-7, 0); p.lineTo(-14, 12);
    p.closePath();
    p.stroke();
    p.fill();
    p.restore();
    this.map.needsUpdate = true;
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

function drawSurvey(c: CanvasRenderingContext2D): void {
  c.fillStyle = '#cdb98a';
  c.fillRect(0, 0, WIDE, HIGH);
  // Washes of colour by depth, with a line every twenty metres, as somebody once sounded it.
  const fine = 2;
  const wash = c.createImageData(WIDE / fine, HIGH / fine);
  const depths = new Float32Array(wash.width * wash.height);
  for (let j = 0; j < wash.height; j++) for (let i = 0; i < wash.width; i++) depths[j * wash.width + i] = -landAt(EAST.from + (i * fine) / SCALE, NORTH + (j * fine) / SCALE);
  const [light, dark] = [[205, 196, 150], [104, 138, 134]] as const;
  for (let j = 0; j < wash.height; j++) for (let i = 0; i < wash.width; i++) {
    const at = j * wash.width + i;
    const deep = Math.min(1, Math.max(0, (depths[at]! - 40) / 170));
    const band = (n: number) => Math.floor(depths[n]! / 20);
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
  for (const m of MARKS) if (m.x >= START.x) c.lineTo(across(m.x), down(m.z));
  c.stroke();
  c.setLineDash([]);
  // Rifts are hatched across, as ditches are.
  c.lineWidth = 2;
  c.strokeStyle = '#2b1a10aa';
  for (const r of RIFTS) for (let u = -r.long / 2 + 8; u < r.long / 2 - 8; u += 5) {
    const v = -Math.sin(u / 11) * 4;
    const at = (w: number) => [across(r.x + Math.cos(r.way) * u - Math.sin(r.way) * w), down(r.z + Math.sin(r.way) * u + Math.cos(r.way) * w)] as const;
    c.beginPath();
    c.moveTo(...at(v - 4));
    c.lineTo(...at(v + 4));
    c.stroke();
  }
  // Something with coils, drawn by a steady hand.
  c.strokeStyle = INK;
  c.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.arc(700 + i * 27, 452, 13 - i * 1.7, Math.PI, 0);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(687, 452); c.quadraticCurveTo(684, 424, 668, 428); c.quadraticCurveTo(655, 432, 660, 440); c.lineTo(676, 440);
  c.moveTo(671, 433); c.lineTo(672, 433);
  c.stroke();

  c.fillStyle = INK;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'italic 700 21px Georgia, serif';
  for (let i = 12; i < MARKS.length - 12; i += 21) {
    const m = MARKS[i]!;
    c.fillText(String(Math.round(-m.floor / 5) * 5), across(m.x), down(m.z) + 17);
  }
  c.font = 'italic 700 23px Georgia, serif';
  c.fillText('we are not alone', 742, 482);
  c.font = '700 27px Georgia, serif';
  c.fillText('HOME', across(START.x), down(START.z) - 56);
  c.fillText('THE BELL', across(BELL.x) - 6, down(BELL.z) - 104);
  // The bell, where they say it is.
  c.strokeStyle = '#8f2f1c';
  c.lineWidth = 6;
  for (const way of [-1, 1]) {
    c.beginPath();
    c.moveTo(across(BELL.x) - 13, down(BELL.z) - 13 * way);
    c.lineTo(across(BELL.x) + 13, down(BELL.z) + 13 * way);
    c.stroke();
  }
  // Which way is north, and how far is far.
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(72, 470); c.lineTo(72, 380); c.lineTo(58, 404); c.moveTo(72, 380); c.lineTo(86, 404);
  c.moveTo(140, 456); c.lineTo(140, 468); c.lineTo(140 + 100 * SCALE, 468); c.lineTo(140 + 100 * SCALE, 456);
  c.stroke();
  c.fillText('N', 72, 356);
  c.font = '700 21px Georgia, serif';
  c.fillText('100 metres', 140 + 50 * SCALE, 442);
  // Old damp, and darker edges.
  const stain = c.createRadialGradient(WIDE / 2, HIGH / 2, HIGH * 0.4, WIDE / 2, HIGH / 2, WIDE * 0.62);
  stain.addColorStop(0, '#0000');
  stain.addColorStop(1, '#4a2c1299');
  c.fillStyle = stain;
  c.fillRect(0, 0, WIDE, HIGH);
}
