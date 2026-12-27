/**
 * Rebuilds every model, texture and light bake from its script: npm run art
 * Name some to rebuild only those: npm run art -- props room
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { HULL } from '../src/sim/hull.ts';
import { FIELD, WING } from '../src/sim/dock.ts';
import { HELM, SUB } from '../src/sim/level.ts';
import { LOOT } from '../src/sim/salvage.ts';
import { CRAWL, DOME, ENGINES, FLOORS, middleAt, PLANE, RACKS, SIGHT, SKIN, SPAN, thickAt, TREADS, TUNNEL, WALLS as CROSSWALLS, WHEEL } from '../src/sim/plane.ts';
import { BAY, GLASS } from '../src/client/scene/airshape.ts';
import { BEAMS, DRUMS, HOUSES, WALLS } from '../src/sim/ruins.ts';
import { BELL, groundAt as deepAt } from '../src/sim/seafloor.ts';
import { CHORES, GEYSERS, KETTLES, SUMP } from '../src/sim/sites.ts';
import { BOARDS, BONES, groundAt, WRECK } from '../src/sim/shallows.ts';
import { BLOCK, BULWARK, DECKS, ENDS, FLOAT, HAWSE, KEEL, LADDER, NEST, PINS, PORT, RAIL, SHIP, WIDEST, YARD } from '../src/sim/ship.ts';
import * as deep from '../src/sim/wreck.ts';

const BLENDER = process.env.BLENDER ?? join(homedir(), '.local/opt/blender-5.2.6/blender');
/** What can be built, and how. The two brushes are separate so they can be painted at once. */
const SCRIPTS: Record<string, string[]> = {
  'brush-grain': ['brushes.py', '--', 'brush-grain'],
  'brush-dabs': ['brushes.py', '--', 'brush-dabs'],
  props: ['props.py'],
  room: ['room.py'],
  rigging: ['rigging.py'],
  // One script, once for each of the other rooms.
  ...Object.fromEntries(SUB.rooms.slice(1).map((r) => [r.name, ['cabin.py', '--', r.name]])),
  // The sailing ship: the rooms below her decks, then the outside of ours and of the gnomes', then what moves on them.
  ...Object.fromEntries(SHIP.rooms.slice(0, 4).map((r) => [r.name, ['berth.py', '--', r.name]])),
  'ship-ours': ['ship.py', '--', 'ours'],
  'ship-theirs': ['ship.py', '--', 'theirs'],
  // The aeroplane: her rooms, then all of her that is seen from outside or moves.
  ...Object.fromEntries(['flight', 'bay', 'wings', 'works', 'tail'].map((n) => [`air-${n}`, ['air.py', '--', n]])),
  plane: ['plane.py'],
  // What comes after her: the gnomes' small craft, and the airship.
  flyers: ['flyers.py', '--', 'craft'],
  decorum: ['flyers.py', '--', 'decorum'],
  // And what furnishes the dock's flying wing.
  field: ['field.py'],
  tackle: ['tackle.py'],
  gnomes: ['gnomes.py'],
  // Along the course: the wreck, then the buoys and the light. And what furnishes the dock's sailing wing.
  wreckage: ['wreckage.py'],
  marks: ['marks.py'],
  // Where the sub goes: the ship on the shelf, and what grows and creeps down there.
  hulk: ['hulk.py'],
  // The drowned village, and the works at the Kettles.
  ...Object.fromEntries(['sump', 'kettles'].map((n) => [n, ['sunk.py', '--', n]])),
  growth: ['growth.py'],
  // And what is out there with it: the hunter in pieces, and something much larger.
  ...Object.fromEntries(['hunter', 'giant'].map((n) => [n, ['monsters.py', '--', n]])),
  wing: ['wing.py'],
  // One script, once for each kind of goblin, then for all their hair and hats, and the diving suit.
  ...Object.fromEntries(['0', '1', '2', '3', 'heads', 'suit'].map((n) => [`goblin-${n}`, ['goblin.py', '--', n]])),
  'goblin-moves': ['moves.py'],
};
const names = Object.keys(SCRIPTS);

