/** The rules of water and leaks, run far faster than real time. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Leak, spotOn } from '../src/sim/damage.ts';
import { mountAt } from '../src/sim/hull.ts';
import { LOW, MID, SUB } from '../src/sim/level.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { eyeHeight } from '../src/sim/movement.ts';
import { holdToRepair } from '../src/sim/repair.ts';
import { TUNING } from '../src/tuning.ts';
import { capacity, heightAt, levelOf, surfaceMid, volumeAt } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';
import { besides, seeded } from '../src/bots/crew.ts';

const at = (name: string) => SUB.rooms.findIndex((r) => r.name === name);
const [HELM, HOLD, ENGINE, LOCK, STORES, SONAR, LOFT] = ['helm', 'hold', 'engine', 'lock', 'stores', 'sonar', 'loft'].map(at) as [number, number, number, number, number, number, number];
const quiet = () => Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false });
const total = (w: World) => w.volumes.reduce((a, b) => a + b, 0);
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    each?.();
    w.step();
  }
};

/** Stand a goblin beside a leak, facing it. */
function attend(p: Player, leak: Leak, aside = 0.5) {
  const spots = besides(leak);
  Object.assign(p, aside > 0 ? spots[0] : spots.at(-1), { vx: 0, vz: 0 });
  aim(p, leak);
}
function aim(p: Player, at: { x: number; y: number; z: number }) {
  p.yaw = Math.atan2(-(at.x - p.x), -(at.z - p.z));
  p.pitch = Math.atan2(at.y - p.y - eyeHeight(p.crouched), Math.hypot(at.x - p.x, at.z - p.z));
}
const press = (w: World, p: Player, buttons: number) => w.queueInput(p.id, { seq: p.seq + ++count, buttons, yaw: p.yaw, pitch: p.pitch });
let count = 0;

test('levels and volumes agree in rounded rooms', () => {
  for (const room of SUB.rooms) {
    for (const part of [0, 0.02, 0.3, 0.8, 1]) {
      const volume = capacity(room) * part;
      assert.ok(Math.abs(volumeAt(room, levelOf(room, volume)) - volume) < 1e-6, `${room.name} at ${part}`);
    }
  }
});

test('water in a sloping room lies in its low end, and there is as much of it as before', () => {
  const room = SUB.rooms[HELM]!;
  const slope = { x: 0.14, z: 0 };
  const long = room.x1 - room.x0;
  for (const deep of [0.05, 0.2, 0.6, 1.4, 2.1]) {
    const level = room.floor + deep;
    let sum = 0;
    for (let i = 0; i < 400; i++) sum += Math.max(0, Math.min(room.ceiling, surfaceMid(room, level, slope) + slope.x * ((i + 0.5) / 400 - 0.5) * long) - room.floor) / 400;
    assert.ok(Math.abs(sum - deep) < 0.01, `${deep} became ${sum}`);
  }
  const state = { levels: SUB.rooms.map((r) => r.floor + 0.1), slope };
  assert.equal(heightAt(SUB, state, HELM, room.x0 + 0.2, 0), room.floor, 'dry at the high end');
  assert.ok(heightAt(SUB, state, HELM, room.x1 - 0.2, 0) > room.floor + 0.25, 'deep at the low end');
});

test('the sub leans towards the water in it, and that drags goblins downhill', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: 6, y: MID, z: 1.2, yaw: 0 });
  w.open.fill(false);
  w.volumes[HELM] = 25;
  w.addLeak(spotOn(SUB.panels[1]!, 0.5, 0.5))!.size = 0.3;
  run(w, 25);
  assert.ok(w.slope.x > 0.08, `bow down, ${w.slope.x}`);
  assert.ok(w.slope.z > 0.01, `over to starboard, where it came in, ${w.slope.z}`);
  w.volumes.fill(0);
  w.leaks.length = 0;
  Object.assign(p, { x: 6, y: MID, z: 0.6, vx: 0, vz: 0, down: 0 });
  Object.assign(w.slope, { x: 0.15, z: 0 });
  run(w, 1);
  assert.ok(p.x > 6.05, `${p.x}`);
  run(w, 40);
  assert.ok(Math.abs(w.slope.x) < 0.01, 'level again once dry');
});

