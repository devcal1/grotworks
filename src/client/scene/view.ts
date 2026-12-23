import * as THREE from 'three/webgpu';
import { densityFogFactor, fog, pass, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { HELM, type Level } from '../../sim/level.ts';
import { type Body, eyeHeight, groundBelow } from '../../sim/movement.ts';
import { launch } from '../../sim/craft.ts';
import { fromSub, menace, Prowler } from '../../sim/hunter.ts';
import type { Patch } from '../../sim/damage.ts';
import { roomAt, waterAt } from '../../sim/water.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { BLACKOUT } from '../fate.ts';
import { Afloat } from './afloat.ts';
import { type Assets, loadAssets } from './assets.ts';
import { Bubbles } from './bubbles.ts';
import { Dust } from './dust.ts';
import { Flood, type Lamp } from './flood.ts';
import { ease, Goblin, type Mood } from './goblin.ts';
import { Hands } from './hands.ts';
import { Lantern } from './lantern.ts';
import { grade, submerged } from './grade.ts';
import { Leaks } from './leaks.ts';
import { bakedLevel, flameAt, fleshMaterial, paintedMaterial } from './painted.ts';
import { Motion } from './motion.ts';
import { Porthole, setSea } from './porthole.ts';
import { buildLadders, buildQuarters, HatchDoor, setGlowTime } from './quarters.ts';
import { buildHelm } from './room.ts';
import { Spares } from './spares.ts';
import { Works } from './works.ts';
import { headUnder } from '../../sim/lungs.ts';
import { TUNING } from '../../tuning.ts';

const GLOOM = new THREE.Color('#120b12');
const MURK = new THREE.Color('#07282c');
/** How a shut-up sub looks before the first word from the server. */
const calm = (level: Level): Sub => ({
  levels: level.rooms.map((r) => r.floor), open: level.hatches.map(() => true), leaks: [], loose: [], crank: 0, air: 1, dive: 1, loss: null, craft: launch(), omen: null, hunter: new Prowler(Math.random).is,
});

/** Draws the game. Reads state, never changes it. */
export class View {
  readonly renderer: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 0.04, 60);
  private readonly pipeline: THREE.RenderPipeline;
  private readonly lanterns: Lantern[];
  private readonly flood: Flood;
  private readonly dust: Dust;
  private readonly wheel: THREE.Object3D;
  private readonly level: Level;
  private readonly leaks: Leaks;
  private readonly afloat: Afloat;
  private readonly hatches: HatchDoor[];
  private readonly crank: THREE.Mesh;
  private readonly spares: Spares;
  private readonly works: Works;
  private readonly motion = new Motion();
  private readonly tilt = new THREE.Quaternion();
  private readonly bubbles = new Bubbles();
  /** Who was dead last frame, and when each goblin next lets out a breath. */
  private readonly gasps = new Map<number, { dead: boolean; next: number }>();
  /** The water height each room's things are wet to, and its lamps for the water to reflect. */
  private readonly wet: { y: number }[];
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
  still: { at: [number, number, number]; yaw: number; pitch: number } | null = null;
  /** Stand-ins drawn instead of the crew, for screenshots. */
  cast: Player[] | null = null;
  private eye = eyeHeight(false);
  private floor: number | null = null;
  private bob = 0;

  private constructor(canvas: HTMLCanvasElement, level: Level, assets: Assets, forceWebGL: boolean) {
    this.renderer = new THREE.WebGPURenderer({ canvas, forceWebGL, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The grade does its own tone mapping.
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.level = level;
    this.scene.background = GLOOM.clone();
    this.scene.fogNode = fog(this.fogColour, densityFogFactor(this.fogDensity));
    // For goblins and moving props. The room has its soft light baked in and ignores this.
    const air = new THREE.HemisphereLight('#7d74b8', '#4a3440', 0.9);
    this.scene.add(air);
    this.assets = assets;
    this.flesh = fleshMaterial(assets);
    const painted = this.painted = paintedMaterial(assets);
    this.lanterns = level.fittings.lanterns.map((at, i) => new Lantern(at, i, assets, painted));
    this.wet = level.rooms.map((r) => ({ y: r.floor }));
    const soak = (o: THREE.Object3D, room: number) => o.traverse((c) => { c.userData.wet = this.wet[room]; });
    const inside = (at: { x: number; y: number; z: number; rope?: number }) => roomAt(level, at.x, at.y - (at.rope ?? 0), at.z);
    const inRoom = (room: number) => this.lanterns.filter((_, i) => inside(level.fittings.lanterns[i]!) === room);
    this.lamps = level.rooms.map((_, i) => inRoom(i).slice(0, 2).map((l) => ({ at: l.flame, strength: 1 })));

    const room = buildHelm(HELM, assets, inRoom(0).filter((l) => l.light.castShadow).map((l) => l.light));
    soak(room.group, 0);
    this.scene.add(room.group);
    this.wheel = room.wheel;
    for (let i = 1; i < level.rooms.length; i++) {
      const quarters = buildQuarters(level, i, assets, paintedMaterial(assets, { only: [...inRoom(i).map((l) => l.light), air] }));
      soak(quarters, i);
      this.scene.add(quarters);
    }
    this.hatches = level.hatches.map((h, i) => {
      const door = new HatchDoor(h, i, assets, painted);
      soak(door.group, h.rooms[h.swings > 0 ? 1 : 0]);
      this.scene.add(door.group);
      return door;
    });
    this.crank = new THREE.Mesh(assets.props.get('handwheel')!, painted);
    this.crank.scale.setScalar(2);
    this.crank.position.set(level.pump.x, level.pump.y - 0.1, level.pump.z + 0.12);
    this.crank.rotation.y = Math.PI;
    soak(this.crank, inside(level.pump));
    this.leaks = new Leaks(assets, painted);
    this.spares = new Spares(level, assets, painted);
    soak(this.spares.group, inside(level.spares));
    const ladders = buildLadders(level, painted);
    this.afloat = new Afloat(assets, painted);
    this.works = new Works(level, assets, painted);
    const portholes = level.fittings.portholes.map((p) => new Porthole(p));
    this.flood = new Flood(level, this.lamps);
    this.dust = new Dust(HELM);
    this.scene.add(ladders, this.crank, this.spares.group, this.bubbles.mesh, this.leaks.group, this.afloat.group, this.flood.group, this.dust.object, this.works.group, ...portholes.map((p) => p.group), ...this.lanterns.map((l) => l.group));
    this.camera.rotation.order = 'YXZ';

    this.pipeline = new THREE.RenderPipeline(this.renderer);
    const picture = pass(this.scene, this.camera).getTextureNode();
    this.pipeline.outputNode = grade(picture.add(bloom(picture, 0.4, 0.7, 1)).rgb);

    const fit = () => {
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(innerWidth, innerHeight, false);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };
    fit();
    addEventListener('resize', fit);
  }

  static async create(canvas: HTMLCanvasElement, level: Level, forceWebGL = false): Promise<View> {
    const view = new View(canvas, level, await loadAssets(), forceWebGL);
    await view.renderer.init();
    return view;
  }

  /** WebGPU, or the WebGL 2 fallback? */
  get backend(): string {
    return 'isWebGPUBackend' in this.renderer.backend ? 'WebGPU' : 'WebGL 2';
  }

  /** Something made a noise at a place; every goblin in earshot turns an ear. */
  hear(at: { x: number; y: number; z: number }, loudness: number): void {
    for (const goblin of this.goblins.values()) goblin.hear(at, loudness);
  }

  draw(self: Player | null, look: { yaw: number; pitch: number }, others: Player[], time: number, dt: number, sub: Sub = calm(this.level), patches: Patch[] = []): void {
    this.motion.update(sub.craft, time, dt);
    // Flames sink and gutter when it is close, much as they do for want of air.
    this.dread = ease(this.dread, menace(sub.hunter, sub.craft), 1.5, dt);
    const flames = THREE.MathUtils.smoothstep(sub.air, 0, 0.22) * (1 - this.dread * 0.62);
    this.prick(sub);
    for (const lantern of this.lanterns) lantern.update(time, flames, this.motion.swing);
    const main = this.lanterns[0]!;
    bakedLevel.value = 1 + (main.flicker - 1) * 0.6;
    flameAt.value.copy(main.flame);
    setGlowTime(time);
    const surface = (x: number, y: number, z: number) => Math.max(waterAt(this.level, sub.levels, x, y, z), groundBelow(this.level.boxes, x, z, y));
    for (const [i, wet] of this.wet.entries()) wet.y = sub.levels[i]! + 0.01;
    for (const [i, door] of this.hatches.entries()) door.update(sub.open[i]!, dt);
    this.crank.rotation.z = sub.crank * Math.PI * 2;
    this.leaks.update(sub.leaks, patches, surface, time, dt);
    this.afloat.update(sub.loose, (x, y, z) => this.wet[Math.max(0, roomAt(this.level, x, y, z))]!, time, dt);
    this.dust.update(time, main.flame, main.flicker);
    setSea(sub.craft, sub.hunter, time);
    this.works.update(sub, this.camera.position, time, dt);
    // Three quarters of a turn each way, and it never quite rests.
    this.wheel.rotation.x = sub.craft.wheel * 4.7 + Math.sin(time * 0.83) * 0.02;

    // From three seconds after death until the next goblin, wait inside the barrel.
    this.watching = !!self?.dead && TUNING.spares.seconds - self.back > BLACKOUT;
    if (this.cast) others = this.cast;
    else if (self && this.watching) others = [...others, self];
    const everyone = self && !this.watching ? [...others, self] : others;
    this.spares.update(sub, everyone, time, dt);
    for (const p of everyone) this.breathe(p, sub, time);
    this.bubbles.update(time, dt);
    const present = new Set(others.map((p) => p.id));
    for (const [id, goblin] of this.goblins) {
      if (present.has(id)) continue;
      this.scene.remove(goblin.group);
      goblin.dispose();
      this.goblins.delete(id);
    }
    for (const player of others) {
      let goblin = this.goblins.get(player.id);
      if (!goblin) {
        goblin = new Goblin(player.look, this.assets, this.flesh, this.painted, player.id);
        this.goblins.set(player.id, goblin);
        this.scene.add(goblin.group);
      }
      goblin.mood = this.moods.get(player.id) ?? this.moodOf(player, sub);
      goblin.wet.y = waterAt(this.level, sub.levels, player.x, player.y, player.z);
      goblin.update(player, time, dt);
      if (!goblin.landed) continue;
      // Everyone but the one who landed.
      for (const [id, other] of this.goblins) if (id !== player.id) other.hear(player, goblin.landed * 0.15);
    }

    if (this.still) {
      this.camera.position.set(...this.still.at);
      this.camera.rotation.set(this.still.pitch, this.still.yaw, 0);
    } else if (self && this.watching && !sub.loss) this.peep(look);
    else if (self && !this.watching) this.placeEyes(self, look, dt);
    else {
      this.camera.position.set(4.75, 1.5, 1.7);
      this.camera.rotation.set(-0.08, -1.22 + Math.sin(time * 0.15) * 0.06, 0);
      this.floor = null;
    }
    this.sway(time);
    this.showHands(self, sub, time, dt);
    this.plunge(sub, time);
    this.pipeline.render();
  }

  /** Lean the camera a little with the sub, and rattle it after a knock. */
  private sway(time: number): void {
    const { roll, pitch, shake } = this.motion;
    this.tilt.setFromEuler(new THREE.Euler(-roll * 0.55, 0, -pitch * 0.55));
    this.camera.quaternion.premultiply(this.tilt);
    if (shake < 0.001) return;
    this.camera.position.x += Math.sin(time * 71) * shake * 0.5;
    this.camera.position.y += Math.sin(time * 83 + 1) * shake;
    this.camera.position.z += Math.sin(time * 67 + 2) * shake * 0.5;
  }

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
    const depth = waterAt(this.level, sub.levels, p.x, p.y, p.z) - p.y;
    const gasping = !p.dead && p.breath < 0.6;
    return {
      task: gasping && !p.task ? 'choke' : p.task ?? undefined,
      down: p.down > 0, dead: !!p.dead, afloat: depth > 0.6,
      fear: Math.max(THREE.MathUtils.smoothstep(depth, 0.45, 1.1), 1 - p.breath, this.dread * 0.95),
    };
  }

  /** Bubbles from anyone under water: a trickle, then faster, then the last of it all at once. */
  private breathe(p: Player, sub: Sub, time: number): void {
    const top = waterAt(this.level, sub.levels, p.x, p.y, p.z);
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

  /** The view through the bunghole, with a little room to look about. */
  private peep(look: { yaw: number; pitch: number }): void {
    const { x, y, z, foot, yaw } = this.level.spares;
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
  private plunge(sub: Sub, time: number): void {
    const { x, y, z } = this.camera.position;
    const depth = waterAt(this.level, sub.levels, x, y, z) - y;
    this.under = depth > 0.01;
    submerged.value = this.under ? 1 : 0;
    this.fogColour.value.copy(this.under ? MURK : GLOOM);
    this.fogDensity.value = this.under ? 0.34 : 0.025;
    (this.scene.background as THREE.Color).copy(this.fogColour.value);
    this.flood.update(time, sub, this.under ? this.camera.position : null, this.motion.slosh);
    // Only the lanterns near the camera redraw their shadows; the rest would cost as much unseen.
    for (const { light, group } of this.lanterns) {
      if (light.castShadow) light.shadow.autoUpdate = group.position.distanceTo(this.camera.position) < 7.5;
    }
  }
  /** Is the camera under water? */
  under = false;

  private showHands(self: Player | null, sub: Sub, time: number, dt: number): void {
    if (this.hands && this.hands.look !== self?.look) {
      this.scene.remove(this.hands.group);
      this.hands.dispose();
      this.hands = null;
    }
    if (!self) return;
    if (!this.hands) {
      this.hands = new Hands(self.look, this.assets, this.flesh, this.painted);
      this.scene.add(this.hands.group);
    }
    this.hands.group.visible = !this.still && !self.dead;
    this.hands.update(self, this.camera, this.moods.get(self.id) ?? this.moodOf(self, sub), time, dt);
  }

  private placeEyes(self: Body, look: { yaw: number; pitch: number }, dt: number): void {
    const follow = 1 - Math.exp(-16 * dt);
    // Flat on one's back, the world lies on its side.
    this.eye += ((self.down > 0 ? 0.3 : eyeHeight(self.crouched)) - this.eye) * follow;
    this.roll = ease(this.roll, self.down > 0 ? 0.55 : 0, self.down > 0 ? 11 : 5, dt);
    // Glide over stairs, but track jumps and falls exactly.
    if (this.floor === null || self.climbing > 0 || !self.grounded || Math.abs(self.y - this.floor) > 0.5) this.floor = self.y;
    else this.floor += (self.y - this.floor) * follow;
    const speed = self.grounded ? Math.hypot(self.vx, self.vz) : 0;
    this.bob += speed * dt * 4.2;
    const sway = Math.min(speed / 3.3, 1);
    this.camera.position.set(self.x, this.floor + this.eye - Math.abs(Math.sin(this.bob)) * 0.022 * sway, self.z);
    this.camera.rotation.set(look.pitch, look.yaw, Math.cos(this.bob) * 0.003 * sway + this.roll);
  }
}
