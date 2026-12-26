/** The *Flying Fortnight*, from art/plane.py and art/air.py: her outside, for the dock and the sky, and her rooms. In her own coordinates. */
import * as THREE from 'three/webgpu';
import { positionWorld, step, uniform, vec3 } from 'three/tsl';
import { CRAWL, DOME, ENGINES, FLOORS, middleAt, PLANE, thickAt, WHEEL } from '../../sim/plane.ts';
import type { Plane } from '../../sim/raid.ts';
import { GLASS } from './airshape.ts';
import type { Assets } from './assets.ts';
import type { Blazes } from './blazes.ts';
import { ease } from './ease.ts';
import type { Hearth } from './hearth.ts';
import { paintedMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';
import { Sign } from './signs.ts';

export interface Airframe { group: THREE.Group; /** Whole engines, which may fall off. */ engines: THREE.Object3D[]; props: THREE.Object3D[]; /** The frames of her turrets, in step with TURRETS. */ cages: THREE.Object3D[] }

const solid = (shape: THREE.BufferGeometry, material: THREE.Material) => {
  const mesh = new THREE.Mesh(shape, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
/** Her turrets' glass: along her, how high, and how round. */
const BUBBLES = [[DOME.x, 1.95, 0.69], [-6.2, -1.93, 0.61], [-14, 0.95, 0.73]] as const;

/** The glass of her nose. */
function nose(): THREE.BufferGeometry {
  const line = Array.from({ length: 17 }, (_, i) => GLASS + ((11.99 - GLASS) * i) / 16);
  const g = new THREE.LatheGeometry(line.map((x) => new THREE.Vector2(thickAt(x) * 0.975, x)), 32).rotateZ(-Math.PI / 2);
  // Round her middle line, wherever that is.
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + middleAt(p.getX(i)));
  return g;
}

/** All of her outside. `props` turn about X. `night` is for the dock: only `night` lights fall on what is written on her, and her windows are lit. */
export function airframe(assets: Assets, painted: THREE.Material, night?: THREE.Light[]): Airframe {
  const group = new THREE.Group();
  const part = (name: string) => assets.plane.get(name)!;
  const cages = [0, 1, 2].map((i) => solid(part(`cage${i}`), painted));
  const glass = new THREE.MeshBasicNodeMaterial({ color: night ? '#27304a' : '#a9c6cf', transparent: true, opacity: night ? 0.35 : 0.09, depthWrite: false, side: THREE.DoubleSide });
  const panes = [nose(), ...BUBBLES.map(([x, y, r]) => new THREE.SphereGeometry(r, 24, 16).translate(x, y, 0))].map((g) => new THREE.Mesh(g, glass));
  const props: THREE.Object3D[] = [];
  const engines = ENGINES.map(({ x, y, z }, i) => {
    const [whole, blades] = [new THREE.Group(), new THREE.Mesh(part('prop'), painted)];
    whole.position.set(x, y, z);
    blades.position.x = 1.66;
    blades.rotation.x = i;
    props.push(blades);
    return whole.add(solid(part('engine'), painted), blades);
  });
  if (night) for (const o of [...cages, ...engines]) o.traverse((c) => { c.castShadow = false; });
  const hull = solid(part('hull'), painted);
  // No lamp on the dock is near enough for her shadow to show.
  hull.castShadow = !night;
  group.add(hull, new THREE.Mesh(part('glow'), glowMaterial()), ...cages, ...panes, ...engines);
  if (night) {
    // Somebody has left the lanterns lit. There is nothing else in her, here.
    const lit = new THREE.MeshBasicNodeMaterial({ color: '#4a2610' });
    for (const [r, x, y, turn, tip] of [[thickAt(GLASS) * 0.98, GLASS - 0.02, middleAt(GLASS), Math.PI / 2, 0], [0.62, DOME.x, 1.96, 0, -Math.PI / 2], [thickAt(-13.9), -13.93, middleAt(-13.9), -Math.PI / 2, 0]] as const) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32), lit);
      disc.position.set(x, y, 0);
      disc.rotation.set(tip, turn, 0);
      group.add(disc);
    }
  }
  // Her name, under her portholes on both sides.
  for (const side of [-1, 1]) {
    const name = new Sign(2.9, 0.44, night, 260, night ? 0.12 : 0.05);
    const [x, a] = [7.0, -0.22];
    const out = thickAt(x) + 0.045;
    name.mesh.position.set(x, middleAt(x) + Math.sin(a) * out, side * Math.cos(a) * out);
    name.mesh.rotation.set(-a, side > 0 ? 0 : Math.PI, 0, 'YXZ');
    name.write('name', (g, w, h) => {
      g.textAlign = 'center';
      g.font = `italic bold ${h * 0.6}px Georgia`;
      for (const [tone, off] of [['#1d1a1c', 0.035], ['#e4d2a2', 0]] as const) {
        g.fillStyle = tone;
        g.fillText('The Flying Fortnight', w / 2 + h * off, h * (0.68 + off), w * 0.97);
      }
    });
    group.add(name.mesh);
  }
  return { group, engines, props, cages };
}