test('water let in high up runs down and fills the sub from the bottom', () => {
  const w = quiet();
  w.addPlayer();
  let poured = 0;
  const filled: number[] = [];
  run(w, 700, () => {
    if (poured < 500) {
      w.volumes[LOFT]! += 0.04;
      poured += 0.04;
    }
    for (const [i, level] of w.flooding().levels.entries()) {
      if (level > SUB.rooms[i]!.floor + 0.6 && !filled.includes(i)) filled.push(i);
    }
  });
  const seeped = TUNING.water.seep * SUB.rooms.length * 700;
  assert.ok(total(w) <= poured && total(w) > poured - seeped - 0.01, 'none made or lost');
  assert.deepEqual(filled.slice(0, 2).sort(), [LOCK, STORES].sort(), `order was ${filled.map((i) => SUB.rooms[i]!.name)}`);
  assert.ok(!filled.includes(LOFT) && !filled.includes(SONAR), 'the top deck is the last dry place');
});

test('connected rooms settle level', () => {
  const w = quiet();
  w.addPlayer();
  for (const i of [LOCK, STORES]) w.volumes[i] = capacity(SUB.rooms[i]!);
  w.volumes[HOLD] = 90;
  w.volumes[HELM] = 20;
  run(w, 200);
  // Level across the doorway between them, that is, however the sub leans.
  const door = SUB.hatches[0]!;
  const [aft, fore] = [heightAt(SUB, w.flooding(), HOLD, door.x0, 0), heightAt(SUB, w.flooding(), HELM, door.x1, 0)];
  assert.ok(Math.abs(aft - fore) < 0.07, `${aft} ${fore}`);
  // And then stays put instead of sloshing.
  const before = [...w.volumes];
  run(w, 1);
  assert.ok(w.volumes.every((v, i) => Math.abs(v - before[i]!) < 0.1));
});

test('water forced in below comes up through the ladder holes', () => {
  const w = quiet();
  w.addPlayer();
  for (let i = 0; i < 200; i++) {
    w.volumes[STORES]! += 1;
    run(w, 0.5);
  }
  assert.ok(w.volumes[HELM]! > 5, `${w.volumes}`);
});

test('a shut hatch holds the water back', () => {
  const w = quiet();
  w.addPlayer();
  w.open[2] = false;
  w.volumes[LOCK] = 60;
  run(w, 60);
  // Some of it goes aft through the drains, which have no hatch.
  assert.ok(w.volumes[LOCK]! + w.volumes[ENGINE]! > 58);
  assert.ok(w.volumes[STORES]! < 0.01);
});

/** Where only the hammering matters, no parts are wanted. */
const handy = () => Object.assign(new World({ random: seeded(5), repair: holdToRepair }), { leaking: false, mortal: false });

test('every place that can leak can be reached and mended, by whoever comes', () => {
  for (const panel of SUB.panels) {
    for (const part of [0, 0.5, 1]) for (const up of [0, 1]) {
      const w = handy();
      const p = w.addPlayer();
      const leak = w.addLeak(spotOn(panel, part, up))!;
      const where = `${SUB.rooms[panel.room]!.name} ${leak.x},${leak.y},${leak.z}`;
      assert.ok(besides(leak).length, `no room to stand at ${where}`);
      attend(p, leak);
      run(w, 6, () => press(w, p, BUTTON.use));
      assert.equal(w.leaks.length, 0, `not mended at ${where}`);
      assert.equal(w.patches.length, 1);
    }
  }
});

test('two goblins mend twice as fast', () => {
  const time = (crew: number) => {
    const w = handy();
    const leak = w.addLeak({ ...mountAt(0.6, 1, 1), room: HOLD })!;
    leak.size = 0.4;
    const all = Array.from({ length: crew }, () => w.addPlayer());
    all.forEach((p, i) => attend(p, leak, i ? 0.5 : -0.5));
    let steps = 0;
    while (w.leaks.length && steps++ < 1000) {
      for (const p of all) press(w, p, BUTTON.use);
      w.step();
    }
    return steps;
  };
  assert.ok(Math.abs(time(1) / time(2) - 2) < 0.15);
});

test('a big jet floors whoever walks through it, but not from the side or below', () => {
  const hit = (place: Partial<Player>) => {
    const w = quiet();
    const leak = w.addLeak({ ...mountAt(0.6, 1, 1), room: HOLD })!;
    leak.size = 0.9;
    const p = Object.assign(w.addPlayer(), { x: 0.6, y: MID, z: 3.1 }, place);
    run(w, 0.2, () => press(w, p, place.crouched ? BUTTON.crouch : 0));
    return p.down > 0;
  };
  assert.ok(hit({}));
  assert.ok(!hit({ x: 1.3 }));
  assert.ok(!hit({ crouched: true }));
});

