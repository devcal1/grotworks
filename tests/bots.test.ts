/** Bots in a crew with people: they come and go on request, wait for people, make way for them, and do the rest of the work. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Bots } from '../src/bots/bots.ts';
import { seeded } from '../src/bots/crew.ts';
import { Session } from '../src/client/session.ts';
import { readClientMessage } from '../src/net/protocol.ts';
import { startServer } from '../src/server/server.ts';
import { BERTHS, type MissionKind } from '../src/sim/dock.ts';
import { ASHORE } from '../src/sim/hull.ts';
import { SUB } from '../src/sim/level.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

/** One person who does nothing unless told to, and some bots. */
function company(many: number, seed = 1) {
  const world = new World({ random: seeded(seed * 7919 + 1), luck: seeded(seed + 77), docked: true });
  const person = world.addPlayer();
  const bots = new Bots(world);
  for (let i = 0; i < many; i++) bots.add();
  let seq = 0;
  const step = (seconds: number, keys = { buttons: 0, yaw: 0, pitch: 0 }, until = () => false) => {
    for (let i = 0; i < seconds / STEP && !until(); i++) {
      world.queueInput(person.id, { seq: ++seq, ...keys });
      bots.step();
      world.step();
    }
  };
  const take = (mission: MissionKind, job = 0) => {
    world.choose(mission);
    world.trip.job = job;
  };
  const goAboard = () => Object.assign(person, world.level.aboard[0]!);
  return { world, person, bots, step, take, goAboard };
}

test('only a proper request for a bot is let in', () => {
  const read = (m: object) => readClientMessage(JSON.stringify(m));
  assert.deepEqual(read({ t: 'bot' }), { t: 'bot' });
  assert.deepEqual(read({ t: 'bot', dismiss: 3 }), { t: 'bot', dismiss: 3 });
  for (const dismiss of ['3', 1.5, null, {}]) assert.equal(read({ t: 'bot', dismiss }), null);
});

test('they wait on the dock until a person has gone aboard, for any vessel', () => {
  for (const mission of ['dive', 'race', 'raid'] as const) {
    const { world, bots, step, take, goAboard } = company(3);
    take(mission);
    step(30);
    assert.equal(world.trip.phase, 'dock', 'nothing sets out by itself');
    assert.ok(bots.all.every((p) => p.x > ASHORE));
    goAboard();
    step(TUNING.voyage.patience - 5, undefined, () => world.trip.phase === 'dive');
    assert.equal(world.trip.phase, 'dive', `they walked to ${BERTHS[mission].plank.x} and boarded by themselves`);
  }
});

test('a bot gets up from the wheel for a person, and stays off it', () => {
  const { world, person, bots, step, take, goAboard } = company(3);
  take('dive');
  goAboard();
  step(60, undefined, () => bots.all.some((p) => p.post === 0));
  const pilot = bots.all.find((p) => p.post === 0)!;
  assert.ok(pilot, 'with nobody at the wheel, a bot takes it');
  const { x, y, z, at } = SUB.posts[0]!;
  Object.assign(person, { x, y, z });
  const look = { yaw: Math.atan2(-(at.x - x), -(at.z - z)), pitch: Math.atan2(at.y - y - 1.1, Math.hypot(at.x - x, at.z - z)) };
  step(0.5, { buttons: 0, ...look });
  step(0.2, { buttons: BUTTON.use, ...look });
  assert.equal(person.post, 0);
  step(20, { buttons: 0, ...look });
  assert.equal(person.post, 0);
  assert.notEqual(pilot.post, 0);
  // And it is a bot's again some time after it has been let go.
  step(0.2, { buttons: BUTTON.use, ...look });
  assert.equal(person.post, -1);
  step(TUNING.bots.waits - 1.5);
  assert.ok(bots.all.every((p) => p.post !== 0), 'not straight away');
  step(60, undefined, () => bots.all.some((p) => p.post === 0));
  assert.ok(bots.all.some((p) => p.post === 0));
  assert.equal(world.loss, null);
});

test('the sea waits when only bots are left', () => {
  const { world, person, step, take, goAboard } = company(2);
  take('dive');
  goAboard();
  step(60, undefined, () => world.trip.phase === 'dive');
  step(5);
  world.setAwake(person.id, false);
  const { clock } = world.craft;
  step(10);
  assert.equal(world.craft.clock, clock);
});

test('three bots bring an idle person home from a dive, paid, and agree to go again', () => {
  const { world, bots, step, take, goAboard } = company(3);
  take('dive', 4);
  goAboard();
  step(30 * 60, undefined, () => world.trip.phase === 'home' || !!world.loss);
  assert.equal(world.loss, null);
  assert.equal(world.trip.phase, 'home');
  assert.equal(world.trip.result!.pay, 120);
  step(TUNING.wipe.pause + 3);
  assert.deepEqual([...world.trip.result!.ready].sort(), bots.all.map((p) => p.id), 'they wait only for the person');
  assert.equal(world.trip.phase, 'home');
});

test('a crew adds bots up to its limit, sends them away, and a friend takes the place of one', async () => {
  const server = await startServer({ port: 0 });
  const [host, friend] = [0, 1].map(() => new Session({ url: `ws://127.0.0.1:${server.port}` })) as [Session, Session];
  const until = async (what: string, ready: () => boolean) => {
    for (let i = 0; i < 100 && !ready(); i++) await sleep(50);
    assert.ok(ready(), what);
  };
  const botsIn = () => host.everyone.filter((p) => p.bot);
  try {
    host.join();
    await until('joined', () => host.everyone.length === 1);
    for (let i = 0; i < 6; i++) host.bot();
    await until('full', () => host.everyone.length === TUNING.crew.max);
    await sleep(200);
    assert.equal(botsIn().length, TUNING.crew.max - 1, 'and no fuller');
    assert.equal(new Set(botsIn().map((p) => p.name)).size, 3, 'each with a name of its own');
    host.bot(host.id);
    host.bot(botsIn()[0]!.id);
    await until('one sent away', () => botsIn().length === 2);
    assert.ok(host.everyone.some((p) => p.id === host.id), 'people cannot be');
    host.bot();
    await until('full again', () => botsIn().length === 3);
    friend.join(host.crew);
    await until('a friend is let in', () => friend.status === 'playing' && botsIn().length === 2 && host.everyone.length === TUNING.crew.max);
  } finally {
    host.leave();
    friend.leave();
    await server.close();
  }
});
