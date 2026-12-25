import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, exp, float, Fn, fract, length, mix, normalWorld, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { GIANT } from '../../sim/seafloor.ts';
import type { Assets } from './assets.ts';
import { noiseTexture } from './noise.ts';
import { openSea, seaTime } from './sea.ts';

type Scalar = THREE.Node<'float'>;

/** Everyone in a crew has nearly the same clock, so its eyes close for all of them at once. */
const clock = uniform(0);
/** Seconds from one time its eyes close to the next. */
const BLINK = 52;
/** Is this eye open, for the share of a blink by which it is behind the first? They look like lit windows, and go out one by one. */
export const opened = (turn: Scalar): Scalar => {
  const t = fract(clock.div(BLINK).sub(turn.mul(0.13)));
  return smoothstep(0.0, 0.012, t).mul(smoothstep(0.82, 0.808, t));
};
/** The faint light in the water behind it, `at` metres from its middle. */
export const gloaming = (at: THREE.Node<'vec2'>): THREE.Node<'vec3'> => {
  const noise = noiseTexture();
  const wisps = texture(noise, at.mul(vec2(0.0016, 0.0032)).add(vec2(seaTime.mul(0.0006), 0))).level(float(0)).r.mul(0.7).add(texture(noise, at.mul(vec2(0.005, 0.009)).sub(vec2(seaTime.mul(0.0011), 0))).level(float(0)).r.mul(0.4));
  const r = length(at.sub(vec2(0, -14)).div(vec2(118, 74)));
  return mix(color('#1d6f7c'), color('#3a3f9a'), smoothstep(10, 70, at.y)).mul(exp(r.mul(r).mul(-2.6)).sub(exp(-2.6)).max(0)).mul(smoothstep(0.2, 0.85, wisps).mul(0.8).add(0.3));
};

/** How plainly it shows to an eye here, 0 to 1. Only from deep down; and to anyone who goes to look, there is nothing there. */
export function apparent(eye: { x: number; y: number; z: number }): number {
  const away = Math.hypot(eye.x - GIANT.x, eye.y - GIANT.y, eye.z - GIANT.z);
  return THREE.MathUtils.smoothstep(-eye.y, 138, 176) * THREE.MathUtils.smoothstep(away, 62, 100) * (1 - THREE.MathUtils.smoothstep(away, 175, 225));
}

/**
 * Something enormous, standing in the gulf past the trench. It breathes, and shuts its eyes now and then. It does
 * nothing else, the server has never heard of it, and it is not on the sonar.
 */
export class Giant {
  readonly group = new THREE.Group();
  private readonly seen = uniform(0);
  private fresh = true;

  constructor({ giant }: Pick<Assets, 'giant'>) {
    const ink = attribute<'vec4'>('_tint', 'vec4');
    const loose = ink.z.mul(ink.z);
    const sight = positionWorld.sub(cameraPosition);
    const far = length(sight);
    const way = sight.div(far);

    const dark = new THREE.MeshBasicNodeMaterial({ fog: false });
    dark.positionNode = Fn(() => {
      const at = positionGeometry;
      const t = seaTime.mul(0.21).add(at.x.mul(0.31));
      return positionLocal.add(vec3(sin(t), 0, sin(t.mul(0.8).add(1))).mul(loose).mul(5));
    })();
    // A darkness with an edge, and the least hint of a back.
    const edge = normalWorld.normalize().dot(way).abs().oneMinus().pow(2.5);
    dark.colorNode = openSea(way).mul(0.5).add(color('#12454e').mul(edge.mul(0.2).add(normalWorld.y.max(0).mul(0.035))).mul(this.seen).mul(ink.x));
    const body = new THREE.Mesh(giant.get('giant')!, dark);

    const lit = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    lit.colorNode = color('#ffb45e').mul(opened(loose as unknown as Scalar)).mul(this.seen).mul(exp(far.mul(-0.0065))).mul(1.7);
    const eyes = new THREE.Mesh(giant.get('eyes')!, lit);

    const mist = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mist.colorNode = gloaming(uv().sub(0.5).mul(vec2(SPAN.wide, SPAN.high)) as THREE.Node<'vec2'>).mul(this.seen).mul(exp(far.mul(-0.005))).mul(0.5);
    const behind = new THREE.Mesh(new THREE.PlaneGeometry(SPAN.wide, SPAN.high), mist);
    // It faces -Z, which is where everybody is.
    behind.rotation.y = Math.PI;
    behind.position.z = 40;
    body.renderOrder = -5;
    behind.renderOrder = -4;
    eyes.renderOrder = -3;
    this.group.add(body, behind, eyes);
    for (const o of this.group.children) o.frustumCulled = false;
  }

  update(eye: THREE.Vector3, time: number): void {
    this.seen.value = apparent(eye);
    // Drawn the first time whatever happens, so that the graphics card is ready for it.
    this.group.visible = this.seen.value > 0.004 || this.fresh;
    this.fresh = false;
    this.group.position.set(GIANT.x, GIANT.y + Math.sin(time * 0.24) * 0.6, GIANT.z);
    tick();
  }
}
const SPAN = { wide: 300, high: 200 };
/** Kept small enough for a graphics card to count in. */
export const tick = () => void (clock.value = (Date.now() / 1000) % (BLINK * 1000));

/** The part of it that its outline covers, for the portholes, in metres from its middle. */
export const FRAME = { x0: -96, y0: -110, wide: 192, high: 160 };
/** Its outline as a picture: red where it is, green for eyes, and blue for each eye's turn. */
export function outline({ giant }: Pick<Assets, 'giant'>): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [768, 640];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.globalCompositeOperation = 'lighter';
  const draw = (g: THREE.BufferGeometry, fill: (first: number) => string) => {
    const [p, index] = [g.getAttribute('position'), g.getIndex()!];
    const X = (i: number) => ((p.getX(i) - FRAME.x0) / FRAME.wide) * canvas.width;
    const Y = (i: number) => (1 - (p.getY(i) - FRAME.y0) / FRAME.high) * canvas.height;
    let style = '';
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, d] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const now = fill(a);
      if (now !== style) c.fillStyle = style = now;
      c.beginPath();
      c.moveTo(X(a), Y(a));
      c.lineTo(X(b), Y(b));
      c.lineTo(X(d), Y(d));
      c.fill();
    }
  };
  draw(giant.get('giant')!, () => '#f00');
  const eyes = giant.get('eyes')!;
  const ink = eyes.getAttribute('_tint');
  c.globalCompositeOperation = 'source-over';
  draw(eyes, (i) => `rgb(255 255 ${Math.round(ink.getZ(i) ** 2 * 255)})`);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}
