/** The hunter: drawn by noise, shaken by silence, stopped by rock, and never without warning. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundAt, MARKS, stacks } from '../src/sim/seafloor.ts';
import { type Craft, launch, listen, sendPing } from '../src/sim/craft.ts';
import { Director } from '../src/sim/director.ts';
import { awayFrom, type Hunter, Prowler, shelter } from '../src/sim/hunter.ts';
import { STEP } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const H = TUNING.hunter;
const LOUD = 0.45;
/** A sub hanging in the middle of the road. */
const sub = (mark = 20): Craft => ({ ...launch(), x: MARKS[mark]!.x, z: MARKS[mark]!.z, y: Math.max(...[-24, -12, 0, 12, 24].flatMap((x) => [-24, -12, 0, 12, 24].map((z) => groundAt(MARKS[mark]!.x + x, MARKS[mark]!.z + z)))) + 9, moored: false });
/** Run until something is so, or the time is up. Returns the seconds it took. */
const until = (p: Prowler, c: Craft, noise: number, seconds: number, done: (h: Hunter, hit: boolean) => boolean) => {
  for (let i = 0; i < seconds / STEP; i++) if (done(p.is, !!p.step(c, noise, true))) return i * STEP;
  return Infinity;
};

test('a loud sub is found, hunted and rammed; the call for each comes first, well ahead of the blow', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const [p, c] = [new Prowler(seeded(seed)), sub(15 + seed * 8)];
    let [clock, hunted, warned, rams] = [0, -1, -1, 0];
    let id = 0;
    until(p, c, LOUD, 300, (h, hit) => {
      clock += STEP;
      if (h.call.id !== id) {
        id = h.call.id;
        if (h.call.kind === 'hunting' && hunted < 0) hunted = clock;
        if (h.call.kind === 'charge') warned = clock;
      }
      if (hit) {
        rams++;
        assert.ok(warned > 0 && clock - warned >= H.warnSeconds, `seed ${seed}: ${clock - warned} s of warning`);
        assert.ok(clock - hunted > 20, `seed ${seed}: hunted only ${clock - hunted} s`);
        warned = -1;
      }
      return false;
    });
    assert.ok(rams > 0, `seed ${seed}: never rammed`);
  }
});

test('silence as soon as it hunts always shakes it off without a blow', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const [p, c] = [new Prowler(seeded(seed)), sub(15 + seed * 8)];
    assert.ok(until(p, c, LOUD, 200, (h) => h.mood === 'hunting') < 200);
    // People take a few seconds to reach the engine.
    until(p, c, LOUD, 6, () => false);
    let hits = 0;
    const gone = until(p, c, 0, 150, (h, hit) => { hits += Number(hit); return h.mood === 'away'; });
    assert.equal(hits, 0, `seed ${seed}`);
    assert.ok(gone > 15 && gone < 90, `seed ${seed}: gone in ${gone} s`);
  }
});

test('a quiet sub never draws it, and it stays out of the rock and the hull', () => {
  const quiet = new Prowler(seeded(3));
  until(quiet, sub(), TUNING.noise.idle, 600, () => false);
  assert.equal(quiet.is.mood, 'away');

  const [p, c] = [new Prowler(seeded(4)), sub(60)];
  let deepest = 0;
  until(p, c, LOUD, 200, (h) => {
    if (h.mood !== 'away') deepest = Math.max(deepest, groundAt(h.x, h.z) - h.y);
    if (h.mood !== 'away' && h.act !== 'charge' && h.act !== 'recover') assert.ok(awayFrom(h, c) > 4.5, `${h.act}: ${awayFrom(h, c)}`);
    return false;
  });
  assert.ok(deepest < 1, `${deepest} m into the rock`);
});

test('close rock muffles the sub, and rock in the way hides it from a ping', () => {
  const open = sub(20);
  const rock = stacks()[0]!;
  const tucked = { ...open, x: rock.x + 8, y: rock.top - 10, z: rock.z };
  assert.ok(shelter(tucked) > shelter(open) + 0.1, `${shelter(tucked)}, ${shelter(open)}`);
  // In among a crowd of them is a proper hiding place, and there are several.
  const gaps = stacks().flatMap((a, i) => stacks().slice(i + 1).map((b) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: Math.min(a.top, b.top) - 6 })));
  const holes = gaps.filter((g) => groundAt(g.x, g.z) < g.y - 6 && shelter(g) > 0.4);
  assert.ok(holes.length >= 5, `${holes.length} hiding places`);
  const h = { ...new Prowler(seeded(1)).is, x: open.x + 30, y: open.y, z: open.z, mood: 'hunting' as const };
  assert.ok(sendPing(open, h).shape);
  assert.equal(sendPing({ ...tucked, x: rock.x + 20 }, { ...h, x: rock.x - 25, y: tucked.y, z: rock.z }).shape, null);
  assert.ok(listen(open, h).some((v) => v.kind === 'hunting'), 'and the sonar can tell its mood');
});

test('the director holds leaks back under strain, hurries them after a calm, and spaces visits out', () => {
  const run = (d: Director, seconds: number, mood: Hunter['mood'], leaks: { size: number }[] = []) => {
    for (let i = 0; i < seconds / STEP; i++) d.step(leaks as never, 0, mood, () => 0.5);
  };
  const D = TUNING.director;
  const d = new Director();
  assert.equal(d.welcome, false);
  run(d, D.firstVisit + 1, 'away');
  assert.ok(d.welcome && d.pace > 1);
  run(d, 20, 'hunting', [{ size: 0.8 }, { size: 0.5 }]);
  assert.ok(d.pace < 0.7, `${d.pace}`);
  run(d, D.betweenVisits[0]! - 5, 'away');
  assert.equal(d.welcome, false);
  run(d, 60, 'away');
  assert.ok(d.welcome);
});
