/** The *Flying Fortnight* in plain shapes, until she is given her finished ones: her outside, for the dock and the sky, and her inside. In her own coordinates. */
import * as THREE from 'three/webgpu';
import { type Box } from '../../sim/boxes.ts';
import { CRAWL, DOME, ENGINES, FLOORS, middleAt, PLANE, RACKS, sideAt, SIGHT, SPAN, thickAt, TUNNEL, WALLS, WHEEL } from '../../sim/plane.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const HERE = new THREE.Matrix4();
/** The nose is all glass forward of this. */
const GLASS = 8.7;
const PATCHES = ['#6f6a4a', '#7a6b48', '#5f6547', '#80714f', '#6a5b40', '#74704f', '#8a5f3f'];
const LINING = ['#7b6a55', '#75644f', '#6d6350', '#82705a'];

/** A curved sheet over a square of numbers, facing away from `from`, or towards it. */
function sheet(nu: number, nv: number, at: (u: number, v: number) => THREE.Vector3, from: THREE.Vector3, towards = false): THREE.BufferGeometry {
  const [position, uv, index]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const p = at(i / nu, j / nv);
    position.push(p.x, p.y, p.z);
    uv.push(p.x, Math.abs(p.z) > Math.abs(p.y) ? p.y : p.z);
  }
  const [o, a, b, c] = [at(0.5, 0.5), at(0.51, 0.5), at(0.5, 0.51), v3(0, 0, 0)];
  const flip = (c.crossVectors(a.sub(o), b.sub(o)).dot(o.clone().sub(from)) < 0) !== towards;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const [p, q, r, s] = [i * (nv + 1) + j, (i + 1) * (nv + 1) + j, i * (nv + 1) + j + 1, (i + 1) * (nv + 1) + j + 1];
    index.push(...(flip ? [p, r, q, q, r, s] : [p, q, r, q, s, r]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A place on her body: this far along, and this far round from starboard over the top. */
const round = (x: number, a: number, share: number) => v3(x, middleAt(x) + Math.sin(a) * thickAt(x) * share, Math.cos(a) * thickAt(x) * share);
const cuts = (from: number, to: number, step: number, ...also: number[]) =>
  [...new Set([...Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + ((to - from) * i) / Math.round((to - from) / step)), ...also])].sort((a, b) => a - b).filter((n, i, all) => !i || n - all[i - 1]! > 0.02);

/** The gap in her belly that the bomb doors fill: how far along, half how wide, how high its edges are, and how far round from the bottom. */
const WIDE = (40 * Math.PI) / 180;
export const BAY = { x0: WALLS.works[1], x1: WALLS.fore[0], half: Math.sin(WIDE) * SPAN.thick, y: -Math.cos(WIDE) * SPAN.thick };

/** Her body's skin in patches, with ways through it into the wings and up into the bubble. */
function skin(t: Timber, share: number, colours: string[], towards: boolean): void {
  const r = SPAN.thick * share;
  const [low, high] = [Math.asin(FLOORS.wing / r), Math.asin(CRAWL.top / r)];
  const lid = Math.asin(0.6 / r);
  const xs = cuts(SPAN.aft + 0.01, GLASS, 1.35, CRAWL.x0, CRAWL.x1, DOME.x - 0.6, DOME.x + 0.6, BAY.x0, BAY.x1);
  const ways = cuts(-Math.PI / 2, Math.PI * 1.5, Math.PI / 9, low, high, Math.PI - low, Math.PI - high, Math.PI / 2 - lid, Math.PI / 2 + lid);
  for (const [i, x] of xs.slice(0, -1).entries()) for (const [j, a] of ways.slice(0, -1).entries()) {
    const [x1, a1] = [xs[i + 1]!, ways[j + 1]!];
    const [mx, ma] = [(x + x1) / 2, (a + a1) / 2];
    if (mx > CRAWL.x0 && mx < CRAWL.x1 && ((ma > low && ma < high) || (ma > Math.PI - high && ma < Math.PI - low))) continue;
    if (mx > BAY.x0 && mx < BAY.x1 && Math.abs(Math.atan2(Math.cos(ma), -Math.sin(ma))) < WIDE - 0.01) continue;
    if (Math.abs(mx - DOME.x) < 0.6 && Math.abs(ma - Math.PI / 2) < lid) continue;
    t.shape(sheet(3, 3, (u, v) => round(x + (x1 - x) * u, a + (a1 - a) * v, share), v3(mx, middleAt(mx), 0), towards), HERE, colours[Math.floor(t.random(0, colours.length))]!, WOOD, 0.25);
  }
}

/** One of a pair of doors along the bottom of her, about its hinge. */
export function bayDoor(side: number): THREE.BufferGeometry {
  const t = new Timber(841 + side);
  const hinge = new THREE.Matrix4().makeTranslation(0, -BAY.y, -side * BAY.half);
  const xs = cuts(BAY.x0 + 0.02, BAY.x1 - 0.02, 1.35);
  for (const [i, x] of xs.slice(0, -1).entries()) for (const k of [0, 1]) {
    const from = -Math.PI / 2 + side * WIDE * (k / 2);
    t.shape(sheet(3, 3, (u, v) => round(x + (xs[i + 1]! - x) * u, from + side * (WIDE / 2 - 0.003) * v, 1), v3(1.5, 0, 0)), hinge, PATCHES[Math.floor(t.random(0, PATCHES.length))]!, WOOD, 0.25);
  }
  // Boards inside, to stand on while it is shut.
  const [a, b] = [Math.min(side * 0.005, side * (BAY.half - 0.02)) - side * BAY.half, Math.max(side * 0.005, side * (BAY.half - 0.02)) - side * BAY.half];
  for (const [i, x] of cuts(BAY.x0 + 0.02, BAY.x1 - 0.02, 0.3).entries()) {
    const next = cuts(BAY.x0 + 0.02, BAY.x1 - 0.02, 0.3)[i + 1];
    if (next !== undefined) t.block([x + 0.006, -1.56 - BAY.y, a], [next - 0.006, -1.52 - BAY.y, b], '#6b5c4a');
  }
  for (const x of [BAY.x0 + 0.5, 1.45, BAY.x1 - 0.5]) t.block([x - 0.06, -1.6 - BAY.y, a], [x + 0.06, -1.555 - BAY.y, b], '#4a4a52', IRON);
  return t.geometry();
}

/** Ribs. Those over the bomb doors stop short of them. */
const hoop = (t: Timber, x: number, share: number, thick: number, colour: string, finish = WOOD) =>
  t.shape((x > BAY.x0 && x < BAY.x1 ? new THREE.TorusGeometry(thickAt(x) * share, thick, 6, 44, Math.PI * 2 - WIDE * 2).rotateZ(WIDE - Math.PI / 2) : new THREE.TorusGeometry(thickAt(x) * share, thick, 6, 44)).rotateY(Math.PI / 2), place(x, middleAt(x), 0), colour, finish, 0.4);
const pole = (t: Timber, a: THREE.Vector3, b: THREE.Vector3, thick: number, colour: string, finish = IRON) =>
  t.shape(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, thick, 8), HERE, colour, finish, 0.4);

