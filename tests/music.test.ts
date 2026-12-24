/** What the music listens to. How it sounds was measured from recordings, not here. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { danger, tempoAt } from '../src/client/music.ts';
import { SUB } from '../src/sim/level.ts';
import { World } from '../src/sim/world.ts';

test('the music is calm when all is well and quickens with every kind of trouble', () => {
  const w = new World();
  const p = w.addPlayer();
  const sub = w.sub();
  const calm = danger(SUB, sub, p);
  assert.ok(calm < 0.05, `${calm}`);
  const leak = { id: 1, room: 0, size: 0.5, fixed: 0, x: 0, y: 0, z: 0, yaw: 0, tilt: 0 };
  const troubles = {
    leaks: danger(SUB, { ...sub, leaks: [leak, leak] }, p),
    water: danger(SUB, { ...sub, levels: SUB.rooms.map((r) => r.floor + 0.8) }, p),
    hunter: danger(SUB, { ...sub, hunter: { ...sub.hunter, mood: 'hunting', x: sub.craft.x, y: sub.craft.y, z: sub.craft.z } }, p),
    air: danger(SUB, { ...sub, air: 0.1 }, p),
    breath: danger(SUB, sub, { ...p, breath: 0.3 }),
  };
  for (const [what, much] of Object.entries(troubles)) {
    assert.ok(much > calm + 0.15 && much <= 1, `${what}: ${much}`);
    assert.ok(tempoAt(much) > tempoAt(calm) + 8);
  }
  assert.equal(danger(SUB, { ...sub, trip: { ...sub.trip, phase: 'dock' }, air: 0 }, p), 0);
});
