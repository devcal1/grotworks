import * as THREE from 'three/webgpu';
import { cameraPosition, color, float, mix, normalize, pass, positionWorld, reflect, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ENDS, SHEER, SHIP } from '../../sim/ship.ts';
import { roomAt } from '../../sim/water.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { Afloat } from './afloat.ts';
import type { Assets } from './assets.ts';
import { grade } from './grade.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { Lantern } from './lantern.ts';
import { noiseTexture } from './noise.ts';
import { flameAt } from './painted.ts';
import { HatchDoor } from './quarters.ts';
import { Spares } from './spares.ts';
import { buildShip, OURS, shipLadders } from './vessel.ts';

/** How high the sea stands against her side. */
const WATERLINE = -0.35;
const DRY = { y: -100 };

/**
 * The sailing ship and the open air round her, as a scene of its own, in her coordinates. She lies
 * at anchor on a flat sea until the next stage gives it waves.
 */
export class Aloft {
  readonly scene = new THREE.Scene();
  /** Her hull and all that is fixed to it, for the dock to show another of. */
  readonly hull: THREE.BufferGeometry;
  private readonly sky: THREE.Mesh;
  private readonly time = uniform(0);
  private readonly lanterns: Lantern[];
  private readonly door: HatchDoor;
  private readonly spares: Spares;
  private readonly crank: THREE.Mesh;
  private readonly afloat: Afloat;
  private readonly sun = new THREE.DirectionalLight('#ffd9b0', 2.6);
  private readonly pipeline: THREE.RenderPipeline;

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, assets: Assets, painted: THREE.Material) {
    this.hull = buildShip(910, OURS);
    const ship = new THREE.Mesh(this.hull, painted);
    ship.castShadow = ship.receiveShadow = true;
    this.lanterns = SHIP.fittings.lanterns.map((l, i) => new Lantern(l, i + 9, assets, painted));
    this.door = new HatchDoor(SHIP.hatches[0]!, 9, assets, painted);
    this.spares = new Spares(SHIP, assets, painted);
    this.afloat = new Afloat(assets, painted);
    const pump = SHIP.pumps[0]!;
    this.crank = new THREE.Mesh(assets.props.get('handwheel')!, painted);
    this.crank.scale.setScalar(2);
    this.crank.position.set(pump.x - Math.sin(pump.yaw) * 0.02, pump.y - 0.1, pump.z);
    this.crank.rotation.y = pump.yaw;

    // Nothing that casts this shadow ever moves in her coordinates, so it is drawn once.
    this.sun.position.set(9, 14, -11);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 45 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.needsUpdate = true;
    this.scene.add(ship, shipLadders(painted), this.door.group, this.spares.group, this.crank, this.afloat.group, ...this.lanterns.map((l) => l.group), this.sun, new THREE.HemisphereLight('#8fa3c8', '#4a4048', 0.95));
    const [sky, sea] = this.air();
    this.sky = sky;
    this.scene.add(sky, sea);

    this.pipeline = new THREE.RenderPipeline(renderer);
    const picture = pass(this.scene, camera).getTextureNode();
    this.pipeline.outputNode = grade(wearHelmet(picture.sample(throughGlass()).add(bloom(picture, 0.3, 0.7, 1)).rgb));
  }

  /** A plain sky and a plain sea, with a hole in it where the ship is. */
  private air(): [sky: THREE.Mesh, sea: THREE.Mesh] {
    const sky = (way: THREE.Node<'vec3'>) => mix(color('#c98f78'), color('#39456b'), smoothstep(-0.02, 0.5, way.y)).mul(0.62)
      .add(vec3(1, 0.62, 0.34).mul(way.dot(vec3(0.451, 0.701, -0.551)).max(0).pow(24)).mul(0.35));
    const above = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
    const sight = normalize(positionWorld.sub(cameraPosition));
    above.colorNode = sky(sight);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), above);
    dome.renderOrder = -10;
    dome.frustumCulled = false;

    const sea = new THREE.MeshBasicNodeMaterial({ fog: false });
    const p = positionWorld;
    const wave = (scale: number, drift: number) => texture(noiseTexture(), p.xz.mul(vec2(scale, scale * 1.7)).add(vec2(this.time.mul(drift), this.time.mul(drift * -0.6))));
    const [a, b] = [wave(0.03, 0.006), wave(0.11, -0.012)];
    const far = p.sub(cameraPosition).length();
    const rough = float(0.5).div(far.mul(0.06).add(1));
    const n = normalize(vec3(a.r.sub(0.5).add(b.r.sub(0.5).mul(0.7)).mul(rough), 1, a.b.sub(0.5).add(b.b.sub(0.5).mul(0.7)).mul(rough)));
    const bounced = reflect(sight, n);
    const shine = sight.dot(n).negate().clamp(0, 1).oneMinus().pow(4).mul(0.85).add(0.05);
    sea.colorNode = mix(mix(color('#0b2a35'), sky(vec3(bounced.x, bounced.y.abs(), bounced.z)), shine), sky(vec3(sight.x, 0, sight.z)), smoothstep(50, 122, far));
    const outline = new THREE.Shape().absarc(0, 0, 139, 0, Math.PI * 2);
    const hole = new THREE.Path();
    const xs = Array.from({ length: 49 }, (_, i) => ENDS.aft + 0.01 + ((ENDS.fore - ENDS.aft - 0.02) * i) / 48);
    hole.setFromPoints([...xs.map((x) => new THREE.Vector2(x, SHEER.halfAt(x, WATERLINE))), ...xs.toReversed().map((x) => new THREE.Vector2(x, -SHEER.halfAt(x, WATERLINE)))]);
    outline.holes.push(hole);
    const water = new THREE.Mesh(new THREE.ShapeGeometry(outline, 40).rotateX(-Math.PI / 2), sea);
    water.position.y = WATERLINE;
    return [dome, water];
  }

  /** `self` is the player's own goblin, if it is being looked out of. */
  update(sub: Sub, crew: Player[], self: Player | null, camera: THREE.PerspectiveCamera, time: number, dt: number): void {
    this.time.value = time;
    this.sky.position.copy(camera.position);
    for (const l of this.lanterns) l.update(time);
    // The nearest flame, for light through thin ears.
    const near = this.lanterns.reduce((a, b) => (a.flame.distanceTo(camera.position) < b.flame.distanceTo(camera.position) ? a : b));
    flameAt.value.copy(near.flame);
    this.door.update(sub.open[0]!, dt);
    this.spares.update(sub, crew, time, dt);
    this.crank.rotation.z = sub.cranks[0]! * Math.PI * 2;
    this.afloat.update(sub.loose, crew, self, camera, (x, y, z) => {
      const room = roomAt(SHIP, x, y, z);
      return room < 0 ? DRY : { y: sub.levels[room]! + 0.01 };
    }, time, dt);
  }

  render(): void {
    this.pipeline.render();
  }
}
