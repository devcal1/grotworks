/** The sub's current, what shorts it, and the fires that follow. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smokeLine } from '../src/sim/fire.ts';
import { LOW, MID, SUB } from '../src/sim/level.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { LAMPS, live, PUMP, SCRUBBER, short, SONAR } from '../src/sim/power.ts';
import { volumeAt } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const [HOLD, LOCK, STORES] = [1, 3, 4];
const quiet = (random = seeded(5)) => Object.assign(new World({ random }), { leaking: false, prowling: false, teeming: false, clingy: false });
let seq = 0;
const run = (w: World, seconds: number, buttons: (p: Player) => number = () => 0) => {
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { seq, buttons: buttons(p), yaw: p.yaw, pitch: p.pitch });
    w.step();
  }
};
const facing = (p: Player, x: number, y: number, z: number, at: { x: number; y: number; z: number }) =>
  Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(x - at.x, z - at.z), pitch: Math.atan2(at.y - y - eyeHeight(false), Math.hypot(at.x - x, at.z - z)) });
/** Keep the fire in, so that only the current changes. */
const steaming = (w: World, seconds: number, throttle = 0) => {
  for (let i = 0; i < seconds; i++) {
    Object.assign(w.craft, { fire: 0.7, throttle });
    run(w, 1);
  }
};
const wet = (w: World, room: number, deep: number) => { w.volumes[room] = volumeAt(SUB.rooms[room]!, SUB.rooms[room]!.floor + deep); };

test('everything at once is more than the dynamo makes, and three things are more than it makes under way', () => {
  const w = quiet();
  w.addPlayer();
  const { grid } = w.undersea;
  steaming(w, 5);
  assert.ok(grid.made > grid.drawn, 'idling, it keeps up');
  steaming(w, 2, 0.8);
  assert.ok(grid.made < grid.drawn && grid.main);
  grid.on[PUMP] = true;
  steaming(w, 1);
  assert.ok(grid.made < grid.drawn);
});

test('with the engine stopped the jars run down, the main falls, and holding it puts it back', () => {
  const w = quiet();
  const p = w.addPlayer();
  const { grid } = w.undersea;
  Object.assign(w.craft, { running: false });
  grid.charge = 0.05;
  run(w, 8);
  assert.equal(grid.main, false);
  assert.ok(!w.ping(), 'the sonar is dead');
  assert.deepEqual(w.craft.heard, []);
  const { main, switches } = SUB.board;
  // With nothing in the jars it will not stay up.
  facing(p, -3.3, MID, main.z, main);
  run(w, TUNING.power.resetSeconds + 0.5, () => BUTTON.use);
  assert.equal(grid.main, false);
  assert.equal(grid.trips, 2);
  Object.assign(w.craft, { running: true });
  steaming(w, 12);
  run(w, TUNING.power.resetSeconds + 0.3, () => BUTTON.use);
  assert.equal(grid.main, true);
  // Each switch is its own.
  for (const [i, s] of switches.entries()) {
    const was = grid.on[i];
    facing(p, -3.2, MID, s.z, s);
    run(w, 0.3);
    run(w, 0.3, () => BUTTON.use);
    run(w, 0.2);
    assert.equal(grid.on[i], !was, `switch ${i}`);
  }
});

test('water in a live box shorts it, drops the main and starts a fire; switched off, nothing happens', () => {
  for (const on of [true, false]) {
    const w = quiet(() => 0.3);
    w.addPlayer();
    const { grid, fires } = w.undersea;
    grid.on[PUMP] = on;
    if (on) wet(w, LOCK, 0.75);
    const hold = () => { if (!w.volumes[LOCK] || w.volumes[LOCK]! < volumeAt(SUB.rooms[LOCK]!, LOW + 0.7)) wet(w, LOCK, 0.75); wet(w, STORES, 0); };
    for (let i = 0; i < 3; i++) { hold(); run(w, 1); }
    assert.equal(grid.boxes[PUMP]!.broken, false, 'it crackles first');
    for (let i = 0; i < 4; i++) { hold(); run(w, 1); }
    assert.equal(grid.boxes[PUMP]!.broken, on);
    assert.equal(grid.main, !on);
    assert.equal(fires.all.length, on ? 1 : 0);
  }
});

test('worn wiring crackles by itself, and settles if it is switched off in time', () => {
  for (const off of [true, false]) {
    const w = quiet(() => 0.3);
    w.addPlayer();
    const { grid, fires } = w.undersea;
    grid.boxes[LAMPS]!.frayed = true;
    run(w, TUNING.power.fraying * 0.7);
    assert.ok(grid.boxes[LAMPS]!.damp > 0.5 && !grid.boxes[LAMPS]!.broken);
    if (off) grid.on[LAMPS] = false;
    run(w, TUNING.power.fraying * 0.5);
    assert.equal(grid.boxes[LAMPS]!.broken, !off);
    assert.equal(fires.all.length, off ? 0 : 1);
  }
});

