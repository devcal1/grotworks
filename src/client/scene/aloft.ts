import * as THREE from 'three/webgpu';
import { normalize, normalWorld, pass, positionLocal, positionWorld, smoothstep, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Ship } from '../../sim/race.ts';
import { DECKS, FLOAT, SHIP } from '../../sim/ship.ts';
import { roomAt } from '../../sim/water.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { Afloat } from './afloat.ts';
import type { Assets } from './assets.ts';
import { grade } from './grade.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { Lantern } from './lantern.ts';
import { Spring } from './motion.ts';
import { flameAt, paintedMaterial } from './painted.ts';
import { HatchDoor } from './quarters.ts';
import { Spares } from './spares.ts';
import { Spray } from './spray.ts';
import { buildRain, Swell } from './swell.ts';
import { buildShip, OURS, shipLadders } from './vessel.ts';
import { Bolt, buildSky, setWeather, storm, SUN } from './weather.ts';

const DRY = { y: -100 };
const CALM: Ship = { spares: 0, clock: 0, storm: 0, x: 0, z: 0, heading: 0, y: 0, pitch: 0, roll: 0 };
const FAIR = { sun: new THREE.Color('#ffc890'), above: new THREE.Color('#8fa3c8'), below: new THREE.Color('#4a4048') };
const FOUL = { sun: new THREE.Color('#a9c4e6'), above: new THREE.Color('#6d8796'), below: new THREE.Color('#1e2a30') };

/**
 * The sailing ship and the open air round her, as a scene of its own, in her coordinates. Her decks lie
 * still and level here, and it is the sea, sky and rain that heave and tip about her, all in `world`.
 */
export class Aloft {
  readonly scene = new THREE.Scene();
  /** Her hull and all that is fixed to it, for the dock to show another of. */
  readonly hull: THREE.BufferGeometry;
  /** Everything that does not go with the ship: level, turned to the world, about the point she floats over. */
  private readonly world = new THREE.Group();
  /** From her coordinates to the world's. */
  private readonly out = new THREE.Matrix4();
  /** The camera, in the world's directions. */
  private readonly eye = uniform(new THREE.Vector3());
  private readonly sky: THREE.Mesh;
  private readonly swell: Swell;
  private readonly spray = new Spray();
  private readonly rain: THREE.Mesh;
  private readonly bolt = new Bolt();
  private readonly air = new THREE.HemisphereLight();
  private readonly swingX = new Spring();
  private readonly swingZ = new Spring();
  private readonly lanterns: Lantern[];
  private readonly door: HatchDoor;
  private readonly spares: Spares;
  private readonly crank: THREE.Mesh;
  private readonly afloat: Afloat;
  private readonly sun = new THREE.DirectionalLight('#ffd9b0', 2.6);
  private readonly pipeline: THREE.RenderPipeline;

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, assets: Assets, painted: THREE.Material) {
    this.hull = buildShip(910, OURS);
    // Rain blackens whatever of her faces the sky.
    const open = positionWorld.x.lessThan(-5.3).select(smoothstep(DECKS.wheel - 0.1, DECKS.wheel, positionWorld.y), smoothstep(DECKS.top - 0.1, DECKS.top, positionWorld.y));
    const weathered = paintedMaterial(assets, { rain: open.mul(normalWorld.y.mul(0.4).add(0.6)).mul(smoothstep(0.2, 0.6, storm)) });
    const ship = new THREE.Mesh(this.hull, weathered);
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
    this.sun.position.copy(SUN).multiplyScalar(20).setY(13);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 45 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.needsUpdate = true;
    this.scene.add(ship, shipLadders(painted), this.door.group, this.spares.group, this.crank, this.afloat.group, ...this.lanterns.map((l) => l.group), this.sun, this.air);
    this.sky = buildSky(normalize(positionLocal));
    this.swell = new Swell(this.eye);
    this.rain = buildRain(this.eye);
    this.world.matrixAutoUpdate = false;
    this.world.add(this.sky, this.swell.mesh, this.bolt.mesh, this.spray.mesh, this.rain);
    this.scene.add(this.world);

    this.pipeline = new THREE.RenderPipeline(renderer);
    const picture = pass(this.scene, camera).getTextureNode();
    this.pipeline.outputNode = grade(wearHelmet(picture.sample(throughGlass()).add(bloom(picture, 0.3, 0.7, 1)).rgb));
  }

  /** `self` is the player's own goblin, if it is being looked out of. */
  update(sub: Sub, crew: Player[], self: Player | null, camera: THREE.PerspectiveCamera, time: number, dt: number): void {
    const at = sub.ship ?? CALM;
    this.sail(at, camera, dt);
    // Lamps hang true while she tips, and overshoot a little. Their own sums make more of a swing than there is.
    this.swingX.step(at.roll, dt, 22, 2.2);
    this.swingZ.step(at.pitch, dt, 22, 2.2);
    for (const l of this.lanterns) l.update(time, 1, { x: -this.swingX.at / 1.6, z: -this.swingZ.at / 1.6 });
    // The lamps cast no shadows, so from on deck those below are dimmed, or they would shine up through the boards.
    const over = camera.position.y > DECKS.top + 0.2;
    for (const [i, l] of this.lanterns.entries()) if (over && SHIP.fittings.lanterns[i]!.y < DECKS.top) l.light.intensity *= 0.08;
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

  /** Put the sea and sky where they are round her, and light her by them. */
  private sail(ship: Ship, camera: THREE.PerspectiveCamera, dt: number): void {
    this.out.makeRotationFromEuler(new THREE.Euler(ship.roll, 0, ship.pitch, 'ZXY'))
      .premultiply(new THREE.Matrix4().makeRotationY(-ship.heading));
    // She tips about the middle of her waterline.
    this.out.multiply(new THREE.Matrix4().makeTranslation(0, -FLOAT, 0)).premultiply(new THREE.Matrix4().makeTranslation(0, ship.y, 0));
    this.world.matrix.copy(this.out).invert();
    this.world.matrixWorldNeedsUpdate = true;
    this.eye.value.copy(camera.position).applyMatrix4(this.out);
    this.sky.position.copy(this.eye.value);
    const struck = setWeather(ship);
    this.bolt.update(struck);
    this.swell.update(ship);
    this.spray.update(ship, this.out, dt);
    this.rain.visible = ship.storm > 0.25;

    const foul = THREE.MathUtils.smoothstep(ship.storm, 0, 0.75);
    const lit = struck?.bright ?? 0;
    this.sun.intensity = 2.4 * (1 - foul) + 0.5 * foul + lit * 5;
    this.sun.color.copy(FAIR.sun).lerp(FOUL.sun, Math.max(foul, lit));
    this.air.intensity = 0.95 * (1 - foul) + 0.62 * foul + lit * 1.6;
    this.air.color.copy(FAIR.above).lerp(FOUL.above, foul);
    this.air.groundColor.copy(FAIR.below).lerp(FOUL.below, foul);
  }

  render(): void {
    this.pipeline.render();
  }
}
