import * as THREE from 'three/webgpu';
import { BLOCK, MOUTH } from '../../sim/diving.ts';
import { type SubLevel, LOW, POT, TOP } from '../../sim/level.ts';
import { TUNING } from '../../tuning.ts';
import { keys } from '../keys.ts';
import { Sign } from './signs.ts';
import { IRON, Timber } from './timber.ts';

/** Painted boards that say how to work the thing beside them. */

/** A line is a key and what it does, or just words. */
type Line = [key: string, does: string] | string;
interface Notice {
  title: string;
  lines: Line[];
  /** The middle of its face, and the way it faces: 0 is +Z, a quarter turn is +X. */
  x: number; y: number; z: number; yaw: number;
  wide?: number; high?: number;
  /** How far down the post under it goes, or up if negative. */
  post?: number;
}
const EAST = Math.PI / 2;

/** The boards aboard, each in one of `level.rooms`. */
function aboard(level: SubLevel): (Notice & { room: number })[] {
  const { winch, dump, firebox, flywheel, levers, pegs, harpoons, spares, pumps } = level;
  const helm = level.posts.find((p) => p.kind === 'helm')!;
  const [upper, lower] = pumps as [typeof pumps[0], typeof pumps[0]];
  const pump: Line[] = [['E', 'hold to pump'], 'Green: lifting water', 'Red: sucking air'];
  return [
    { room: 0, title: 'WHEEL', lines: [['E', 'take hold'], ['A D', 'steer'], ['W S', 'speed']], x: helm.x + 1.42, y: 1.5, z: -1.02, yaw: -EAST, post: -0.6 },
    { room: 0, title: 'LOOSE THINGS', lines: [['E', 'pick up'], ['click', 'throw'], 'Wood burns'], x: 4.26, y: 1.08, z: 1.1, yaw: EAST },
    { room: 1, title: 'LEAKS', lines: [['E', 'hold: stuff in rags'], 'Fetch what it wants', 'from the stores, then', ['E', 'hold to hammer']], x: -2.04, y: 1.45, z: -2.2, yaw: EAST, wide: 0.54, high: 0.44 },
    { room: 1, title: 'PUMP', lines: pump, x: upper.x, y: 1.62, z: upper.z + 0.42, yaw: Math.PI, post: 0.7 },
    { room: 1, title: 'WINCH', lines: ['A diver ties the rope', 'to some treasure', ['E', 'hold to wind it in']], x: 3.84, y: 1.5, z: winch.z - 0.68, yaw: -EAST },
    { room: 1, title: 'DO NOT', lines: [['E', 'hold: drops the haul'], 'and up she goes'], x: 3.84, y: 1.83, z: dump.z, yaw: -EAST, wide: 0.44, high: 0.28 },
    { room: 1, title: 'SHORT OF PARTS?', lines: [['E', 'hold: break up the haul']], x: level.pen.x0 - 0.1, y: 0.5, z: (level.pen.z0 + level.pen.z1) / 2, yaw: -EAST, wide: 0.6, high: 0.22 },
    { room: 4, title: 'PARTS', lines: ['Split wood: a plank', 'Torn iron: a plate', 'Burnt box: some wire'], x: level.racks[1]!.x + 0.04, y: LOW + 1.8, z: level.racks[1]!.z, yaw: EAST, wide: 0.62, high: 0.38 },
    { room: 2, title: 'PUMP', lines: pump, x: -2.47, y: LOW + 1.78, z: lower.z, yaw: -EAST },
    { room: 2, title: 'ENGINE', lines: [['E', 'hold: start or stop'], 'Stopped is silent'], x: flywheel.x - 0.12, y: LOW + 1.76, z: 0, yaw: EAST, post: 0.4 },
    { room: 2, title: 'FIREBOX', lines: [['E', 'hold to shovel coal'], ['F', 'hold to rake it out']], x: firebox.x - 0.2, y: firebox.y + 1.1, z: firebox.z, yaw: EAST, post: 0.6 },
    { room: 2, title: 'BALLAST', lines: [['E', 'take hold'], ['W', 'rise'], ['S', 'sink']], x: levers.ballast.x - 0.32, y: LOW + 1.88, z: levers.ballast.z, yaw: EAST, post: 0.3 },
    ...pegs.map((p) => ({ room: 3, title: 'SUIT', lines: [['E', 'hold: on or off'], ['F', 'lantern']] as Line[], x: p.x - 0.22, y: LOW + 1.95, z: p.z, yaw: EAST, high: 0.28 })),
    { room: 3, title: 'WAY OUT', lines: ['In a suit only', ['E', 'climb in and wait']], x: POT.x + POT.radius + 0.06, y: LOW + 2.06, z: POT.z, yaw: EAST, high: 0.28, post: -0.2 },
    { room: 2, title: 'CURRENT', lines: ['Engine fills the jars', 'Not enough for all', 'Crackling? Switch it off'], x: -2.44, y: 1.5, z: 1.2, yaw: -EAST, wide: 0.52 },
    { room: 3, title: 'HARPOONS', lines: ['For things with teeth', ['E', 'take one'], ['click', 'stab, outside']], x: 2.55, y: LOW + 1.7, z: harpoons.z + 0.5, yaw: -EAST, wide: 0.52 },
    { room: 5, title: 'SONAR', lines: [['E', 'take a seat'], ['Space', 'ping'], 'Pings are loud'], x: -6.01, y: TOP + 0.5, z: 0, yaw: EAST },
    { room: 6, title: 'SEND SOMEBODY ELSE', lines: ['The drummer: for what listens', 'The flare: for what likes light', ['E', 'take one, put it in the tube']], x: 7.375, y: TOP + 0.2, z: -1.5, yaw: -EAST, wide: 0.8, high: 0.3 },
    { room: 2, title: 'THE MAIN', lines: [['F', 'hold: shock the hull'], 'Whatever holds her lets go', 'Half the jars, and the dark'], x: -2.44, y: 1.5, z: -3.06, yaw: -EAST, wide: 0.48 },
    { room: 6, title: 'SPARE GOBLINS', lines: ['Die, and you wake here', `${TUNING.spares.seconds} seconds later`], x: spares.x, y: TOP + 1.42, z: spares.z - 0.42, yaw: 0, wide: 0.56, high: 0.28, post: 0.5 },
    // Over every doorway, on both sides.
    ...level.hatches.flatMap((h) => [-1, 1].map((side) => ({
      room: h.rooms[side < 0 ? 0 : 1], title: '', lines: [['E', 'hold: shut or open']] as Line[],
      x: side < 0 ? h.x0 - 0.11 : h.x1 + 0.11, y: h.y1 + 0.19, z: 0, yaw: side * EAST, wide: 0.5, high: 0.13,
    }))),
  ];
}

