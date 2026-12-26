import * as THREE from 'three/webgpu';
import { pass, screenUV, texture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Patch } from '../../sim/damage.ts';
import { powerOf, running, START } from '../../sim/flight.ts';
import { FLOORS, PLANE } from '../../sim/plane.ts';
import type { Plane } from '../../sim/raid.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import { buildAerodrome } from './aerodrome.ts';
import { Afloat } from './afloat.ts';
import { airframe, buildWheel, innards, RUNGS, YOKE } from './aircraft.ts';
import { Airstream } from './airstream.ts';
import type { Assets } from './assets.ts';
import { Blazes } from './blazes.ts';
import { DAY } from './blasts.ts';
import { ease } from './ease.ts';
import { grade, submerged } from './grade.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { Lantern } from './lantern.ts';
import { Leaks } from './leaks.ts';
import { Overcity } from './overcity.ts';
import { flameAt } from './painted.ts';
import { buildLadders } from './quarters.ts';
import { Spares } from './spares.ts';

/** Everything is dry up here. */
const DRY = { y: -100 };
/** Turns of a propeller each second at full power, slow enough to be seen. */
const TURNS = 2.3;
const RESTING: Plane = {
  ...START, heading: 0, speed: 0, climb: 0, bank: 0, turning: 0, phase: 'stands', engines: PLANE.motors.map(() => ({ fire: 0, heat: 0, fit: false, blaze: 0, gone: false })),
  spares: 0, bricks: TUNING.raid.bricks, boards: TUNING.raid.boards, clock: 0, wheel: 0, lines: [], been: false, jolt: { id: 0, hard: 0 },
};

/**
 * The aeroplane, as a scene of its own, in her coordinates. She lies still and level here. The city, the clouds and
 * the runway are another scene, drawn first, by a camera that is wherever ours is once she has been put where she flies.
 */
