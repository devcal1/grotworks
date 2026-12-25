import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { SubLevel } from '../../sim/level.ts';
import { type Grid, LAMPS, live, PUMP, SCRUBBER } from '../../sim/power.ts';
import type { Player, Sub } from '../../sim/world.ts';
import type { Act } from './acts.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { FALLS, LONG, PROUD, UNDER } from './levers.ts';
import { Sign } from './signs.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';
import { Dial } from './works.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** What is painted over each switch, in order. */
const NAMES = ['LAMPS', 'SONAR', 'AIR', 'PUMP'];
const JARS = 7;

type Tint = THREE.UniformNode<'color', THREE.Color>;
function bulb(round: number): { mesh: THREE.Mesh; tint: Tint } {
  const tint = uniform(new THREE.Color('#241c18'));
  const glass = new THREE.MeshBasicNodeMaterial({ fog: false });
  glass.colorNode = tint;
  return { mesh: new THREE.Mesh(new THREE.SphereGeometry(round, 16, 12), glass), tint };
}

/** The power board and its jars, the box each circuit runs through, the fan that cleans the air, and the motor on the pump. */
export class Board {
  readonly group = new THREE.Group();
  private readonly main = new THREE.Group();
  private readonly knives: THREE.Group[];
  private readonly bulbs: Tint[] = [];
  private readonly jars: Dial;
  private readonly flow: Dial;
  /** The stuff in each jar, which glows while there is any strength in it. */
  private readonly acid = uniform(new THREE.Color());
  private readonly boxes: { door: THREE.Group; tint: Tint; inside: Tint; open: number; coils: THREE.Mesh; burnt: THREE.Mesh }[];
  private readonly fan = new THREE.Group();
  private readonly motor: THREE.Mesh;
  /** Wet sacks, for whoever is beating at a fire. */
  private readonly cloths: THREE.Mesh[];
  private spin = 0;
  private up = 1;

