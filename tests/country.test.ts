import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countryside, HILLS } from '../src/client/scene/country.ts';
import { JUDGES } from '../src/client/score.ts';
import { CITY, LANDMARKS, wet } from '../src/sim/city.ts';

test('there is a hill for each judge, outside the walls and out of the river', () => {
  assert.equal(HILLS.length, JUDGES);
  for (const h of HILLS) assert.ok(Math.hypot(h.x, h.z) > CITY.wall + 100 && !wet(h.x, h.z, 100));
});
test('the country is the same every time, and none of it is in the river, on a landmark or under a crowd', () => {
  const all = countryside();
  assert.deepEqual(all, countryside());
  assert.ok(all.length > 2000 && all.length < 6000, `${all.length}`);
  for (const b of all) {
    assert.ok(!wet(b.x, b.z), `${b.kind} in the river`);
    assert.ok(LANDMARKS.every((m) => Math.hypot(b.x - m.x, b.z - m.z) > m.size));
    assert.ok(HILLS.every((h) => Math.hypot(b.x - h.x, b.z - h.z) > 150));
  }
});