const OUTSIDE: Notice[] = [
  { title: 'WAY IN', lines: [['E', 'climb in'], ['E', 'or send treasure up']], x: MOUTH.x - 0.86, y: MOUTH.y - 0.5, z: 0, yaw: EAST, wide: 0.7, high: 0.46, post: -0.5 },
  { title: 'ROPE', lines: [['E', 'take the end'], ['E', 'tie it to treasure'], 'then wind the winch'], x: BLOCK.x + 0.5, y: BLOCK.y - 0.32, z: 0, yaw: -EAST, wide: 0.72, high: 0.54, post: -0.6 },
];

const INK = '#2a1a12';

function paint(g: CanvasRenderingContext2D, w: number, h: number, { title, lines }: Notice): void {
  const edge = Math.min(w, h) * 0.05;
  g.fillStyle = '#e6d6ab';
  g.fillRect(0, 0, w, h);
  // Damp has got into it.
  for (let i = 0; i < 9; i++) {
    const [x, y, r] = [((i * 137 + title.length * 61) % 100) / 100 * w, ((i * 71 + title.length * 37) % 100) / 100 * h, h * (0.15 + (i % 4) * 0.09)];
    const stain = g.createRadialGradient(x, y, 0, x, y, r);
    stain.addColorStop(0, 'rgba(110,70,30,0.13)');
    stain.addColorStop(1, 'rgba(110,70,30,0)');
    g.fillStyle = stain;
    g.fillRect(0, 0, w, h);
  }
  g.strokeStyle = '#8d2c1c';
  g.lineWidth = edge * 0.55;
  g.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  g.textBaseline = 'middle';
  let top = edge * 1.8;
  if (title) {
    const tall = (h - edge * 3) / (lines.length + 1.25) * 1.25;
    g.textAlign = 'center';
    g.fillStyle = '#8d2c1c';
    fit(g, title, w - edge * 5, tall * 0.86, '900');
    g.fillText(title, w / 2, top + tall * 0.54);
    top += tall;
  }
  const step = (h - edge * 1.6 - top) / lines.length;
  g.textAlign = 'left';
  for (const [i, line] of lines.entries()) {
    const y = top + step * (i + 0.5);
    const size = Math.min(step * 0.66, h * 0.62);
    if (typeof line === 'string') {
      g.fillStyle = INK;
      fit(g, line, w - edge * 5, size, 'italic 700');
      g.fillText(line, w / 2 - g.measureText(line).width / 2, y);
      continue;
    }
    // The key, drawn as a key, and then what it does.
    const [key, does] = line;
    const around = (s: number) => { g.font = `900 ${s}px Georgia, serif`; return Math.max(s * 1.25, g.measureText(key).width + s * 0.7); };
    const gap = size * 0.4;
    g.font = `700 ${size}px Georgia, serif`;
    const small = Math.min(1, (w - edge * 5) / (around(size * 0.86) + gap + (g.font = `700 ${size}px Georgia, serif`, g.measureText(does).width)));
    const cap = around(size * 0.86 * small);
    g.font = `700 ${size * small}px Georgia, serif`;
    let x = w / 2 - (cap + gap * small + g.measureText(does).width) / 2;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(x, y - size * small * 0.62, cap, size * small * 1.2, size * small * 0.22);
    g.fill();
    g.fillText(does, x + cap + gap * small, y);
    g.fillStyle = '#ffe9b4';
    g.font = `900 ${size * 0.86 * small}px Georgia, serif`;
    x += (cap - g.measureText(key).width) / 2;
    g.fillText(key, x, y);
  }
}

