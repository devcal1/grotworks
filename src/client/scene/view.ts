import * as THREE from 'three/webgpu';
import { color, densityFogFactor, fog, pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { type Level, ROOM } from '../../sim/level.ts';
import { type Body, eyeHeight } from '../../sim/movement.ts';
import type { Player } from '../../sim/world.ts';
import { type Assets, loadAssets } from './assets.ts';
import { Dust } from './dust.ts';
import { Flood } from './flood.ts';
import { Goblin } from './goblin.ts';
import { Lantern } from './lantern.ts';
import { grade } from './grade.ts';
import { bakedLevel, paintedMaterial } from './painted.ts';
import { Porthole } from './porthole.ts';
import { buildRoom } from './room.ts';

const GLOOM = '#120b12';

/** Draws the game. Reads state, never changes it. */
export class View {
  readonly renderer: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 0.04, 60);
  private readonly pipeline: THREE.RenderPipeline;
  private readonly lanterns: Lantern[];
  private readonly portholes: Porthole[];
  private readonly flood: Flood;
  private readonly dust: Dust;
  private readonly wheel: THREE.Object3D;
  private readonly goblins = new Map<number, Goblin>();
  /** Fixes the camera somewhere, for screenshots. */
  still: { at: [number, number, number]; yaw: number; pitch: number } | null = null;
  private eye = eyeHeight(false);
  private floor: number | null = null;
  private bob = 0;

  private constructor(canvas: HTMLCanvasElement, level: Level, assets: Assets, forceWebGL: boolean) {
    this.renderer = new THREE.WebGPURenderer({ canvas, forceWebGL, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The grade does its own tone mapping.
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene.background = new THREE.Color(GLOOM);
    this.scene.fogNode = fog(color(GLOOM), densityFogFactor(0.025));
    // For goblins and moving props. The room has its soft light baked in and ignores this.
    this.scene.add(new THREE.HemisphereLight('#7d74b8', '#4a3440', 0.9));
    const painted = paintedMaterial(assets);
    this.lanterns = level.fittings.lanterns.map((at, i) => new Lantern(at, i, assets, painted));
    const room = buildRoom(level, assets, this.lanterns.filter((l) => l.light.castShadow).map((l) => l.light));
    this.wheel = room.wheel;
    this.portholes = level.fittings.portholes.map((p) => new Porthole(p));
    this.flood = new Flood(level.fittings.water);
    this.dust = new Dust(ROOM);
    this.scene.add(room.group, this.flood.mesh, this.dust.object, ...this.portholes.map((p) => p.group), ...this.lanterns.map((l) => l.group));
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

  draw(self: Body | null, look: { yaw: number; pitch: number }, others: Player[], time: number, dt: number): void {
    for (const lantern of this.lanterns) lantern.update(time);
    const main = this.lanterns[0]!;
    bakedLevel.value = 1 + (main.flicker - 1) * 0.6;
    this.flood.setLamp(main.flame, main.flicker);
    // The lantern hanging over the bilge, for its reflection.
    const bilge = this.lanterns[2]!;
    this.flood.setLamp(bilge.flame, 0.6 * bilge.flicker, 1);
    this.flood.update(time);
    this.dust.update(time, main.flame, main.flicker);
    for (const porthole of this.portholes) porthole.update(time);
    // Nobody steers yet: the wheel just worries at its rope.
    this.wheel.rotation.x = Math.sin(time * 0.31) * 0.12 + Math.sin(time * 0.83) * 0.03;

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
        goblin = new Goblin(player.look);
        this.goblins.set(player.id, goblin);
        this.scene.add(goblin.group);
      }
      goblin.update(player, time, dt);
    }

    if (this.still) {
      this.camera.position.set(...this.still.at);
      this.camera.rotation.set(this.still.pitch, this.still.yaw, 0);
    } else if (self) this.placeEyes(self, look, dt);
    else {
      this.camera.position.set(-4.1, 1.5, 2.6);
      this.camera.rotation.set(-0.08, -0.95 + Math.sin(time * 0.15) * 0.06, 0);
      this.floor = null;
    }
    this.pipeline.render();
  }

  private placeEyes(self: Body, look: { yaw: number; pitch: number }, dt: number): void {
    const follow = 1 - Math.exp(-16 * dt);
    this.eye += (eyeHeight(self.crouched) - this.eye) * follow;
    // Glide over stairs, but track jumps and falls exactly.
    if (this.floor === null || !self.grounded || Math.abs(self.y - this.floor) > 0.5) this.floor = self.y;
    else this.floor += (self.y - this.floor) * follow;
    const speed = self.grounded ? Math.hypot(self.vx, self.vz) : 0;
    this.bob += speed * dt * 4.2;
    const sway = Math.min(speed / 3.3, 1);
    this.camera.position.set(self.x, this.floor + this.eye - Math.abs(Math.sin(this.bob)) * 0.022 * sway, self.z);
    this.camera.rotation.set(look.pitch, look.yaw, Math.cos(this.bob) * 0.003 * sway);
  }
}