/** How far fore and aft a wing goes at this distance out, and half how thick it is. */
const chord = (z: number) => {
  const part = Math.max(0, z - 1.8) / 11.4;
  return { x0: -1.1 + 2.2 * part, x1: 4.4 - 1.4 * part, thick: 0.7 * (z < 10 ? 1 : 1 - 0.6 * ((z - 10) / 3.2) ** 2) };
};
const onWing = (side: number, z: number, along: number, over: number) => {
  const { x0, x1, thick } = chord(z);
  return v3(x0 + (x1 - x0) * along, 1.15 + over * thick * Math.sin(Math.PI * along) ** 0.25, side * z);
};

export interface Airframe { group: THREE.Group; /** Whole engines, which may fall off. */ engines: THREE.Object3D[]; props: THREE.Object3D[]; /** The frames of her turrets, in step with TURRETS. */ cages: THREE.Object3D[] }

/** All of her outside. `props` turn about X, and `night` keeps her glass from shining. */
export function airframe(painted: THREE.Material, night = false): Airframe {
  const group = new THREE.Group();
  const t = new Timber(811);
  skin(t, 1, PATCHES, false);
  for (const side of [-1, 1]) {
    const zs = cuts(1.0, 13.2, 1.4);
    for (const [i, z] of zs.slice(0, -1).entries()) for (const over of [-1, 1]) for (const c of [0, 1 / 3, 2 / 3])
      t.shape(sheet(2, 5, (u, v) => onWing(side, z + (zs[i + 1]! - z) * u, c + v / 3, over), v3(1.6, 1.15, side * (z + 0.7))), HERE, PATCHES[Math.floor(t.random(0, PATCHES.length))]!, WOOD, 0.25);
    t.shape(sheet(8, 1, (u, v) => onWing(side, 13.2, u, v * 2 - 1), v3(2, 1.15, 0)), HERE, PATCHES[0]!, WOOD);
  }
  // Tail: a flat plane each side, and a fin.
  const flat = (points: [number, number][], deep: number) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: deep, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
  for (const s of [-1, 1]) t.shape(flat([[-9.95, 1.3], [-11.2, 5.3], [-13.3, 5.3], [-13.9, 0.78]].map(([x, z]) => [x!, s * z!]), 0.12).rotateX(Math.PI / 2), place(0, 1.05, 0), '#6a5b40', WOOD);
  t.shape(flat([[-9.8, 1.94], [-12.1, 6], [-13.7, 6], [-14.1, 1.7]], 0.14), place(0, 0, -0.07), '#8a5f3f', WOOD);

  // Her wheels, and what holds them.
  for (const [x, z, r] of [[6.9, 0, 0.5], [0.6, -3.2, 0.62], [0.6, 3.2, 0.62]] as const) {
    t.shape(new THREE.CylinderGeometry(r, r, 0.34, 24).rotateX(Math.PI / 2), place(x, -3.2, z), '#2a2726', WOOD, 0.6);
    t.shape(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.38, 14).rotateX(Math.PI / 2), place(x, -3.2, z), '#a8742f', BRASS, 0.6);
    for (const s of [-1, 1]) pole(t, v3(x, -3.2, z + s * 0.24), v3(x + s * 0.3, z ? 0.7 : -1.6, z + s * 0.16), 0.07, '#4a4a52');
  }
  // The nose's frame, and the turrets'.
  for (const x of [GLASS, 9.6, 10.5, 11.3]) hoop(t, x, 0.985, 0.045, '#8a6c4a', BRASS);
  for (let k = 0; k < 8; k++) t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([GLASS, 9.3, 10, 10.7, 11.3, 11.7, 11.93, 11.999].map((x) => round(x, (k * Math.PI) / 4 + 0.2, 0.985))), 18, 0.035, 6), HERE, '#8a6c4a', BRASS, 0.4);
  const ball = (x: number, y: number, r: number, start: number, long: number) => {
    const t = new Timber(814);
    for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3]) t.shape(new THREE.TorusGeometry(r, 0.03, 6, 30, long).rotateZ(start).rotateY(turn), place(x, y, 0), '#8a6c4a', BRASS, 0.4);
    t.shape(new THREE.TorusGeometry(r, 0.05, 6, 30).rotateX(Math.PI / 2), place(x, y, 0), '#4a4a52', IRON, 0.4);
    const cage = new THREE.Mesh(t.geometry(), painted);
    cage.castShadow = cage.receiveShadow = true;
    return cage;
  };
  const cages = [ball(DOME.x, 1.95, 0.7, 0, Math.PI), ball(-6.2, -1.93, 0.62, Math.PI, Math.PI), ball(-14, 0.95, 0.74, 0, Math.PI * 2)];
  const wood = new THREE.Mesh(t.geometry(), painted);
  wood.castShadow = wood.receiveShadow = true;

  const glass = new THREE.MeshBasicNodeMaterial({ color: night ? '#27304a' : '#a9c6cf', transparent: true, opacity: night ? 0.35 : 0.09, depthWrite: false, side: THREE.DoubleSide });
  const panes = [
    new THREE.Mesh(sheet(16, 32, (u, v) => round(GLASS + (11.99 - GLASS) * u, v * Math.PI * 2, 0.975), v3(9, 0, 0)), glass),
    ...([[DOME.x, 1.95, 0.69], [-6.2, -1.93, 0.61], [-14, 0.95, 0.73]] as const).map(([x, y, r]) => new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16).translate(x, y, 0), glass)),
  ];

  const p = new Timber(812);
  p.shape(new THREE.SphereGeometry(0.2, 16, 12).scale(1.5, 1, 1), HERE, '#a8742f', BRASS, 0.6);
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    p.beam(v3(0, Math.sin(a) * 0.85, Math.cos(a) * 0.85), v3(0, Math.sin(a), Math.cos(a)), v3(1, Math.cos(a) * 0.5, -Math.sin(a) * 0.5), [1.6, 0.06, 0.24], '#7d6246');
  }
  const prop = p.geometry();
  const n = new Timber(813);
  // It ends at the wall of the crawlway, or whoever crawled past would find it in the way.
  n.shape(new THREE.CylinderGeometry(0.62, 0.74, 1.35, 18).rotateZ(-Math.PI / 2), place(0.83, 0, 0), '#4c4740', IRON, 0.5);
  n.shape(new THREE.TorusGeometry(0.62, 0.07, 8, 24).rotateY(Math.PI / 2), place(1.5, 0, 0), '#a8742f', BRASS, 0.6);
  // A stovepipe, as there is a fire in there.
  pole(n, v3(-0.5, 0.6, 0), v3(-0.8, 1.35, 0), 0.12, '#2f2d33');
  const nacelle = n.geometry();
  const props: THREE.Object3D[] = [];
  const engines = ENGINES.map(({ x, y, z }, i) => {
    const [whole, body, blades] = [new THREE.Group(), new THREE.Mesh(nacelle, painted), new THREE.Mesh(prop, painted)];
    body.castShadow = body.receiveShadow = true;
    whole.position.set(x, y, z);
    blades.position.x = 1.66;
    blades.rotation.x = i;
    props.push(blades);
    return whole.add(body, blades);
  });
  group.add(wood, ...cages, ...panes, ...engines);
  return { group, engines, props, cages };
}

