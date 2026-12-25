import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, float, mix, normalWorld, output, positionLocal, positionWorld, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { buoysOf, GATES, MARKS, ROCKS, type Rock, TURN } from '../../sim/course.ts';
import { chance, seaAt } from '../../sim/ocean.ts';
import type { Ship } from '../../sim/race.ts';
import { WRECK } from '../../sim/shallows.ts';
import type { Assets } from './assets.ts';
import { noiseTexture } from './noise.ts';
import { paintedMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';
import { swellAt } from './swell.ts';
import { flash, haze, sky, storm, SUNWARD } from './weather.ts';

type Vec = THREE.Node<'vec3'>;

/** How far the great light stands above the sea, and how it turns, in radians a second. */
const TOWER = 14;
const TURNS = 1.1;
/** And a buoy's lamp above the water. */
const LAMP = 3.05;
const DRY = { y: -100 };
const NEXT = '#ffb050';
/** The wreck's buoy burns another colour, and stands off her a little so as not to be in anybody's way. */
const GHOST = '#7dffb0';
const FLAG = { x: WRECK.x - 4, z: WRECK.z - 24 };

/** The course as it is seen: rocks, gates of lantern buoys and the far light. In the sea's directions, about the point the ship floats over. */
export class Seamarks {
  readonly group = new THREE.Group();
  /** From the ship's coordinates to the sea's directions. */
  private readonly turn = uniform(new THREE.Matrix4());
  private readonly buoys: { group: THREE.Group; glow: Glow; x: number; z: number; gate: number }[];
  private readonly rocks = new THREE.Group();
  private readonly beacon: Glow;

  constructor(assets: Assets) {
    const stone = new THREE.Mesh(boulders(), this.stone());
    stone.frustumCulled = false;
    this.rocks.add(stone);
    const wood = aired(paintedMaterial(assets), this.turn);
    const shining = aired(glowMaterial(), this.turn);
    const solid = (name: string) => [new THREE.Mesh(assets.marks.get(name)!, wood), new THREE.Mesh(assets.marks.get(`${name}_glow`)!, shining)];
    const tower = new THREE.Group();
    tower.add(...solid('light'));
    tower.position.set(TURN.x, 0, TURN.z);
    this.beacon = new Glow('#fff0c8', 5);
    this.beacon.sprite.position.set(TURN.x, TOWER, TURN.z);
    this.rocks.add(tower, this.beacon.sprite);

    const buoy = (name: string, tint: string, size: number) => {
      const group = new THREE.Group();
      const glow = new Glow(tint, size);
      glow.sprite.position.y = LAMP;
      group.add(...solid(name), glow.sprite);
      return { group, glow };
    };
    this.buoys = GATES.flatMap((g, gate) => buoysOf(g).map(({ side, x, z }) => {
      const { group, glow } = buoy(side < 0 ? 'buoy_port' : 'buoy_starboard', NEXT, 1.7);
      this.group.add(group);
      return { group, glow, x, z, gate };
    }));
    const { group, glow } = buoy('buoy_wreck', GHOST, 2);
    this.group.add(group);
    this.buoys.push({ group, glow, ...FLAG, gate: WRECKED });
    this.group.add(this.rocks);
    this.group.traverse((o) => { o.userData.wet = DRY; });
  }

  update(ship: Ship, out: THREE.Matrix4, eye: THREE.Vector3): void {
    this.turn.value.copy(out).setPosition(0, 0, 0);
    this.rocks.position.set(-ship.x, 0, -ship.z);
    const next = MARKS[ship.passed];
    for (const { group, glow, x, z, gate } of this.buoys) {
      const [dx, dz] = [x - ship.x, z - ship.z];
      const far = Math.hypot(dx, dz);
      group.visible = far < 640;
      if (!group.visible) continue;
      const high = (ax: number, az: number) => seaAt(x + ax, z + az, ship.clock, ship.storm, ship.rogue);
      const y = high(0, 0);
      group.position.set(dx, y, dz);
      // It leans with the water it sits in.
      if (far < 200) group.rotation.set(Math.atan(high(0, 1.5) - y) * 0.5, 0, -Math.atan(high(1.5, 0) - y) * 0.5);
      // The gate to make for is the one with its lamps trimmed.
      const gutter = 1 + Math.sin(ship.clock * 8.7 + x) * 0.08;
      glow.set((gate === next || gate === WRECKED ? 1 : 0.2) * gutter, far, ship.storm);
    }
    // Its lamp goes round, and never quite goes dark.
    const [dx, dz] = [TURN.x - ship.x - eye.x, TURN.z - ship.z - eye.z];
    const beam = Math.max(0, Math.cos(ship.clock * TURNS - Math.atan2(-dz, -dx))) ** 14;
    this.beacon.set(0.3 + beam * 2.6, Math.hypot(dx, dz), ship.storm);
  }

  /** Rock with light and air on it. */
  private weathered(material: THREE.MeshBasicNodeMaterial, paint: Vec): void {
    const sight = this.turn.mul(vec4(positionWorld.sub(cameraPosition), 0)).xyz;
    const n = this.turn.mul(vec4(normalWorld, 0)).xyz.normalize();
    const low = mix(vec3(1.5, 0.92, 0.62), vec3(0.1, 0.13, 0.16), smoothstep(0, 0.7, storm)).mul(n.dot(SUNWARD).max(0));
    const round = mix(vec3(0.42, 0.4, 0.52), vec3(0.16, 0.2, 0.23), smoothstep(0, 0.7, storm)).mul(n.y.mul(0.4).add(0.65));
    const lit = paint.mul(low.add(round).add(vec3(0.6, 0.72, 1).mul(flash.mul(1.3)).mul(n.y.mul(0.3).add(0.7))));
    const far = sight.length();
    const level = vec3(sight.x, 0.02, sight.z).normalize();
    material.colorNode = mix(lit, sky(level), haze(far));
    material.fog = false;
  }

  private stone(): THREE.Material {
    const material = new THREE.MeshBasicNodeMaterial();
    const p = varying(attribute<'vec3'>('position', 'vec3')) as Vec;
    const broad = texture(noiseTexture(), p.xz.add(p.y.mul(0.7)).mul(0.045));
    const fine = texture(noiseTexture(), vec2(p.x.add(p.z), p.y).mul(vec2(0.13, 0.31)));
    // Where the sea is on it now: black and wet as high as it reaches, and white where it breaks.
    const placed = this.turn.mul(vec4(positionWorld, 0)).xyz;
    const over = p.y.sub(varying(swellAt(placed.xz)) as THREE.Node<'float'>).add(broad.b.sub(0.5).mul(2.4)).add(fine.r.sub(0.5));
    const dry = mix(color('#3f3a40'), color('#77706c'), broad.r.mul(0.6).add(fine.b.mul(0.5)));
    const soaked = mix(dry.mul(0.34), dry, smoothstep(1.2, 3.6, over));
    const foam = smoothstep(mix(1.0, 2.1, storm), 0.2, over).mul(smoothstep(0.3, 0.7, fine.g.add(float(0.25)))).mul(0.8);
    this.weathered(material, mix(soaked, vec3(0.8, 0.86, 0.88), foam));
    return material;
  }
}

/** The same air in front of a thing out there as there is in front of the sea. `turn` goes from our ship's coordinates to the sea's directions. */
export function aired<M extends THREE.NodeMaterial>(material: M, turn: THREE.UniformNode<'mat4', THREE.Matrix4>): M {
  const sight = turn.mul(vec4(positionWorld.sub(cameraPosition), 0)).xyz;
  material.outputNode = vec4(mix(output.rgb, sky(vec3(sight.x, 0.02, sight.z).normalize()), haze(sight.length())), output.a);
  material.fog = false;
  return material;
}

/** A lamp far off: bigger than it should be, so that it can be seen, and dimmed only slowly by thick air. */
export class Glow {
  readonly sprite: THREE.Sprite;
  private readonly bright = uniform(1);
  private readonly size: number;
  constructor(tint: string, size: number) {
    this.size = size;
    const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const r = positionLocal.xy.length().mul(2);
    const halo = r.mul(r).mul(-6).exp().sub(0.0025).max(0).mul(0.5);
    const heart = smoothstep(0.13, 0.05, r).mul(7);
    material.colorNode = color(tint).mul(halo.add(heart)).mul(this.bright);
    this.sprite = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
    this.sprite.renderOrder = 6;
    this.sprite.frustumCulled = false;
  }
  set(bright: number, far: number, storm: number): void {
    this.bright.value = bright * Math.exp(-far / (900 - 620 * storm));
    this.sprite.scale.setScalar(this.size * (1 + far * 0.012));
  }
}

/** Stands for the wreck where gates are numbered. */
const WRECKED = -2;

/** Every rock on the course, where it stands. */
function boulders(): THREE.BufferGeometry {
  const at: number[] = [];
  const faces: number[] = [];
  for (const rock of ROCKS) {
    const ball = weld(new THREE.IcosahedronGeometry(1, 5));
    const first = at.length / 3;
    for (let i = 0; i < ball.at.length; i += 3) at.push(...worn(rock, ball.at[i]!, ball.at[i + 1]!, ball.at[i + 2]!));
    for (const f of ball.faces) faces.push(first + f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

/** Where a place on a ball lies on a rock: craggy, steep, split into a few peaks, and going well down below the lowest trough. */
function worn(rock: Rock, x: number, y: number, z: number): [number, number, number] {
  const off = (n: number) => chance(rock.seed, n) * 6.28;
  let bump = 0;
  for (const [i, k] of [1.6, 3.1, 5.7, 10].entries()) bump += (Math.sin(x * k + off(i)) * Math.sin(y * k * 0.8 + off(i + 10)) + Math.sin(z * k + off(i + 20)) * 0.6) / (k * 1.3);
  const wide = rock.r * (1 + bump * 0.32) * (y > 0 ? 1 - 0.42 * y ** 1.5 : 1.12);
  // Sharpened towards its tops.
  const up = y > 0 ? rock.high * y ** 0.8 * (1 + bump * 0.75) : y * 9;
  const lean = Math.max(0, up) * 0.18;
  const flat = Math.hypot(x, z) || 1;
  const part = Math.min(1, flat * 1.35) / flat;
  return [rock.x + x * part * wide + Math.cos(off(30)) * lean, up, rock.z + z * part * wide + Math.sin(off(30)) * lean];
}

/** A ball whose faces share their corners, so that it is smooth. */
function weld(g: THREE.BufferGeometry): { at: number[]; faces: number[] } {
  const from = g.getAttribute('position');
  const seen = new Map<string, number>();
  const at: number[] = [];
  const faces: number[] = [];
  for (let i = 0; i < from.count; i++) {
    const p = [from.getX(i), from.getY(i), from.getZ(i)];
    const key = p.map((n) => Math.round(n * 1e4)).join();
    let id = seen.get(key);
    if (id === undefined) {
      seen.set(key, (id = at.length / 3));
      at.push(...p);
    }
    faces.push(id);
  }
  return { at, faces };
}
