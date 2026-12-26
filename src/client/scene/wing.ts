import * as THREE from 'three/webgpu';
import { lights } from 'three/tsl';
import { ARCH, BERTHS, DOCK, FIELD, GANGWAY, WING } from '../../sim/dock.ts';
import { RACES } from '../../sim/race.ts';
import type { Trip } from '../../sim/voyage.ts';
import type { Assets } from './assets.ts';
import { paintNote } from './dock.ts';
import { Gnome, STANCES, type Stance } from './gnomefolk.ts';
import { fleshMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';
import { DECKS, FLOAT } from '../../sim/ship.ts';
import { Sign, slate } from './signs.ts';
import { Timber, WOOD } from './timber.ts';
import { furled } from './rigging.ts';
import { hullOf, OURS, shipLadders, THEIRS } from './vessel.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

const { z0, z1 } = DOCK;
const { x0, x1, plank, steps, tread, rise } = WING;
const LONG = steps * tread;
/** Our ship alongside, and the gnomes' across the water, bow the other way. */
const OURS_AT = { x: 226, z: z1 + LONG + 0.1 + 4.15 };
const THEIRS_AT = { x: 219, z: 27, size: 0.88 };

/** A slack rope between two places. */
export function rope(into: Timber, a: THREE.Vector3, b: THREE.Vector3, sag: number): void {
  const low = a.clone().lerp(b, 0.5);
  low.y -= sag;
  into.shape(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, low, b), 16, 0.026, 7), new THREE.Matrix4(), '#a08c62', WOOD, 0.4);
}
/** What keeps the crew off a gangplank that is not theirs. */
export function barrier(boards: THREE.Material, at: number): THREE.Mesh {
  const r = new Timber(660);
  for (const y of [0.95, 0.55]) rope(r, v3(at - 0.75, y, z1), v3(at + 0.75, y, z1), 0.16);
  for (const dx of [-0.35, 0, 0.35]) r.block([at + dx - 0.05, 0.52, z1 - 0.012], [at + dx + 0.05, 0.82, z1 + 0.012], '#a8322a');
  return new THREE.Mesh(r.geometry(), boards);
}
/** The lining of an archway through the walls at `middle`, with its corners cut across. */
function lining(t: Timber, middle: number): void {
  const high = ARCH.top;
  for (const z of [ARCH.z0, ARCH.z1]) t.beam(v3(middle, high / 2, z), v3(0, 1, 0), v3(0, 0, 1), [high, 0.1, 0.46], '#7d6246');
  t.beam(v3(middle, high, (ARCH.z0 + ARCH.z1) / 2), v3(0, 0, 1), v3(0, 1, 0), [ARCH.z1 - ARCH.z0 + 0.1, 0.1, 0.46], '#7d6246');
  for (const s of [-1, 1]) t.beam(v3(middle, high - 0.24, (ARCH.z0 + ARCH.z1) / 2 + s * 1.12), v3(0, 1, -s), v3(0, 1, s), [0.72, 0.09, 0.44], '#7d6246');
}

/** The sailing wing of the dock, its board, its gangplank, and the two ships. */
export class Wing {
  readonly group = new THREE.Group();
  private readonly note: Sign;
  private readonly ropes: Record<'dive' | 'race', THREE.Object3D>;
  /** Gnomes about their own ship, and one who has been told to keep an eye on us. */
  private readonly gnomes: { gnome: Gnome; stance: (t: number, i: number) => Stance; yaw: number }[] = [];
  private readonly guard: Gnome;
  private readonly ships: { ship: THREE.Object3D; y: number }[] = [];

