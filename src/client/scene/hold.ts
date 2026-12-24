import * as THREE from 'three/webgpu';
import { type SubLevel, MID, THICK } from '../../sim/level.ts';
import { JOBS, SALVAGE, worthOf } from '../../sim/salvage.ts';
import type { Sub } from '../../sim/world.ts';
import { ease } from './goblin.ts';
import { Sign, slate } from './signs.ts';
import { treasureOf } from './treasure.ts';
import { BRASS, IRON, Timber } from './timber.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** What the hold is for: the pen and everything thrown in it, the chute, the winch, the slate, and the red lever. */
export class Hold {
  readonly group = new THREE.Group();
  private readonly drum: THREE.Mesh;
  private readonly lever: THREE.Group;
  private readonly slate: Sign;
  private readonly pieces = new Map<number, { mesh: THREE.Mesh; rest: number; speed: number }>();
  private readonly level: SubLevel;
  private readonly painted: THREE.Material;
  private known = '';

  constructor(level: SubLevel, painted: THREE.Material, lit: THREE.Light[]) {
    this.level = level;
    this.painted = painted;
    const mesh = (t: Timber) => {
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const { pen, winch, dump } = level;
    const t = new Timber(620);
    // The pen: slats between iron-shod posts, open at the top.
    for (const x of [pen.x0, pen.x1]) for (const z of [pen.z0, pen.z1]) {
      t.block([x - 0.05, pen.y0, z - 0.05], [x + 0.05, pen.y1 + 0.08, z + 0.05], '#6b5642');
      t.block([x - 0.06, pen.y1 + 0.06, z - 0.06], [x + 0.06, pen.y1 + 0.1, z + 0.06], '#34333b', IRON);
    }
    for (const y of [0.12, 0.36, 0.6]) {
      for (const z of [pen.z0, pen.z1]) t.beam(new THREE.Vector3((pen.x0 + pen.x1) / 2, pen.y0 + y, z), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), [pen.x1 - pen.x0, 0.04, 0.15], '#8a6c4a');
      t.beam(new THREE.Vector3(pen.x0, pen.y0 + y, (pen.z0 + pen.z1) / 2), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), [pen.z1 - pen.z0, 0.04, 0.15], '#8a6c4a');
    }
    // The chute comes up through the deck in the corner and spits things out over the top.
    const [cx, cz] = [pen.x1 - 0.12, pen.z1 + 0.12];
    const mouth = new THREE.CatmullRomCurve3([[cx, MID - 0.1, cz], [cx, 1.5, cz], [cx - 0.05, 1.95, cz - 0.1], [cx - 0.25, 2.06, cz - 0.42], [cx - 0.42, 1.93, cz - 0.66]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    t.shape(new THREE.TubeGeometry(mouth, 26, 0.17, 14), new THREE.Matrix4(), '#7d5a30', BRASS, 0.35);
    const lip = mouth.getPoint(1);
    const out = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), mouth.getTangent(1));
    t.shape(new THREE.TorusGeometry(0.2, 0.045, 8, 22), new THREE.Matrix4().makeRotationFromQuaternion(out).setPosition(lip), '#a87434', BRASS, 0.7);
    t.shape(new THREE.CircleGeometry(0.17, 18), new THREE.Matrix4().makeRotationFromQuaternion(out).setPosition(lip.clone().addScaledVector(mouth.getTangent(1), -0.03)), '#0c0909', IRON, 0);
    for (const y of [0.45, 1.2]) t.shape(new THREE.TorusGeometry(0.185, 0.03, 8, 20), place(cx, y, cz, Math.PI / 2), '#a87434', BRASS, 0.6);

