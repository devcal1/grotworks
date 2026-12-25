/** Sounds as numbers. How they sound together was measured with `npm run listen`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, clearness, loudThrough, pitchThrough, PLACES, type Place, placeOf } from '../src/client/acoustics.ts';
import { RATE, STUFF, take } from '../src/client/foley.ts';
import { lengthOf, phrase, type Saying, throatOf } from '../src/client/gibberish.ts';
import { DOCK } from '../src/sim/dock.ts';
import { SUB } from '../src/sim/level.ts';
import { SHIP } from '../src/sim/ship.ts';

const room = (level: typeof SUB | typeof SHIP, name: string) => level.rooms.findIndex((r) => r.name === name);

test('every take is sound, neither silent nor too loud, and starts and ends without a click', () => {
  for (const stuff of STUFF) for (let i = 0; i < 3; i++) {
    const s = take(stuff);
    const peak = s.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    assert.ok(peak > 0.7 && peak <= 0.95, `${stuff} peaks at ${peak}`);
    assert.ok(s.every(Number.isFinite), stuff);
    assert.ok(Math.abs(s[0]!) < 0.01 && Math.abs(s.at(-1)!) < 0.01, `${stuff} clicks`);
    assert.ok(s.length < RATE * 3.2, `${stuff} is ${s.length / RATE} s`);
  }
});

test('places answer as long as they are large, and none louder than another', () => {
  for (const place of Object.keys(PLACES) as Place[]) for (const side of answer(place, 16_000)) {
    const power = side.reduce((sum, v) => sum + v * v, 0);
    assert.ok(Math.abs(power - 1) < 0.01, `${place}: ${power}`);
    const late = side.slice(side.length * 0.8).reduce((sum, v) => sum + v * v, 0);
    assert.ok(late < 0.02, `${place} is cut off: ${late}`);
  }
});

test('ears know what kind of place they are in', () => {
  const mid = (level: typeof SUB | typeof SHIP, name: string) => {
    const r = level.rooms[room(level, name)]!;
    return { x: (r.x0 + r.x1) / 2, y: r.floor + 1, z: 0 };
  };
  assert.equal(placeOf(SUB, mid(SUB, 'engine'), false), 'iron');
  assert.equal(placeOf(SUB, mid(SUB, 'engine'), true), 'deep');
  assert.equal(placeOf(SUB, { x: DOCK.x, y: 1, z: 0 }, false), 'hall');
  assert.equal(placeOf(SHIP, mid(SHIP, 'deck'), false), 'open');
  assert.equal(placeOf(SHIP, { x: 2, y: 11, z: 0 }, false), 'open', 'in the crow\'s nest');
});

test('a hatch shut between two rooms dulls what is heard through it', () => {
  const all = SUB.hatches.map(() => true);
  const helm = room(SUB, 'helm');
  const open = clearness(SUB, all, helm);
  assert.equal(open[helm], 1);
  assert.ok(open.every((c) => c > 0 && c <= 1));
  const next = SUB.hatches.findIndex((h) => h.rooms.includes(helm));
  const beside = SUB.hatches[next]!.rooms.find((r) => r !== helm)!;
  const shut = clearness(SUB, all.map((o, i) => o && i !== next), helm);
  assert.ok(open[beside]! > shut[beside]! * 1.5, `${open[beside]} open, ${shut[beside]} shut`);
  assert.ok(open[beside]! > open[room(SUB, 'engine')]!, 'and further rooms are fainter');
  assert.ok(pitchThrough(1) > 18_000 && pitchThrough(shut[beside]!) < 2500 && loudThrough(1) === 1);
  assert.ok(clearness(SUB, all, -1).every((c) => c === 1), 'nothing is in the way of ears that are nowhere');
});

test('goblins say things of a sensible length, each in its own voice', () => {
  const longest: Record<Saying, number> = { mutter: 2.2, hail: 0.8, look: 0.6, cheer: 1.1, hush: 1, taunt: 1.7, heave: 0.7, yelp: 0.7, panic: 1.4, gasp: 0.4, die: 1.7, grumble: 2.8, throw: 0.3, snore: 2.6 };
  for (const what of Object.keys(longest) as Saying[]) for (let i = 0; i < 50; i++) {
    const said = phrase(what);
    assert.ok(lengthOf(said) <= longest[what], `${what} takes ${lengthOf(said)} s`);
    for (const [k, s] of said.entries()) {
      assert.ok(s.long > 0.05 && s.pitch > 0 && s.to > 0 && s.loud <= 1.3 && s.rasp >= 0 && s.rasp <= 1);
      if (k) assert.ok(s.at >= said[k - 1]!.at + said[k - 1]!.long - 1e-9, `${what} trips over itself`);
    }
  }
  assert.equal(new Set([0, 1, 2, 3].map((look) => throatOf(look).pitch)).size, 4);
});
