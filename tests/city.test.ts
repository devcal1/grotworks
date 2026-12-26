import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILDINGS, CITY, riverAt, wet } from '../src/sim/city.ts';

test('Grand Pompington has enough of it to be worth the trip, and some of everything', () => {
  const kinds = new Map<string, number>();
  for (const b of BUILDINGS) kinds.set(b.kind, (kinds.get(b.kind) ?? 0) + 1);
  assert.ok((kinds.get('house') ?? 0) + (kinds.get('terrace') ?? 0) > 3000);
  for (const kind of ['hall', 'tower', 'spire', 'rampart', 'turret', 'tree']) assert.ok((kinds.get(kind) ?? 0) >= 3, `${kinds.get(kind)} of ${kind}`);
  for (const b of BUILDINGS) assert.ok([b.x, b.z, b.turn, b.wide, b.high].every(Number.isFinite) && b.wide > 0 && b.high > 0);
});

test('No building stands in the river, or far outside the walls', () => {
  assert.ok(wet(100, riverAt(100)));
  for (const b of BUILDINGS) {
    assert.ok(!wet(b.x, b.z), `${b.kind} in the river at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}`);
    assert.ok(Math.hypot(b.x, b.z) < CITY.wall * 1.15);
  }
});

test('Every place in the city is within reach of what one bomb knocks down', () => {
  // So that a bomb let go over the city always does something worth seeing.
  for (let x = -900; x <= 900; x += 60) for (let z = -900; z <= 900; z += 60) {
    if (Math.hypot(x, z) > 900) continue;
    assert.ok(BUILDINGS.some((b) => Math.hypot(b.x - x, b.z - z) < 110), `nothing near ${x}, ${z}`);
  }
});