  constructor(assets: Assets, boards: THREE.Material, lit: THREE.Light[], tide: number) {
    const t = new Timber(655);
    const arch = { u0: ARCH.z0, u1: ARCH.z1, v0: -0.1, v1: ARCH.top };
    const wide = { wide: [0.22, 0.36] as [number, number], long: [1.4, 3.6] as [number, number] };
    t.planks({ at: v3(0, 0, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), out: v3(0, 1, 0) }, { u0: x0 - 0.3, u1: x1, v0: z0, v1: z1 }, [], '#75604c', wide);
    t.planks({ at: v3(0, 0, z0), u: v3(1, 0, 0), v: v3(0, 1, 0), out: v3(0, 0, 1) }, { u0: x0, u1: x1, v0: 0, v1: 4.3 }, [], '#4f5650', wide);
    t.planks({ at: v3(x1, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(-1, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [arch], '#4c524e', wide);
    t.planks({ at: v3(x0, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(1, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [arch], '#4c524e', wide);
    lining(t, (DOCK.x1 + x0) / 2);
    lining(t, (x1 + FIELD.x0) / 2);

    for (let x = x0 + 0.5; x < x1; x += 1.9) t.beam(v3(x, 4.0, 0), v3(0, -0.09, 1), v3(0, 1, 0), [7.4, 0.22, 0.16], '#4d3f38');
    for (const [z, y] of [[-2.9, 4.2], [z1 - 0.1, 3.7]] as const) t.beam(v3((x0 + x1) / 2, y, z), v3(1, 0, 0), v3(0, 1, 0), [x1 - x0 + 0.3, 0.22, 0.2], '#574840');
    for (let z = z0; z < 1.6; z += 0.36) for (let x = x0; x < x1 - 1; x += 3.6) if (t.random() > 0.12 + Math.max(0, z) * 0.28) t.beam(v3(Math.min(x + 1.75, x1 - 1.75), 4.25 - z * 0.09, z), v3(1, t.random(-0.01, 0.01), 0), v3(0, 1, 0.09), [3.5, 0.05, 0.32], '#443a3a');
    const posts = [x0 + 0.1, 211.6, 216.6, 221.4, plank - 0.75, plank + 0.75, x1 - 0.1];
    for (const x of posts) t.shape(new THREE.CylinderGeometry(0.12, 0.15, 6.7, 12), place(x, 0.35, z1 + 0.02), '#5b4636', WOOD, 0.5);
    for (const [i, x] of posts.entries()) if (i && i !== 5) for (const y of [0.95, 0.55]) rope(t, v3(posts[i - 1]!, y, z1), v3(x, y, z1), 0.2);
    for (const s of [-1, 1]) {
      const x = plank + s * 0.58;
      t.beam(v3(x, GANGWAY + 0.45, z1 + LONG), v3(0, 1, 0), v3(1, 0, 0), [1.3, 0.08, 0.08], '#6b5642');
      rope(t, v3(plank + s * 0.75, 1.0, z1), v3(x, GANGWAY + 1.0, z1 + LONG), 0.12);
      t.beam(v3(x, GANGWAY / 2 - 0.1, z1 + LONG / 2), v3(0, GANGWAY, LONG), v3(1, 0, 0), [Math.hypot(GANGWAY, LONG) + 0.1, 0.09, 0.14], '#5b4636');
    }
    for (let i = 0; i < steps * 2; i++) t.beam(v3(plank, 0.01 + (i * rise) / 2, z1 + 0.12 + i * tread / 2), v3(1, t.random(-0.02, 0.02), 0), v3(0, 1, -rise / tread), [1.14, 0.05, 0.2], i % 5 === 3 ? '#96784f' : '#7a6048');

    const { x } = BERTHS.race;
    t.block([x - 0.95, 0.72, z0], [x + 0.95, 1.86, z0 + 0.03], '#4c5a4c');
    for (const y of [0.7, 1.88]) t.beam(v3(x, y, z0 + 0.03), v3(1, 0, 0), v3(0, 1, 0), [2.0, 0.07, 0.08], '#8a6c4a');
    for (const s of [-1, 1]) t.beam(v3(x + s * 0.97, 1.29, z0 + 0.03), v3(0, 1, 0), v3(0, 0, 1), [1.25, 0.07, 0.08], '#8a6c4a');
    const wood = new THREE.Mesh(t.geometry(), boards);
    wood.castShadow = wood.receiveShadow = true;
    wood.userData.wet = { y: tide + 0.12 };
    this.group.add(wood);

    this.ropes = { dive: barrier(boards, DOCK.plank), race: barrier(boards, plank) };
    this.group.add(this.ropes.dive, this.ropes.race);

    this.note = new Sign(0.72, 0.92, lit);
    const at = BERTHS.race.notes[0]!;
    this.note.mesh.position.set(at.x, at.y + 0.04, at.z + 0.012);
    this.note.mesh.rotation.z = -0.03;
    this.group.add(this.note.mesh);
    // Which way to go, over each side of the archway.
    for (const [words, side, turn] of [['Sailing', DOCK.x1 - 0.06, -1], ['Diving', x0 + 0.06, 1]] as const) {
      const s = new Sign(1.3, 0.42, lit);
      s.mesh.position.set(side, 3.28, 0.5);
      s.mesh.rotation.y = turn * Math.PI / 2;
      s.write(words, (g, w, h) => {
        slate(g, w, h);
        g.font = `bold ${h * 0.5}px Georgia`;
        g.fillText(words, w / 2, h * 0.67);
      });
      this.group.add(s.mesh);
    }

    // The honours, by the cup.
    const honours = new Sign(1.16, 0.92, lit);
    honours.mesh.position.set(221.1, 2.36, z0 + 0.05);
    honours.mesh.rotation.z = 0.012;
    honours.write('won', (g, w, h) => {
      slate(g, w, h);
      g.font = `bold ${h * 0.115}px Georgia`;
      g.fillText('The Lantern Run', w / 2, h * 0.19);
      g.font = `italic ${h * 0.085}px Georgia`;
      for (const [i, line] of ['Three years ago: the gnomes', 'Two years ago: the gnomes', 'Last year: the gnomes', 'This year: the gnomes'].entries()) g.fillText(line, w / 2, h * (0.36 + i * 0.13));
      g.strokeStyle = g.fillStyle = '#e07a5a';
      g.lineWidth = h * 0.014;
      g.beginPath();
      g.moveTo(w * 0.47, h * 0.735);
      g.lineTo(w * 0.82, h * 0.715);
      g.stroke();
      g.font = `bold ${h * 0.11}px Georgia`;
      g.save();
      g.translate(w * 0.62, h * 0.89);
      g.rotate(-0.05);
      g.fillText('US', 0, 0);
      g.restore();
    });
    const rule = new Sign(0.78, 0.26, lit);
    rule.mesh.position.set(228.45, 0.36, -2.055);
    rule.write('gnomes', (g, w, h) => {
      g.fillStyle = '#e9e4d4';
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.fillStyle = '#8c2a22';
      g.font = `bold ${h * 0.36}px Georgia`;
      g.fillText('GNOMES ONLY', w / 2, h * 0.45);
      g.fillStyle = '#33443a';
      g.font = `italic ${h * 0.27}px Georgia`;
      g.fillText('Kindly wipe your feet', w / 2, h * 0.82);
    });
    this.group.add(honours.mesh, rule.mesh);
    const things = new THREE.Mesh(assets.wing.get('wing')!, boards);
    things.castShadow = things.receiveShadow = true;
    const bulbs = new THREE.Mesh(assets.wing.get('glow')!, glowMaterial());
    for (const m of [things, bulbs]) {
      m.position.x = WING.x;
      this.group.add(m);
    }
    const skin = fleshMaterial(assets);
    skin.lightsNode = lights(lit);
    this.guard = new Gnome(assets, 2, skin, ['cup']);
    this.guard.group.position.set(228.1, 0.05, -2.62);
    this.guard.group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.group.add(this.guard.group);

    for (const [look, spot, turn, size] of [[OURS, OURS_AT, 0, 1], [THEIRS, THEIRS_AT, Math.PI, THEIRS_AT.size]] as const) {
      const ship = new THREE.Group();
      ship.add(hullOf(assets, look, boards, { shut: true }), furled(assets, boards, look));
      if (look.patched) ship.add(shipLadders(boards));
      const y = tide - FLOAT * size;
      ship.position.set(spot.x, y, spot.z);
      ship.rotation.y = turn;
      ship.scale.setScalar(size);
      if (look === THEIRS) for (const [i, x, y, z, yaw, stance] of [[0, -8.6, DECKS.wheel, 1.6, Math.PI / 2, STANCES.gloating], [1, 1.6, DECKS.top, 2.6, Math.PI / 2, STANCES.idling], [3, 5.2, DECKS.top, 2.7, 1.2, STANCES.waving], [2, -2.4, DECKS.top, 3.2, 1.9, STANCES.idling]] as const) {
        const gnome = new Gnome(assets, i, skin, ['cup']);
        gnome.group.position.set(x, y, z);
        ship.add(gnome.group);
        this.gnomes.push({ gnome, stance, yaw });
      }
      ship.traverse((o) => { o.userData.wet = { y: tide + 0.25 }; });
      this.group.add(ship);
      this.ships.push({ ship, y });
    }
  }

  /** `eye` is whoever is looking. */
  update(trip: Trip, eye: THREE.Vector3, time: number): void {
    this.ropes.dive.visible = trip.mission !== 'dive';
    this.ropes.race.visible = trip.mission !== 'race';
    const taken = trip.mission === 'race' && trip.job === 0;
    this.note.write(`${taken}`, (g, w, h) => paintNote(g, w, h, RACES[0]!, 0, taken));
    for (const [i, { gnome, stance, yaw }] of this.gnomes.entries()) {
      gnome.pose(stance(time, i));
      gnome.group.rotation.y = -yaw + Math.sin(time * 0.3 + i * 2) * 0.25;
    }
    // Wherever you go, there it is, looking at you over its tea.
    const { x, z } = this.guard.group.position;
    const to = Math.atan2(eye.z - z, eye.x - x);
    const turned = THREE.MathUtils.clamp(to, 0.35, Math.PI - 0.35);
    this.guard.group.rotation.y = -turned;
    this.guard.pose({ ...STANCES.gloating(time, 1), look: THREE.MathUtils.clamp(Math.atan2(Math.sin(to - turned), Math.cos(to - turned)), -0.9, 0.9) });
    for (const [i, { ship, y }] of this.ships.entries()) {
      ship.position.y = y + Math.sin(time * 0.55 + i * 2) * 0.03;
      ship.rotation.x = Math.sin(time * 0.43 + i) * 0.008;
    }
  }
}
