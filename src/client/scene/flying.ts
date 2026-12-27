import * as THREE from 'three/webgpu';
import { pass, screenUV, texture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Patch } from '../../sim/damage.ts';
import { powerOf, running, START } from '../../sim/flight.ts';
import { FLOORS, PLANE } from '../../sim/plane.ts';
import type { Plane } from '../../sim/raid.ts';
import { aimAt, stocked } from '../../sim/bay.ts';
import { bangsOf, fallenTo, landing, SPECIAL } from '../../sim/bombs.ts';
import { TANKS } from '../../sim/city.ts';
import { asleep } from '../../sim/flak.ts';
import { unmet } from '../../sim/decorum.ts';
import { unseen } from '../../sim/hunters.ts';
import { mounted } from '../../sim/turrets.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import { shown } from '../score.ts';
import { buildAerodrome } from './aerodrome.ts';
import { Afloat } from './afloat.ts';
import { Decor } from './airship.ts';
import { type Airframe, airframe, buildWheel, Innards, RUNGS, YOKE } from './aircraft.ts';
import { Airstream } from './airstream.ts';
import type { Assets } from './assets.ts';
import { Blazes } from './blazes.ts';
import { DAY } from './blasts.ts';
import { BombBay } from './bombbay.ts';
import { GOES } from './cityscape.ts';
import { ease } from './ease.ts';
import { grade, submerged } from './grade.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { Instruments } from './instruments.ts';
import { Lantern } from './lantern.ts';
import { Leaks } from './leaks.ts';
import { Overcity } from './overcity.ts';
import { flameAt } from './painted.ts';
import { buildLadders } from './quarters.ts';
import { Shows } from './shows.ts';
import { Skirmish } from './skirmish.ts';
import { Spares } from './spares.ts';

