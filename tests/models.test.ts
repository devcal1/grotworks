/** Any goblin model, ours or a replacement, must have the bones and movements the game asks for. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LABOURS, STANCES } from '../src/client/scene/acts.ts';
import { LOOKS } from '../src/client/scene/growth.ts';
import { SIGNS } from '../src/sim/world.ts';
import { FACES, TOPS } from '../src/sim/guise.ts';

interface Gltf {
  nodes: { name: string }[];
  skins?: { joints: number[] }[];
  animations?: { name: string; channels: { target: { node: number } }[] }[];
}

function read(name: string): Gltf {
  const file = readFileSync(`public/models/${name}.glb`);
  return JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
}

const paired = ['brow', 'lip', 'ear', 'eartip', 'eye', 'lid', 'arm', 'forearm', 'hand', 'grip', 'thigh', 'shin', 'foot'].flatMap((b) => [`${b}_r`, `${b}_l`]);
const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'carry', ...paired];
const BODY = ['idle', 'walk', 'run', 'crouch', 'creep', 'air', 'sleep', 'knocked', 'rise', 'drowned', 'climb', 'die', 'tread', 'swim', ...STANCES];
const ARMS = ['carry', 'hammer', 'station', 'choke'];
const SIGNED = SIGNS.map((s) => `sign-${s}`);
const TASKS = [...new Set([...ARMS, ...LABOURS]), 'throw', 'panic', 'cower', ...SIGNED];
const HANDS = ['idle', 'run', 'crouch', 'air', 'swim', 'panic', 'climb', 'shovel', 'throw', ...ARMS, ...SIGNED].map((c) => `hands-${c}`);

test('every goblin has every bone', () => {
  // One skeleton drives a mesh made of pieces from all of these, so their bones must also be in the same order.
  const order = (file: string) => {
    const { nodes, skins } = read(file);
    return skins![0]!.joints.map((j) => nodes[j]!.name);
  };
  const first = order('goblin-0');
  assert.deepEqual(BONES.filter((b) => !first.includes(b)), []);
  for (const file of [...FACES.map((_, i) => `goblin-${i}`), 'goblin-heads', 'goblin-suit']) assert.deepEqual(order(file), first, file);
});

test('every choice at the mirror has something to show', () => {
  const names = (file: string) => new Set(read(file).nodes.map((n) => n.name));
  for (const i of FACES.keys()) for (const part of ['skin', 'cloth', 'kit', 'hands', 'face']) assert.ok(names(`goblin-${i}`).has(part), `goblin ${i} ${part}`);
  const heads = names('goblin-heads');
  for (const { mesh } of TOPS) assert.ok(!mesh || heads.has(mesh) || heads.has(`${mesh}_kit`), mesh);
  for (const part of ['suit', 'suit_kit']) assert.ok(names('goblin-suit').has(part), part);
});

test('every movement exists, and tasks leave the legs alone', () => {
  const { nodes, animations } = read('goblin-moves');
  const clips = new Map(animations!.map((a) => [a.name, a.channels.map((c) => nodes[c.target.node]!.name)]));
  assert.deepEqual([...BODY, ...TASKS, ...HANDS, 'grip', 'flat'].filter((c) => !clips.has(c)), []);
  for (const task of TASKS) {
    assert.deepEqual(clips.get(task)!.filter((b) => /^(root|hips|thigh|shin|foot)/.test(b)), [], task);
  }
});

test('both sailing ships have every part the game draws', () => {
  const has = (file: string, parts: string[]) => {
    const names = new Set(read(file).nodes.map((n) => n.name));
    assert.deepEqual(parts.filter((p) => !names.has(p)), [], file);
  };
  has('ship-ours', ['hull', 'glow', 'shut']);
  has('ship-theirs', ['hull', 'glow']);
  for (const room of ['bottom', 'guns', 'powder', 'cabin']) has(room, ['room']);
  has('tackle', [
    ...['our', 'their'].flatMap((w) => ['yard', 'roll', 'flag', 'helm', 'lid', 'harpoon_gun'].map((p) => `${w}_${p}`)), 'our_gun_0', 'our_gun_1', 'their_gun',
    'carriage', 'rammer', 'harpoon', 'harpoon_coil', 'harpoon_crank', 'line', 'compass_post', 'anchor', 'drum', 'windlass', 'cable', 'cover_0', 'cover_1', 'life_line', 'coaming',
  ]);
});

test('the race has every buoy, bone and gnome the game draws', () => {
  const names = (file: string) => read(file).nodes.map((n) => n.name).sort();
  assert.deepEqual(names('marks'), ['buoy_port', 'buoy_starboard', 'buoy_wreck', 'light'].flatMap((n) => [n, `${n}_glow`]).sort());
  assert.deepEqual(names('wreckage'), ['wreck']);
  assert.deepEqual(names('wing'), ['glow', 'wing']);
  assert.deepEqual(names('gnomes'), [...['body', 'head', 'upper', 'fore'].flatMap((p) => [0, 1, 2, 3].map((i) => `${p}_${i}`)), 'spyglass', 'axe', 'linstock', 'cup', 'needle'].sort());
});

test('the sub\'s wreck and everything that grows has a model', () => {
  const names = (file: string) => read(file).nodes.map((n) => n.name).sort();
  assert.deepEqual(names('hulk'), ['bell', 'hulk', 'lamp', 'life']);
  assert.deepEqual(names('growth'), [...Object.keys(LOOKS), 'nautilus', 'seahorse'].sort());
  assert.deepEqual(names('hunter'), ['arm', 'frill', 'jaw', 'skull', 'trunk']);
  assert.deepEqual(names('giant'), ['eyes', 'fore', 'giant', 'mid', 'near', 'palm', 'tip', 'upper']);
  assert.deepEqual(names('sump'), ['crank', 'glass_0', 'glass_1', 'glass_2', 'glass_3', 'hub', 'life', 'village']);
  assert.deepEqual(names('kettles'), ['hammer', 'life', 'wheel', 'works']);
});
