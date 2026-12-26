import * as THREE from 'three/webgpu';
import type { Level, SubLevel } from '../../sim/level.ts';
import { canWake } from '../../sim/levels.ts';
import type { Player, Sub } from '../../sim/world.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { BRASS, IRON, Timber } from './timber.ts';

/** The spare-crew barrel, its lid and its sign, and in the sub the oxygen gauge across from it. */
export class Spares {
  readonly group = new THREE.Group();
  private readonly lid = new THREE.Group();
  private needle: THREE.Mesh | null = null;
  private readonly at: Level['spares'];
  private swing = 0;
  private shown = 1;

  constructor(level: Level, assets: Assets, painted: THREE.Material) {
    const { spares } = level;
    this.at = spares;
    const prop = (name: string) => {
      const mesh = new THREE.Mesh(assets.props.get(name)!, painted);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };

    // The model faces +Z, and yaw 0 faces -Z.
    const barrel = new THREE.Group();
    barrel.position.set(spares.x, spares.foot, spares.z);
    const tall = spares.y - spares.foot;
    barrel.rotation.y = spares.yaw + Math.PI;
    const inside = new THREE.Mesh(new THREE.CircleGeometry(0.275, 28), new THREE.MeshBasicNodeMaterial({ color: '#050304' }));
    inside.rotation.x = -Math.PI / 2;
    inside.position.y = tall - 0.035;
    this.lid.position.set(0, tall - 0.012, -0.315);
    this.lid.add(prop('lid'));
    barrel.add(prop('spares'), inside, this.lid);

    const t = new Timber(91);
    // Its sign, on two sticks behind it.
    // Aboard the aeroplane that is the other side of it.
    const turned = level.kind === 'plane';
    const [back, high] = [turned ? spares.z + 0.47 : spares.z - 0.5, spares.foot + 1.32];
    t.block([spares.x - 0.36, high - 0.12, back], [spares.x + 0.36, high + 0.12, back + 0.03], '#8d7355');
    for (const x of [-0.28, 0.27]) t.beam(new THREE.Vector3(spares.x + x, spares.foot + 0.7, turned ? back + 0.055 : back - 0.025), new THREE.Vector3(x * 0.1, 1, 0), new THREE.Vector3(0, 0, 1), [1.4, 0.04, 0.06], '#6b5642');
    if (level.kind === 'sub') this.group.add(this.dial(level.gauge, t, prop));
    const fixed = new THREE.Mesh(t.geometry(), painted);
    fixed.castShadow = fixed.receiveShadow = true;

    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.2), lettering('SPARE CREW'));
    sign.position.set(spares.x, high, turned ? back - 0.007 : back + 0.037);
    if (turned) sign.rotation.y = Math.PI;
    sign.rotation.z = -0.02;
    sign.receiveShadow = true;
    this.group.add(barrel, fixed, sign);
  }

  private dial(gauge: SubLevel['gauge'], t: Timber, prop: (name: string) => THREE.Mesh): THREE.Object3D {
    // Pipework feeding the gauge, up to the run along the ceiling.
    const pipe = (r: number, y: number, long: number, colour: string) => t.shape(
      new THREE.CylinderGeometry(r, r, long, 12), new THREE.Matrix4().setPosition(gauge.x + 0.12, y, gauge.z), colour, r > 0.05 ? BRASS : IRON, 0.4,
    );
    pipe(0.035, gauge.y + gauge.radius + 0.18, 0.5, '#33323a');
    pipe(0.06, gauge.y + gauge.radius + 0.06, 0.06, '#8f6330');
    // The bell that rings as the tank runs down.
    const bell = new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(gauge.x + 0.12, gauge.y + 0.08, gauge.z - gauge.radius - 0.24);
    t.shape(new THREE.SphereGeometry(0.13, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), bell, '#a8742f', BRASS, 0.7);
    t.shape(new THREE.TorusGeometry(0.13, 0.014, 6, 24), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(gauge.x + 0.12, gauge.y + 0.08, gauge.z - gauge.radius - 0.24), '#8f6330', BRASS, 0.8);
    const dial = new THREE.Group();
    dial.position.set(gauge.x + 0.1, gauge.y, gauge.z);
    dial.rotation.y = Math.PI / 2;
    dial.scale.setScalar(gauge.radius / 0.11);
    this.needle = prop('needle');
    this.needle.position.z = 0.018;
    this.needle.castShadow = false;
    dial.add(prop('gauge'), this.needle);
    return dial;
  }

  update(sub: Sub, everyone: Player[], time: number, dt: number): void {
    // The lid stays up until nobody is over it.
    const out = everyone.some((p) => p.climbing > 0 || (p.y > this.at.y - 0.1 && Math.hypot(p.x - this.at.x, p.z - this.at.z) < 0.7));
    this.swing = ease(this.swing, out ? 1 : 0, out ? 14 : 7, dt);
    // Whoever is waiting in there gets restless.
    const waiting = everyone.some((p) => p.dead && p.back < 6 && canWake(sub)) && !sub.loss;
    const rattle = waiting ? Math.max(0, Math.sin(time * 23)) * Math.max(0, Math.sin(time * 2.1)) * 0.09 : 0;
    this.lid.rotation.x = -(this.swing * 1.85 + rattle);
    if (!this.needle) return;
    this.shown = ease(this.shown, sub.air, 2, dt);
    // A nervous needle, more so as it nears the bottom.
    const shiver = Math.sin(time * 31) * Math.sin(time * 3.7) * (this.shown < 0.25 ? 0.03 : 0.008);
    this.needle.rotation.z = Math.PI * (0.75 - this.shown * 1.5) + shiver;
  }
}

/** Words daubed on with a wide brush. */
function lettering(words: string): THREE.Material {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [620, 200];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#e4d8bd';
  c.font = '900 96px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const wide = [...words].map((l) => c.measureText(l).width * 0.9);
  let x = 310 - wide.reduce((a, b) => a + b, 0) / 2;
  for (const [i, letter] of [...words].entries()) {
    c.save();
    c.translate(x + wide[i]! / 2, 104 + Math.sin(i * 2.3) * 9);
    c.rotate(Math.sin(i * 4.1) * 0.1);
    c.fillText(letter, 0, 0);
    c.restore();
    x += wide[i]!;
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardNodeMaterial({ map, transparent: true, roughness: 0.9, depthWrite: false });
}
