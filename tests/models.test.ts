/** Any goblin model, ours or a replacement, must have the bones and movements the game asks for. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TUNING } from '../src/tuning.ts';

interface Gltf {
  nodes: { name: string }[];
  skins?: { joints: number[] }[];
  animations?: { name: string; channels: { target: { node: number } }[] }[];
}

function read(name: string): Gltf {
  const file = readFileSync(`public/models/${name}.glb`);
  return JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
}

const paired = ['ear', 'eartip', 'eye', 'lid', 'arm', 'forearm', 'hand', 'grip', 'thigh', 'shin', 'foot'].flatMap((b) => [`${b}_r`, `${b}_l`]);
const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'carry', ...paired];
const BODY = ['idle', 'walk', 'run', 'crouch', 'creep', 'air', 'sleep', 'knocked', 'rise', 'drowned', 'climb'];
const TASKS = ['carry', 'hammer', 'station', 'choke'];
const HANDS = ['idle', 'run', 'crouch', 'air', ...TASKS].map((c) => `hands-${c}`);

test('every goblin has every bone', () => {
  for (let i = 0; i < TUNING.crew.max; i++) {
    const { nodes, skins } = read(`goblin-${i}`);
    const joints = new Set(skins![0]!.joints.map((j) => nodes[j]!.name));
    assert.deepEqual(BONES.filter((b) => !joints.has(b)), [], `goblin ${i}`);
  }
});

test('every movement exists, and tasks leave the legs alone', () => {
  const { nodes, animations } = read('goblin-moves');
  const clips = new Map(animations!.map((a) => [a.name, a.channels.map((c) => nodes[c.target.node]!.name)]));
  assert.deepEqual([...BODY, ...TASKS, ...HANDS].filter((c) => !clips.has(c)), []);
  for (const task of TASKS) {
    assert.deepEqual(clips.get(task)!.filter((b) => /^(root|hips|thigh|shin|foot)/.test(b)), [], task);
  }
});
