/** An hour of one leak. In a file of its own because it is the slowest test there is. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUB } from '../src/sim/level.ts';
import { STEP } from '../src/sim/movement.ts';
import { World } from '../src/sim/world.ts';
import { seeded } from '../src/bots/crew.ts';

test('one ignored leak floods the whole sub', () => {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false });
  w.addPlayer();
  w.addLeak();
  const full = () => w.flooding().levels.every((level, i) => level > SUB.rooms[i]!.ceiling - 0.1);
  // Within the hour, and it stays that way.
  for (let i = 0; i < (60 * 60) / STEP && (i % 300 || !full()); i++) w.step();
  for (let i = 0; i < 60 / STEP; i++) w.step();
  for (const [i, level] of w.flooding().levels.entries()) assert.ok(level > SUB.rooms[i]!.ceiling - 0.1, `${SUB.rooms[i]!.name} at ${level}`);
});
