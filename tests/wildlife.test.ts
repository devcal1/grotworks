/** The open sea, and the things that live in it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch, listen, sendPing } from '../src/sim/craft.ts';
import { Prowler } from '../src/sim/hunter.ts';
import { STEP } from '../src/sim/movement.ts';
import { GRID, groundAt, MARKS, stacks } from '../src/sim/seafloor.ts';
import { living, type Species, Wildlife } from '../src/sim/wildlife.ts';

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const calm = () => new Prowler(seeded(1)).is;
const over = (mark: number, up = 16) => ({ ...launch(), x: MARKS[mark]!.x, z: MARKS[mark]!.z, y: groundAt(MARKS[mark]!.x, MARKS[mark]!.z) + up, moored: false });

test('the sea is open: a sub can leave the road on either side nearly everywhere', () => {
  let [ways, clear] = [0, 0];
  for (const m of MARKS) for (const side of [-1, 1]) {
    ways++;
    const y = groundAt(m.x, m.z) + 40;
    let free = true;
    for (let far = 0; far < 80; far += 2) free &&= groundAt(m.x - m.dz * far * side, m.z + m.dx * far * side) < y;
    clear += Number(free);
  }
  assert.ok(clear / ways > 0.75, `${clear} of ${ways}`);
  assert.ok(stacks().length > 60);
  // And it is shut in at the edges.
  for (const [x, z] of [[GRID.x0 + 4, 0], [300, GRID.z0 + 4]] as const) assert.ok(groundAt(x, z) > 0);
});

test('creatures come, pass close without touching the hull or the rock, and go', () => {
  const met = new Set<Species>();
  for (const mark of [8, 45, 110, 150]) {
    const w = new Wildlife(seeded(mark));
    const c = over(mark);
    const seen = new Map<number, number>();
    let most = 0;
    for (let i = 0; i < 600 / STEP; i++) {
      w.step(c, calm(), []);
      most = Math.max(most, w.all.length);
      for (const a of w.all) {
        met.add(a.species);
        const far = Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z);
        assert.ok(far > 4.5, `${a.species} ${far} m from the sub's middle`);
        assert.ok(a.y > groundAt(a.x, a.z) - 0.5 && a.y < 0, `${a.species} in the rock`);
        seen.set(a.id, Math.min(seen.get(a.id) ?? Infinity, far));
      }
    }
    assert.ok(seen.size >= 8, `${seen.size} in ten minutes`);
    assert.ok([...seen.values()].filter((far) => far < 15).length >= 4, `closest: ${[...seen.values()].map(Math.round)}`);
    assert.ok(most <= 3);
  }
  assert.equal(met.size, 5, [...met].join());
});

test('they flee a ping, and there are none while the hunter is about', () => {
  const w = new Wildlife(seeded(3));
  const c = over(110);
  w.invite('squid', c);
  for (let i = 0; i < 20 / STEP; i++) w.step(c, calm(), []);
  const squid = w.all[0]!;
  const before = Math.hypot(squid.x - c.x, squid.z - c.z);
  c.ping = sendPing(c, undefined, w.all);
  assert.ok(c.ping.life.length >= 1, 'the ping finds it first');
  for (let i = 0; i < 5 / STEP; i++) w.step(c, calm(), []);
  assert.ok(squid.afraid && Math.hypot(squid.x - c.x, squid.z - c.z) > before + 10);
  for (let i = 0; i < 90 / STEP; i++) w.step(c, { ...calm(), mood: 'curious' }, []);
  assert.equal(w.all.length, 0);
});

test('whales can be heard from a quiet sub, and lures burn only in the deep', () => {
  const w = new Wildlife(seeded(5));
  const c = over(110);
  w.invite('whale', c);
  assert.ok(listen(c, undefined, w.all).some((v) => v.kind === 'song'));
  assert.ok(!living(40).some(([kind]) => kind === 'angler') && living(180).some(([kind]) => kind === 'angler'));
});