if (!existsSync(BLENDER)) {
  console.error(`Blender 5.2 not found at ${BLENDER}. Unpack it there, or set BLENDER to its path.`);
  process.exit(1);
}
const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !names.includes(name));
if (unknown.length) {
  console.error(`No script called ${unknown.join(', ')}. There are: ${names.join(', ')}`);
  process.exit(1);
}
const root = resolve(import.meta.dirname, '..');
for (const folder of ['public/models', 'public/textures']) mkdirSync(join(root, folder), { recursive: true });
const level = join(tmpdir(), `grotworks-level-${process.pid}.json`);
writeFileSync(level, JSON.stringify({ hull: HULL, ...HELM, sub: SUB, ship: SHIP, shipSizes: { decks: DECKS, keel: KEEL, rail: RAIL, nest: NEST, bulwark: BULWARK, float: FLOAT, ends: ENDS, widest: WIDEST, port: PORT, pins: PINS, yard: YARD, ladder: LADDER, block: BLOCK, hawse: HAWSE },
  wing: WING, field: FIELD,
  plane: PLANE, planeSizes: { floors: FLOORS, crawl: CRAWL, dome: DOME, engines: ENGINES, racks: RACKS, walls: CROSSWALLS, tunnel: TUNNEL, span: SPAN, bay: BAY, skin: SKIN, glass: GLASS, treads: TREADS, wheel: WHEEL, sight: SIGHT,
    thick: Array.from({ length: 521 }, (_, i) => thickAt(SPAN.aft + i * 0.05)), middle: Array.from({ length: 521 }, (_, i) => middleAt(SPAN.aft + i * 0.05)) },
  // The sand round the wreck, as heights a metre apart, `reach` metres each way from her middle.
  wreck: { ...WRECK, bones: BONES, boards: BOARDS, sand: Array.from({ length: 49 }, (_, i) => Array.from({ length: 49 }, (_, k) => groundAt(WRECK.x + i - 24, WRECK.z + k - 24))), loot: LOOT.race.map(({ x, z }) => [x - WRECK.x, z - WRECK.z]) },
  // The sub's wreck, and the sea floor round it and down the trench, as heights a metre apart from `corner`.
  hulk: { mid: deep.WRECK, ship: deep.SHIP, halves: deep.HALVES, decks: deep.DECKS, spars: deep.SPARS, bell: BELL, corner: [560, 80],
    sand: Array.from({ length: 81 }, (_, i) => Array.from({ length: 101 }, (_, k) => deepAt(560 + i, 80 + k))), loot: LOOT.dive.map(({ x, z }) => [x, z]) },
  sunk: { walls: WALLS, beams: BEAMS, drums: DRUMS, houses: HOUSES, chores: CHORES, geysers: GEYSERS, loot: LOOT.dive.map(({ x, z }) => [x, z]),
    ...Object.fromEntries(Object.entries({ sump: SUMP, kettles: KETTLES }).map(([n, s]) => [n, { mid: s, sand: Array.from({ length: 89 }, (_, i) => Array.from({ length: 89 }, (_, k) => deepAt(s.x + i - 44, s.z + k - 44))) }])) } }));

const build = (name: string) => new Promise<boolean>((done) => {
  const started = performance.now();
  let output = '';
  const blender = spawn(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', join(root, 'art', SCRIPTS[name]![0]!), ...SCRIPTS[name]!.slice(1)], {
    cwd: root, env: { ...process.env, GROTWORKS_LEVEL: level },
  });
  blender.stdout.on('data', (d) => (output += d));
  blender.stderr.on('data', (d) => (output += d));
  blender.on('close', (code) => {
    console.log(`${code === 0 ? 'built' : 'FAILED'}  ${name} (${((performance.now() - started) / 1000).toFixed(0)}s)`);
    console.log(code === 0 ? output.split('\n').filter((line) => line.startsWith('public/')).join('\n') : output);
    done(code === 0);
  });
});
// Three at a time: each bake wants a few gigabytes.
const queue = wanted.length ? [...wanted] : names;
const results: boolean[] = [];
await Promise.all([0, 1, 2].map(async () => {
  for (let name = queue.shift(); name; name = queue.shift()) results.push(await build(name));
}));
process.exit(results.every(Boolean) ? 0 : 1);