/** All of her inside but her ladders, her barrel and her lamps. */
export function innards(painted: THREE.Material): THREE.Mesh {
  const t = new Timber(821);
  skin(t, 0.965, LINING, true);
  for (const x of [-12.6, -11.2, -9.8, -8.6, -6.6, -5.7, -3.4, -1.2, 0.4, 2.9, 4.1, 5.9, 7.2, 8.4]) hoop(t, x, 0.94, 0.05, '#5a4a3a');

  // What a gunner takes hold of: two grips on a stalk, and for the one underneath a ring in the floor to look down through.
  const grips = (x: number, y: number, foot: number) => {
    t.shape(new THREE.CylinderGeometry(0.03, 0.045, y - foot, 10), HERE.clone().setPosition(x, (y + foot) / 2, 0), '#4a4a52', IRON, 0.5);
    t.beam(v3(x, y - 0.06, 0), v3(0, 0, 1), v3(0, 1, 0), [0.38, 0.05, 0.05], '#4a4a52', { finish: IRON });
    for (const s of [-1, 1]) t.shape(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 10), HERE.clone().setPosition(x, y, s * 0.17), '#a8742f', BRASS, 0.6);
  };
  t.shape(new THREE.TorusGeometry(0.42, 0.045, 8, 30).rotateX(Math.PI / 2), HERE.clone().setPosition(-6.25, FLOORS.works + 0.02, 0), '#a8742f', BRASS, 0.5);
  t.shape(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 30), HERE.clone().setPosition(-6.25, FLOORS.works + 0.012, 0), '#5d7f8c', IRON, 0.1);
  grips(-6.15, FLOORS.works + 0.67, FLOORS.works);
  grips(-13.2, 0.95, 0.32);

  /** Boards across her, each as wide as she is there. */
  const floor = (x0: number, x1: number, y: number, colour: string) => {
    for (const [i, x] of cuts(x0, x1, 0.3).entries()) {
      const next = cuts(x0, x1, 0.3)[i + 1];
      if (next === undefined) break;
      const half = Math.min(sideAt(x, y), sideAt(next, y));
      if (half > 0.06) t.block([x + 0.006, y - 0.06, -half], [next - 0.006, y, half], colour);
    }
  };
  const across = (b: Box) => b.kind === 'shell' && b.x1 < 100 && b.z1 === -b.z0 && b.y1 < 0;
  const wide = PLANE.boxes.filter((b) => across(b) && b.z1 > 1);
  for (const b of wide) {
    // The bay has doors for a floor, and only sills beside them.
    if (b.x1 - b.x0 < 0.25 && b.y0 === -2.2) continue;
    if (b.x0 === BAY.x0 && b.x1 === BAY.x1) continue;
    const treads = wide.filter((o) => o !== b && o.x0 < b.x1 && o.x1 > b.x0 && o.y1 > b.y1).map((o) => o.x1);
    // Only as much of a step as shows.
    floor(Math.max(b.x0, ...treads), Math.min(b.x1, 11.2), b.y1, b.y1 > -0.5 ? '#80694f' : '#6b5c4a');
  }
  for (const b of PLANE.boxes) if (across(b) && b.z1 < 1 && b.x1 - b.x0 < 0.75) t.block([b.x0, b.y0, b.z0], [b.x1, b.y1, b.z1], '#8a7050');
  for (const x of cuts(WALLS.works[1], WALLS.fore[0], 0.62).slice(0, -1)) t.block([x + 0.01, FLOORS.bay - 0.05, -0.34], [x + 0.61, FLOORS.bay, 0.34], '#96784f');

  // Walls across her, with their doorways left out.
  const wall = ([x0, x1]: readonly [number, number], ways: [low: number, high: number, half: number][]) => {
    const x = (x0 + x1) / 2;
    const disc = new THREE.Shape().absarc(0, middleAt(x), thickAt(x) * 0.968, 0, Math.PI * 2, false);
    for (const [low, high, half] of ways) disc.holes.push(new THREE.Path([[-half, low], [-half, high], [half, high], [half, low]].map(([z, y]) => new THREE.Vector2(z, y))));
    t.shape(new THREE.ExtrudeGeometry(disc, { depth: x1 - x0, bevelEnabled: false, curveSegments: 40 }).rotateY(-Math.PI / 2), place(x1, 0, 0), '#66705f', WOOD, 0.3);
    for (const [low, high, half] of ways) {
      for (const s of [-1, 1]) t.block([x0 - 0.02, low, s * half - 0.035], [x1 + 0.02, high, s * half + 0.035], '#7d6246');
      t.block([x0 - 0.02, high - 0.03, -half], [x1 + 0.02, high + 0.05, half], '#7d6246');
    }
  };
  wall(WALLS.fore, [[FLOORS.flight, 0.9, 0.6]]);
  wall(WALLS.works, [[FLOORS.bay, 0, 0.6], [FLOORS.tunnel, 1.72, TUNNEL]]);
  wall(WALLS.tail, [[FLOORS.tail, 0.8, 0.6]]);

  // The tunnel, open where the ladder comes up, and the crossing.
  for (const [a, b] of [[WALLS.works[1], CRAWL.x0], [CRAWL.x1, 4.23]] as const) {
    floor(a, b, FLOORS.tunnel, '#75644f');
    for (const s of [-1, 1]) t.block([a, FLOORS.tunnel, s * TUNNEL - 0.02], [b, 1.79, s * TUNNEL + 0.02], '#6f7763');
  }
  for (let z = -CRAWL.out; z < CRAWL.out - 0.01; z += 0.4) t.block([CRAWL.x0, FLOORS.wing - 0.08, z + 0.005], [CRAWL.x1, FLOORS.wing, z + 0.395], '#80694f');
  for (const x of [CRAWL.x0 - 0.03, CRAWL.x1]) t.block([x, FLOORS.wing - 0.08, -1.2], [x + 0.03, FLOORS.tunnel, 1.2], '#7d6246');
  for (const s of [-1, 1]) {
    // Inwards as far as her side, which leans in towards the top.
    const from = (y: number) => { const z = Math.sqrt((SPAN.thick * 0.965) ** 2 - y * y) - 0.03; return s > 0 ? [z, CRAWL.out] as const : [-CRAWL.out, -z] as const; };
    const [a, b] = from(CRAWL.top);
    for (const x of [CRAWL.x0 - 0.05, CRAWL.x1]) for (const [k, y] of [FLOORS.wing, 1.01, 1.3].entries()) t.block([x, y, from(y + 0.29)[0]], [x + 0.05, y + 0.29, from(y + 0.29)[1]], k % 2 ? '#6f7763' : '#66705f');
    t.block([CRAWL.x0 - 0.05, CRAWL.top, a], [CRAWL.x1 + 0.05, CRAWL.top + 0.04, b], '#75644f');
    t.block([CRAWL.x0, FLOORS.wing, s > 0 ? b : a - 0.05], [CRAWL.x1, CRAWL.top, s > 0 ? b + 0.05 : a], '#5a4a3a');
    for (let z = 2.2; z < CRAWL.out; z += 1.3) for (const x of [CRAWL.x0 + 0.02, CRAWL.x1 - 0.06]) t.block([x, FLOORS.wing, s * z - 0.03], [x + 0.04, CRAWL.top, s * z + 0.03], '#5a4a3a');
  }
  // Behind the seams of the crawlways, so that no daylight comes through them.
  for (const s of [-1, 1]) {
    const [a, b] = [Math.min(s * 2.1, s * CRAWL.out), Math.max(s * 2.1, s * CRAWL.out)];
    for (const x of [CRAWL.x0 - 0.075, CRAWL.x1 + 0.055]) t.block([x, FLOORS.wing - 0.14, a], [x + 0.02, CRAWL.top + 0.02, b], '#3a2f28');
    t.block([CRAWL.x0 - 0.06, FLOORS.wing - 0.14, a], [CRAWL.x1 + 0.06, FLOORS.wing - 0.1, b], '#3a2f28');
    t.block([CRAWL.x0 - 0.06, CRAWL.top + 0.045, a], [CRAWL.x1 + 0.06, CRAWL.top + 0.065, b], '#3a2f28');
    t.block([CRAWL.x0 - 0.06, FLOORS.wing - 0.14, s * CRAWL.out + (s > 0 ? 0.055 : -0.075)], [CRAWL.x1 + 0.06, CRAWL.top + 0.06, s * CRAWL.out + (s > 0 ? 0.075 : -0.055)], '#3a2f28');
  }
  // Each engine's firebox, in the forward wall of the crawlway.
  for (const { z } of ENGINES) {
    t.block([CRAWL.x1 - 0.05, FLOORS.wing + 0.1, z - 0.3], [CRAWL.x1 + 0.02, FLOORS.wing + 0.62, z + 0.3], '#33323a', IRON);
    t.block([CRAWL.x1 - 0.07, FLOORS.wing + 0.18, z - 0.2], [CRAWL.x1 - 0.04, FLOORS.wing + 0.5, z + 0.2], '#a8742f', BRASS);
  }

  // The racks, and the rail that bombs come along from the works. What is in them is in bombbay.ts.
  for (const { x, side } of RACKS) {
    for (const y of [-0.62, 0.16]) for (const z of [0.76, 1.44]) t.block([x - 0.66, y, side * z - 0.03], [x + 0.66, y + 0.06, side * z + 0.03], '#7d6246');
    for (const dx of [-0.66, 0.6]) t.block([x + dx, -1.0, side * 0.76 - 0.03], [x + dx + 0.06, 0.48, side * 0.76 + 0.03], '#7d6246');
  }
  for (const s of [-1, 1]) {
    t.block([BAY.x0, 0.83, s * 1.12 - 0.035], [BAY.x1, 0.9, s * 1.12 + 0.035], '#4a4a52', IRON);
    // The hatch it comes through.
    t.block([BAY.x0, 0.12, s * 1.12 - 0.42], [BAY.x0 + 0.03, 0.8, s * 1.12 + 0.42], '#3a2f28');
  }
  // Sills round the doors, so that no daylight comes in while they are shut.
  for (const s of [-1, 1]) t.block([BAY.x0, -1.58, s * BAY.half + Math.min(-s * 0.05, s * 0.09)], [BAY.x1, -1.5, s * BAY.half + Math.max(-s * 0.05, s * 0.09)], '#5a4a3a');
  for (const x of [BAY.x0, BAY.x1 - 0.06]) t.block([x, -1.6, -BAY.half], [x + 0.06, -1.5, BAY.half], '#5a4a3a');
  for (const x of [BAY.x0, BAY.x1 - 0.06]) t.block([x, -1.6, -0.3], [x + 0.06, -1.4, 0.3], '#7d6246');
  // Shelves for boards on two walls, and a bin for fuel.
  for (const s of PLANE.stores) if (s.of === 'plank') {
    const wall = s.x > 0 ? WALLS.fore[1] : WALLS.works[0];
    const [a, b] = [Math.min(wall, wall + Math.sign(s.x) * 0.22), Math.max(wall, wall + Math.sign(s.x) * 0.22)];
    for (const z of [s.z - 0.36, s.z + 0.3]) t.block([a, s.y - 0.42, z], [b, s.y - 0.36, z + 0.05], '#4a4a52', IRON);
  } else {
    t.block([s.x - 0.46, FLOORS.works, s.z + 0.24], [s.x + 0.46, FLOORS.works + 0.34, s.z + 0.28], '#7d6246');
    for (const dx of [-0.48, 0.44]) t.block([s.x + dx, FLOORS.works, s.z - 0.3], [s.x + dx + 0.04, FLOORS.works + 0.5, s.z + 0.28], '#7d6246');
  }

  // The pilot's wheel on its stand, the bomb sight, and the bell.
  t.block([WHEEL.x - 0.06, FLOORS.flight, -0.09], [WHEEL.x + 0.06, YOKE.y + 0.05, 0.09], '#7d6246');
  t.block([SIGHT.x - 0.22, FLOORS.nose, -0.28], [SIGHT.x + 0.22, FLOORS.nose + 0.75, 0.28], '#6b5642');
  pole(t, v3(SIGHT.x - 0.16, FLOORS.nose + 1.05, 0), v3(SIGHT.x + 0.12, FLOORS.nose + 0.7, 0), 0.07, '#a8742f', BRASS);
  const { bell } = PLANE;
  t.shape(new THREE.LatheGeometry([[0, 0.12], [0.05, 0.11], [0.075, 0.03], [0.09, -0.06], [0.125, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 18), place(bell.x + 0.02, bell.y, bell.z), '#a8742f', BRASS, 0.6);
  t.block([WALLS.fore[1], bell.y + 0.11, bell.z - 0.03], [bell.x + 0.06, bell.y + 0.16, bell.z + 0.03], '#4a4a52', IRON);
  pole(t, v3(bell.x + 0.02, bell.y - 0.05, bell.z), v3(bell.x + 0.02, bell.y - 0.3, bell.z), 0.012, '#a08c62', WOOD);

  // Where the ladders pass doorways there are only pegs up the posts, so that nobody has to squeeze through the rungs.
  for (const [x, low, high] of [[WALLS.fore[0], FLOORS.flight, 0.9], [WALLS.works[0], FLOORS.works, 0]] as const) for (const s of [-1, 1]) for (let y = low + 0.25; y < high; y += 0.29) {
    pole(t, v3(x, y, s * 0.64), v3(x - 0.12, y, s * 0.64), 0.02, '#96784f', WOOD);
  }
  const mesh = new THREE.Mesh(t.geometry(), painted);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The pilot's wheel, which turns about X. */
export function buildWheel(painted: THREE.Material): THREE.Mesh {
  const t = new Timber(822);
  t.shape(new THREE.TorusGeometry(YOKE.round, 0.03, 8, 26).rotateY(Math.PI / 2), HERE, '#a8742f', BRASS, 0.6);
  for (let k = 0; k < 6; k++) pole(t, v3(0, 0, 0), v3(0, Math.sin((k * Math.PI) / 3) * 0.4, Math.cos((k * Math.PI) / 3) * 0.4), 0.018, '#8f6330', WOOD);
  const mesh = new THREE.Mesh(t.geometry(), painted);
  mesh.position.set(YOKE.x, YOKE.y, 0);
  mesh.castShadow = true;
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
