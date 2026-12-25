import * as THREE from 'three/webgpu';
import { cameraPosition, Fn, length, mix, normalize, positionGeometry, positionWorld, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import { LOOT } from '../../sim/salvage.ts';
import { groundAt, WRECK } from '../../sim/shallows.ts';
import { BLOCK, FLOAT, LADDER, SHIP } from '../../sim/ship.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { Depths, glowing } from './depths.ts';
import { Shoals } from './drifters.ts';
import { noiseTexture } from './noise.ts';
import { openSea, seaTime, through } from './sea.ts';
import { lying } from './rival.ts';
import type { Seabed } from './seabed.ts';
import { setSwell, swellAt } from './swell.ts';
import { Mooring } from './tackle.ts';
import { DRY, Treasures } from './treasure.ts';
import { hullOf, OURS, THEIRS } from './vessel.ts';
import { flash, setWeather, storm } from './weather.ts';

type Scalar = THREE.Node<'float'>;
const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
/** Metres each way that the waves are drawn from below. The water hides the rest. */
const SPREAD = 90;

/** The sea under the sailing ship, with the race's wreck in it, lit from above by whatever the weather leaves of the day, and by lightning. */
export class Below extends Depths {
  private readonly shoals = new Shoals({ ...WRECK, groundAt });
  private readonly treasures: Treasures;
  private readonly mooring: Mooring;
  /** Her hull, tipped as she lies on the water. */
  private readonly ship = new THREE.Group();
  private readonly waves: THREE.Mesh;
  /** The gnomes' hull, off beyond the wreck. */
  private readonly rival: THREE.Group;
  private readonly foot = glowing();
  private readonly lamp = new THREE.PointLight('#ffa04e', 20, 16, 1.6);
  /** From her coordinates to the sea's directions, as in aloft.ts, and from those to this scene's. */
  private readonly out = new THREE.Matrix4();

  constructor(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, assets: Assets, painted: THREE.Material, seabed: Seabed) {
    super(renderer, camera, seabed, SHIP.pegs.length);
    this.treasures = new Treasures(painted, LOOT.race);
    this.mooring = new Mooring(assets, painted);
    const body = hullOf(assets, OURS, painted, { shut: true });
    body.traverse((o) => { o.userData.wet = DRY; });
    this.ship.add(body, this.mooring.group);
    this.waves = ceiling();
    // The way home is lit: a lantern on the bottom of the ladder.
    this.foot.glow.position.set(LADDER.foot.x + 0.5, LADDER.foot.y - 0.5, LADDER.foot.z + 0.5);
    this.foot.glow.scale.setScalar(5);
    this.lamp.position.copy(this.foot.glow.position);
    this.ship.add(this.foot.glow, this.lamp);
    this.rival = hullOf(assets, THEIRS, painted, { shut: true });
    this.rival.traverse((o) => { o.userData.wet = DRY; });
    this.rival.matrixAutoUpdate = false;
    const wreck = new THREE.Mesh(assets.wreckage.get('wreck')!, painted);
    wreck.position.set(WRECK.x, 0, WRECK.z);
    wreck.userData.wet = DRY;
    this.world.add(wreck, this.waves, this.shoals.mesh, this.rival);
    this.scene.add(this.treasures.group, this.ship);
  }

  /** `divers` are in the ship's coordinates. */
  update(sub: Sub, divers: Player[], self: Player | null, camera: THREE.PerspectiveCamera, lampAt: (p: Player) => THREE.Vector3, time: number, dt: number): void {
    const { craft } = sub;
    const ship = sub.ship!;
    setWeather(ship);
    setSwell(ship);
    const foul = THREE.MathUtils.smoothstep(ship.storm, 0, 0.8);
    this.surround(craft, divers, camera, lampAt, THREE.MathUtils.lerp(0.95, 0.3, foul) + flash.value * 1.1, time, dt);
    this.waves.position.set(ship.x, 0, ship.z);
    // She tips about the middle of her waterline, and the divers' coordinates do not.
    const tip = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(ship.roll, 0, ship.pitch, 'ZXY')).multiply(new THREE.Matrix4().makeTranslation(0, -FLOAT, 0));
    this.ship.matrixAutoUpdate = false;
    this.ship.matrix.copy(tip).premultiply(new THREE.Matrix4().makeTranslation(0, FLOAT, 0));
    this.ship.matrixWorldNeedsUpdate = true;
    this.out.copy(tip).premultiply(new THREE.Matrix4().makeRotationY(-ship.heading)).premultiply(new THREE.Matrix4().makeTranslation(0, ship.y, 0));
    const { gnomes } = ship;
    this.rival.visible = !!gnomes && Math.hypot(gnomes.x - ship.x, gnomes.z - ship.z) < SPREAD;
    if (gnomes) this.rival.matrix.copy(lying(gnomes, TUNING.gnomes.size)).premultiply(new THREE.Matrix4().makeTranslation(gnomes.x, 0, gnomes.z));
    this.rival.matrixWorldNeedsUpdate = true;
    this.mooring.update(ship, this.out);
    this.shoals.update(this.eye, craft, false, dt);
    this.treasures.update(craft, sub.trip, divers, self, camera, v3(BLOCK).applyMatrix4(this.ship.matrix));
    this.foot.strength.value = 0.75 + Math.sin(time * 7.7) * 0.05 + Math.sin(time * 3.1) * 0.06;
  }
}