  constructor(level: SubLevel, assets: Assets, painted: THREE.Material) {
    const mesh = (t: Timber) => {
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const { main, switches } = level.board;
    const middle = (main.z + switches.at(-1)!.z) / 2;
    // Its own directions: +X is to starboard, +Z is aft, towards whoever stands at it.
    const wall = new THREE.Group();
    wall.position.set(main.x, 0, middle);
    wall.rotation.y = -Math.PI / 2;
    const across = (z: number) => z - middle;

    const t = new Timber(811);
    t.block([-0.93, 0.66, -0.02], [0.93, 1.95, 0.02], '#2f3238', [0, 0.45, 1]);
    for (const x of [-0.96, 0.96]) t.block([x - 0.045, 0.6, -0.03], [x + 0.045, 2.0, 0.06], '#7a5b40');
    for (const y of [0.63, 1.97]) t.block([-1.02, y - 0.045, -0.03], [1.02, y + 0.045, 0.07], '#7a5b40');
    for (const x of [-0.84, 0.84]) for (const y of [0.75, 1.86]) t.shape(new THREE.SphereGeometry(0.018, 10, 8), place(x, y, 0.022), '#a8742f', BRASS, 0.7);
    // Copper bars from the main to every switch, and down to the jars.
    const bar = (x0: number, x1: number, y0: number, y1: number) => t.block([x0, y0, 0.022], [x1, y1, 0.036], '#b5622e', BRASS);
    bar(across(main.z) - 0.02, across(switches.at(-1)!.z) + 0.02, 0.74, 0.775);
    bar(across(main.z) - 0.02, across(main.z) + 0.02, 0.66, 0.84);
    for (const s of switches) bar(across(s.z) - 0.014, across(s.z) + 0.014, 0.76, 0.88);

    const hinge = (x: number, y: number, long: number, thick: number) => {
      for (const s of [-1, 1]) {
        t.block([x + s * thick * 2.2 - 0.008, y - 0.035, 0.02], [x + s * thick * 2.2 + 0.008, y + 0.035, PROUD + 0.02], '#b5622e', BRASS);
        t.block([x + s * thick * 1.1 - 0.006, y + long * 0.72 - 0.04, 0.02], [x + s * thick * 1.1 + 0.006, y + long * 0.72 + 0.03, PROUD + 0.03], '#b5622e', BRASS);
      }
      t.shape(new THREE.CylinderGeometry(0.014, 0.014, thick * 5.4, 10), place(x, y, PROUD, 0, 0, Math.PI / 2), '#8f6330', BRASS, 0.6);
    };
    const lever = (group: THREE.Group, x: number, y: number, long: number, thick: number, paint: string) => {
      hinge(x, y, long, thick);
      const arm = new Timber(820 + Math.round(x * 50));
      for (const s of [-1, 1]) arm.block([s * thick - 0.005, -0.02, -0.014], [s * thick + 0.005, long * 0.82, 0.014], '#c4713a', BRASS);
      arm.block([-thick - 0.02, long * 0.76, -0.016], [thick + 0.02, long * 0.84, 0.016], '#2d2a30', IRON);
      if (group === this.main) arm.shape(new THREE.CylinderGeometry(0.026, 0.026, 0.3, 14), place(0, long, 0, 0, 0, Math.PI / 2), paint, WOOD, 0.45);
      else arm.shape(new THREE.CylinderGeometry(0.021, 0.028, 0.13, 14), place(0, long * 0.84 + 0.055, 0), paint, WOOD, 0.45);
      group.position.set(x, y, PROUD);
      group.add(mesh(arm));
      wall.add(group);
    };
    lever(this.main, across(main.z), main.y - UNDER.main, LONG.main, 0.075, '#a3301c');
    this.knives = switches.map((s) => {
      const knife = new THREE.Group();
      lever(knife, across(s.z), s.y - UNDER.knife, LONG.knife, 0.034, '#2a2024');
      const { mesh: lit, tint } = bulb(0.034);
      lit.position.set(across(s.z), 1.42, 0.045);
      t.shape(new THREE.TorusGeometry(0.041, 0.012, 8, 20), place(across(s.z), 1.42, 0.03), '#a8742f', BRASS, 0.6);
      wall.add(lit);
      this.bulbs.push(tint);
      return knife;
    });

    const words = new Sign(1.74, 0.13, undefined, 620);
    words.write('names', (g, w, h) => {
      const label = (at: number, wide: number, text: string, paper: string, ink: string) => {
        const [x, long] = [((at + 0.87) / 1.74) * w, (wide / 1.74) * w];
        g.fillStyle = paper;
        g.fillRect(x - long / 2, h * 0.08, long, h * 0.84);
        g.strokeStyle = '#0006';
        g.lineWidth = 3;
        g.strokeRect(x - long / 2, h * 0.08, long, h * 0.84);
        g.fillStyle = ink;
        g.font = `900 ${h * 0.52}px Georgia, serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, x, h * 0.53, long * 0.88);
      };
      label(across(main.z), 0.32, 'MAIN', '#a3301c', '#ffe9b4');
      for (const [i, s] of switches.entries()) label(across(s.z), 0.27, NAMES[i]!, '#e6d6ab', '#2a1a12');
    });
    words.mesh.position.set(0, 1.31, 0.026);
    wall.add(words.mesh);

    this.jars = new Dial(assets, painted, 0.15, { title: 'JARS', marks: [], most: 1, red: 0, green: [0.25, 1] });
    this.jars.group.position.set(-0.05, 1.7, 0.07);
    this.flow = new Dial(assets, painted, 0.15, { title: 'IN OR OUT', marks: [], most: 1, red: 0, green: [0.5, 1] });
    this.flow.group.position.set(0.42, 1.7, 0.07);
    wall.add(this.jars.group, this.flow.group);

    // Glass jars in a rack on the deck, all wired in a row.
    const still = new Timber(812);
    still.block([-0.88, 0.02, 0.0], [0.88, 0.08, 0.27], '#6b5642');
    still.block([-0.88, 0.2, 0.245], [0.88, 0.25, 0.27], '#7a5b40');
    for (const x of [-0.88, 0.86]) still.block([x, 0.02, 0.0], [x + 0.03, 0.3, 0.27], '#7a5b40');
    const stuff = new THREE.MeshBasicNodeMaterial();
    stuff.colorNode = this.acid;
    for (let i = 0; i < JARS; i++) {
      const x = (i - (JARS - 1) / 2) * 0.235;
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.23, 18), stuff);
      jar.position.set(x, 0.2, 0.135);
      wall.add(jar);
      still.shape(new THREE.CylinderGeometry(0.092, 0.092, 0.035, 18), place(x, 0.335, 0.135), '#26262c', IRON, 0.3);
      still.shape(new THREE.TorusGeometry(0.086, 0.008, 6, 20), place(x, 0.1, 0.135, Math.PI / 2), '#26262c', IRON, 0.3);
      for (const s of [-1, 1]) still.shape(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), place(x + s * 0.045, 0.37, 0.135), '#b5622e', BRASS, 0.6);
      if (i) still.shape(new THREE.BoxGeometry(0.15, 0.012, 0.022), place(x - 0.1175, 0.392, 0.135), '#b5622e', BRASS, 0.6);
    }
    for (const x of [-0.75, 0.75]) still.shape(new THREE.CylinderGeometry(0.013, 0.013, 0.3, 8), place(x, 0.52, 0.09, 0.3), '#33211c', IRON, 0.2);
    wall.add(mesh(t), mesh(still));
    this.group.add(wall);

    this.boxes = level.junctions.map((j, i) => {
      const at = new THREE.Group();
      at.position.set(j.x, j.y, j.z);
      at.rotation.y = j.yaw;
      const b = new Timber(840 + i);
      const [w, h, deep] = [0.17, 0.21, 0.13];
      b.block([-w, -h, -0.02], [w, h, 0.01], '#2b2a30', IRON);
      for (const s of [-1, 1]) {
        b.block([s * w - 0.012, -h, 0], [s * w + 0.012, h, deep], '#4a4650', IRON);
        b.block([-w, s * h - 0.012, 0], [w, s * h + 0.012, deep], '#4a4650', IRON);
        // The pipe its wires come and go by.
        b.shape(new THREE.CylinderGeometry(0.026, 0.026, 0.42, 12), place(s * 0.08, s * (h + 0.2), 0.05), '#6d5a48', BRASS, 0.35);
        b.shape(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 12), place(s * 0.08, s * (h + 0.03), 0.05), '#8f6330', BRASS, 0.6);
      }
      // Coils and posts, seen once the door is off its catch.
      const [wound, ash] = [new Timber(860 + i), new Timber(865 + i)];
      for (const x of [-0.08, 0.02]) {
        wound.shape(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 14), place(x, 0.02, 0.05), '#b9602e', BRASS, 0.5);
        for (let n = 0; n < 8; n++) wound.shape(new THREE.TorusGeometry(0.035, 0.006, 5, 16), place(x, -0.065 + n * 0.024, 0.05, Math.PI / 2), '#d9803f', BRASS, 0.6);
        // What is left of them: a black stick, and wire hanging off it.
        ash.shape(new THREE.CylinderGeometry(0.012, 0.018, 0.2, 7), place(x, 0.02, 0.05, 0, 0, x * 0.8), '#0c0a0b', WOOD, 0.1);
        for (let n = 0; n < 3; n++) ash.shape(new THREE.TorusGeometry(0.034 + n * 0.008, 0.005, 5, 12, 3.6 - n * 0.5), place(x + 0.01 * n, -0.05 + n * 0.055, 0.06, 1.1 + n * 0.4, n, n * 1.7), '#241512', IRON, 0.2);
        for (const y of [-0.09, 0.13]) b.shape(new THREE.CylinderGeometry(0.043, 0.043, 0.016, 14), place(x, y, 0.05), '#1d1a1e', IRON, 0.2);
      }
      b.shape(new THREE.TorusGeometry(0.05, 0.008, 6, 16, 4.2), place(0.1, -0.05, 0.06, 0.3, 0.4), '#a3412c', WOOD, 0.1);
      const inner = bulb(0.03);
      inner.mesh.position.set(0.1, 0.09, 0.06);
      const d = new Timber(850 + i);
      d.block([0, -h - 0.012, 0], [w * 2 + 0.02, h + 0.012, 0.018], '#5a4f4a', IRON);
      for (const [x, y] of [[0.04, -0.17], [0.04, 0.17], [0.3, -0.17], [0.3, 0.17]] as const) d.shape(new THREE.SphereGeometry(0.011, 8, 6), place(x, y, 0.02), '#a8742f', BRASS, 0.7);
      d.shape(new THREE.TorusGeometry(0.036, 0.009, 8, 18), place(w, 0.12, 0.02), '#a8742f', BRASS, 0.6);
      const door = new THREE.Group();
      door.position.set(-w - 0.01, 0, deep);
      const { mesh: eye, tint } = bulb(0.03);
      eye.position.set(w, 0.12, 0.012);
      const name = new Sign(0.27, 0.09, undefined, 700);
      name.write(NAMES[i]!, (g, wide, high) => {
        g.fillStyle = '#e6d6ab';
        g.fillRect(0, 0, wide, high);
        g.fillStyle = '#2a1a12';
        g.font = `900 ${high * 0.62}px Georgia, serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(NAMES[i]!, wide / 2, high * 0.54, wide * 0.9);
      });
      name.mesh.position.set(w, -0.06, 0.028);
      door.add(mesh(d), eye, name.mesh);
      const [coils, burnt] = [mesh(wound), mesh(ash)];
      burnt.visible = false;
      at.add(mesh(b), coils, burnt, inner.mesh, door);
      this.group.add(at);
      return { door, tint, inside: inner.tint, open: 0, coils, burnt };
    });

    // Above the scrubber's box: a drum of quicklime with a fan in its mouth.
    const lime = level.junctions[SCRUBBER]!;
    const drum = new THREE.Group();
    drum.position.set(lime.x, lime.y + 0.88, lime.z);
    drum.rotation.y = lime.yaw;
    const c = new Timber(870);
    c.shape(new THREE.CylinderGeometry(0.29, 0.29, 0.26, 28, 1, true), place(0, 0, 0.12, Math.PI / 2), '#6d6a62', IRON, 0.4);
    c.shape(new THREE.CircleGeometry(0.28, 28), place(0, 0, 0.03), '#121114', IRON, 0);
    c.shape(new THREE.TorusGeometry(0.29, 0.022, 10, 32), place(0, 0, 0.25), '#a8742f', BRASS, 0.6);
    for (let i = 0; i < 3; i++) c.shape(new THREE.CylinderGeometry(0.007, 0.007, 0.57, 6), place(0, 0, 0.255, 0, 0, (i * Math.PI) / 3), '#26262c', IRON, 0.5);
    const f = new Timber(871);
    for (let i = 0; i < 5; i++) {
      const turn = new THREE.Matrix4().makeRotationZ((i * Math.PI * 2) / 5);
      f.shape(new THREE.BoxGeometry(0.11, 0.21, 0.008), turn.multiply(place(0, 0.14, 0, 0, 0.6)), '#8f7a4a', BRASS, 0.5);
    }
    f.shape(new THREE.SphereGeometry(0.05, 14, 10), place(0, 0, 0), '#8f6330', BRASS, 0.6);
    this.fan.position.z = 0.17;
    this.fan.add(mesh(f));
    drum.add(mesh(c), this.fan);

    // And on the hold's pump, a motor to turn it when nobody will.
    const pump = level.pumps[0]!;
    const drive = new THREE.Group();
    drive.position.set(pump.x, pump.y - 0.1, pump.z);
    drive.rotation.y = pump.yaw;
    const m = new Timber(872);
    m.shape(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 20), place(0.33, -0.12, -0.12, Math.PI / 2), '#33323a', IRON, 0.35);
    for (let i = 0; i < 4; i++) m.shape(new THREE.TorusGeometry(0.104, 0.009, 6, 24), place(0.33, -0.12, -0.19 + i * 0.045), '#a8742f', BRASS, 0.5);
    m.block([0.24, -0.3, -0.2], [0.42, -0.2, -0.04], '#2b2a30', IRON);
    m.beam(new THREE.Vector3(0.17, -0.01, 0), new THREE.Vector3(-0.33, 0.1, 0), new THREE.Vector3(0.1, 0.33, 0), [0.36, 0.012, 0.03], '#3a241a');
    m.beam(new THREE.Vector3(0.17, -0.13, 0), new THREE.Vector3(-0.33, 0.02, 0), new THREE.Vector3(0.02, 0.33, 0), [0.36, 0.012, 0.03], '#3a241a');
    const w = new Timber(873);
    w.shape(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 18), place(0, 0, 0, Math.PI / 2), '#a8742f', BRASS, 0.6);
    w.block([-0.05, -0.008, 0.022], [0.05, 0.008, 0.034], '#2b2a30', IRON);
    this.motor = mesh(w);
    this.motor.position.set(0.33, -0.12, 0.01);
    drive.add(mesh(m), this.motor);
    const sack = new Timber(880);
    const weave = new THREE.BoxGeometry(1, 1, 0.018, 10, 14, 1);
    const at = weave.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const [x, y] = [at.getX(i), 0.5 - at.getY(i)];
      // Gathered where it is held, ragged at the hem, and heavy with water.
      const wide = 0.32 + 0.12 * Math.sin(y * 2.6) + 0.02 * Math.sin(y * 17);
      at.setXYZ(i, x * wide, -y * (0.6 + 0.05 * Math.sin(x * 9)) + 0.02, at.getZ(i) + 0.035 * Math.sin(x * 11 + y * 2) * (0.4 + y) + 0.06 * Math.sin(y * 3.4));
    }
    weave.computeVertexNormals();
    sack.shape(weave, place(0, 0, 0), '#6b5532', [0, 1, 1], 0.12);
    const cut = sack.geometry();
    this.cloths = Array.from({ length: 4 }, () => {
      const cloth = new THREE.Mesh(cut, painted);
      cloth.visible = false;
      this.group.add(cloth);
      return cloth;
    });
    this.group.add(drum, drive);
  }

  /** Hang a sack from the hands of everyone who is beating at a fire. */
  sacks(crew: Player[], doing: (p: Player) => Act | null): void {
    const busy = crew.filter((p) => p.task === 'station' && p.at?.kind === 'blaze' && !p.dead);
    for (const [i, cloth] of this.cloths.entries()) {
      const p = busy[i];
      const [a, b] = (p && doing(p)?.hands) ?? [];
      cloth.visible = !!(a && b);
      if (!p || !a || !b) continue;
      cloth.position.copy(a.at).add(b.at).multiplyScalar(0.5);
      // Trailing behind on the way up, and laid flat out in front as it lands.
      const high = THREE.MathUtils.clamp((cloth.position.y - p.y - 0.42) / 0.72, 0, 1);
      cloth.rotation.set(1.25 - high * 3.1, p.yaw, 0, 'YXZ');
      cloth.layers.enableAll();
    }
  }

  /** `crew` is whoever might be heaving on the main lever. */
  update({ grid }: Sub, crew: Player[], time: number, dt: number): void {
    const heaving = grid.main ? 0 : Math.max(0, ...crew.filter((p) => p.at?.kind === 'main').map((p) => p.work));
    this.up = grid.main ? ease(this.up, 1, 22, dt) : ease(this.up, heaving * 0.9, heaving ? 18 : 14, dt);
    this.main.rotation.x = (1 - this.up) * FALLS.main;
    for (const [i, knife] of this.knives.entries()) {
      const box = grid.boxes[i]!;
      knife.rotation.x = ease(knife.rotation.x, grid.on[i] ? 0 : FALLS.knife, 20, dt);
      const nervous = Math.sin(time * 37 + i) * Math.sin(time * 23) > 0;
      const [tint, bright] = box.broken ? ['#ff2a18', Math.sin(time * 9) > 0 ? 2 : 0.25] : live(grid, i) ? (box.damp > 0.04 && nervous ? ['#ffa320', 2.4] : ['#35ff6a', 1.8]) : ['#1d2a1f', 1];
      this.bulbs[i]!.value.set(tint as string).multiplyScalar(bright as number);
      const there = this.boxes[i]!;
      there.open = ease(there.open, box.broken ? 1 : 0, box.broken ? 9 : 5, dt);
      there.door.rotation.y = -there.open * 1.95 - (there.open > 0.5 ? Math.sin(time * 1.3 + i) * 0.05 : 0) - (box.damp > 0.04 ? Math.abs(Math.sin(time * 41)) * 0.03 : 0);
      there.coils.visible = !box.broken || box.wired;
      there.burnt.visible = !there.coils.visible;
      there.tint.value.copy(this.bulbs[i]!.value);
      // It spits for a while after it has gone, and then only smoulders.
      const arc = box.sparks > 0 ? (nervous ? 9 : 0.4) : 0;
      if (arc) there.inside.value.set('#a8d4ff').multiplyScalar(arc);
      else there.inside.value.set('#ff4a12').multiplyScalar(box.broken ? 0.35 + Math.sin(time * 2.1 + i) * 0.2 : 0.05);
    }
    this.jars.point(grid.charge, dt);
    this.flow.point(Math.max(0.02, Math.min(0.98, 0.5 + (grid.made - grid.drawn) * 0.12)) + Math.sin(time * 19) * 0.004, dt);
    // Bright green when full, and like ditch water when flat.
    this.acid.value.set('#16201a').lerp(FULL, grid.charge ** 0.7).multiplyScalar(0.22 + 0.2 * grid.charge + Math.sin(time * 2.3) * 0.01);
    this.spin = ease(this.spin, live(grid, SCRUBBER) ? 17 : 0, live(grid, SCRUBBER) ? 1.4 : 0.7, dt);
    this.fan.rotation.z -= this.spin * dt;
    if (live(grid, PUMP)) this.motor.rotation.z -= dt * 23;
  }
}
const FULL = new THREE.Color('#5fd68a');

/** A tick's swallow, 0 to 1: two close together, and a rest. The sound goes by it too. */
export const swallow = (time: number): number => { const t = time % 1.9; return Math.max(0, 1 - Math.abs(t - 0.12) / 0.12, 0.7 * (1 - Math.abs(t - 0.5) / 0.12)); };

/** How brightly the lanterns burn for what current there is, 0 to 1. They sag as the jars empty, and stutter when their box is wet. */
export function lampsAt(grid: Grid, time: number): number {
  if (!live(grid, LAMPS)) return 0;
  const starved = grid.made < grid.drawn ? THREE.MathUtils.smoothstep(grid.charge, 0, 0.14) : 1;
  const stutter = grid.boxes[LAMPS]!.damp > 0.04 && Math.sin(time * 31) * Math.sin(time * 19 + 2) > 0.25 ? 0.35 : 1;
  // They dip each time a tick swallows.
  const gulp = grid.leech > 0 ? 1 - swallow(time) * Math.min(0.55, 0.2 + grid.leech * 0.22) : 1;
  return (0.42 + 0.58 * starved) * stutter * gulp;
}