    // The winch: cheeks bolted to the deck, and the rope going down through it.
    const y = MID + 0.52;
    for (const s of [-1, 1]) {
      t.beam(new THREE.Vector3(winch.x, MID + 0.36, winch.z + s * 0.25), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), [0.72, 0.07, 0.34], '#5f4836');
      t.shape(new THREE.CylinderGeometry(0.08, 0.08, 0.09, 14), place(winch.x, y, winch.z + s * 0.26, Math.PI / 2), '#8f6330', BRASS, 0.6);
    }
    t.block([winch.x - 0.34, MID, winch.z - 0.34], [winch.x + 0.34, MID + 0.06, winch.z + 0.34], '#34333b', IRON);
    t.shape(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), place(winch.x + 0.17, MID + 0.27, winch.z), '#8a7a5c', IRON, 0.5);
    this.group.add(mesh(t));
    const d = new Timber(621);
    d.shape(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 20), place(0, 0, 0, Math.PI / 2), '#8a7a5c', IRON, 0.5);
    for (let i = 0; i < 9; i++) d.shape(new THREE.TorusGeometry(0.18, 0.024, 6, 22), place(0, 0, -0.17 + i * 0.0425), i % 2 ? '#8f8064' : '#776a50', IRON, 0.5);
    for (const s of [-1, 1]) d.shape(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 22), place(0, 0, s * 0.205, Math.PI / 2), '#34333b', IRON, 0.6);
    // Handles on both ends, a quarter turn apart.
    for (const [s, a] of [[1, 0], [-1, Math.PI / 2]] as const) {
      d.beam(new THREE.Vector3(Math.cos(a) * 0.14, Math.sin(a) * 0.14, s * 0.35), new THREE.Vector3(Math.cos(a), Math.sin(a), 0), new THREE.Vector3(0, 0, 1), [0.36, 0.04, 0.06], '#34333b', { finish: IRON });
      d.shape(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), place(Math.cos(a) * 0.29, Math.sin(a) * 0.29, s * 0.45, Math.PI / 2), '#96784f', [0, 0.7, 1], 0.5);
    }
    this.drum = mesh(d);
    this.drum.position.set(winch.x, y, winch.z);

    // The red lever, behind a guard nobody has ever respected.
    const g = new Timber(622);
    g.block([dump.x - 0.02, dump.y - 0.36, dump.z - 0.15], [dump.x + 0.06, dump.y + 0.3, dump.z + 0.15], '#c9a227');
    for (let i = 0; i < 4; i++) g.beam(new THREE.Vector3(dump.x - 0.025, dump.y - 0.27 + i * 0.16, dump.z), new THREE.Vector3(0, 0.55, 1), new THREE.Vector3(1, 0, 0), [0.32, 0.012, 0.055], '#1c181a');
    this.group.add(mesh(g));
    this.lever = new THREE.Group();
    const h = new Timber(623);
    h.shape(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 10), place(0, 0.2, 0), '#5a5860', IRON, 0.6);
    h.shape(new THREE.SphereGeometry(0.07, 16, 12), place(0, 0.43, 0), '#d8281e', [0.1, 0.3, 1], 0.2);
    this.lever.add(mesh(h));
    this.lever.position.set(dump.x - 0.05, dump.y - 0.16, dump.z);

    this.slate = new Sign(0.95, 0.62, lit);
    this.slate.mesh.position.set(level.rooms.find((r) => r.name === 'hold')!.x1 - 0.07, 1.6, 1.78);
    this.slate.mesh.rotation.y = -Math.PI / 2;
    this.group.add(this.drum, this.lever, this.slate.mesh);
  }

  update(sub: Sub, wet: { y: number }, dt: number): void {
    const { trip, craft } = sub;
    this.drum.rotation.z = trip.wound * Math.PI * 2;
    this.lever.rotation.z = ease(this.lever.rotation.z, craft.blown ? 1.9 : 0.25, 9, dt);
    this.chalk(sub);
    this.stack(sub, wet);
    for (const p of this.pieces.values()) {
      if (p.mesh.position.y <= p.rest) continue;
      p.speed += 9 * dt;
      p.mesh.position.y = Math.max(p.rest, p.mesh.position.y - p.speed * dt);
      p.mesh.rotation.x += (p.mesh.position.y - p.rest) * dt * 2;
    }
  }

  /** Pile up what is aboard, in the order it came. */
  private stack({ trip, dive }: Sub, wet: { y: number }): void {
    const key = `${dive}:${trip.stowed}`;
    if (key === this.known) return;
    const fresh = this.known !== '' && this.known.startsWith(`${dive}:`);
    this.known = key;
    const { pen } = this.level;
    for (const [i, p] of this.pieces) if (!trip.stowed.includes(i)) {
      this.group.remove(p.mesh);
      this.pieces.delete(i);
    }
    const lying: { x: number; z: number; r: number; top: number }[] = [];
    for (const [n, i] of trip.stowed.entries()) {
      const heavy = !!SALVAGE[i]!.heavy;
      const [r, tall] = heavy ? [0.36, 0.5] : [0.2, 0.42];
      // Wherever in the pen it would come to rest lowest.
      let best = { x: 0, z: 0, y: Infinity };
      for (let k = 0; k < 24; k++) {
        const x = pen.x0 + r + 0.05 + (((k * 0.618 + n * 0.37) % 1) * (pen.x1 - pen.x0 - r * 2 - 0.1));
        const z = pen.z0 + r + 0.05 + (((k * 0.414 + n * 0.71) % 1) * (pen.z1 - pen.z0 - r * 2 - 0.1));
        const y = lying.reduce((most, l) => (Math.hypot(l.x - x, l.z - z) < (l.r + r) * 0.85 ? Math.max(most, l.top) : most), pen.y0 + 0.02);
        if (y < best.y) best = { x, z, y };
      }
      lying.push({ x: best.x, z: best.z, r, top: best.y + tall * 0.8 });
      const rest = best.y + tall * 0.55;
      if (this.pieces.has(i)) continue;
      const mesh = new THREE.Mesh(treasureOf(i), this.painted);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.wet = wet;
      mesh.scale.setScalar(heavy ? 0.56 : 0.92);
      mesh.position.set(best.x, fresh ? MID + 1.9 - THICK : rest, best.z);
      mesh.rotation.set(Math.sin(i * 3.1) * 0.35, i * 2.1, Math.sin(i * 5.3) * 0.4);
      this.pieces.set(i, { mesh, rest, speed: 1 });
      this.group.add(mesh);
    }
  }

  private chalk({ trip }: Sub): void {
    const job = JOBS[trip.job];
    const done = !!job?.done(trip.stowed);
    this.slate.write(`${trip.job},${trip.stowed}`, (g, w, h) => {
      slate(g, w, h);
      g.font = `italic ${h * 0.12}px Georgia`;
      g.fillText(job ? job.title : 'Whatever you can carry', w / 2, h * 0.24);
      if (done) {
        g.fillStyle = '#9fe08a';
        g.fillText('got it', w / 2, h * 0.39);
        g.fillStyle = '#e9e4d2';
      } else g.fillText(job ? 'not yet' : '', w / 2, h * 0.39);
      g.font = `bold ${h * 0.3}px Georgia`;
      g.fillText(String(worthOf(trip.stowed)), w / 2, h * 0.7);
      g.font = `italic ${h * 0.11}px Georgia`;
      g.fillText(`brass in ${trip.stowed.length} ${trip.stowed.length === 1 ? 'piece' : 'pieces'}`, w / 2, h * 0.85);
    });
  }
}