/** Set the font as large as will fit. */
function fit(g: CanvasRenderingContext2D, words: string, wide: number, size: number, style: string): void {
  g.font = `${style} ${size}px Georgia, serif`;
  const most = g.measureText(words).width;
  if (most > wide) g.font = `${style} ${(size * wide) / most}px Georgia, serif`;
}

function board(n: Notice, painted: THREE.Material, lit?: THREE.Light[]): THREE.Group {
  const { wide = 0.48, high = 0.34, post = 0 } = n;
  const group = new THREE.Group();
  const sign = new Sign(wide, high, lit, 900);
  const write = () => {
    const lines = n.lines.map((l): Line => (typeof l === 'string' ? l : [keys.cap(l[0]), l[1]]));
    sign.write(JSON.stringify(lines), (g, w, h) => paint(g, w, h, { ...n, lines }));
  };
  write();
  // They say whichever keys the player has chosen.
  keys.onChange(write);
  const t = new Timber(700 + n.title.length * 13 + Math.round(Math.abs(n.x * 7 + n.z * 11)));
  t.block([-wide / 2 - 0.02, -high / 2 - 0.02, -0.035], [wide / 2 + 0.02, high / 2 + 0.02, -0.004], '#6b5642');
  if (post) t.block([-0.02, post > 0 ? -high / 2 - post : high / 2, -0.05], [0.02, post > 0 ? -high / 2 : high / 2 - post, -0.02], '#33323a', IRON);
  if (n.title) for (const x of [-1, 1]) for (const y of [-1, 1]) t.shape(new THREE.SphereGeometry(0.009, 8, 6), new THREE.Matrix4().setPosition(x * (wide / 2 - 0.02), y * (high / 2 - 0.02), 0.001), '#8f8f96', IRON, 0.8);
  const back = new THREE.Mesh(t.geometry(), painted);
  back.castShadow = back.receiveShadow = true;
  // Clear of the board, no two corners of which are quite level.
  sign.mesh.position.z = 0.012;
  group.add(back, sign.mesh);
  group.position.set(n.x, n.y, n.z);
  group.rotation.y = n.yaw;
  return group;
}

/** `lit` gives the lights of a room. */
export function innerNotices(level: SubLevel, painted: THREE.Material, lit: (room: number) => THREE.Light[]): { group: THREE.Group; room: number }[] {
  return aboard(level).map((n) => ({ group: board(n, painted, lit(n.room)), room: n.room }));
}

export function outerNotices(painted: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  for (const n of OUTSIDE) group.add(board(n, painted));
  group.traverse((o) => { o.userData.wet = { y: -1000 }; });
  return group;
}