test('deep water lifts a goblin, carries props, and full rooms submerge both', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: -0.6, y: MID, z: 0.9 });
  for (const i of [0, 1]) w.open[i] = false;
  w.volumes[HOLD] = volumeAt(SUB.rooms[HOLD]!, 1.6);
  // Everything under it full, or it would only drain away.
  for (const i of [LOCK, STORES]) w.volumes[i] = capacity(SUB.rooms[i]!);
  w.volumes[ENGINE] = volumeAt(SUB.rooms[ENGINE]!, 1.6);
  run(w, 4, () => press(w, p, 0));
  assert.ok(Math.abs(p.y - (heightAt(SUB, w.flooding(), HOLD, p.x, p.z) - TUNING.goblin.floatDepth)) < 0.05, `floats at ${p.y}`);
  assert.ok(w.loose.filter((l) => l.x > -2 && l.x < 3.8 && l.y > 0 && l.y < 2.3).every((l) => l.afloat && l.y > 0.9));
  w.volumes[HOLD] = capacity(SUB.rooms[HOLD]!);
  run(w, 4, () => press(w, p, BUTTON.jump));
  assert.ok(p.y + eyeHeight(false) < SUB.rooms[HOLD]!.ceiling, 'eyes under water');
  assert.ok(p.y + TUNING.goblin.height <= SUB.rooms[HOLD]!.ceiling + 1e-6);
});

test('hatches open and shut by hand, but not on anyone', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: 2.9, y: MID, z: -0.15 });
  aim(p, { x: 4.05, y: 1.05, z: -0.15 });
  run(w, 1.5, () => press(w, p, BUTTON.use));
  assert.equal(w.open[0], false, 'shut once, although E is still held');
  run(w, 0.2, () => press(w, p, 0));
  run(w, 1, () => press(w, p, BUTTON.use));
  assert.equal(w.open[0], true);
  const other = Object.assign(w.addPlayer(), { x: 4.05, y: 0.12, z: -0.15 });
  run(w, 0.2, () => press(w, p, 0));
  run(w, 2, () => press(w, p, BUTTON.use));
  assert.equal(w.open[0], true, 'waits for whoever stands there');
  assert.ok(other.x > 3.7);
});

test('a hatch cannot be reached through a deck', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: 2.2, y: LOW, z: 0 });
  aim(p, { x: 4.05, y: 1.05, z: 0 });
  run(w, 1.5, () => press(w, p, BUTTON.use));
  assert.ok(w.open.every(Boolean));
});

test('the pump in the hold draws from whichever low room is deepest', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: SUB.pumps[0]!.x, y: MID, z: SUB.pumps[0]!.z - 0.7 });
  w.volumes[ENGINE] = 15;
  w.volumes[LOCK] = 6;
  aim(p, SUB.pumps[0]!);
  run(w, 21 / TUNING.water.pump + 1, () => press(w, p, BUTTON.use));
  assert.ok(total(w) < 0.1, `${w.volumes} left`);
});

test('water finds its way between rooms, even where it is shallower than a doorway is high', () => {
  const w = quiet();
  w.addPlayer();
  for (const i of [LOCK, STORES]) w.volumes[i] = capacity(SUB.rooms[i]!);
  // Lower than the lip, but the lip is a grating.
  w.volumes[HOLD] = volumeAt(SUB.rooms[HOLD]!, MID + 0.1);
  run(w, 8);
  assert.ok(w.volumes[HELM]! > 0.5, `${w.volumes[HELM]}`);

  const shut = quiet();
  shut.addPlayer();
  shut.open[0] = false;
  shut.volumes[HOLD] = volumeAt(SUB.rooms[HOLD]!, MID + 0.1);
  run(shut, 8);
  assert.ok(shut.volumes[HELM]! < 0.01, 'a shut hatch shuts its grating too');
});

test('the drains share water between the engine room and the lock, both ways', () => {
  for (const [from, to] of [[ENGINE, LOCK], [LOCK, ENGINE]] as const) {
    const w = quiet();
    w.addPlayer();
    w.open.fill(false);
    w.volumes[from] = volumeAt(SUB.rooms[from]!, LOW + 1.2);
    const before = total(w);
    run(w, 40);
    assert.ok(w.volumes[to]! > 3, `${w.volumes[to]}`);
    assert.ok(total(w) <= before && total(w) > before - TUNING.water.seep * SUB.rooms.length * 41, 'none made or lost');
  }
});

test('the engine room has a pump of its own, for its own water', () => {
  const w = quiet();
  const pump = SUB.pumps[1]!;
  const p = Object.assign(w.addPlayer(), { x: pump.x - 0.7, y: LOW, z: pump.z });
  w.volumes[ENGINE] = 6;
  aim(p, pump);
  run(w, 6 / TUNING.water.pump + 1, () => press(w, p, BUTTON.use));
  assert.ok(w.volumes[ENGINE]! < 0.1, `${w.volumes} left`);
  assert.ok(w.cranks[1]! > 1 && w.cranks[0] === 0, 'only its own crank turns');
});
