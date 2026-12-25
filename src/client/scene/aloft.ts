import * as THREE from 'three/webgpu';
import { densityFogFactor, fog, normalize, normalWorld, pass, positionLocal, positionWorld, smoothstep, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Patch } from '../../sim/damage.ts';
import { armed } from '../../sim/gunnery.ts';
import { groundBelow } from '../../sim/movement.ts';
import type { Ship } from '../../sim/race.ts';
import { rigged } from '../../sim/sails.ts';
import { DECKS, FLOAT, seaOn, SHEER, SHIP } from '../../sim/ship.ts';
import { roomAt, waterAt } from '../../sim/water.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { Afloat } from './afloat.ts';
import type { Assets } from './assets.ts';
import { Battery } from './battery.ts';
import { Flood } from './flood.ts';
import { Deckwork } from './deckwork.ts';
import { Pegs } from './gear.ts';
import { grade, submerged } from './grade.ts';
import { throughGlass, wearHelmet } from './helmet.ts';
import { Lantern } from './lantern.ts';
import { Leaks } from './leaks.ts';
import { Spring } from './motion.ts';
import { flameAt, paintedMaterial } from './painted.ts';
import { buildCrank, buildQuarters, HatchDoor } from './quarters.ts';
import { Rigging } from './rigging.ts';
import { SeaChart } from './seachart.ts';
import { Rival } from './rival.ts';
import { Seamarks } from './seamarks.ts';
import { Spares } from './spares.ts';
import { Spray } from './spray.ts';
import { buildRain, Swell } from './swell.ts';
import { Tackle } from './tackle.ts';
import { hullOf, OURS, shipLadders } from './vessel.ts';
import { Bolt, buildSky, setWeather, storm, SUN } from './weather.ts';

const DRY = { y: -100 };
const MURK = new THREE.Color('#07282c');
const LEVEL = { x: 0, z: 0 };
export const CALM: Ship = { spares: 0, clock: 0, storm: 0, rogue: null, lines: [], anchor: { is: 'home', x: 0, z: 0, cable: 0 }, sinking: 0, x: 0, z: 0, heading: 0, y: 0, pitch: 0, roll: 0, ...rigged(), passed: 0, jolt: { id: 0, x: 0, y: 0, z: 0, hard: 0, by: 'rock' }, gnomes: null, ...armed() };
const FAIR = { sun: new THREE.Color('#ffc890'), above: new THREE.Color('#8fa3c8'), below: new THREE.Color('#4a4048') };
const FOUL = { sun: new THREE.Color('#a9c4e6'), above: new THREE.Color('#6d8796'), below: new THREE.Color('#1e2a30') };

/**
 * The sailing ship and the open air round her, as a scene of its own, in her coordinates. Her decks lie
 * still and level here, and it is the sea, sky and rain that heave and tip about her, all in `world`.
 */
