/** What the camera, the dust and the sounds are told has just happened. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Beat, Beats, LANDS } from '../src/client/scene/beats.ts';
import { Kick } from '../src/client/scene/kick.ts';
import { MID, SUB } from '../src/sim/level.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { World } from '../src/sim/world.ts';
import { seeded } from '../src/bots/crew.ts';

function hold() {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false, prowling: false });
  const p = Object.assign(w.addPlayer(), { x: 0, y: MID, z: -1.6, yaw: -Math.PI / 2, pitch: -0.9 });
  const item = w.loose.find((l) => l.kind === 'duck')!;
  for (const l of w.loose) if (l !== item) l.by = BURNT;
  Object.assign(item, { x: 0.75, y: MID, z: -1.6 });
  const beats = new Beats();
  let seq = 0;
  let part = 0;
  const run = (seconds: number, buttons = 0): Beat[] => {
    const all: Beat[] = [];
    const { yaw, pitch } = p;
    for (let i = 0; i < seconds / STEP; i++) {
      w.queueInput(p.id, { seq: ++seq, buttons, yaw, pitch });
      w.step();
      part = (part + STEP / 0.75) % 1;
      all.push(...beats.step(structuredClone(w.sub()), SUB, [structuredClone(p)], () => ({ move: 'hammer', part, hands: [undefined, undefined] }), STEP));
    }
    return all;
  };
  run(0.4);
  return { w, p, run };
}
const kinds = (beats: Beat[]) => beats.map((b) => b.what);

test('nothing happens to somebody standing still', () => {
  assert.deepEqual(hold().run(2), []);
});

test('a jump lands once, and a thing thrown is taken, let go and hits something', () => {
  const { p, run } = hold();
  const jump = [...run(0.1, BUTTON.jump), ...run(1.2)];
  assert.deepEqual(kinds(jump), ['land']);
  assert.ok(jump[0]!.hard > 2 && jump[0]!.who === p.id);
  assert.deepEqual(kinds(run(0.3, BUTTON.use)), ['take']);
  p.pitch = 0;
  run(0.3);
  const thrown = kinds([...run(0.05, BUTTON.throw), ...run(1.5)]);
  assert.equal(thrown[0], 'let');
  assert.ok(thrown.includes('thud'));
});

test('a new leak and a hatch are each noticed once', () => {
  const { w, run } = hold();
  w.addLeak();
  assert.deepEqual(kinds(run(0.5)), ['crack']);
  w.open[0] = !w.open[0];
  assert.deepEqual(kinds(run(0.5)), ['slam']);
});

test('a part taken from the rack, one fitted and salvage broken up are each noticed once', () => {
  const { w, run } = hold();
  w.undersea.rack[1]!--;
  assert.deepEqual(kinds(run(0.3)), ['hang']);
  const leak = w.addLeak()!;
  Object.assign(leak, { needs: 'plate', iron: true });
  run(0.3);
  // What was in somebody's arms goes into the hull, and not up in smoke.
  const plate = w.loose.find((l) => l.kind === 'plate')!;
  plate.by = 1;
  run(0.2);
  leak.needs = null;
  plate.by = BURNT;
  assert.deepEqual(kinds(run(0.3)), ['fit']);
  w.voyage.is.stowed.push(0);
  run(0.2);
  w.voyage.wreck(0);
  assert.deepEqual(kinds(run(0.3)), ['smash']);
});

test('a hammer comes down once in each swing, whatever the frame rate', () => {
  for (const dt of [1 / 144, 1 / 30, 1 / 7]) {
    const { w, p } = hold();
    const beats = new Beats();
    p.task = 'hammer';
    let blows = 0;
    for (let i = 0; i < Math.round(7.5 / dt); i++) {
      const part = ((i * dt) / 0.75) % 1;
      blows += beats.step(w.sub(), SUB, [p], () => ({ move: 'hammer', part, hands: [undefined, undefined] }), dt).filter((b) => b.what === 'blow').length;
    }
    assert.ok(Math.abs(blows - 10) <= 1, `${blows} blows at ${Math.round(1 / dt)} frames a second`);
  }
  assert.ok(LANDS > 0.5);
});

test('going to the other vessel is not a hundred things happening', () => {
  const { w, p } = hold();
  const beats = new Beats();
  beats.step(w.sub(), SUB, [p], () => null, STEP);
  const next = { ...w.sub(), dive: 99, open: w.open.map((o) => !o), loose: w.loose.map((l) => ({ ...l, x: l.x + 5, by: 0 })) };
  assert.deepEqual(beats.step(next, SUB, [p], () => null, STEP), []);
});

test('the camera is pushed, never far, and always comes to rest', () => {
  const kick = new Kick();
  const me = { id: 1, x: 0, y: 0, z: 0 };
  const beat = (what: Beat['what'], hard: number): Beat => ({ what, at: me, hard, who: 1 });
  let most = 0;
  for (let i = 0; i < 600; i++) {
    if (i < 300 && i % 6 === 0) kick.feel([beat('blow', 1), beat('land', 7), beat('slam', 1)], me);
    kick.step(1 / 60);
    const { nod, lean, dip, shove } = kick.eyes;
    most = Math.max(most, Math.abs(nod), Math.abs(lean), Math.abs(dip), Math.abs(shove));
  }
  assert.ok(most > 0.02 && most < 0.35, String(most));
  const { nod, lean, dip, shove } = kick.eyes;
  for (const v of [nod, lean, dip, shove, kick.droop]) assert.ok(Math.abs(v) < 1e-3);
});
