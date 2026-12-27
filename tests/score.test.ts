import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLDS, JUDGES, scoreOf, shown, verdict } from '../src/client/score.ts';
import { bangsOf, type Drop, landing } from '../src/sim/bombs.ts';
import { LANDMARKS } from '../src/sim/city.ts';

/** One that comes down just there. */
const onto = (x: number, z: number, more: Partial<Drop> = {}): Drop => ({ id: 1, kind: 0, at: 10, x, y: 1500, z, vx: 0, vy: 0, vz: 0, seed: 0.37, dud: false, ...more });
const mark = LANDMARKS[0]!;

test('bringing something down is worth more than a street, a street more than a field, and a dud nothing', () => {
  const hit = onto(mark.x, mark.z);
  const down = [{ mark: 0, at: bangsOf(hit)[0]!.at, way: 0, seed: 0.1 }];
  const [best, street, field, dud] = [scoreOf(hit, down), scoreOf(onto(-300, -500), []), scoreOf(onto(5000, 5000), []), scoreOf(onto(0, 0, { kind: 3, dud: true }), [])].map(verdict) as [number, number, number, number];
  assert.ok(best > street && street > field && field > dud, `${best} ${street} ${field} ${dud}`);
  assert.equal(dud, 0);
});
test('every hill has a number from 0 to 10, and somebody else’s landmark counts for nothing', () => {
  for (let i = 0; i < 200; i++) {
    const { marks } = scoreOf(onto(Math.sin(i) * 1500, Math.cos(i * 1.7) * 1500, { kind: i % 4, seed: (i * 0.377) % 1 }), [{ mark: 0, at: 500, way: 0, seed: 0 }]);
    assert.equal(marks.length, JUDGES);
    for (const m of marks) assert.ok(Number.isInteger(m) && m >= 0 && m <= 10);
  }
});
test('cards go up after the bang, come down again, and give way to the next', () => {
  const [a, b] = [onto(0, 400), onto(0, 500, { id: 2, at: 15, seed: 0.8 })];
  const lands = a.at + landing(a).after;
  assert.equal(shown([a], [], lands), null);
  assert.deepEqual(shown([a], [], lands + 3), scoreOf(a, []));
  assert.deepEqual(shown([a, b], [], lands + 8), scoreOf(b, []));
  assert.equal(shown([a], [], lands + HOLDS + 10), null);
});
