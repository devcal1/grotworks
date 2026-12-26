import * as THREE from 'three/webgpu';
import { BLOCK } from '../../sim/diving.ts';
import type { SubLevel } from '../../sim/level.ts';
import { SALVAGE } from '../../sim/salvage.ts';
import type { Player, Sub } from '../../sim/world.ts';
import type { Assets } from './assets.ts';
import { Beast } from './beast.ts';
import { Creatures } from './creatures.ts';
import { Depths } from './depths.ts';
import { Floaters, Jellies, Shoals } from './drifters.ts';
import { Giant } from './giant.ts';
import { Hulk } from './hulk.ts';
import { lightning, Sent } from './lures.ts';
import { outerNotices } from './notices.ts';
import { Raiders } from './raiders.ts';
import type { Seabed } from './seabed.ts';
import { SKIN, SubShell } from './subshell.ts';
import { fitOut } from './fitted.ts';
import { Sunk } from './sunk.ts';
import { Treasures } from './treasure.ts';

/** Everything beyond the sub's hull. */
export class Outside extends Depths {
  private readonly beast: Beast;
  private readonly giant: Giant;
  private readonly shoals = new Shoals();
  private readonly creatures = new Creatures();
  private readonly raiders = new Raiders();
  private readonly painted: THREE.Material;
  private readonly spills: { light: THREE.PointLight; power: number }[] = [];
  private readonly shell: SubShell;
  private readonly hulk: Hulk;
  private readonly sunk: Sunk;
  private readonly treasures: Treasures;
  private readonly sent: Sent;
  private readonly bolts = lightning(SKIN);

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, level: SubLevel, assets: Assets, painted: THREE.Material, seabed: Seabed) {
    super(renderer, camera, seabed, level.pegs.length);
    this.painted = painted;
    this.shell = new SubShell(level, assets, painted);
    this.hulk = new Hulk(assets, painted);
    this.sunk = new Sunk(assets, painted);
    this.beast = new Beast(assets);
    this.giant = new Giant(assets);
    this.sent = new Sent(painted);
    this.treasures = new Treasures(painted, SALVAGE);
    // A little of the lamplight that spills from the hatch and the bow, and from the lamps she carries.
    for (const [x, y, power] of [[-0.75, -4.1, 14], [12.6, 1, 22], ...level.riding.map((p) => [p.x, p.y, 16] as const)] as const) {
      const spill = new THREE.PointLight('#ffa04e', power, 13, 1.8);
      spill.position.set(x, y, 0);
      this.scene.add(spill);
      this.spills.push({ light: spill, power });
    }
    this.world.add(new Jellies().group, new Floaters(assets.growth).group, this.shoals.mesh, this.creatures.group, this.beast.group, this.giant.group, this.giant.reach, this.hulk.group, this.sunk.group, this.raiders.sharks, this.sent.group);
    this.scene.add(this.treasures.group, this.raiders.clingers, outerNotices(painted), this.shell.group, this.bolts.group);
  }

  /** Another of the sub from outside, sharing everything but its place. */
  twin(): THREE.Object3D {
    return this.shell.group.clone();
  }

  /** `divers` are in the sub's coordinates. `lampAt` is where each one's lantern is, if it is lit. */
  update(sub: Sub, divers: Player[], self: Player | null, camera: THREE.PerspectiveCamera, lampAt: (p: Player) => THREE.Vector3, flames: number, time: number, dt: number): void {
    const { craft } = sub;
    this.surround(craft, divers, camera, lampAt, 1, time, dt);
    this.hulk.update(time);
    this.sunk.update(sub, this.eye, time, dt);
    this.treasures.update(craft, sub.trip, divers, self, camera, BLOCK);
    this.giant.update(sub.giant, craft, this.eye, time, dt);
    this.beast.update(sub.hunter, dt, time);
    this.shoals.update(this.eye, craft, sub.hunter.mood !== 'away', dt);
    this.creatures.update(sub.wild, dt);
    this.raiders.update(sub.octopuses, sub.sharks, dt);
    this.raiders.swarm(sub.pack.fish, sub.ticks, time, dt);
    for (const { light, power } of this.spills) light.intensity = power * (0.03 + 0.97 * flames);
    this.raiders.fly(sub.darts, this.painted);
    this.sent.update(sub, craft, this.bubbles, time, dt);
    this.bolts.update();
    this.shell.update(craft.turns, craft.wheel, flames);
    fitOut(this.shell.group, sub.trip.owned);
  }
}