test('a broken box with a new coil in it is mended by hand, once it is dry', () => {
  const w = quiet(() => 0.99);
  const p = w.addPlayer();
  const { grid } = w.undersea;
  short(grid, SCRUBBER);
  grid.boxes[SCRUBBER]!.wired = true;
  grid.main = true;
  assert.ok(!live(grid, SCRUBBER));
  const box = SUB.junctions[SCRUBBER]!;
  facing(p, box.x + 0.8, LOW, box.z, box);
  wet(w, STORES, 0.8);
  run(w, 1, () => BUTTON.use);
  assert.equal(grid.boxes[SCRUBBER]!.fixed, 0);
  w.volumes.fill(0);
  run(w, TUNING.power.sparks);
  facing(p, box.x + 0.8, LOW, box.z, box);
  run(w, TUNING.power.mendSeconds + 0.5, () => BUTTON.use);
  assert.ok(live(grid, SCRUBBER));
  assert.equal(w.tally.get(p.id)!.rewired, 1);
});

test('the motor pumps by itself, slower than a goblin', () => {
  const w = quiet();
  w.addPlayer();
  w.undersea.sparking = false;
  w.undersea.grid.on[PUMP] = true;
  wet(w, LOCK, 1);
  const total = () => w.volumes.reduce((a, b) => a + b, 0);
  const before = total();
  run(w, 10);
  const lifted = before - total();
  assert.ok(lifted > 0.3 * TUNING.water.pump * 10 && lifted < 0.7 * TUNING.water.pump * 10, `${lifted}`);
  assert.ok(w.pumps[0]!.on);
});

test('a fire eats air, fills the room with smoke, and spreads', () => {
  const [w, calm] = [quiet(), quiet()];
  for (const it of [w, calm]) for (let i = 0; i < 4; i++) it.addPlayer();
  // Away from everyone, or they would be knocked about.
  w.undersea.fires.light(0, 0.01, 1.2, 0.3);
  run(w, 60);
  run(calm, 60);
  assert.ok(w.undersea.fires.all.length > 1, 'spread');
  assert.ok(calm.air - w.air > 0.08, `${calm.air} ${w.air}`);
  assert.ok(smokeLine(SUB, w.undersea.fires.smoke, HOLD) < 1.6);
  assert.ok(w.undersea.fires.all.length <= TUNING.fire.most);
});

test('beating, a bucket and rising water each put a fire out', () => {
  const beaten = quiet();
  const p = beaten.addPlayer();
  const { fires } = beaten.undersea;
  const f = fires.light(0, 0.01, 1.2, 0.5)!;
  facing(p, 1.1, MID, 1.2, { ...f, y: 0.4 });
  run(beaten, 6, () => BUTTON.use);
  assert.equal(fires.all.length, 0);
  assert.equal(beaten.tally.get(p.id)!.doused, 1);

  const doused = quiet();
  const q = doused.addPlayer();
  const g = doused.undersea.fires.light(0, 0.01, 1.2, 0.5)!;
  facing(q, 1.3, MID, 1.2, { ...g, y: 0.4 });
  const bucket = doused.loose.find((l) => l.kind === 'bucket')!;
  Object.assign(bucket, { by: q.id, full: true });
  run(doused, 0.3, () => BUTTON.throw);
  assert.equal(doused.undersea.fires.all.length, 0);
  assert.equal(bucket.full, false);
  assert.ok(doused.volumes[HOLD]! > 0, 'and the water is on the deck');

  const flooded = quiet();
  flooded.addPlayer();
  flooded.undersea.sparking = false;
  flooded.undersea.fires.light(0, LOW + 0.01, 1.2, 0.9);
  wet(flooded, LOCK, 0.6);
  run(flooded, 1.5);
  assert.equal(flooded.undersea.fires.all.length, 0);
});

test('smoke chokes whoever stands in it, but not whoever crouches under it or wears a suit', () => {
  const w = quiet();
  const [stands, crouches, suited] = [w.addPlayer(), w.addPlayer(), w.addPlayer()] as [Player, Player, Player];
  for (const [i, p] of [stands, crouches, suited].entries()) Object.assign(p, { x: 0.2 - i * 0.7, y: MID, z: -1.6 });
  suited.suit = 0;
  for (let i = 0; i < TUNING.fire.chokeSeconds + 2; i++) {
    w.undersea.fires.smoke[HOLD] = 0.66;
    run(w, 1, (p) => (p === crouches ? BUTTON.crouch : 0));
  }
  assert.equal(stands.dead, 'smoked');
  assert.equal(crouches.dead, null);
  assert.equal(suited.dead, null);
  assert.ok(w.suits[0]! < 1);
});

test('standing in a fire knocks a goblin away from it', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: 0.3, y: MID, z: 1.2 });
  w.undersea.fires.light(0, 0.01, 1.2, 0.8);
  run(w, 1);
  assert.ok(p.x > 0.8, `${p.x}`);
  assert.ok(p.breath < 1 || w.tally.get(p.id)!.floored === 1);
});

test('no lamps, no sonar and no scrubber are the price of the pump', () => {
  assert.ok(TUNING.power.loads.reduce((a, b) => a + b) > TUNING.power.idle);
  assert.deepEqual([LAMPS, SONAR, SCRUBBER, PUMP], [0, 1, 2, 3]);
  // Every box and every switch can be reached by somebody standing on a deck.
  for (const j of SUB.junctions) assert.equal(SUB.rooms[j.room]!.floor <= j.y, true);
});
