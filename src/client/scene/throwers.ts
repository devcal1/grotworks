import * as THREE from 'three/webgpu';
import { alongGun, type Thrower } from '../../sim/gunnery.ts';
import { DECKS, SHIP } from '../../sim/ship.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { type Livery, piece } from './vessel.ts';

/** Where the string lies in the stock, and how far along it is at rest and wound back. */
const STRING = { y: 0.125, rest: 0.1, back: -0.3 };
/** The tip of a limb from beside the stock, and how far round it is drawn. */
const TIP = { x: 0.57, z: 0.0 };
const BENDS = 0.42;
const PROD = 0.4;
/** Turns of the handle to wind one back, in radians. */
export const TURNS = 20;
/** Where its handle is, about its pin. */
export const HANDLE = { x: -0.09, y: 0.05, z: -0.32, round: 0.125 };

/** One bolt thrower on a ship's rail, in her coordinates: what turns, bends and flies back. */
export class Launcher {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly limbs: THREE.Group[];
  private readonly strings: THREE.Mesh[];
  private readonly bolt: THREE.Mesh;
  private readonly crank: THREE.Mesh;
  private readonly side: number;
  private drawn = 0;

  constructor(assets: Assets, painted: THREE.Material, whose: Livery['whose'], index: number) {
    const { x, y, z } = SHIP.throwers[index]!;
    this.side = Math.sign(z);
    const post = piece(assets, `${whose}_thrower_post`, painted);
    post.position.set(x, DECKS.top, z);
    this.limbs = [0, Math.PI].map((turn) => {
      const limb = new THREE.Group();
      const mesh = piece(assets, `${whose}_limb`, painted);
      mesh.rotation.z = turn;
      limb.add(mesh);
      limb.position.set(0, 0.09, PROD);
      return limb;
    });
    this.strings = [0, 1].map(() => piece(assets, 'line', painted, false));
    this.bolt = piece(assets, 'bolt', painted);
    this.bolt.rotation.y = -Math.PI / 2;
    this.crank = piece(assets, 'thrower_crank', painted);
    this.crank.position.set(0, HANDLE.y, HANDLE.z);
    this.body.add(piece(assets, `${whose}_thrower`, painted), ...this.limbs, ...this.strings, this.bolt, this.crank);
    this.body.position.set(x, y, z);
    this.group.add(post, this.body);
  }

  update({ wound, aim, lift }: Pick<Thrower, 'wound' | 'aim' | 'lift'>, dt: number): void {
    // Back a click at a time, and home all at once.
    this.drawn = ease(this.drawn, wound, wound < this.drawn ? 60 : 16, dt);
    const way = alongGun(this.side, aim, lift);
    this.body.rotation.set(-Math.asin(way.y), Math.atan2(way.x, way.z), 0, 'YXZ');
    const bend = this.drawn * BENDS;
    const nock = new THREE.Vector3(0, STRING.y, STRING.rest + (STRING.back - STRING.rest) * this.drawn);
    for (const [i, limb] of this.limbs.entries()) {
      const s = i ? -1 : 1;
      limb.rotation.y = s * bend;
      const tip = new THREE.Vector3(s * (TIP.x * Math.cos(bend) + TIP.z * Math.sin(bend)), 0.09, PROD - TIP.x * Math.sin(bend));
      const along = nock.clone().sub(tip);
      const long = along.length();
      const string = this.strings[i]!;
      string.position.copy(tip).addScaledVector(along, 0.5);
      // Made eight metres long, for ropes.
      string.scale.set(0.42, long / 8, 0.42);
      string.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.divideScalar(long));
    }
    this.bolt.visible = wound > 0.05;
    this.bolt.position.set(0, STRING.y + 0.03, nock.z + 0.36);
    this.crank.rotation.x = -wound * TURNS;
  }
}