export class Aloft {
  readonly scene = new THREE.Scene();
  /** Her rooms, and how much of the day gets into each. */
  private readonly rooms: { group: THREE.Group; day: THREE.UniformNode<'vec3', THREE.Vector3>; wet: { y: number } }[];
  /** Until this is so everything is drawn, so that the sun's one shadow is of all of it. */
  private shaded = false;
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
  private readonly marks: Seamarks;
  readonly rival: Rival;
  private readonly rigging: Rigging;
  private readonly chart: SeaChart;
  private readonly bolt = new Bolt();
  private readonly air = new THREE.HemisphereLight();
  private readonly swingX = new Spring();
  private readonly swingZ = new Spring();
  private readonly lanterns: Lantern[];
  readonly doors: HatchDoor[];
  private readonly flood: Flood;
  private readonly leaks: Leaks;
  private readonly deckwork: Deckwork;
  private readonly tackle: Tackle;
  private readonly pegs: Pegs;
  /** Which buckets were full, to see one emptied. */
  private full: boolean[] = [];
  private readonly murk = uniform(0);
  private readonly spares: Spares;
  private readonly crank: THREE.Mesh;
  private readonly afloat: Afloat;
  private readonly battery: Battery;
  private readonly sun = new THREE.DirectionalLight('#ffd9b0', 2.6);
  private readonly pipeline: THREE.RenderPipeline;
  /** The drawing of the scene, before anything is done to the picture. */
  readonly look: THREE.PassNode;

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, assets: Assets, painted: THREE.Material) {
    // Rain blackens whatever of her faces the sky.
    const open = positionWorld.x.lessThan(-5.3).select(smoothstep(DECKS.wheel - 0.1, DECKS.wheel, positionWorld.y), smoothstep(DECKS.top - 0.1, DECKS.top, positionWorld.y));
    const weathered = paintedMaterial(assets, { rain: open.mul(normalWorld.y.mul(0.4).add(0.6)).mul(smoothstep(0.2, 0.6, storm)) });
    const ship = hullOf(assets, OURS, weathered);
    ship.children[0]!.castShadow = ship.children[0]!.receiveShadow = true;
    // The last of them is the open deck, which is part of her hull.
    this.rooms = SHIP.rooms.filter((r) => r.name !== 'deck').map((_, i) => {
      const day = uniform(new THREE.Vector3());
      const [group, wet] = [buildQuarters(SHIP, i, assets, [], [], day), { y: -100 }];
      group.traverse((o) => {
        o.userData.wet = wet;
        o.layers.set(0);
      });
      return { group, day, wet };
    });
    this.lanterns = SHIP.fittings.lanterns.map((l, i) => new Lantern(l, i + 9, assets, painted));
    this.doors = SHIP.hatches.map((h, i) => new HatchDoor(h, 9 + i, assets, painted));
    this.leaks = new Leaks(assets, painted);
    this.deckwork = new Deckwork(assets, painted);
    this.tackle = new Tackle(assets, painted);
    this.pegs = new Pegs(SHIP, assets, painted);
    this.rigging = new Rigging(assets, painted, OURS);
    // It faces whoever comes in at the cabin door.
    this.chart = new SeaChart(painted);
    this.chart.mesh.position.set(-9.72, DECKS.top + 1.27, 0);
    this.chart.mesh.rotation.set(0, Math.PI / 2, 0);
    this.chart.mesh.rotateX(-0.42);
    const lit = SHIP.fittings.lanterns.map((l) => roomAt(SHIP, l.x, l.y - l.rope, l.z));
    this.flood = new Flood(SHIP, SHIP.rooms.map((_, room) => this.lanterns.filter((_, i) => lit[i] === room).map((l) => ({ at: l.flame, strength: 1 }))));
    // The air is clear; only under water is there anything between the eye and what it sees.
    this.scene.fogNode = fog(uniform(MURK), densityFogFactor(this.murk));
    this.spares = new Spares(SHIP, assets, painted);
    this.afloat = new Afloat(assets, painted);
    this.battery = new Battery(assets, painted, (kind) => this.afloat.shapes[kind], this.spray);
    const pump = SHIP.pumps[0]!;
    this.crank = buildCrank(pump, SHIP, assets, painted);

    // Nothing that casts this shadow ever moves in her coordinates, so it is drawn once.
    this.sun.position.copy(SUN).multiplyScalar(20).setY(13);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 45 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.needsUpdate = true;
    this.scene.add(ship, ...this.rooms.map((r) => r.group), shipLadders(painted), ...this.doors.map((d) => d.group), this.flood.group, this.leaks.group, this.deckwork.group, this.tackle.group, this.pegs.group, this.rigging.group, this.chart.mesh, this.spares.group, this.crank, this.afloat.group, this.battery.group, ...this.lanterns.map((l) => l.group), this.sun, this.air);
    this.sky = buildSky(normalize(positionLocal));
    this.swell = new Swell(this.eye);
    this.rain = buildRain(this.eye);
    this.marks = new Seamarks(assets);
    this.rival = new Rival(assets);
    this.world.matrixAutoUpdate = false;
    this.world.add(this.sky, this.swell.mesh, this.bolt.mesh, this.spray.mesh, this.rain, this.marks.group, this.rival.group, this.battery.sky);
    this.scene.add(this.world);

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.look = pass(this.scene, camera);
    const picture = this.look.getTextureNode();
    this.pipeline.outputNode = grade(wearHelmet(picture.sample(throughGlass()).add(bloom(picture, 0.3, 0.7, 1)).rgb));
  }

  /** `self` is the player's own goblin, if it is being looked out of. */
  update(sub: Sub, crew: Player[], self: Player | null, camera: THREE.PerspectiveCamera, patches: Patch[], time: number, dt: number): boolean {
    const at = sub.ship ?? CALM;
    this.sail(at, camera, dt);
    this.rival.update(at, this.out, time, dt);
    this.enter(sub, at, camera.position);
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
    for (const [i, door] of this.doors.entries()) door.update(sub.open[i]!, dt, crew.reduce((most, p) => (p.at?.kind === 'hatch' && p.at.index === i ? Math.max(most, p.work) : most), 0));
    const eye = camera.position;
    const under = waterAt(SHIP, sub, eye.x, eye.y, eye.z) - eye.y > 0.01 || (eye.y > DECKS.top && eye.x > -5 || Math.abs(eye.z) > SHEER.halfAt(eye.x, eye.y)) && seaOn(at, eye.x, eye.z) - eye.y > 0.03;
    submerged.value = under ? 1 : 0;
    this.murk.value = under ? 0.34 : 0;
    this.world.visible = !under;
    this.scene.background = under ? MURK : null;
    this.flood.update(time, sub, under ? eye : null, LEVEL);
    this.leaks.update(sub.leaks, patches, (x, y, z) => Math.max(waterAt(SHIP, sub, x, y, z), groundBelow(SHIP.boxes, x, z, y)), time, dt);
    this.deckwork.update(sub, crew, time, dt);
    this.tackle.update(sub, this.out, dt);
    this.pegs.update(sub.suits, crew);
    this.rigging.update(at, time, dt);
    this.battery.update(at, this.out, time, dt);
    this.chart.update(at);
    this.spares.update(sub, crew, time, dt);
    this.crank.rotation.z = sub.cranks[0]! * Math.PI * 2;
    this.afloat.update(sub.loose, crew, self, camera, (x, y, z) => {
      const room = roomAt(SHIP, x, y, z);
      return room < 0 ? DRY : { y: sub.levels[room]! + 0.01 };
    }, time, dt);
    for (const [i, l] of sub.loose.entries()) {
      const by = l.kind === 'bucket' && this.full[i] && !l.full && l.by ? crew.find((p) => p.id === l.by) : undefined;
      if (by) this.spray.splash(new THREE.Vector3(by.x, by.y + 0.75, by.z), new THREE.Vector3(-Math.sin(by.yaw), 0.15, -Math.cos(by.yaw)), this.out);
      this.full[i] = l.full;
    }
    return under;
  }

  /** Let as much of the day into her rooms as gets past whatever is open, and leave out those that cannot be seen from here. */
  private enter(sub: Sub, ship: Ship, eye: THREE.Vector3): void {
    const covers = SHIP.covers.reduce((n, _, i) => n + (sub.open[SHIP.hatches.length + i] === false ? 0 : 0.5), 0);
    const ports = ship.guns.reduce((n, g) => n + (g.port ? 1 : 0), 0) / ship.guns.length;
    const guns = covers * 0.6 + ports * 0.4;
    const light = this.sun.color.clone().multiplyScalar(this.sun.intensity * 0.16).add(this.air.color.clone().multiplyScalar(this.air.intensity * 0.42));
    const share: Record<string, number> = { bottom: guns * 0.6, guns, powder: guns * (sub.open[0] === false ? 0 : 0.5), cabin: sub.open[1] === false ? 0.7 : 1 };
    const [high, aft] = [eye.y > DECKS.top + 0.1, eye.x < -5.15];
    for (const [i, { group, day, wet }] of this.rooms.entries()) {
      const { name, floor } = SHIP.rooms[i]!;
      day.value.set(light.r, light.g, light.b).multiplyScalar(share[name]!);
      const level = sub.levels[i]!;
      wet.y = level > floor + 0.005 ? level : -100;
      group.visible = !this.shaded || (name === 'guns' || (name === 'cabin' ? eye.y > 0 : name === 'bottom' ? !high && !aft : !high));
    }
    this.shaded = !this.sun.shadow.needsUpdate;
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
    this.marks.update(ship, this.out, this.eye.value);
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