/** What gets into her rooms by their windows. */
const SKY = new THREE.Vector3(0.62, 0.74, 0.95);
/** Each of her models, and the rooms of the simulation that are in it, for the light of whatever burns there. */
const ROOMS = { flight: ['nose', 'flight'], bay: ['bay'], wings: ['wings', 'tunnel'], works: ['works'], tail: ['tail'] };

/** All of her inside but her ladders, her barrel and her lamps. */
export class Innards {
  readonly group = new THREE.Group();
  /** What comes up through the bomb doors. */
  private readonly below = uniform(new THREE.Vector3());
  /** How hot each engine's fire is, in the crawlway. */
  private readonly fires = uniform(new THREE.Vector4());

  private readonly shells: { shell: THREE.Object3D; hearths: Hearth[] }[] = [];

  constructor(assets: Assets, sun: THREE.Light, blazes: Blazes) {
    const { x, y, z, w } = this.fires;
    const at = positionWorld.z;
    const nearest = at.lessThan(0).select(at.lessThan(-6.85).select(x, y), at.lessThan(6.85).select(z, w));
    const hot = vec3(1, 0.42, 0.13).mul(nearest).mul(step(CRAWL.x0 - 0.4, positionWorld.x));
    const sky = uniform(SKY);
    for (const [name, within] of Object.entries(ROOMS)) {
      const made = assets.rooms.get(`air-${name}`)!;
      const level = name === 'wings' ? hot : name === 'bay' ? this.below : sky;
      const shell = solid(made.shell, paintedMaterial(assets, { baked: { live: [sun], light: made.light, day: { map: made.day!, level } } }));
      this.shells.push({ shell, hearths: within.map((n) => blazes.hearths[PLANE.rooms.findIndex((r) => r.name === n)]!) });
      this.group.add(shell);
      if (made.glow) this.group.add(new THREE.Mesh(made.glow, glowMaterial()));
      if (made.pane) {
        // What a gunner looks down through.
        const pane = new THREE.MeshBasicNodeMaterial({ color: '#7f97a0' });
        this.group.add(new THREE.Mesh(made.pane, pane));
      }
    }
  }

  update(plane: Plane, time: number, dt: number): void {
    const bright = (h: Hearth) => h[0]!.tint.r + h[1]!.tint.r;
    for (const { shell, hearths } of this.shells) shell.userData.hearth = hearths.reduce((a, b) => (bright(b) > bright(a) ? b : a));
    this.below.value.copy(SKY).multiplyScalar(plane.doors);
    for (const [i, e] of plane.engines.entries()) {
      const beat = 1 + Math.sin(time * 9 + i) * 0.08 + (e.fit ? Math.sin(time * 31) * 0.4 : 0);
      this.hot[i] = ease(this.hot[i]!, e.gone || e.fire <= 0 ? 0 : 0.35 + e.heat * 0.9, 4, dt);
      this.fires.value.setComponent(i, this.hot[i]! * beat);
    }
  }
  private readonly hot = [0, 0, 0, 0];
}

/** The pilot's wheel, which turns about X. */
export function buildWheel(assets: Assets, painted: THREE.Material): THREE.Mesh {
  const mesh = solid(assets.plane.get('wheel')!, painted);
  mesh.position.set(YOKE.x, YOKE.y, 0);
  return mesh;
}
/** Where its rim is, and how far round it goes at most. */
export const YOKE = { x: WHEEL.x - 0.1, /** Below the eye, for a clear view over it. */ y: 0.16, round: 0.3, turns: 2.4 };

/** The solid parts of her ladders, for `buildLadders`: all of the bubble's, and only what is not across a doorway of the others. */
export const RUNGS = {
  openings: [],
  ladders: PLANE.ladders.map((l) => {
    if (l.y1 !== FLOORS.tunnel) return l;
    return l.x > 0 ? { ...l, y1: FLOORS.flight } : { ...l, y0: 0.05 };
  }),
};
