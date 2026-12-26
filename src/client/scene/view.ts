import * as THREE from 'three/webgpu';
import { unpractised } from '../../sim/trades.ts';
import { densityFogFactor, fog, pass, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { HELM, type Level, POT, type SubLevel } from '../../sim/level.ts';
import { ASHORE } from '../../sim/hull.ts';
import { vesselOf } from '../../sim/levels.ts';
import { type Body, eyeHeight, groundBelow } from '../../sim/movement.ts';
import { launch } from '../../sim/craft.ts';
import { dreadOf, Watcher } from '../../sim/giant.ts';
import { fromSub, Prowler } from '../../sim/hunter.ts';
import type { Patch } from '../../sim/damage.ts';
import type { Ship } from '../../sim/race.ts';
import { lookOf, sightOf } from '../../sim/gunnery.ts';
import { TURRETS } from '../../sim/turrets.ts';
import { seaOn } from '../../sim/ship.ts';
import { laid } from '../../sim/loose.ts';
import { roomAt, waterAt, surfaceMid } from '../../sim/water.ts';
import { DIALS, type Player, type Sub } from '../../sim/world.ts';
import { BLACKOUT } from '../fate.ts';
import { type Breath, Breathing } from '../breathing.ts';
import { Doings } from './acts.ts';
import { Afloat } from './afloat.ts';
import { Aloft, CALM } from './aloft.ts';
import { type Assets, loadAssets } from './assets.ts';
import { type Beat, Beats } from './beats.ts';
import { Blazes } from './blazes.ts';
import { Board, lampsAt } from './board.ts';
import { Rack } from './parts.ts';
import { Locker, shock } from './lures.ts';
import { Fitted } from './fitted.ts';
import { fitted } from '../../sim/yard.ts';
import { Grit } from './grit.ts';
import { Kick } from './kick.ts';
import { Bubbles } from './bubbles.ts';
import { Dock } from './dock.ts';
import { Dust } from './dust.ts';
import { Flood, type Lamp } from './flood.ts';
import { ease } from './ease.ts';
import { Goblin, type Mood } from './goblin.ts';
import { outline } from './giant.ts';
import { Hands } from './hands.ts';
import { Hold } from './hold.ts';
import { Pegs } from './gear.ts';
import { helmet, throughGlass, wearHelmet } from './helmet.ts';
import { Lantern } from './lantern.ts';
import { grade, submerged } from './grade.ts';
import { Leaks } from './leaks.ts';
import { bakedLevel, fireLevel, flameAt, fleshMaterial, paintedMaterial } from './painted.ts';
import { Motion } from './motion.ts';
import { Below } from './below.ts';
import { Outside } from './outside.ts';
import { Pot } from './pot.ts';
import { innerNotices } from './notices.ts';
import { Graspers, harpoon } from './raiders.ts';
import { BowWindow, Porthole, setFires, setSea, setTilt } from './porthole.ts';
import { buildCrank, buildLadders, buildQuarters, HatchDoor, setGlowTime } from './quarters.ts';
import { carry, roomLayer, settle, Sight } from './sight.ts';
import { buildHelm } from './room.ts';
import { Spares } from './spares.ts';
import { Flying } from './flying.ts';
import { daylight, seaTime } from './sea.ts';
import { swum, Swimmers } from './swimmers.ts';
import { Seabed } from './seabed.ts';
import { BRASS, Timber } from './timber.ts';
import { Works } from './works.ts';
import { headUnder } from '../../sim/lungs.ts';
import { live, freshGrid } from '../../sim/power.ts';
import { Voyage } from '../../sim/voyage.ts';
import { CLASSIC, type Guise } from '../../sim/guise.ts';
import { MIRROR } from '../../sim/dock.ts';
import { TUNING } from '../../tuning.ts';

const GLOOM = new THREE.Color('#120b12');
const MURK = new THREE.Color('#07282c');
/** How far the camera draws, in the sub and out of it. */
const SEALIGHT = new THREE.Color('#5fb5ac');
const FAR = { in: 60, out: 250, aloft: 900 };
/** How much of a ship's lean the horizon keeps out of. The rest tips the eye with her, as a goblin's own legs do. */
const SEALEGS = 0.72;
/** How a shut-up sub looks before the first word from the server. */
const calm = (level: SubLevel): Sub => ({
  levels: level.rooms.map((r) => r.floor), slope: { x: 0, z: 0 }, open: level.hatches.map(() => true), leaks: [], loose: [], cranks: level.pumps.map(() => 0), pumps: level.pumps.map(({ room }) => ({ on: false, flow: 0, room: Math.max(0, room), left: 0 })), air: 1, dive: 1, loss: null, craft: launch(), omen: null, hunter: new Prowler(Math.random).is, wild: [], giant: new Watcher().is, octopuses: [], sharks: [], pack: { mood: 'away', interest: 0, fish: [], blows: 0, struck: 0 }, ticks: [], darts: [], suits: level.pegs.map(() => 1), trip: new Voyage().is, grid: freshGrid(), fires: [], smoke: level.rooms.map(() => 0), rack: [...TUNING.parts.racks], hooks: [...TUNING.lures.many], tube: 0, lures: [], dials: { ...DIALS }, ship: null, plane: null,
});

/** How far through heaving a hatch anybody is. */
export const heaveOn = (index: number, crew: (Player | null)[]) => crew.reduce((most, p) => (p?.at?.kind === 'hatch' && p.at.index === index ? Math.max(most, p.work) : most), 0);
const alike = (a: Guise, b: Guise) => a.every((v, i) => v === b[i]);

/** Something whose shaders can be got ready beforehand. */
interface Ready { compileAsync(renderer: THREE.WebGPURenderer): Promise<void> }

const RACING = { trip: { mission: 'race' as const } };
const RAIDING = { trip: { mission: 'raid' as const } };

const nobody: Omit<Player, 'id'> = {
  look: 0, guise: CLASSIC[0]!, seq: 0, x: 3, y: -3, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, crouched: false, grounded: false, down: 0, climbing: 0, post: -1, ladder: -1, out: false, adrift: false, lock: 0, suit: -1, load: 0,
  name: '', bot: false, task: null, at: null, work: 0, awake: true, breath: 1, dead: null, back: 0, lamp: false, armed: false, jab: 0, sign: 0, signing: 0, practice: unpractised(),
};

/** Draws the game. Everyone is given in their vessel's coordinates, in it or not. Reads state, never changes it. */
export class View {
  readonly renderer: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(75, 1, 0.04, 60);
  private readonly pipeline: THREE.RenderPipeline;
  private readonly look: THREE.PassNode;
  private readonly lanterns: Lantern[];
  /** The room each hangs in. */
  private readonly hung: number[];
  private readonly sight: Sight;
  /** The room the sonar is in. */
  private readonly nest: number;
  private readonly flood: Flood;
  private readonly dust: Dust;
  /** The chief lantern of each room, and the light of the fire. */
  private readonly haunts: Lantern[];
  private readonly furnace: THREE.PointLight;
  private readonly wheel: THREE.Object3D;
  private readonly level: SubLevel;
  private readonly leaks: Leaks;
  private readonly afloat: Afloat;
  private readonly hatches: HatchDoor[];
  private readonly cranks: THREE.Mesh[];
  private readonly spares: Spares;
  private readonly works: Works;
  private readonly board: Board;
  private readonly parts: Rack;
  private readonly bought: Fitted;
  private readonly locker: Locker;
  /** How strongly the hull is still sparking, 0 to 1. `sparks` holds it so, for pictures. */
  private charged = 0;
  sparks = 0;
  /** The crew's code, for whatever has it written on. */
  code = '';
  readonly blazes: Blazes;
  /** The light of the sonar's glass, and the soft light that fills the rooms for whatever moves. */
  private readonly screen: THREE.PointLight;
  private readonly air: THREE.HemisphereLight;
  /** How well the lanterns burn for want of current, 0 to 1. */
  private lit = 1;
  /** The sonar's room, which most of the light in comes from its glass and tubes. */
  private den?: THREE.Object3D;
  private readonly motion = new Motion();
  private readonly outside: Outside;
  /** Divers, for whoever is aboard to see through the windows. */
  private readonly swimmers: Swimmers;
  /** The sea under the ship. */
  private readonly below: Below;
  /** The sailing ship. While a crew is racing, the sub is drawn at rest. */
  private readonly aloft: Aloft;
  /** The aeroplane, likewise. */
  private readonly flying: Flying;
  private readonly rest: Sub;
  /** The vessel the crew is using. */
  private vessel: Level;
  /** Is the camera aboard the ship, or the aeroplane? */
  private sailing = false;
  private soaring = false;
  private readonly pot: Pot;
  private readonly pegs: Pegs;
  private readonly hold: Hold;
  private readonly dock: Dock;
  private readonly graspers = new Graspers();
  /** The harpoons on the wall of the lock. */
  private readonly rack: THREE.Mesh[];
  private readonly doings = new Doings();
  private readonly happened = new Beats();
  /** What has happened since the last frame, for the sound to follow. */
  beats: Beat[] = [];
  private readonly kick = new Kick();
  /** What flies off things, in the sub and aboard the ship. */
  private readonly grit = { in: new Grit(), aloft: new Grit(), flying: new Grit() };
  readonly breathing = new Breathing();
  /** Breaths that began this frame, for the sound to follow. */
  breaths: Breath[] = [];
  /** Degrees seen from top to bottom, and how much the picture bobs, leans and shakes, as a share of the usual. */
  likes = { wide: 75, sway: 1 };
  /** Is the camera out in the sea? */
  abroad = false;
  private readonly tilt = new THREE.Quaternion();
  private readonly bubbles = new Bubbles();
  /** Who was dead last frame, and when each goblin next lets out a breath. */
  private readonly gasps = new Map<number, { dead: boolean; next: number; out?: boolean }>();
  /** The water height each room's things are wet to, and its lamps for the water to reflect. */
  private readonly wet: { y: number; sx: number; sz: number }[];
  private readonly lamps: Lamp[][];
  private readonly fogColour = uniform(GLOOM.clone());
  private readonly fogDensity = uniform(0.025);
  private roll = 0;
  private readonly goblins = new Map<number, Goblin>();
  private hands: Hands | null = null;
  private readonly painted: THREE.Material;
  private readonly flesh: THREE.Material;
  private readonly assets: Assets;
  /** Overrides what a goblin is seen doing, by player, for screenshots. */
  readonly moods = new Map<number, Mood>();
  /** Fixes the camera somewhere, for screenshots. */
  still: { at: [number, number, number]; yaw: number; pitch: number; out?: boolean } | null = null;
  /** Stand-ins drawn instead of the crew, for screenshots. */
  cast: Player[] | null = null;
  private eye = eyeHeight(false);
  private floor: number | null = null;
  private bob = 0;

  private constructor(canvas: HTMLCanvasElement, level: SubLevel, assets: Assets, seabed: Seabed, shelf: Seabed, forceWebGL: boolean) {
    this.renderer = new THREE.WebGPURenderer({ canvas, forceWebGL, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The grade does its own tone mapping.
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.level = this.vessel = level;
    this.rest = calm(level);
    this.scene.background = GLOOM.clone();
    this.scene.fogNode = fog(this.fogColour, densityFogFactor(this.fogDensity));
    // For goblins and moving props. The room has its soft light baked in and ignores this.
    const air = this.air = new THREE.HemisphereLight('#7d74b8', '#4a3440', 0.9);
    this.scene.add(air);
    this.assets = assets;
    this.flesh = fleshMaterial(assets);
    const painted = this.painted = paintedMaterial(assets);
    this.lanterns = level.fittings.lanterns.map((at, i) => new Lantern(at, i, assets, painted));
    this.wet = level.rooms.map((r) => ({ y: r.floor, sx: 0, sz: 0 }));
    const soak = (o: THREE.Object3D, room: number) => o.traverse((c) => { c.userData.wet = this.wet[room]; });
    const inside = (at: { x: number; y: number; z: number; rope?: number }) => roomAt(level, at.x, at.y - (at.rope ?? 0), at.z);
    const inRoom = (room: number) => this.lanterns.filter((_, i) => inside(level.fittings.lanterns[i]!) === room);
    this.lamps = level.rooms.map((_, i) => inRoom(i).slice(0, 2).map((l) => ({ at: l.flame, strength: 1 })));

    // Shadows are cast by what moves, and by the timbers of the lantern's own room.
    this.camera.layers.enableAll();
    this.sight = new Sight(level);
    this.hung = level.fittings.lanterns.map(inside);
    for (const [i, l] of this.lanterns.entries()) l.light.shadow?.camera.layers.enable(roomLayer(inside(level.fittings.lanterns[i]!)));
    this.haunts = level.rooms.map((_, i) => inRoom(i)[0]!);
    // What the fire and the sonar's glass throw on goblins. The rooms have it baked in.
    this.furnace = new THREE.PointLight('#ff8440', 0, 5.5, 2);
    this.furnace.position.set(level.firebox.x + 0.25, level.firebox.y + 0.1, level.firebox.z);
    const sonar = level.posts.find((p) => p.kind === 'sonar')!;
    this.nest = inside(sonar.at);
    const screen = this.screen = new THREE.PointLight('#3df5c0', 1.6, 3.5, 2);
    screen.position.set(sonar.at.x + 0.45, sonar.at.y + 0.1, sonar.at.z);
    this.scene.add(this.furnace, screen);

    this.blazes = new Blazes(level);
    const burns = (o: THREE.Object3D, room: number) => o.traverse((c) => { c.userData.hearth = this.blazes.hearths[room]; });
    const room = buildHelm(HELM, assets, inRoom(0).filter((l) => l.light.castShadow).map((l) => l.light));
    soak(room.group, 0);
    burns(room.group, 0);
    this.scene.add(room.group);
    this.wheel = room.wheel;
    for (let i = 1; i < level.rooms.length; i++) {
      const lights = inRoom(i).map((l) => l.light);
      const quarters = buildQuarters(level, i, assets, lights.filter((l) => l.castShadow), [...lights, air]);
      if (level.rooms[i]!.name === 'sonar') this.den = quarters;
      soak(quarters, i);
      burns(quarters, i);
      this.scene.add(quarters);
    }
    this.hatches = level.hatches.map((h, i) => {
      const door = new HatchDoor(h, i, assets, painted);
      soak(door.group, h.rooms[h.swings > 0 ? 1 : 0]);
      this.scene.add(door.group);
      return door;
    });
    this.cranks = level.pumps.map((p) => {
      const crank = buildCrank(p, level, assets, painted);
      soak(crank, inside(p));
      return crank;
    });
    this.leaks = new Leaks(assets, painted, level);
    this.spares = new Spares(level, assets, painted);
    soak(this.spares.group, inside(level.spares));
    const ladders = buildLadders(level, painted);
    this.afloat = new Afloat(assets, painted);
    this.works = new Works(level, assets, painted);
    this.board = new Board(level, assets, painted);
    this.parts = new Rack(level, this.afloat.shapes, painted);
    soak(this.parts.group, inside({ ...level.racks[0]!, x: level.racks[0]!.x + 0.3 }));
    this.bought = new Fitted(level, painted, [...inRoom(0).map((l) => l.light), air]);
    for (const { mesh, room } of this.bought.ribs) soak(mesh, room);
    soak(this.bought.slam, 0);
    this.locker = new Locker(level, this.afloat.shapes, painted, [...inRoom(level.rooms.findIndex((r) => r.name === 'loft')).map((l) => l.light), air]);
    soak(this.locker.group, level.rooms.findIndex((r) => r.name === 'loft'));
    this.pot = new Pot(painted);
    this.pegs = new Pegs(level, assets, painted);
    for (const o of [this.pot.group, this.pegs.group]) soak(o, inside(level.pegs[0]!));
    const hold = inside(level.winch);
    this.hold = new Hold(level, painted, [...inRoom(hold).map((l) => l.light), air]);
    soak(this.hold.group, hold);
    this.scene.add(this.hold.group);
    this.rack = Array.from({ length: TUNING.harpoon.count }, (_, i) => {
      const m = harpoon(painted);
      // Point up, leaning on the wall.
      m.position.set(level.harpoons.x - 0.02, level.harpoons.y + 0.02, level.harpoons.z + (i - 0.5) * 0.24);
      m.rotation.set(Math.PI / 2 - 0.05, 0, 0);
      soak(m, inside({ ...level.harpoons, x: level.harpoons.x - 0.2 }));
      return m;
    });
    const hooks = new Timber(641);
    for (const i of [0, 1]) for (const up of [-0.3, 0.52]) hooks.shape(new THREE.TorusGeometry(0.036, 0.011, 8, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(level.harpoons.x, level.harpoons.y + up, level.harpoons.z + (i - 0.5) * 0.24), '#a8742f', BRASS, 0.7);
    const holders = new THREE.Mesh(hooks.geometry(), painted);
    soak(holders, inside({ ...level.harpoons, x: level.harpoons.x - 0.2 }));
    this.scene.add(holders);
    const notices = innerNotices(level, painted, (room) => [...inRoom(room).map((l) => l.light), air]);
    for (const { group, room } of notices) soak(group, room);
    this.scene.add(this.graspers.group, ...this.rack, ...notices.map((n) => n.group));
    const giantOutline = outline(assets);
    const portholes = [...level.fittings.portholes.map((p) => new Porthole(p, giantOutline)), new BowWindow(giantOutline)];
    this.flood = new Flood(level, this.lamps);
    this.dust = new Dust();
    this.scene.add(ladders, ...this.cranks, this.spares.group, this.bubbles.mesh, this.leaks.group, this.afloat.group, this.flood.group, this.dust.object, this.works.group, this.board.group, this.parts.group, this.bought.group, this.locker.group, this.blazes.group, this.pot.group, this.pegs.group, ...portholes.map((p) => p.group), ...this.lanterns.map((l) => l.group));
    settle(level, ...this.lanterns.map((l) => l.group), room.wheel, ...this.hatches.map((h) => h.group), ladders, ...this.cranks, this.spares.group, this.works.group, this.board.group, this.parts.group, this.bought.group, this.locker.group, this.pot.group, this.pegs.group, this.hold.group, holders, ...this.rack, ...notices.map((n) => n.group), ...portholes.map((p) => p.group));
    this.camera.rotation.order = 'YXZ';

    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.look = pass(this.scene, this.camera);
    const picture = this.look.getTextureNode();
    this.pipeline.outputNode = grade(wearHelmet(picture.sample(throughGlass()).add(bloom(picture, 0.4, 0.7, 1)).rgb));
    this.outside = new Outside(this.renderer, this.camera, level, assets, painted, seabed);
    this.swimmers = new Swimmers(painted, level.pegs.length);
    this.aloft = new Aloft(this.renderer, this.camera, assets, painted);
    this.flying = new Flying(this.renderer, this.camera, assets, painted);
    this.below = new Below(this.renderer, this.camera, assets, painted, shelf);
    this.dock = new Dock(level, assets, painted, air, this.outside.twin(), this.lanterns.slice(0, 4).map((l) => l.light));
    this.scene.add(this.dock.group, this.grit.in.mesh);
    this.aloft.scene.add(this.grit.aloft.mesh);
    this.flying.scene.add(this.grit.flying.mesh);

    const fit = () => {
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(innerWidth, innerHeight, false);
      const { x, y } = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.swimmers.size(x, y);
      this.flying.fit();
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    fit();
    addEventListener('resize', fit);
  }

  static async create(canvas: HTMLCanvasElement, level: SubLevel, forceWebGL = false, onProgress: (part: number) => void = () => {}): Promise<View> {
    const took = (what: string, since: number) => performance.measure(what, { start: since });
    let at = performance.now();
    const loading = loadAssets(onProgress);
    // The sea floor needs nothing that has to be fetched, so it is built meanwhile.
    const [seabed, shelf] = [new Seabed(), new Seabed('shelf')];
    took('sea floor', at);
    const assets = await loading;
    took('fetching', at);
    at = performance.now();
    for (const bed of [seabed, shelf]) bed.dress(assets.growth);
    const view = new View(canvas, level, assets, seabed, shelf, forceWebGL);
    took('building', at);
    at = performance.now();
    await view.renderer.init();
    took('graphics card', at);
    at = performance.now();
    await view.warm();
    took('first drawing', at);
    return view;
  }

  /**
   * Draw everything once, seen or not, so that going somewhere for the first time does not stall the game. The sub and
   * the dock come first, as that is where everyone begins. The rest is got ready a little at a time while the game runs.
   */
  private async warm(): Promise<void> {
    // The dock and all three decks, whichever way the camera happens to face.
    await this.compile(this.scene, this.look);
    this.whole(this.scene, () => this.pipeline.render());
  }

  /** Get the sea and the ship ready while the game runs. */
  async warmRest(): Promise<void> {
    const sub = calm(this.level);
    const diver: Player = { ...nobody, id: -1, out: true, suit: 0, lamp: true };
    const goblin = new Goblin(CLASSIC[0]!, this.assets, this.flesh, this.painted, 1);
    const hands = new Hands(CLASSIC[0]!, this.assets, this.flesh, this.painted);
    goblin.update(diver, 0, 0.01);
    const wild = (['whale', 'ray', 'eel', 'squid', 'angler'] as const).map((species, i) => ({ id: i + 1, species, x: 0, y: -20, z: 0, heading: 0, pitch: 0, size: 1, cries: 0, afraid: false }));
    const raid = { giant: { ...sub.giant, mood: 'hunting', hand: { x: 0, y: -20, z: 9 } }, octopuses: [{ id: 1, seat: 0, far: 0, mood: 'clinging', hurt: 0 }], sharks: [{ id: 1, x: 0, y: -20, z: 0, heading: 0, pitch: 0, mood: 'circling', prey: 0 }],
      pack: { ...sub.pack, mood: 'curious', fish: [{ id: 1, x: 0, y: -20, z: 0, heading: 0, pitch: 0, mood: 'circling' }] }, ticks: [{ id: 1, spot: 0, far: 0, mood: 'feeding', fat: 0.5, loose: 0 }] } satisfies Partial<Sub>;
    const race = { ...sub, trip: { ...sub.trip, ...RACING.trip, pieces: [] }, ship: { ...CALM, anchor: { is: 'down' as const, x: 6, z: 0, cable: 9 } } };
    const { swimmers } = this;
    const places: [{ scene: THREE.Scene; look: Ready; render(): void }, () => void][] = [
      // Only the first of the crew to be seen is new here, and an octopus at the windows.
      [{ scene: this.scene, look: this.look, render: () => this.pipeline.render() }, () => this.graspers.update(raid.octopuses, 1)],
      [this.outside, () => this.outside.update({ ...sub, ...raid, wild, hunter: { ...sub.hunter, mood: 'stalking' } }, [diver], null, this.camera, () => goblin.flame, 1, 0, 0.01)],
      [{ scene: swimmers.scene, look: { compileAsync: (r) => swimmers.compileAsync(r, this.camera) }, render: () => swimmers.warm(this.renderer, this.camera) }, () => {}],
      [this.aloft, () => void this.aloft.update({ ...race, levels: vesselOf(RACING).rooms.map((r) => r.floor + 0.3), open: [true, true, true, true], loose: vesselOf(RACING).loose.map(laid) }, [], null, this.camera, [], 0, 0.01)],
      [this.flying, () => this.flying.update({ ...sub, loose: vesselOf(RAIDING).loose.map(laid) }, [], null, this.camera, [], 0, 0.01)],
      [this.below, () => this.below.update(race, [diver], null, this.camera, () => goblin.flame, 0, 0.01)],
    ];
    for (const [place, fill] of places) {
      const extras = new THREE.Group().add(goblin.group, hands.group);
      const lay = (): void => {
        fill();
        place.scene.add(extras);
      };
      // Both of these happen just before a real frame, which then covers whatever they have drawn or moved.
      const compiled = await this.before(() => {
        lay();
        const promise = this.compile(place.scene, place.look);
        extras.removeFromParent();
        return { promise };
      });
      await compiled.promise;
      await this.before(() => {
        lay();
        this.whole(place.scene, () => place.render());
        extras.removeFromParent();
      });
    }
    goblin.dispose();
    hands.dispose();
  }

  /** Run something at the start of the next frame. */
  private before<T>(what: () => T): Promise<T> {
    return new Promise((resolve, reject) => {
      this.due.push(() => {
        try {
          resolve(what());
        } catch (error) {
          reject(error);
        }
      });
    });
  }
  private readonly due: (() => void)[] = [];

  /** All of a scene's shaders at once, which is faster than each as it is come to, and leaves the game time to run in between. */
  private compile(scene: THREE.Scene, look: Ready): Promise<void> {
    let promise!: Promise<void>;
    this.whole(scene, () => { promise = look.compileAsync(this.renderer); });
    return promise;
  }

  /** Do something with nothing in a scene left out for being off to one side. */
  private whole(scene: THREE.Scene, what: () => void): void {
    const culled: THREE.Object3D[] = [];
    scene.traverse((o) => { if (o.frustumCulled) culled.push(o); });
    for (const o of culled) o.frustumCulled = false;
    const { mask } = this.camera.layers;
    this.camera.layers.enableAll();
    what();
    this.camera.layers.mask = mask;
    for (const o of culled) o.frustumCulled = true;
  }

  /** WebGPU, or the WebGL 2 fallback? */
  get backend(): string {
    return 'isWebGPUBackend' in this.renderer.backend ? 'WebGPU' : 'WebGL 2';
  }

  /** Something made a noise at a place; every goblin in earshot turns an ear. */
  hear(at: { x: number; y: number; z: number }, loudness: number): void {
    for (const goblin of this.goblins.values()) goblin.hear(at, loudness);
  }

  draw(self: Player | null, look: { yaw: number; pitch: number }, others: Player[], time: number, dt: number, given: Sub = this.rest, patches: Patch[] = []): void {
    this.due.shift()?.();
    const racing = given.trip.mission === 'race';
    const raiding = given.trip.mission === 'raid';
    /** Is the crew using some other vessel than the sub? */
    const away = racing || raiding;
    this.vessel = vesselOf(given);
    if (raiding && !this.opened) {
      this.opened = true;
      this.flying.open().then(() => this.due.push(() => this.flying.rehearse()), (error) => console.error(error));
    }
    // The rooms below are the sub's, whichever vessel the crew has.
    const sub: Sub = away ? { ...this.rest, trip: given.trip } : given;
    // Whoever is in the sea goes up and down with the waves as they are drawn.
    if (given.ship) for (const p of [...others, ...(self ? [self] : [])]) if (p.adrift) p.y = seaOn(given.ship, p.x, p.z) - TUNING.race.bobs;
    this.motion.update(sub.craft, sub.slope, time, dt);
    const tipped = this.motion.tilt;
    setTilt(tipped.roll, tipped.pitch);
    this.swimmers.tip(sub.craft, tipped.roll, tipped.pitch);
    // Flames sink and gutter when it is close, much as they do for want of air.
    this.dread = ease(this.dread, dreadOf(sub), 1.5, dt);
    const aired = THREE.MathUtils.smoothstep(sub.air, 0, 0.22) * (1 - this.dread * 0.62);
    // They go out at once, and come back with a rush.
    const current = lampsAt(sub.grid, time);
    this.lit = ease(this.lit, current, current < this.lit ? 16 : 5, dt);
    const flames = aired * (0.06 + 0.94 * this.lit);
    this.prick(sub);
    for (const lantern of this.lanterns) lantern.update(time, aired, this.motion.swing, this.lit);
    const main = this.lanterns[0]!;
    bakedLevel.value = (1 + (main.flicker / (0.07 + 0.93 * this.lit) - 1) * 0.6) * (0.075 + 0.925 * this.lit);
    this.air.intensity = 0.9 * (0.2 + 0.8 * this.lit);
    this.screen.intensity = 1.6 * this.works.glass;
    this.den?.traverse((o) => { o.userData.fed = 0.12 + 0.88 * this.works.glass; });
    flameAt.value.copy(main.flame);
    setGlowTime(time, flames);
    const roar = THREE.MathUtils.smoothstep(sub.craft.fire, 0, 0.8) * (1 + Math.sin(time * 7.3) * 0.07 + Math.sin(time * 12.1 + 1) * 0.06 + Math.sin(time * 3.1) * 0.05);
    fireLevel.value = roar;
    this.furnace.intensity = roar * 3.5;
    const surface = (x: number, y: number, z: number) => Math.max(waterAt(this.level, sub, x, y, z), groundBelow(this.level.boxes, x, z, y));
    for (const [i, wet] of this.wet.entries()) {
      const { x0, x1 } = this.level.rooms[i]!;
      Object.assign(wet, { y: surfaceMid(this.level.rooms[i]!, sub.levels[i]!, sub.slope) - (sub.slope.x * (x0 + x1)) / 2 + 0.01, sx: sub.slope.x, sz: sub.slope.z });
    }
    for (const [i, door] of this.hatches.entries()) door.update(sub.open[i]!, dt, away ? 0 : heaveOn(i, [...others, self]));
    for (const [i, crank] of this.cranks.entries()) crank.rotation.z = sub.cranks[i]! * Math.PI * 2;
    this.leaks.update(sub.leaks, away ? [] : patches, surface, time, dt);
    setSea(sub.craft, sub.hunter, sub.giant, sub.wild, sub.pack.fish, time, dt);
    setFires(sub.craft, sub.trip.chores, sub.lures);
    this.hold.update(sub, this.wet[1]!, dt);
    this.graspers.update(sub.octopuses, dt);
    const gone = (self?.armed ? 1 : 0) + others.filter((p) => p.armed).length;
    for (const [i, m] of this.rack.entries()) m.visible = i >= gone;
    this.dock.update(sub.trip, this.camera.position, time, this.primping, this.code, self?.practice);
    this.works.update(sub, this.camera.position, this.sight.sees(this.nest), time, dt);
    this.board.update(sub, [...others, ...(self ? [self] : [])], time, dt);
    // Three quarters of a turn each way, and it never quite rests.
    this.wheel.rotation.x = sub.craft.wheel * 4.7 + Math.sin(time * 0.83) * 0.02;

    // From three seconds after death until the next goblin, wait inside the barrel.
    this.watching = !!self?.dead && TUNING.spares.seconds - self.back > BLACKOUT;
    if (this.cast) others = this.cast;
    else if (self && (this.watching || this.primping)) others = [...others, self];
    const everyone = self && !this.watching && !this.primping ? [...others, self] : others;
    this.spares.update(sub, away ? [] : everyone, time, dt);
    this.abroad = this.still ? !!this.still.out : !!self?.out && !this.watching;
    const aboard = !this.abroad && (this.still ? this.still.at[0] : self?.x ?? ASHORE) < ASHORE;
    this.sailing = racing && aboard;
    this.soaring = raiding && aboard;
    seaTime.value = time;
    this.pot.update(everyone.find((p) => p.lock)?.lock ?? 0, flames, dt);
    const tanks = fitted(given.trip, 'tanks');
    this.pegs.update(sub.suits, everyone, tanks);
    this.bought.update(sub, everyone, dt);
    this.breaths = this.breathing.step(everyone, given.suits, (p) => Math.max(this.dread, Math.min(1, Math.hypot(p.vx, p.vy, p.vz) / 4) * 0.5), dt);
    for (const p of everyone) this.breathe(p, given, time);
    this.bubbles.update(time, dt);
    const present = new Set(others.map((p) => p.id));
    for (const [id, goblin] of this.goblins) {
      if (present.has(id)) continue;
      goblin.dispose();
      this.goblins.delete(id);
    }
    this.doings.update(given, this.vessel, (i, from) => (racing ? this.aloft.doors : this.hatches)[i]!.handle(from), time);
    this.beats = this.happened.step(given, this.vessel, everyone, (p) => this.doings.of(p), dt);
    this.parts.update(sub, this.beats, time, dt);
    this.locker.update(sub, this.beats, time, dt);
    this.charged = this.beats.some((b) => b.what === 'pulse') ? 1 : this.charged * Math.exp(-3.2 * dt);
    shock.value = away ? 0 : Math.max(this.sparks, this.charged) * (0.72 + 0.28 * Math.sin(time * 61) * Math.sin(time * 37));
    if (self && !this.watching && !this.primping) this.kick.feel(this.beats, self);
    this.kick.step(dt);
    this.fly(given, dt);
    this.board.sacks(sub.fires.length ? everyone : [], (p) => this.doings.of(p));
    for (const player of others) {
      let goblin = this.goblins.get(player.id);
      const guise = player.guise ?? CLASSIC[player.look % CLASSIC.length]!;
      if (goblin && !alike(goblin.guise, guise)) {
        goblin.dispose();
        goblin = undefined;
      }
      if (!goblin) {
        goblin = new Goblin(guise, this.assets, this.flesh, this.painted, player.id);
        this.goblins.set(player.id, goblin);
      }
      const home = player.out ? (this.peering(given) ? this.swimmers.level : this.sea(given).scene) : player.x > ASHORE || !away ? this.scene : racing ? this.aloft.scene : this.flying.scene;
      if (goblin.group.parent !== home) home.add(goblin.group);
      goblin.mood = this.moods.get(player.id) ?? this.moodOf(player, given);
      carry(this.level, goblin.group, home === this.scene ? player : null);
      goblin.tanks = tanks;
      goblin.wet.y = player.out ? -100 : Math.max(-100, waterAt(this.vessel, given, player.x, player.y, player.z));
      goblin.update(player, time, dt);
      if (!goblin.landed) continue;
      // Everyone but the one who landed.
      for (const [id, other] of this.goblins) if (id !== player.id) other.hear(player, goblin.landed * 0.15);
    }

    if (this.still) {
      this.camera.position.set(...this.still.at);
      this.camera.rotation.set(this.still.pitch, this.still.yaw, 0);
    } else if (self && this.watching && !sub.loss) this.peep(look);
    else if (self && this.primping) this.reflect(self);
    else if (self && !this.watching) this.placeEyes(self, look, dt);
    else {
      this.camera.position.set(4.75, 1.5, 1.7);
      this.camera.rotation.set(-0.08, -1.22 + Math.sin(time * 0.15) * 0.06, 0);
      this.floor = null;
    }
    if (this.sailing && given.ship) this.heave(given.ship, time, dt);
    else if (!this.abroad && !this.soaring) this.sway(time);
    this.camera.updateMatrixWorld();
    if (!away) this.afloat.update(sub.loose, everyone, this.still || this.watching ? null : self, this.camera, (x, y, z) => this.wet[Math.max(0, roomAt(this.level, x, y, z))]!, time, dt, this.level);
    this.showHands(self, given, time, dt);
    this.wear(self, given, time, dt);
    const far = this.sailing || this.soaring ? FAR.aloft : this.abroad ? FAR.out : FAR.in;
    // Narrowed a little along a gun.
    const wide = this.still ? 75 : Math.round(this.likes.wide * (1 - 0.2 * this.aiming) * 10) / 10;
    if (this.camera.far !== far || this.camera.fov !== wide) {
      Object.assign(this.camera, { far, fov: wide });
      this.camera.updateProjectionMatrix();
    }
    this.camera.layers.mask = this.sailing || this.soaring || this.abroad ? -1 : this.sight.look(this.camera, this.hatches.map((h) => h.ajar));
    if (this.sailing) {
      this.under = this.aloft.update(given, everyone, this.still || this.watching ? null : self, this.camera, patches, time, dt);
      this.aloft.render();
      return;
    }
    if (this.soaring) {
      this.under = false;
      this.flying.update(given, everyone, this.still || this.watching ? null : self, this.camera, patches, time, dt, this.still ? 1 : this.likes.sway, this.following);
      this.flying.render();
      return;
    }
    if (!this.abroad) {
      const { x, y, z } = this.camera.position;
      const here = Math.max(0, roomAt(this.level, x, y, z));
      this.dust.object.visible = x < ASHORE;
      this.dust.update(time, this.level.rooms[here]!, this.haunts[here]!);
      if (sub.dive !== this.dived) this.blazes.clear();
      this.dived = sub.dive;
      this.blazes.update(sub, this.camera.position, here, (room) => this.sight.sees(room), this.lit, time, dt);
      this.plunge(self, sub, time);
      if (away) swum.many.value = 0;
      else this.swimmers.draw(this.renderer, this.camera, sub.craft, sub.trip, others.flatMap((p) => { const goblin = this.goblins.get(p.id); return p.out && goblin ? [{ p, goblin }] : []; }), flames, time, dt);
      this.pipeline.render();
      return;
    }
    this.under = false;
    submerged.value = 0;
    this.camera.updateMatrixWorld();
    const own = self && !this.watching && !this.still ? self : null;
    const lampAt = (p: Player) => (p === self ? this.ownFlame() : this.goblins.get(p.id)?.flame ?? new THREE.Vector3(p.x, p.y, p.z));
    if (racing && given.ship) this.below.update(given, everyone, own, this.camera, lampAt, time, dt);
    else this.outside.update(sub, everyone, own, this.camera, lampAt, flames, time, dt);
    this.sea(given).render();
  }

  private dived = 0;
  /** Has the world outside the aeroplane been made? */
  private opened = false;

  /** Dust and splinters from whatever has just been struck. */
  private fly(sub: Sub, dt: number): void {
    const { vessel } = this;
    const { mission } = sub.trip;
    if (mission !== 'race') this.beats.push(...this.smoulder(sub, dt));
    const lamps = mission === 'dive' ? this.haunts : null;
    const lit = ({ x, y, z }: { x: number; y: number; z: number }) => {
      // Above deck the sky lights them, and below, whichever lantern is near.
      if (mission === 'raid') return 0.55;
      if (!lamps) return y > 0 ? 0.9 - 0.55 * (sub.ship?.storm ?? 0) : 0.4;
      const near = Math.min(...lamps.map((l) => Math.hypot(l.flame.x - x, l.flame.y - y, l.flame.z - z)));
      return 0.12 + Math.min(0.9, 2.2 / (0.6 + near * near)) * lamps[0]!.flicker;
    };
    const grit = { dive: this.grit.in, race: this.grit.aloft, raid: this.grit.flying }[mission];
    grit.strew(this.beats, vessel, sub.loose, this.camera.position, lit, (x, y, z) => Math.max(waterAt(vessel, sub, x, y, z), groundBelow(vessel.boxes, x, z, y)));
    grit.update(dt);
  }

  /** Sparks from boxes that are going or gone, and embers off whatever burns. They are only for show, so they come after what really happened. */
  private smoulder(sub: Sub, dt: number): Beat[] {
    const made: Beat[] = [];
    const often = (perSecond: number) => Math.random() < perSecond * dt;
    if (!sub.plane) for (const [i, box] of sub.grid.boxes.entries()) {
      const { x, y, z, yaw } = this.level.junctions[i]!;
      if (often(box.sparks > 0 ? 16 : box.damp > 0.04 && live(sub.grid, i) ? 3 + box.damp * 7 : box.broken ? 0.25 : 0)) made.push({ what: 'spark', at: { x: x + Math.sin(yaw) * 0.12, y: y + (Math.random() - 0.5) * 0.2, z: z + Math.cos(yaw) * 0.12 }, yaw, hard: box.sparks > 0 ? 1 : 0.4, who: 0, index: i });
    }
    for (const f of sub.fires) if (often(3 + f.size * 13)) made.push({ what: 'ember', at: { x: f.x + (Math.random() - 0.5) * f.size * 0.6, y: f.y + 0.1 + Math.random() * f.size * 0.6, z: f.z + (Math.random() - 0.5) * f.size * 0.6 }, hard: f.size, who: 0 });
    return made;
  }

  /** Is the eye in the sub, with only windows to see divers through? */
  private peering(sub: Sub): boolean {
    return !this.abroad && !sub.ship;
  }

  /** Where something outside the vessel is drawn, given in its coordinates. Changes what it is given. */
  readonly drawnAt = (at: THREE.Vector3): THREE.Vector3 => (this.abroad || this.sailing ? at : this.swimmers.lean(at));

  /** The sea that whoever leaves this vessel swims in. */
  private sea(sub: Sub): Outside | Below {
    return sub.ship ? this.below : this.outside;
  }

  /** Where our own lantern lights things from: held out low on the left. */
  private ownFlame(): THREE.Vector3 {
    return new THREE.Vector3(-0.8, -0.15, -1.3).applyQuaternion(this.camera.quaternion).add(this.camera.position);
  }

  /** The helmet round our own view: lagging behind the head, steaming up, lit by whatever is near. */
  private wear(self: Player | null, sub: Sub, time: number, dt: number): void {
    const on = !!self && self.suit >= 0 && !this.still && !this.watching;
    helmet.worn.value = on ? 1 : 0;
    helmet.time.value = time;
    if (!on) return void (this.head = null);
    const { x: pitch, y: yaw } = this.camera.rotation;
    const lag = helmet.lag.value;
    if (this.head && dt > 0) {
      const turn = Math.atan2(Math.sin(yaw - this.head.yaw), Math.cos(yaw - this.head.yaw));
      const aim = (v: number) => THREE.MathUtils.clamp((v / dt) * 0.012, -0.045, 0.045);
      lag.x = ease(lag.x, aim(-turn), 7, dt);
      lag.y = ease(lag.y, aim(pitch - this.head.pitch), 7, dt);
    }
    this.head = { yaw, pitch };
    const air = sub.suits[self.suit] ?? 0;
    helmet.air.value = ease(helmet.air.value, air, 4, dt);
    // Each breath out clouds the glass, more as the air goes bad.
    const part = this.breathing.at(self.id);
    const out = part > 0.45 ? Math.sin(((part - 0.45) / 0.55) * Math.PI) : 0;
    helmet.steam.value = ease(helmet.steam.value, 0.14 + out * 0.3 + Math.max(0, 0.3 - air) * 1.6 + this.dread * 0.25, 2.5, dt);
    // It spreads while the breath lasts, then dries from its edge inwards, slower the harder the breathing.
    const hard = Math.max(this.dread, 1 - self.breath, air < 0.25 ? 0.7 : 0);
    helmet.puff.value = ease(helmet.puff.value, out > 0 ? 0.62 + hard * 0.35 : 0.2, out > 0 ? 2.2 : 0.7, dt);
    helmet.mist.value = ease(helmet.mist.value, out * (0.42 + hard * 0.3), out > helmet.mist.value ? 3 : 0.9, dt);
    helmet.lamp.value = ease(helmet.lamp.value, self.lamp ? 1 : 0, 6, dt);
    if (this.abroad) helmet.glow.value.set('#0a1230').lerp(SEALIGHT, daylight.value);
    else helmet.glow.value.set('#2a1a12');
  }
  private head: { yaw: number; pitch: number } | null = null;

  /** Lean the camera a little with the sub, and rattle it after a knock. */
  private sway(time: number): void {
    const { tilt: { roll, pitch } } = this.motion;
    const much = this.still ? 1 : this.likes.sway;
    this.tilt.setFromEuler(new THREE.Euler(-roll * much, 0, -pitch * much));
    this.camera.quaternion.premultiply(this.tilt);
    const shake = this.motion.shake * much;
    if (shake < 0.001) return;
    this.camera.position.x += Math.sin(time * 71) * shake * 0.5;
    this.camera.position.y += Math.sin(time * 83 + 1) * shake;
    this.camera.position.z += Math.sin(time * 67 + 2) * shake * 0.5;
  }

  /** Aboard a ship the horizon stays nearly level, and it is she who tips. */
  private lean(ship: Ship): void {
    const much = (this.still ? 1 : this.likes.sway) * SEALEGS;
    this.tilt.setFromEuler(new THREE.Euler(-ship.roll * much, 0, -ship.pitch * much));
  }
  /** Where the middle of the picture is, in the ship's own directions, for somebody who has sea legs. */
  along(ship: Ship, look: { yaw: number; pitch: number }): { yaw: number; pitch: number } {
    this.lean(ship);
    const { x, y, z } = lookOf(look.yaw, look.pitch);
    const way = new THREE.Vector3(x, y, z).applyQuaternion(this.tilt);
    return { yaw: Math.atan2(-way.x, -way.z), pitch: Math.asin(THREE.MathUtils.clamp(way.y, -1, 1)) };
  }

  private heave(ship: Ship, time: number, dt: number): void {
    const much = this.still ? 1 : this.likes.sway;
    this.lean(ship);
    this.camera.quaternion.premultiply(this.tilt);
    if (ship.jolt.id > (this.struck ?? ship.jolt.id)) this.shudder = Math.min(0.12, ship.jolt.hard * 0.04);
    const bangs = ship.guns.reduce((n, g) => n + g.bangs, 0);
    if (bangs > (this.banged ?? bangs)) this.shudder = Math.max(this.shudder, 0.05);
    this.banged = bangs;
    this.struck = ship.jolt.id;
    this.shudder *= Math.exp(-2.6 * dt);
    if (this.shudder < 0.001) return;
    this.camera.position.x += Math.sin(time * 71) * this.shudder * much;
    this.camera.position.y += Math.sin(time * 83 + 1) * this.shudder * much;
  }

  private banged: number | null = null;
  /** The last rock she struck, and what is left of the shaking. */
  private struck: number | null = null;
  private shudder = 0;

  /** Every ear turns to the side a call came from. */
  private prick(sub: Sub): void {
    const { hunter } = sub;
    if (this.called !== null && hunter.call.id !== this.called && hunter.mood !== 'away') {
      const at = fromSub(sub.craft, hunter);
      const near = 6 / Math.max(6, Math.hypot(at.ahead, at.aside));
      this.hear({ x: at.ahead * near, y: 1, z: at.aside * near }, 2);
    }
    this.called = hunter.call.id;
  }
  private called: number | null = null;
  /** How near the hunter feels, 0 to 1. */
  private dread = 0;

  /** What a goblin looks like it is doing and feeling, from what the simulation says of it. */
  private moodOf(p: Player, sub: Sub): Mood {
    if (p.out) return { act: this.doings.of(p), down: p.down > 0, dead: !!p.dead, afloat: true, fear: Math.max(1 - p.breath, this.dread) };
    if (p.adrift) return { down: false, dead: !!p.dead, afloat: true, fear: 1 };
    const depth = waterAt(this.vessel, sub, p.x, p.y, p.z) - p.y;
    const gasping = !p.dead && p.breath < 0.6;
    return {
      act: this.doings.of(p), threw: this.doings.threw(p),
      task: gasping && !p.task ? 'choke' : p.task === 'hold' ? 'station' : p.task ?? undefined,
      down: p.down > 0, dead: !!p.dead, afloat: depth > 0.6,
      fear: Math.max(THREE.MathUtils.smoothstep(depth, 0.45, 1.1), 1 - p.breath, this.dread * 0.95),
    };
  }

  /** Bubbles from anyone under water: a trickle, then faster, then the last of it all at once. */
  private breathe(p: Player, sub: Sub, time: number): void {
    if (p.suit >= 0 || p.out) {
      // Out of the valve at the side of the helmet, a roaring handful with each breath.
      const valve = { x: p.x + Math.cos(p.yaw) * 0.24, y: p.y + 1.02, z: p.z - Math.sin(p.yaw) * 0.24 };
      const was = this.gasps.get(p.id);
      this.gasps.set(p.id, { dead: !!p.dead, next: time, out: p.out });
      const burst = p.out && was && (!was.out ? 60 : p.dead && !was.dead ? 70 : 0);
      const water = this.peering(sub) ? this.swimmers : this.sea(sub);
      if (burst) water.breathe(sub.craft, valve, burst, 0.35);
      if (!this.breaths.some((b) => b.id === p.id && b.way === 'out')) return;
      if (p.out) water.breathe(sub.craft, valve, 11, 0.07);
      else if (this.pot.surface !== null && p.lock && valve.y < this.pot.surface) this.bubbles.blow(valve, this.pot.surface, 9);
      return;
    }
    const top = waterAt(this.vessel, sub, p.x, p.y, p.z);
    let gasp = this.gasps.get(p.id);
    if (!gasp) this.gasps.set(p.id, gasp = { dead: !!p.dead, next: time });
    const died = !!p.dead && !gasp.dead;
    gasp.dead = !!p.dead;
    if (p.climbing > 0 || !headUnder(p, top)) return;
    // Just in front of the mouth.
    const mouth = { x: p.x - Math.sin(p.yaw) * 0.22, y: p.y + (p.down > 0 ? 0.35 : eyeHeight(p.crouched) - 0.12), z: p.z - Math.cos(p.yaw) * 0.22 };
    if (died) this.bubbles.blow(mouth, top, 45, 0.16);
    if (p.dead || time < gasp.next) return;
    gasp.next = time + 0.25 + p.breath * 0.9 * (0.5 + Math.random());
    this.bubbles.blow(mouth, top, 2 + Math.round((1 - p.breath) * 5));
  }

  /** What the mirror on the dock sees: whoever stands before it, a little to the right of its list. */
  private reflect(self: Player): void {
    const { x, z } = MIRROR;
    this.camera.position.set(x, 0.92, z + 0.02);
    this.camera.rotation.set(-0.14, Math.atan2(x - self.x, z - self.z) + 0.3, 0);
    this.floor = null;
    this.roll = 0;
  }
  /** Is the player at that mirror? */
  primping = false;
  /** At the bomb sight: is the player watching the last bomb down? */
  following = false;
  /** Is the player looking through the bomb sight, so that the aeroplane and all in it are out of the picture? */
  get peeringDown(): boolean {
    return this.soaring && this.flying.peering;
  }

  /** The view through the bunghole, with a little room to look about. */
  private peep(look: { yaw: number; pitch: number }): void {
    const { x, y, z, foot, yaw } = this.vessel.spares;
    const turn = Math.atan2(Math.sin(look.yaw - yaw), Math.cos(look.yaw - yaw));
    this.camera.position.set(x - Math.sin(yaw) * 0.42, foot + (y - foot) * 0.72, z - Math.cos(yaw) * 0.42);
    this.camera.rotation.set(0.1 + THREE.MathUtils.clamp(look.pitch, -0.6, 0.6) * 0.5, yaw + THREE.MathUtils.clamp(turn, -1.1, 1.1) * 0.6, 0);
    this.floor = null;
    this.roll = 0;
  }
  /** Is the player dead, and waiting in the barrel? */
  watching = false;
  get ears(): { x: number; y: number; z: number } {
    return this.camera.position;
  }

  /** Under water everything close is teal and everything far is gone. */
  private plunge(self: Player | null, sub: Sub, time: number): void {
    const { x, y, z } = this.camera.position;
    // In the pot there is only the pot's own water.
    const potted = !!self?.lock && !this.still && Math.hypot(x - POT.x, z - POT.z) < POT.radius;
    const depth = (potted ? this.pot.surface ?? -10 : waterAt(this.level, sub, x, y, z)) - y;
    this.under = depth > 0.01;
    submerged.value = this.under ? 1 : 0;
    this.fogColour.value.copy(this.under ? MURK : GLOOM);
    this.fogDensity.value = this.under ? 0.34 : 0.025 + this.blazes.choking * 0.16;
    (this.scene.background as THREE.Color).copy(this.fogColour.value);
    this.flood.update(time, sub, this.under ? this.camera.position : null, this.motion.slosh);
    this.shade(time);
  }

  /**
   * Redraw one lantern's shadows at most, whichever near the camera has waited longest. They are the dearest
   * thing in the sub to draw, so they take turns, and none is redrawn more than 30 times a second.
   */
  private shade(time: number): void {
    let next: Lantern | undefined;
    // Not `flame`: the dock borrows the light.
    const at = new THREE.Vector3();
    for (const [i, lantern] of this.lanterns.entries()) {
      if (!lantern.light.castShadow || !this.sight.sees(this.hung[i]!) || lantern.light.getWorldPosition(at).distanceTo(this.camera.position) > 7.5) continue;
      if (!next || lantern.shaded < next.shaded) next = lantern;
    }
    if (!next || time - next.shaded < 0.03) return;
    next.shaded = time;
    next.light.shadow.needsUpdate = true;
  }
  /** Is the camera under water? */
  under = false;

  private showHands(self: Player | null, sub: Sub, time: number, dt: number): void {
    if (this.hands && (!self || !alike(this.hands.guise, self.guise))) {
      this.hands.dispose();
      this.hands = null;
    }
    if (!self) return;
    if (!this.hands) {
      this.hands = new Hands(self.guise, this.assets, this.flesh, this.painted);
    }
    const home = this.abroad ? this.sea(sub).scene : this.sailing ? this.aloft.scene : this.soaring ? this.flying.scene : this.scene;
    if (this.hands.group.parent !== home) home.add(this.hands.group);
    this.hands.group.visible = !this.still && !self.dead && !this.primping && this.leaning < 0.3;
    this.hands.update(self, this.camera, this.moods.get(self.id) ?? this.moodOf(self, sub), this.doings, self.out ? -100 : waterAt(this.vessel, sub, self.x, self.y, self.z), this.kick.droop, time, dt);
  }

  private adrift = 0;
  /** How far the player has settled to a gun, and how far out to a cannon's port, 0 to 1; and where that is. */
  private aiming = 0;
  private leaning = 0;
  private readonly sighting = new THREE.Vector3();
  private placeEyes(self: Body, look: { yaw: number; pitch: number }, dt: number): void {
    const follow = 1 - Math.exp(-16 * dt);
    // Flat on one's back, the world lies on its side.
    this.eye += ((self.down > 0 ? 0.3 : eyeHeight(self.crouched)) - this.eye) * follow;
    this.roll = ease(this.roll, self.down > 0 ? 0.55 : 0, self.down > 0 ? 11 : 5, dt);
    // Glide over stairs, but track jumps and falls exactly.
    if (this.floor === null || self.climbing > 0 || !self.grounded || Math.abs(self.y - this.floor) > 0.5) this.floor = self.y;
    else this.floor += (self.y - this.floor) * follow;
    const speed = self.grounded && !self.lock ? Math.hypot(self.vx, self.vz) : 0;
    this.bob += speed * dt * 4.2;
    const much = this.likes.sway;
    const sway = Math.min(speed / 3.3, 1) * much;
    this.camera.position.set(self.x, this.floor + this.eye - Math.abs(Math.sin(this.bob)) * 0.022 * sway, self.z);
    this.camera.rotation.set(look.pitch, look.yaw, Math.cos(this.bob) * 0.003 * sway + this.roll * much);
    // What the body feels, which comes on top of where it looks.
    const { nod, lean, dip, shove } = this.kick.eyes;
    this.camera.rotation.x += nod * much;
    this.camera.rotation.z += lean * much;
    this.camera.position.x -= Math.sin(look.yaw) * shove * much;
    this.camera.position.z -= Math.cos(look.yaw) * shove * much;
    this.camera.position.y += dip * much;
    const post = this.vessel.posts[self.post];
    const gunning = post?.gun !== undefined || post?.thrower !== undefined || post?.turret !== undefined;
    this.aiming = ease(this.aiming, gunning ? 1 : 0, 11, dt);
    // Out at the port, over the barrel, and back again; or out into the glass of a turret.
    const out = post?.kind === 'cannon' ? sightOf(post) : post?.turret !== undefined ? TURRETS[post.turret]!.eye : null;
    if (out) Object.assign(this.sighting, out);
    this.leaning = ease(this.leaning, out ? 1 : 0, 9, dt);
    if (this.leaning > 0.002) this.camera.position.lerp(this.sighting, this.leaning);
    if (!self.out && !self.adrift) return;
    // Hung in the swell, never quite level.
    this.adrift += dt;
    this.camera.position.y += Math.sin(this.adrift * 0.9) * 0.03 * much;
    this.camera.rotation.z += Math.sin(this.adrift * 0.63) * 0.022 * much;
  }
}