/** Everything is dry up here. */
const DRY = { y: -100 };
/** Turns of a propeller each second at full power, slow enough to be seen. */
const TURNS = 2.3;
const RESTING: Plane = {
  ...START, heading: 0, speed: 0, climb: 0, bank: 0, turning: 0, phase: 'stands', engines: PLANE.motors.map(() => ({ fire: 0, heat: 0, fit: false, blaze: 0, ice: 0, gone: false })),
  spares: 0, bricks: TUNING.raid.bricks, boards: TUNING.raid.boards, clock: 0, wheel: 0, lines: [], been: false, jolt: { id: 0, hard: 0 }, downs: [], ...stocked(), ...asleep(), ...unseen(), ...unmet(), turrets: mounted(), stowaways: [],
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
  private shows: Shows | null = null;
  private readonly painted: THREE.Material;
  private readonly bay: BombBay;
  private readonly innards: Innards;
  /** Which bombs and landmarks the city has been told of. */
  private readonly told = { drops: 0, downs: 0, mark: '' };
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
  private readonly cages: THREE.Object3D[];
  private readonly ice: Airframe['ice'];
  private readonly wheel: THREE.Object3D;
  private readonly bricks: THREE.InstancedMesh;
  private readonly boards: THREE.InstancedMesh;
  private readonly leaks: Leaks;
  private readonly blazes = new Blazes(PLANE);
  private readonly stream: Airstream;
  private readonly skirmish: Skirmish;
  private readonly decor: Decor;
  private readonly dials: Instruments;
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
    this.painted = painted;
    this.bay = new BombBay(assets, painted);
    this.innards = new Innards(assets, this.sun, this.blazes);
    const { group, engines, props, cages, ice } = airframe(assets, painted);
    this.cages = cages;
    this.ice = ice;
    [this.engines, this.props, this.wheel] = [engines, props, buildWheel(assets, painted)];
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
    this.skirmish = new Skirmish(assets, painted);
    this.decor = new Decor(assets, painted);
    this.dials = new Instruments(assets, painted);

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
    this.scene.add(this.sky, group, this.innards.group, this.wheel, this.bricks, this.boards, buildLadders(RUNGS, painted), this.spares.group, this.afloat.group, this.leaks.group, this.blazes.group, this.stream.group, this.skirmish.group, this.decor.group, this.dials.group, this.bay.group, ...this.lanterns.map((l) => l.group), sun, new THREE.HemisphereLight('#a9b8dc', '#6a564a', 1.15));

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
    this.shows = new Shows(this.painted);
    this.over.scene.add(buildAerodrome(), this.shows.solid);
    this.over.fires.add(this.shows.bright);
    this.beyond.value = this.over.picture;
  }
  /** The window is another size. */
  fit(): void {
    this.over?.fit();
  }

  /** Tells the city of whatever has been dropped on it since. All of that is known as soon as a bomb is let go. */
  private bomb(plane: Plane): void {
    const { over, told } = this;
    if (!over) return;
    // Another raid altogether, or one joined after it had begun.
    const mark = `${plane.drops[0]?.at} ${plane.downs[0]?.at}`;
    if (plane.drops.length < told.drops || plane.downs.length < told.downs || (told.drops + told.downs && !told.mark.split(' ').every((n, i) => n === 'undefined' || n === mark.split(' ')[i]))) {
      over.mend();
      Object.assign(told, { drops: 0, downs: 0 });
    }
    told.mark = mark;
    for (const d of plane.drops.slice(told.drops)) for (const b of bangsOf(d)) over.bang(b);
    for (const { mark, at, way, seed } of plane.downs.slice(told.downs)) {
      over.fell(mark, at, way);
      // The gasworks goes off by itself after that, a tank at a time.
      if (mark === 1) for (const [i, t] of TANKS.entries()) over.bang({ ...t, at: at + 0.25 + i * GOES, seed: (seed + i * 0.37) % 1, big: 0.55 });
    }
    Object.assign(told, { drops: plane.drops.length, downs: plane.downs.length });
  }

  /** Looking down through the bomb sight, along where a bomb would go, or after the last one if `after` it. */
  private sight(plane: Plane, after: boolean): void {
    const { eye } = this;
    const at = aimAt(plane);
    let to = new THREE.Vector3(at.x, 0, at.z);
    let wide = 26;
    const last = after ? plane.drops.at(-1) : undefined;
    if (last && plane.clock < last.at + landing(last).after + 9) {
      const p = fallenTo(last, Math.min(plane.clock, last.at + landing(last).after));
      to = new THREE.Vector3(p.x, p.y, p.z);
      wide = last.kind === SPECIAL ? 34 : 20;
    }
    this.aimed = this.aimed && this.scoped ? this.aimed.lerp(to, 0.25) : to;
    this.lens = this.scoped ? this.lens + (wide - this.lens) * 0.12 : wide;
    // Under her, clear of the doors, and ahead is up. The glass hangs level, whatever she does.
    eye.position.set(plane.x, plane.y - 3, plane.z);
    eye.up.set(Math.cos(plane.heading), 0, Math.sin(plane.heading));
    eye.lookAt(this.aimed);
    eye.rotateZ(Math.sin(plane.clock * 71) * this.shudder * 0.4);
    eye.fov = this.lens;
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
  }
  /** Is somebody at the bomb sight, so that the city is all there is to see? */
  private scoped = false;
  private aimed: THREE.Vector3 | null = null;
  private lens = 26;
  get peering(): boolean {
    return this.scoped;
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
  update(sub: Sub, crew: Player[], self: Player | null, camera: THREE.PerspectiveCamera, patches: Patch[], time: number, dt: number, sway = 1, after = false): void {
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
    this.bomb(plane);
    if (this.over) this.over.score = shown(plane.drops, plane.downs, plane.clock);
    const scoped = !!self && !self.dead && !!this.over && PLANE.posts[self.post]?.kind === 'sight' && plane.phase === 'flies';
    if (scoped) this.sight(plane, after);
    this.scoped = scoped;
    if (this.over) this.over.scope.value = scoped ? 1 : 0;
    this.shows?.update(plane, this.eye.position, dt);
    if (this.bay.update(plane, time, dt)) this.sun.shadow.needsUpdate = true;
    this.innards.update(plane, time, dt);
    this.sky.position.copy(camera.position);
    for (const l of this.lanterns) l.update(time, 1);
    flameAt.value.copy(this.lanterns.reduce((a, b) => (a.flame.distanceTo(camera.position) < b.flame.distanceTo(camera.position) ? a : b)).flame);
    for (const [i, e] of plane.engines.entries()) {
      const whole = this.engines[i]!;
      if (whole.visible === e.gone) this.sun.shadow.needsUpdate = true;
      whole.visible = !e.gone;
      for (const ice of this.ice[i]!) {
        ice.grown.value = e.ice;
        ice.mesh.visible = e.ice > 0.02 && !e.gone;
      }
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
    const manned = self && !self.dead ? PLANE.posts[self.post]?.turret ?? -1 : -1;
    // Its own frame would be in front of whatever its gunner most wants to see.
    for (const [i, c] of this.cages.entries()) c.visible = i !== manned;
    this.skirmish.update(plane, manned, time, dt);
    this.decor.update(plane, time, dt);
    this.dials.update(plane, time, dt);
  }

  render(): void {
    if (this.scoped && this.over) return this.over.draw(this.clock);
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
    this.over?.draw(0);
  }
}
