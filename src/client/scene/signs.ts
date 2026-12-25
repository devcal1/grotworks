import * as THREE from 'three/webgpu';
import { lights, texture } from 'three/tsl';

/** Something flat with writing on it, which can be written afresh. */
export class Sign {
  readonly mesh: THREE.Mesh;
  private readonly paper: CanvasRenderingContext2D;
  private readonly picture: THREE.CanvasTexture;
  private said: string | null = null;

  /** Size in metres, and what lights it, if not everything. `glow` is how much of it can be read in the dark. */
  constructor(wide: number, high: number, lit?: THREE.Light[], sharp = 420, glow = 0.07) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(wide * sharp);
    canvas.height = Math.round(high * sharp);
    this.paper = canvas.getContext('2d', { willReadFrequently: true })!;
    this.picture = new THREE.CanvasTexture(canvas);
    this.picture.colorSpace = THREE.SRGBColorSpace;
    this.picture.anisotropy = 8;
    const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, transparent: true, alphaTest: 0.5 });
    const seen = texture(this.picture);
    material.colorNode = seen;
    if (lit) material.lightsNode = lights(lit);
    // Never quite too dark to read.
    material.emissiveNode = seen.rgb.mul(glow);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), material);
    this.mesh.receiveShadow = true;
  }

  /** Draw it again if `what` has changed. */
  write(what: string, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    if (what === this.said) return;
    this.said = what;
    const { width, height } = this.paper.canvas;
    this.paper.clearRect(0, 0, width, height);
    this.paper.save();
    draw(this.paper, width, height);
    this.paper.restore();
    this.picture.needsUpdate = true;
  }
}

/** Break words into lines that fit. */
export function wrapped(g: CanvasRenderingContext2D, words: string, wide: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of words.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && g.measureText(longer).width > wide) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return [...lines, line];
}

/** A slate in a wooden frame, for chalk. */
export function slate(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#6b4a30';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#23292b';
  const edge = Math.min(w, h) * 0.06;
  g.fillRect(edge, edge, w - edge * 2, h - edge * 2);
  // Years of wiping.
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(210,220,210,${0.012 + (i % 5) * 0.006})`;
    g.lineWidth = h * 0.08;
    g.beginPath();
    g.moveTo(edge * 2 + ((i * 97) % (w * 0.5)), edge * 2 + ((i * 53) % (h - edge * 4)));
    g.lineTo(w * 0.5 + ((i * 61) % (w * 0.42)), edge * 2 + ((i * 71) % (h - edge * 4)));
    g.stroke();
  }
  g.fillStyle = '#e9e4d2';
  g.textAlign = 'center';
}