/** The underside of the waves: a bright round window overhead, and beyond it a mirror of the dark below. */
function ceiling(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(SPREAD * 2, SPREAD * 2, 150, 150).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const flat = positionGeometry;
  const e = 0.6;
  const high = (dx: number, dz: number): Scalar => swellAt(flat.xz.add(vec2(dx, dz)), Infinity);
  const y = high(0, 0).toVar();
  material.positionNode = vec3(flat.x, y, flat.z);
  const slope = varying(vec2(high(e, 0).sub(y).div(e), high(0, e).sub(y).div(e))) as THREE.Node<'vec2'>;
  const lie = varying(flat.xz) as THREE.Node<'vec2'>;
  material.colorNode = Fn(() => {
    const sight = positionWorld.sub(cameraPosition).toVar();
    const far = length(sight).toVar();
    const way = sight.div(far).toVar();
    const a = texture(noiseTexture(), lie.mul(0.09).add(seaTime.mul(0.02)));
    const b = texture(noiseTexture(), lie.mul(0.31).sub(seaTime.mul(0.035)));
    const ripple = vec2(a.r.sub(0.5).add(b.b.sub(0.5).mul(0.8)), a.b.sub(0.5).add(b.r.sub(0.5).mul(0.8))).mul(mix(0.5, 0.9, storm));
    const n = normalize(vec3(slope.x.negate().add(ripple.x), 1, slope.y.negate().add(ripple.y)));
    const facing = way.dot(n).max(0);
    // Steeper than this and light gets out. Shallower, and the sea sees only itself.
    const window = smoothstep(0.56, 0.78, facing);
    const above = openSea(vec3(0, 1, 0)).mul(mix(1.5, 2.6, window)).add(vec3(0.5, 0.65, 0.8).mul(flash.mul(0.6)).mul(window));
    const mirror = openSea(vec3(way.x, way.y.negate().mul(0.6), way.z)).mul(1.25);
    // Foam from below is a shadow with bright edges.
    const foam = smoothstep(0.62, 0.8, a.g.mul(0.6).add(b.g.mul(0.4))).mul(mix(0.25, 0.8, storm));
    const c = mix(mirror, above, window.mul(0.92).add(0.04)).mul(foam.mul(0.35).oneMinus()).add(openSea(vec3(0, 1, 0)).mul(foam.mul(0.35)));
    return mix(openSea(way), c, through(far));
  })();
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}
