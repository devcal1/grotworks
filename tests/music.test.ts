/** What the music listens to. How it sounds was measured from recordings, not here. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { danger, Leader, type Mood, moodOf, reelAt, tempoAt, type Tune, wildness } from '../src/client/music.ts';
import { SUB } from '../src/sim/level.ts';
import { World } from '../src/sim/world.ts';

test('the music is calm when all is well and quickens with every kind of trouble', () => {
  const w = new World();
  const p = w.addPlayer();
  const sub = w.sub();
  const calm = danger(SUB, sub, p);
  assert.ok(calm < 0.05, `${calm}`);
  const leak = { id: 1, room: 0, size: 0.5, fixed: 0, needs: null, iron: false, rags: 0, x: 0, y: 0, z: 0, yaw: 0, tilt: 0 };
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

const CALM: Mood = { peril: 0.02, shark: 0, boss: false, sea: true, sails: false, storm: 0 };
/** Play some bars, and say which tunes were heard in them, in order. */
const hear = (band: Leader, mood: Partial<Mood>, bars: number) => {
  const heard: Tune[] = [];
  for (let i = 0; i < bars * 4; i++) {
    const tune = band.beat({ ...CALM, ...mood }, i % 4 === 0);
    if (heard.at(-1) !== tune) heard.push(tune);
  }
  return heard;
};

test('the band rests now and then while all is well, and only then', () => {
  assert.deepEqual(hear(new Leader(() => 0.5), {}, 110), ['funk', 'rest', 'funk', 'rest', 'funk']);
  assert.deepEqual(hear(new Leader(() => 0.5), { peril: 0.3 }, 200), ['funk']);
  assert.deepEqual(hear(new Leader(() => 0.5), { sea: false }, 200), ['funk'], 'never at the dock');
  const band = new Leader(() => 0.5);
  hear(band, {}, 40);
  assert.equal(band.tune, 'rest');
  assert.deepEqual(hear(band, { peril: 0.3 }, 1), ['funk'], 'trouble wakes it on the next beat');
});

test('the hunter brings its own tune, and a worse one once it hunts', () => {
  const band = new Leader(() => 0.5);
  hear(band, {}, 40);
  assert.deepEqual(hear(band, { shark: 0.2 }, 1), ['shark'], 'even out of a rest');
  assert.deepEqual(hear(band, { shark: 0.9, boss: true }, 1), ['boss']);
  assert.deepEqual(hear(band, { shark: 0.5 }, 8), ['boss', 'shark'], 'and does not flap back and forth');
  assert.deepEqual(hear(band, {}, 8), ['funk']);

  const w = new World();
  const p = w.addPlayer();
  const sub = w.sub();
  const met = (far: number, mood: 'away' | 'curious' | 'hunting' | 'stalking', self = p) =>
    moodOf(SUB, { ...sub, trip: { ...sub.trip, phase: 'dive' }, hunter: { ...sub.hunter, mood, x: sub.craft.x + far, y: sub.craft.y, z: sub.craft.z } }, self);
  assert.equal(met(10, 'away').shark, 0);
  assert.ok(met(110, 'curious').shark > 0);
  assert.ok(met(20, 'curious').shark > met(60, 'curious').shark + 0.3);
  assert.ok(!met(20, 'curious').boss && met(20, 'hunting').boss);
  const diver = { ...p, out: true, x: sub.craft.x + 60, y: sub.craft.y, z: sub.craft.z };
  assert.ok(met(70, 'stalking', diver).shark > met(70, 'stalking').shark + 0.3, 'a diver hears it by how near it is to them');
});

test('the ship has a shanty, which goes wild with the storm', () => {
  const band = new Leader(() => 0.5);
  assert.deepEqual(hear(band, { sails: true, storm: 0.6 }, 100), ['shanty'], 'no resting in a blow');
  assert.deepEqual(hear(new Leader(() => 0.5), { sails: true }, 80), ['shanty', 'rest', 'shanty'], 'but in a calm');
  assert.deepEqual(hear(band, { sails: true, shark: 0.9, boss: true }, 1), ['boss']);
  assert.deepEqual(hear(band, { sails: true }, 8), ['boss', 'shanty']);
  assert.deepEqual(hear(band, {}, 4), ['funk'], 'and goes back to the sub with them');
  const calm = wildness({ storm: 0.1, peril: 0.02 });
  assert.ok(calm < 0.05 && wildness({ storm: 1, peril: 0.02 }) > 0.8 && wildness({ storm: 0.1, peril: 0.9 }) > 0.5);
  assert.ok(reelAt(1) > reelAt(calm) + 50);

  const w = new World();
  const mood = moodOf(SUB, { ...w.sub(), trip: { ...w.sub().trip, phase: 'dive', mission: 'race' } }, w.addPlayer());
  assert.ok(mood.sails && mood.sea);
});

test('the aeroplane has a march, which gives way to nothing but a rest', () => {
  const heard = hear(new Leader(() => 0.5), { flies: true, peril: 0.5 }, 60);
  assert.equal(heard.at(-1), 'march');
  assert.ok(!heard.includes('shanty') && !heard.includes('shark'));
});
