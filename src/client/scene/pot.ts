import * as THREE from 'three/webgpu';
import { abs, atan, color, exp, float, fract, length, mix, normalView, positionLocal, sin, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { potWater } from '../../sim/diving.ts';
import { LOW, MID, POT, THICK } from '../../sim/level.ts';
import { ease } from './goblin.ts';
import { noiseTexture } from './noise.ts';
import { seaTime } from './sea.ts';
import { BRASS, IRON, Timber } from './timber.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const COPPER = '#94582f';
/** Half the doorway, as an angle. The door faces -Z, where a returning diver steps out. */
const DOOR = 0.62;

/** The diving pot: a copper boiler over the hatch, just big enough for one goblin and its regrets. */
export class Pot {
  readonly group = new THREE.Group();
  private readonly door = new THREE.Group();
  private readonly water: THREE.Mesh;
  private readonly fill = uniform(-1);
  private readonly lamp = uniform(1);
  private swing = 1;
  /** Height of the water in it, or null while it is empty. */
  surface: number | null = null;

  constructor(painted: THREE.Material) {
    const { radius: r, height: h } = POT;
    this.group.position.set(POT.x, LOW, POT.z);
    const t = new Timber(410);
    // Three.js counts a cylinder's angle from +Z, so the doorway is round Math.PI.
    const wall = (from: number, long: number, y0: number, y1: number, rr = r, colour = COPPER) =>
      t.shape(new THREE.CylinderGeometry(rr, rr, y1 - y0, 40, 1, true, from, long), place(0, (y0 + y1) / 2, 0), colour, BRASS, 0.4);
    wall(Math.PI + DOOR, Math.PI * 2 - DOOR * 2, 0, h);
    wall(Math.PI - DOOR, DOOR * 2, h - 0.2, h);
    wall(Math.PI - DOOR, DOOR * 2, 0, 0.12);
    t.shape(new THREE.SphereGeometry(r, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.38, 1), place(0, h, 0), COPPER, BRASS, 0.45);
    for (const y of [0.05, 0.62, 1.2, h]) {
      const whole = y < 0.1 || y > h - 0.1;
      const [from, long] = whole ? [0, Math.PI * 2] : [-Math.PI / 2 + DOOR + 0.05, Math.PI * 2 - DOOR * 2 - 0.1];
      t.shape(new THREE.TorusGeometry(r + 0.01, 0.028, 6, 48, long).rotateZ(from).rotateX(Math.PI / 2), place(0, y, 0), '#5f4230', IRON, 0.6);
      for (let i = 0; i < 26; i++) {
        const a = from + (long * (i + 0.5)) / 26;
        t.shape(new THREE.SphereGeometry(0.013, 6, 4), place(Math.cos(a) * (r + 0.035), y, Math.sin(a) * (r + 0.035)), '#b9802f', BRASS, 0.8);
      }
    }
    // Pipes up to the deck: sea in, sea out, and air.
    for (const [x, z, rr, colour] of [[0.2, 0.18, 0.055, '#6d6a50'], [-0.24, 0.12, 0.038, '#a3412c'], [-0.02, 0.3, 0.025, '#33323a']] as const) {
      t.shape(new THREE.CylinderGeometry(rr, rr, MID - THICK - LOW - h, 12), place(x, h + (MID - THICK - LOW - h) / 2, z), colour, BRASS, 0.4);
      t.shape(new THREE.CylinderGeometry(rr * 1.6, rr * 1.6, 0.05, 12), place(x, h + 0.21, z), '#33323a', IRON, 0.6);
    }
    t.shape(new THREE.TorusGeometry(0.11, 0.016, 6, 24), place(r + 0.1, 1.05, 0, 0, Math.PI / 2), '#a3412c', IRON, 0.6);
    t.shape(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), place(r + 0.05, 1.05, 0, 0, 0, Math.PI / 2), '#8f6330', BRASS, 0.6);
    this.add(this.group, t.geometry(), painted);

    const d = new Timber(411);
    // Hung on its left edge, so everything on it is measured from there.
    const [hx, hz] = [Math.sin(Math.PI + DOOR) * r, Math.cos(Math.PI + DOOR) * r];
    this.door.position.set(hx, 0, hz);
    d.shape(new THREE.CylinderGeometry(r + 0.015, r + 0.015, h - 0.32, 14, 1, true, Math.PI - DOOR, DOOR * 2), place(-hx, h / 2 - 0.04, -hz), '#7d4a2a', BRASS, 0.5);
    d.shape(new THREE.CylinderGeometry(r - 0.015, r - 0.015, h - 0.32, 14, 1, true, Math.PI - DOOR, DOOR * 2).scale(-1, 1, 1), place(-hx, h / 2 - 0.04, -hz), '#4d3222', BRASS, 0.3);
    d.shape(new THREE.TorusGeometry(0.15, 0.03, 8, 28), place(-hx, 1.08, -hz - r - 0.015), '#b9802f', BRASS, 0.7);
    for (let i = 0; i < 8; i++) d.shape(new THREE.SphereGeometry(0.012, 6, 4), place(-hx + Math.cos(i * 0.785) * 0.185, 1.08 + Math.sin(i * 0.785) * 0.185, -hz - r - 0.005), '#8f6330', BRASS, 0.8);
    for (const y of [0.4, 1.4]) d.shape(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 10), place(0, y, -0.02), '#33323a', IRON, 0.6);
    d.shape(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 8), place(-hx * 1.75, 0.72, -hz - r * 0.86, 0, 0, 0.5), '#8f6330', BRASS, 0.8);
    const leaf = d.geometry();
    // As broad in its brushwork as the walls.
    const grain = leaf.getAttribute('uv');
    for (let i = 0; i < grain.count; i++) grain.setX(i, grain.getX(i) * 0.25);
    this.add(this.door, leaf, painted);
    this.group.add(this.door);

    // Its window: lamplight, or lamplit green water with a line across it.
    const noise = noiseTexture();
    const pane = new THREE.MeshBasicNodeMaterial();
    const full = smoothstep(-0.01, 0.01, this.fill.sub(positionLocal.y.add(1.08)).add(sin(positionLocal.x.mul(30).add(seaTime.mul(7))).mul(0.006)));
    const haze = exp(length(positionLocal.xy.sub(vec2(0.03, 0.05))).mul(-9)).mul(1.5).add(0.2);
    pane.colorNode = mix(vec3(1, 0.52, 0.2), vec3(0.14, 0.75, 0.6), full).mul(haze).mul(this.lamp).mul(0.75);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.145, 28).rotateY(Math.PI), pane);
    glass.position.set(-hx, 1.08, -hz - r - 0.02);
    this.door.add(glass);

    // Its inside, which only whoever is in it sees well: copper plates and a caged lamp overhead.
    // `off` is where the piece hangs, since the door has its own middle.
    const line = (off: THREE.Vector3) => {
      const lining = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
      const p = positionLocal.add(vec3(off.x, off.y, off.z)).toVar();
      const turn = atan(p.x, p.z).toVar();
      const y = p.y;
      const blotch = texture(noise, vec2(turn.mul(0.16), y.mul(0.27)));
      const stains = texture(noise, vec2(turn.mul(0.45), y.mul(0.07)));
      const seam = smoothstep(0.02, 0.0, abs(fract(y.mul(1.75)).sub(0.5)).sub(0.02)).max(smoothstep(0.012, 0.0, abs(fract(turn.mul(6 / (Math.PI * 2))).sub(0.5)).sub(0.006)));
      const rivets = smoothstep(0.17, 0.1, length(vec2(fract(turn.mul(36 / (Math.PI * 2))).sub(0.5), fract(y.mul(1.75)).sub(0.42).mul(6))));
      const copper = mix(mix(color('#7a4524'), color('#b8703c'), blotch.b.mul(0.6).add(blotch.r.mul(0.4))), color('#4c6a58'), smoothstep(0.55, 0.95, stains.b).mul(0.55));
      const lit = float(0.95).div(length(p.sub(vec3(0, h + 0.05, 0))).pow(2).mul(1.6).add(0.45));
      lining.colorNode = copper.mul(seam.mul(0.6).oneMinus()).mul(rivets.mul(0.9).add(1)).mul(lit).mul(this.lamp).mul(vec3(1, 0.68, 0.4)).mul(0.55);
      return lining;
    };
    const lining = line(new THREE.Vector3());
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.025, r - 0.025, h - 0.32, 14, 1, true, Math.PI - DOOR, DOOR * 2).translate(-hx, h / 2 - 0.04, -hz), line(this.door.position));
    this.door.add(inner);
    // Above and below the door.
    for (const [y0, y1] of [[0, 0.12], [h - 0.21, h]] as const) this.group.add(new THREE.Mesh(new THREE.CylinderGeometry(r - 0.02, r - 0.02, y1 - y0, 14, 1, true, Math.PI - DOOR, DOOR * 2).translate(0, (y0 + y1) / 2, 0), lining));
    const inside = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.02, r - 0.02, h, 40, 1, true, Math.PI + DOOR, Math.PI * 2 - DOOR * 2).translate(0, h / 2, 0), lining);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r - 0.02, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.36, 1).translate(0, h, 0), lining);
    const bulb = new THREE.MeshBasicNodeMaterial();
    bulb.colorNode = vec3(1, 0.6, 0.25).mul(normalView.z.clamp(0, 1).mul(5).add(1.5)).mul(this.lamp);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), bulb);
    light.position.y = h + 0.1;
    const lid = new Timber(412);
    lid.shape(new THREE.CylinderGeometry(r - 0.03, r - 0.03, 0.04, 28), place(0, 0.03, 0), '#3a393f', IRON, 0.5);
    lid.shape(new THREE.TorusGeometry(0.2, 0.02, 6, 24), place(0, 0.075, 0, Math.PI / 2), '#a3412c', IRON, 0.6);
    this.add(this.group, lid.geometry(), painted);
    this.group.add(inside, dome, light);

    const sea = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const froth = texture(noise, positionLocal.xz.mul(0.9).add(vec2(seaTime.mul(0.11), seaTime.mul(-0.07)))).b;
    sea.colorNode = mix(vec3(0.015, 0.1, 0.09), vec3(0.2, 0.36, 0.28), smoothstep(0.4, 1.1, froth).mul(0.7)).mul(this.lamp);
    sea.opacityNode = float(0.72);
    this.water = new THREE.Mesh(new THREE.CircleGeometry(r - 0.025, 32).rotateX(-Math.PI / 2), sea);
    this.water.renderOrder = 4;
    this.group.add(this.water);
  }

  private add(to: THREE.Group, g: THREE.BufferGeometry, painted: THREE.Material): void {
    const m = new THREE.Mesh(g, painted);
    m.castShadow = m.receiveShadow = true;
    to.add(m);
  }

  /** `lock` is `Body.lock` of whoever is in it, or 0. */
  update(lock: number, flames: number, dt: number): void {
    const fill = potWater(lock);
    const high = 0.05 + fill * (POT.height + 0.1);
    this.surface = fill > 0 ? LOW + high : null;
    this.fill.value = fill > 0 ? high : -1;
    this.water.position.y = high;
    this.water.visible = fill > 0;
    this.lamp.value = 0.3 + 0.7 * flames;
    // It stands ajar until someone is shut in, and swings wide as they go through it.
    this.swing = ease(this.swing, lock ? 0 : 1, lock ? 7 : 3, dt);
    this.door.rotation.y = this.swing * 1.35;
  }
}
