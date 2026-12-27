import * as THREE from 'three/webgpu';
import { exp, float, interleavedGradientNoise, mix, screenCoordinate, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { type Blast, buildFronts, buildSmoke, buildSparks, glasses, setBlasts, zoomed } from './blasts.ts';
import { Cityscape, citySun } from './cityscape.ts';
import type { Score } from '../score.ts';
import { grade } from './grade.ts';
import { airNode, buildOpenSky, camera as seen, lookOut, ripple, setCamera, time } from './heights.ts';

type Scalar = THREE.Node<'float'>;

/** The most rows of dots in the pictures of the smoke and of the clouds, however large the screen, and the most as a share of its own. */
const ROWS = { smoke: { most: 800, share: 0.85 }, air: { most: 620, share: 0.66 } };

/**
 * All there is outside the aeroplane: the city far below, the clouds she flies among, and whatever is going off.
 * In metres, with the ground at height 0 and the middle of the city at (0, 0).
 */
export class Overcity {
  readonly scene = new THREE.Scene();
  readonly city = new Cityscape();
  /** 1 while looking through the bomb sight. */
  readonly scope = uniform(0);
  private readonly sun = citySun();
  /** What gives light or smoke, and is drawn over all that is solid. */
  readonly fires = new THREE.Scene();
  private readonly solid: THREE.RenderTarget;
  private readonly smoke: THREE.RenderTarget;
  private readonly air: THREE.RenderTarget;
  private readonly whole: THREE.RenderTarget;
  private readonly airSheet: THREE.QuadMesh;
  private readonly sheet: THREE.QuadMesh;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly lens = { near: uniform(1), far: uniform(2) };
  private readonly shape = uniform(1);
  /** What has gone off, oldest first. */
  readonly blasts: Blast[] = [];
  private shaken = 0;
  /** What the hills are saying. */
  score: Score | null = null;

  private readonly renderer: THREE.WebGPURenderer;
  readonly camera: THREE.PerspectiveCamera;

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    this.camera = camera;
    const target = (samples = 0, depth = false) => {
      const t = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthBuffer: depth });
      t.texture.generateMipmaps = false;
      return t;
    };
    this.solid = target(4, true);
    this.solid.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
    this.smoke = target();
    this.air = target();
    this.whole = target();

    const deep = texture(this.solid.depthTexture, screenUV).r;
    const { near, far } = this.lens;
    const behind = near.mul(far).div(far.sub(near).mul(deep).sub(far)).negate();
    const away = behind.div(lookOut().dot(seen.ahead).max(0.05)).toVar() as unknown as Scalar;

    this.scene.add(buildOpenSky(), this.city.group, this.sun, new THREE.HemisphereLight('#a4b4e0', '#6b5a5c', 3.5), buildFronts());
    this.fires.add(buildSmoke(away), buildSparks());

    const air = new THREE.NodeMaterial();
    air.fragmentNode = airNode(this.smoke.texture, away);
    this.airSheet = new THREE.QuadMesh(air);

    const over = new THREE.NodeMaterial();
    const way = lookOut();
    const bend = ripple(seen.at.add(way.mul(away))).mul(0.006);
    const from = screenUV.sub(0.5).mul(bend.mul(1.6).add(1)).add(0.5);
    // Nine looks at the small picture, so that its grain is smoothed away.
    const dot = uniform(new THREE.Vector2()).onRenderUpdate(() => new THREE.Vector2(1 / this.air.width, 1 / this.air.height));
    const airy = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => [x, y])).map(([x, y]) => texture(this.air.texture, from.add(dot.mul(vec2(x!, y!))))).reduce<THREE.Node<'vec4'>>((sum, t) => sum.add(t) as THREE.Node<'vec4'>, vec4(0)).div(9);
    const view = texture(this.solid.texture, from).rgb.mul(airy.a.oneMinus()).add(airy.rgb).mul(0.4);
    // The bomb sight: a round glass with brass round it, and hairs across.
    const spot = screenUV.sub(0.5).mul(vec2(this.shape, 1)).mul(2);
    const r = spot.length();
    const hair = smoothstep(0.0032, 0.0012, spot.x.abs().min(spot.y.abs())).mul(smoothstep(0.05, 0.07, r)).max(smoothstep(0.004, 0.0015, r.sub(0.3).abs())).max(smoothstep(0.004, 0.0015, r.sub(0.6).abs()));
    const brass = vec3(0.32, 0.19, 0.06).mul(exp(r.sub(0.965).div(0.018).pow(2).negate()).mul(2).add(0.05));
    const glass = mix(view.mul(smoothstep(1.02, 0.55, r).mul(0.5).add(0.5)), vec3(0.01, 0.008, 0.012), hair.mul(0.8));
    over.fragmentNode = vec4(mix(view, mix(glass, brass.mul(smoothstep(1.03, 0.98, r)), smoothstep(0.935, 0.945, r)), this.scope), float(1));
    this.sheet = new THREE.QuadMesh(over);

    this.pipeline = new THREE.RenderPipeline(renderer);
    const picture = texture(this.whole.texture);
    this.pipeline.outputNode = vec4(grade(picture.rgb.add((bloom(picture, 0.34, 0.7, 1.15) as unknown as THREE.Node<'vec4'>).rgb) as THREE.Node<'vec3'>).add(interleavedGradientNoise(screenCoordinate).sub(0.5).div(200)), 1);
    this.fit();
  }

  fit(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.solid.setSize(x, y);
    this.whole.setSize(x, y);
    for (const what of ['smoke', 'air'] as const) {
      const share = Math.min(ROWS[what].share, ROWS[what].most / y);
      this[what].setSize(Math.ceil(x * share), Math.ceil(y * share));
    }
    this.shape.value = x / y;
    this.camera.aspect = x / y;
    this.camera.updateProjectionMatrix();
  }

  /** Something goes off. */
  bang(b: Blast): void {
    this.blasts.push(b);
    if (this.blasts.length > 60) this.blasts.shift();
    this.city.hit(b);
    this.shaken = Math.max(this.shaken, b.at + 11);
  }
  /** One of LANDMARKS comes down. */
  fell(mark: number, at: number, way: number): void {
    this.city.fell(mark, at, way);
    this.shaken = Math.max(this.shaken, at + 11);
  }
  /** Puts the city back as it was. */
  mend(): void {
    this.blasts.length = 0;
    this.shaken = 0;
    this.city.mend();
    this.sun.shadow.needsUpdate = true;
  }

  /** All of it, as light, before anything is done to the picture. */
  get picture(): THREE.Texture {
    return this.whole.texture;
  }

  draw(clock: number): void {
    this.paint(clock);
    this.pipeline.render();
  }

  /** Everything up to `picture`, which others may draw things in front of. */
  paint(clock: number): void {
    const { renderer, camera } = this;
    time.value = clock;
    setCamera(camera);
    setBlasts(this.blasts, clock, seen.at.value);
    this.lens.near.value = camera.near;
    this.lens.far.value = camera.far;
    glasses.value = this.scope.value;
    zoomed.value = camera.projectionMatrix.elements[5]!;
    this.city.live(clock, this.score);
    if (this.city.topple(clock) || clock < this.shaken) this.sun.shadow.needsUpdate = true;
    renderer.setRenderTarget(this.solid);
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(this.smoke);
    renderer.render(this.fires, camera);
    renderer.setRenderTarget(this.air);
    this.airSheet.render(renderer);
    renderer.setRenderTarget(this.whole);
    this.sheet.render(renderer);
    renderer.setRenderTarget(null);
  }
}
