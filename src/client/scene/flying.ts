import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { PLANE } from '../../sim/plane.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { Afloat } from './afloat.ts';
import { airframe, innards, RUNGS } from './aircraft.ts';
import type { Assets } from './assets.ts';
import { DAY } from './blasts.ts';
import { grade, submerged } from './grade.ts';
import { lookOut, openSky, setCamera } from './heights.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { Lantern } from './lantern.ts';
import { flameAt } from './painted.ts';
import { buildLadders } from './quarters.ts';
import { Spares } from './spares.ts';

/** Everything is dry up here. */
const DRY = { y: -100 };
/** Turns of a propeller each second, slow enough to be seen. */
const TURNS = 2.3;

/** The aeroplane in the air, as a scene of its own, in her coordinates. So far there is only sky outside her: the clouds and the city of overcity.ts come when she can be flown. */
export class Flying {
  readonly scene = new THREE.Scene();
  private readonly sky: THREE.Mesh;
  private readonly lanterns: Lantern[];
  private readonly spares: Spares;
  private readonly afloat: Afloat;
  private readonly props: THREE.Object3D[];
  private readonly pipeline: THREE.RenderPipeline;
  /** The drawing of the scene, before anything is done to the picture. */
  readonly look: THREE.PassNode;

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, assets: Assets, painted: THREE.Material) {
    const { group, props } = airframe(painted);
    this.props = props;
    this.lanterns = PLANE.fittings.lanterns.map((l, i) => new Lantern(l, i + 14, assets, painted));
    this.spares = new Spares(PLANE, assets, painted);
    this.afloat = new Afloat(assets, painted);
    const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    // As bright as overcity.ts makes it.
    sky.colorNode = openSky(lookOut()).mul(0.4);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), sky);
    this.sky.renderOrder = -10;

    // Nothing that casts this shadow ever moves in her coordinates, so it is drawn once.
    const sun = new THREE.DirectionalLight('#ffd2a0', 2.6);
    sun.position.copy(DAY).normalize().multiplyScalar(24);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 50 });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.04;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
    this.scene.add(this.sky, group, innards(painted), buildLadders(RUNGS, painted), this.spares.group, this.afloat.group, ...this.lanterns.map((l) => l.group), sun, new THREE.HemisphereLight('#a9b8dc', '#6a564a', 1.15));

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.look = pass(this.scene, camera);
    const picture = this.look.getTextureNode();
    this.pipeline.outputNode = grade(wearHelmet(picture.sample(throughGlass()).add(bloom(picture, 0.3, 0.7, 1)).rgb));
  }

  /** `self` is the player's own goblin, if it is being looked out of. */
  update(sub: Sub, crew: Player[], self: Player | null, camera: THREE.PerspectiveCamera, time: number, dt: number): void {
    submerged.value = 0;
    setCamera(camera);
    this.sky.position.copy(camera.position);
    for (const l of this.lanterns) l.update(time, 1);
    flameAt.value.copy(this.lanterns.reduce((a, b) => (a.flame.distanceTo(camera.position) < b.flame.distanceTo(camera.position) ? a : b)).flame);
    for (const [i, p] of this.props.entries()) p.rotation.x = time * TURNS * Math.PI * 2 + i;
    this.spares.update(sub, crew, time, dt);
    this.afloat.update(sub.loose, crew, self, camera, () => DRY, time, dt);
  }

  render(): void {
    this.pipeline.render();
  }
}