export class Flying {
  readonly scene = new THREE.Scene();
  private readonly sky: THREE.Mesh;
  /** What is outside her. It is a great deal, so it is only made once a crew means to fly. */
  private over: Overcity | null = null;
  private readonly eye = new THREE.PerspectiveCamera(75, 1, 2, 60000);
  /** From her coordinates to the world's. */
  private readonly out = new THREE.Matrix4();
  private readonly beyond = texture(new THREE.Texture(), screenUV);
  private readonly sun = new THREE.DirectionalLight('#ffd2a0', 2.6);
  private readonly lanterns: Lantern[];
  private readonly spares: Spares;
  private readonly afloat: Afloat;
  private readonly engines: THREE.Object3D[];
  private readonly props: THREE.Object3D[];
  private readonly wheel: THREE.Object3D;
  private readonly bricks: THREE.InstancedMesh;
  private readonly boards: THREE.InstancedMesh;
  private readonly leaks: Leaks;
  private readonly blazes = new Blazes(PLANE);
  private readonly stream: Airstream;
  private readonly pipeline: THREE.RenderPipeline;
  private readonly renderer: THREE.WebGPURenderer;
  /** The drawing of the scene, before anything is done to the picture. */
  readonly look: THREE.PassNode;
  private clock = 0;
  private dive = -1;
  private nose = 0;
  private shudder = 0;
  private jolted: number | null = null;

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, assets: Assets, painted: THREE.Material) {
    this.renderer = renderer;
    const { group, engines, props } = airframe(painted);
    [this.engines, this.props, this.wheel] = [engines, props, buildWheel(painted)];
    this.lanterns = PLANE.fittings.lanterns.map((l, i) => new Lantern(l, i + 14, assets, painted));
    this.spares = new Spares(PLANE, assets, painted);
    this.afloat = new Afloat(assets, painted);
    this.leaks = new Leaks(assets, painted, PLANE);
    // The other scene is already the right size and way up, so it only has to be laid behind this one.
    const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, depthWrite: false, fog: false });
    sky.colorNode = this.beyond.rgb;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), sky);
    this.sky.renderOrder = -10;
    const hole = new THREE.MeshBasicNodeMaterial({ fog: false });
    hole.colorNode = this.beyond.rgb;
    this.stream = new Airstream(hole);

    const heap = (kind: 'brick' | 'plank', most: number) => {
      const mesh = new THREE.InstancedMesh(this.afloat.shapes[kind], painted, most);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      return mesh;
    };
    [this.bricks, this.boards] = [heap('brick', TUNING.raid.bricks), heap('plank', TUNING.raid.boards)];
    this.stack();

    const { sun } = this;
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 50 });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.04;
    sun.shadow.autoUpdate = false;
    this.scene.add(this.sky, group, innards(painted), this.wheel, this.bricks, this.boards, buildLadders(RUNGS, painted), this.spares.group, this.afloat.group, this.leaks.group, this.blazes.group, this.stream.group, ...this.lanterns.map((l) => l.group), sun, new THREE.HemisphereLight('#a9b8dc', '#6a564a', 1.15));

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.look = pass(this.scene, camera);
    const picture = this.look.getTextureNode();
    this.pipeline.outputNode = grade(wearHelmet(picture.sample(throughGlass()).add(bloom(picture, 0.3, 0.7, 1)).rgb));
  }

  /** Bricks in their bin and boards on their shelves, in the order they will be missed. */
  private stack(): void {
    const at = new THREE.Matrix4();
    const [bin] = PLANE.stores;
    for (let i = 0; i < this.bricks.count; i++) {
      const [layer, n] = [Math.floor(i / 12), i % 12];
      at.makeRotationY(Math.sin(i * 12.9) * 0.12).setPosition(bin!.x - 0.28 + (n % 3) * 0.28 + (layer % 2) * 0.03, FLOORS.works + layer * 0.163, bin!.z - 0.2 + Math.floor(n / 3) * 0.125);
      this.bricks.setMatrixAt(i, at.scale(new THREE.Vector3(0.8, 1, 0.6)));
    }
    const shelves = PLANE.stores.filter((s) => s.of === 'plank');
    for (let i = 0; i < this.boards.count; i++) {
      const s = shelves[i % 2]!;
      at.makeRotationY(Math.PI / 2 + Math.sin(i * 7.7) * 0.03).setPosition(s.x, s.y - 0.36 + Math.floor(i / 2) * 0.052, s.z);
      this.boards.setMatrixAt(i, at);
    }
  }

  /** Make what is outside, if it is not there yet. */
  private prepare(): void {
    if (this.over) return;
    this.over = new Overcity(this.renderer, this.eye);
    this.over.scene.add(buildAerodrome());
    this.beyond.value = this.over.picture;
  }
  /** The window is another size. */
  fit(): void {
    this.over?.fit();
  }

  /** Where something of hers is, out in the world. */
  private pose(plane: Plane, camera: THREE.PerspectiveCamera, time: number, dt: number, sway: number): void {
    // Up with her nose when she climbs, and not at all while she is on her wheels.
    this.nose = ease(this.nose, plane.phase === 'flies' ? Math.atan2(plane.climb, Math.max(12, plane.speed)) * 0.8 : 0, 2.5, dt);
    if (plane.jolt.id > (this.jolted ?? plane.jolt.id)) this.shudder = Math.min(0.09, plane.jolt.hard * 0.09);
    this.jolted = plane.jolt.id;
    this.shudder *= Math.exp(-2.2 * dt);
    const rough = plane.phase === 'flies' ? 0.0035 : Math.min(1, plane.speed / 30) * 0.005;
    const bump = (a: number, b: number) => Math.sin(time * a) * Math.sin(time * b + 1);
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(plane.bank + bump(1.9, 0.7) * rough * 3, -plane.heading, this.nose + bump(2.3, 0.9) * rough * 2, 'YZX'));
    this.out.compose(new THREE.Vector3(plane.x, plane.y, plane.z), turn, new THREE.Vector3(1, 1, 1));

    const shake = this.shudder * sway;
    if (shake > 0.0005) {
      camera.position.x += Math.sin(time * 71) * shake * 0.5;
      camera.position.y += Math.sin(time * 83 + 1) * shake;
    }
    camera.updateMatrixWorld();
    new THREE.Matrix4().multiplyMatrices(this.out, camera.matrixWorld).decompose(this.eye.position, this.eye.quaternion, this.eye.scale);
    if (this.eye.fov !== camera.fov || this.eye.aspect !== camera.aspect) {
      Object.assign(this.eye, { fov: camera.fov, aspect: camera.aspect });
      this.eye.updateProjectionMatrix();
    }
    // The sun stays where it is while she turns, and her shadows are only drawn again when it has moved enough to see.
    const from = DAY.clone().normalize().applyQuaternion(turn.invert()).multiplyScalar(24);
    if (from.distanceTo(this.sun.position) < 0.3) return;
    this.sun.position.copy(from);
    this.sun.shadow.needsUpdate = true;
  }

  /** `self` is the player's own goblin, if it is being looked out of. `sway` is how much the player likes to be thrown about. */
  update(sub: Sub, crew: Player[], self: Player | null, camera: THREE.PerspectiveCamera, patches: Patch[], time: number, dt: number, sway = 1): void {
    const plane = sub.plane ?? RESTING;
    submerged.value = 0;
    if (sub.dive !== this.dive) {
      this.blazes.clear();
      this.jolted = null;
    }
    this.dive = sub.dive;
    this.clock = plane.clock;
    if (sub.plane) this.prepare();
    this.pose(plane, camera, time, dt, sway);
    this.sky.position.copy(camera.position);
    for (const l of this.lanterns) l.update(time, 1);
    flameAt.value.copy(this.lanterns.reduce((a, b) => (a.flame.distanceTo(camera.position) < b.flame.distanceTo(camera.position) ? a : b)).flame);
    for (const [i, e] of plane.engines.entries()) {
      const whole = this.engines[i]!;
      if (whole.visible === e.gone) this.sun.shadow.needsUpdate = true;
      whole.visible = !e.gone;
      // One that is having a fit shakes in its bed.
      whole.rotation.x = e.fit ? Math.sin(time * 47) * 0.02 : 0;
      this.props[i]!.rotation.x += (running(e) ? 0.25 + 0.75 * powerOf(e) : Math.min(0.12, plane.speed / 300)) * (e.fit ? 1.5 : 1) * TURNS * Math.PI * 2 * dt;
    }
    this.wheel.rotation.x = plane.wheel * YOKE.turns;
    this.bricks.count = plane.bricks;
    this.boards.count = plane.boards;
    this.spares.update(sub, crew, time, dt);
    this.afloat.update(sub.loose, crew, self, camera, () => DRY, time, dt);
    // No water comes in, so there is nowhere for it to land.
    this.leaks.update(sub.leaks, patches, () => 1000, time, dt);
    this.blazes.update(sub, camera.position, -1, () => true, 1, time, dt);
    this.stream.update(plane, sub.leaks, crew, time, dt);
  }

  render(): void {
    this.over?.paint(this.clock);
    this.pipeline.render();
  }

  /** Get what is outside ready to be drawn, as soon as a crew means to fly. */
  async open(): Promise<void> {
    if (this.over) return;
    this.prepare();
    await this.renderer.compileAsync(this.over!.scene, this.eye);
  }
  /** And draw it once, out of sight, which gets the rest of it ready. */
  rehearse(): void {
    if (this.clock) return;
    this.over?.paint(0);
  }
}
