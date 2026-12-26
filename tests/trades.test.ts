/** Rules of the trades: how each is learned and kept, and the one thing that each lets a goblin do. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readClientMessage } from '../src/net/protocol.ts';
import { launch } from '../src/sim/craft.ts';
import { toWorld, WAIST } from '../src/sim/diving.ts';
import { mountAt } from '../src/sim/hull.ts';
import { Prowler } from '../src/sim/hunter.ts';
import { LOW, SUB } from '../src/sim/level.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { octopusAt, SEATS } from '../src/sim/octopus.ts';
import { PARTS } from '../src/sim/parts.ts';
import { MARKS, VOICES } from '../src/sim/seafloor.ts';
import { cleanPractice, knows, practiceSent, readings, type Trade, TRADES, willDo } from '../src/sim/trades.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { besides, seeded } from '../src/bots/crew.ts';

const T = TUNING.trades;
type Place = { x: number; y: number; z: number };
const all = (n: number) => TRADES.map(() => n);
const only = (trade: Trade) => TRADES.map((t) => (t.key === trade ? 1 : 0));

/** Out in deep water with nothing happening. */
function quiet(goblins = 1) {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, prowling: false, teeming: false, clingy: false });
  w.undersea.sparking = false;
  Object.assign(w.craft, { x: 601, y: -130, z: 124, moored: false, running: true, fire: 0.8 });
  return { w, crew: Array.from({ length: goblins }, () => w.addPlayer()) };
}
let seq = 0;
const run = (w: World, seconds: number, buttons = 0) => {
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { seq, buttons, yaw: p.yaw, pitch: p.pitch });
    w.step();
  }
};
const press = (w: World, buttons: number, seconds = 0.4) => { run(w, 0.3); run(w, seconds, buttons); run(w, 0.3); };
const facing = (p: Player, at: Place, from: Place) =>
  Object.assign(p, { ...from, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(from.x - at.x, from.z - at.z), pitch: Math.atan2(at.y - from.y - eyeHeight(false), Math.hypot(at.x - from.x, at.z - from.z)) });
const post = (kind: string) => SUB.posts.findIndex((p) => p.kind === kind);
const share = (p: Player, trade: Trade) => p.practice[TRADES.findIndex((t) => t.key === trade)]!;

test('a trade is learned by doing it, and nothing takes it away', () => {
  const { w, crew: [p, q] } = quiet(2);
  Object.assign(p!, { post: post('sonar') });
  Object.assign(w.craft, { vx: 1.5 });
  run(w, 6);
  assert.ok(share(p!, 'ears') > 5 / T.needs.ears && share(p!, 'ears') < 7 / T.needs.ears);
  assert.equal(share(q!, 'ears'), 0, 'only for whoever does it');
  p!.practice = all(0.9995);
  assert.ok(practiceSent(p!.practice).every((n) => n < 1), 'never told of a trade before it is learned');
  w.practise(p!, 'stoker', 1);
  assert.ok(w.can(p!, 'stoker') && !w.can(p!, 'pilot'));
  w.kill(p!, 'choked');
  run(w, 1);
  assert.ok(w.can(p!, 'stoker'), 'the next goblin has been watching');
});

test('nothing is learned at the dock or in the race, and nothing is known there', () => {
  const w = new World({ random: seeded(5), docked: true });
  const p = w.addPlayer();
  w.practise(p, 'stoker', 10);
  assert.equal(share(p, 'stoker'), 0);
  w.choose('race');
  p.practice = all(1);
  w.trip.phase = 'dive';
  assert.equal(w.can(p, 'pilot'), false);
  p.practice = all(0);
  w.practise(p, 'stoker', 10);
  assert.equal(share(p, 'stoker'), 0);
});

test('what a browser remembers is taken in, but never lowers what the server knows', () => {
  const { w, crew: [p] } = quiet();
  p!.practice = [0.5, 0, 0, 0, 0, 0];
  w.recall(p!.id, [0.2, 1, 0, 0, 0, 0]);
  assert.deepEqual(p!.practice, [0.5, 1, 0, 0, 0, 0]);
  assert.deepEqual(cleanPractice([2, -1, 0.5]), [1, 0, 0.5, 0, 0, 0]);
  for (const junk of [null, 'all', [1, 'x'], [NaN], Array(500).fill(1), { 0: 1 }]) assert.equal(cleanPractice(junk), undefined);
  const hello = readClientMessage(JSON.stringify({ t: 'hello', v: 1, practice: [9, null] }));
  assert.ok(hello?.t === 'hello' && hello.practice === undefined, 'nonsense does not stop anybody joining');
});

test('a pilot leaps, which costs air and noise and cannot be done again at once', () => {
  for (const knowing of [false, true]) {
    const { w, crew: [p] } = quiet();
    Object.assign(p!, { post: post('helm'), practice: knowing ? only('pilot') : all(0) });
    run(w, 1);
    const [y, air] = [w.craft.y, w.air];
    press(w, BUTTON.jump, 0.2);
    run(w, 2);
    if (!knowing) { assert.ok(w.craft.y < y + 1); continue; }
    assert.ok(w.craft.y > y + 3, `rose ${w.craft.y - y}`);
    assert.ok(w.air < air - T.leap.air * 0.9);
    assert.ok(w.craft.noise > 0.15, `${w.craft.noise}`);
    const { leapt } = w.craft;
    press(w, BUTTON.jump, 0.2);
    assert.ok(w.craft.leapt > leapt, 'too soon');
  }
});

test('a leap as it charges sends the beast underneath, and it gives up for a while', () => {
  const rams = (leaps: boolean) => {
    let hits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const [prowler, c] = [new Prowler(seeded(seed)), Object.assign(launch(), { x: MARKS[15 + seed * 8]!.x, y: MARKS[15 + seed * 8]!.floor + 14, z: MARKS[15 + seed * 8]!.z, moored: false, noise: 0.6 })];
      let leaping = false;
      for (let i = 0; i < 260 / STEP; i++) {
        if (leaps && prowler.is.act === 'charge' && !leaping && Math.hypot(prowler.is.x - c.x, prowler.is.y - c.y, prowler.is.z - c.z) < 20) [leaping, c.leapt, c.vy] = [true, 0, T.leap.speed];
        if (prowler.is.act !== 'charge') leaping = false;
        c.leapt += STEP;
        c.vy *= Math.exp(-0.35 * STEP);
        c.y += c.vy * STEP;
        if (prowler.step(c, 0.6, true)) hits++;
      }
    }
    return hits;
  };
  const [without, withLeaps] = [rams(false), rams(true)];
  assert.ok(without >= 10, `${without} rams`);
  assert.ok(withLeaps <= without * 0.15, `${withLeaps} of ${without}`);
});

test('a stoker opens the valve: fast, loud, and hard on the fire', () => {
  const goes = (practice: number[]) => {
    const { w, crew: [p] } = quiet();
    Object.assign(w.craft, { throttle: 1, fire: 0.7 });
    p!.practice = practice;
    facing(p!, SUB.flywheel, { x: SUB.flywheel.x + 0.75, y: LOW, z: SUB.flywheel.z });
    press(w, BUTTON.lamp, T.steam.valve + 0.4);
    const { steam, fire } = w.craft;
    run(w, 8);
    return { steam, fire, speed: Math.hypot(w.craft.vx, w.craft.vz), noise: w.craft.noise, running: w.craft.running };
  };
  const [plain, trained] = [goes(all(0)), goes(only('stoker'))];
  assert.equal(plain.steam, 0);
  assert.ok(plain.running && trained.running, 'nor does it stop the engine');
  assert.ok(trained.steam > 0 && trained.fire < plain.fire - 0.25);
  assert.ok(trained.speed > plain.speed * 1.35, `${trained.speed}, ${plain.speed}`);
  assert.ok(trained.noise > plain.noise + 0.15, `${trained.noise}, ${plain.noise}`);
});

test('a carpenter makes do with a barrel, which is used up, and nobody else can', () => {
  assert.ok(willDo({ kind: 'plank', full: false }, 'plank', false));
  assert.ok(willDo({ kind: 'bucket', full: false }, 'plate', true) && !willDo({ kind: 'bucket', full: true }, 'plate', true));
  assert.ok(!willDo({ kind: 'duck', full: false }, 'plank', true) && !willDo({ kind: 'plate', full: false }, 'plank', true) && !willDo({ kind: 'cask', full: false }, 'coil', true));
  for (const knowing of [false, true]) {
    const { w, crew: [p] } = quiet();
    p!.practice = knowing ? only('carpenter') : all(0);
    const leak = Object.assign(w.addLeak({ ...mountAt(9.7, 1, 1), room: 0 })!, { needs: 'plank' as const, iron: false, size: 0.3 });
    const cask = w.loose.find((l) => l.kind === 'cask')!;
    Object.assign(cask, { by: p!.id });
    facing(p!, leak, besides(leak)[0]!);
    press(w, BUTTON.use, 0.1);
    assert.equal(leak.needs, knowing ? null : 'plank');
    assert.equal(cask.by, knowing ? BURNT : p!.id);
  }
});

test('a sparks takes the wire from a box that is off, and leaves the circuit dead', () => {
  const box = SUB.junctions[2]!;
  const from = { x: box.x + Math.sin(box.yaw) * 0.7, y: box.y > 2 ? 2.5 : box.y > 0 ? 0 : LOW, z: box.z + Math.cos(box.yaw) * 0.7 };
  for (const [knowing, on] of [[false, false], [true, true], [true, false]] as const) {
    const { w, crew: [p] } = quiet();
    p!.practice = knowing ? only('sparks') : all(0);
    w.undersea.grid.on[2] = on;
    facing(p!, box, from);
    press(w, BUTTON.use, T.stripSeconds + 0.5);
    const taken = knowing && !on;
    assert.equal(w.undersea.grid.boxes[2]!.broken, taken, `${knowing}, ${on}`);
    assert.equal(w.loose.some((l) => l.kind === 'coil' && l.by === p!.id), taken);
    if (!taken) continue;
    assert.equal(w.undersea.rack[PARTS.indexOf('coil')], TUNING.parts.racks[PARTS.indexOf('coil')], 'none from the rack');
    // And back again.
    press(w, BUTTON.use, 0.1);
    assert.equal(w.undersea.grid.boxes[2]!.wired, true);
  }
});

test('a frogman throws a harpoon at an octopus out of reach, once', () => {
  const { w, crew: [p] } = quiet();
  w.octopuses.come(3);
  run(w, 30);
  const o = w.octopuses.all[0]!;
  assert.equal(o.mood, 'clinging');
  const { out } = SEATS[o.seat]!;
  const on = octopusAt(o);
  const far = 7;
  const spot = toWorld(w.craft, { x: on.x + out.x * far, y: on.y + out.y * far - WAIST, z: on.z + out.z * far });
  const aim = () => {
    const eye = { x: on.x + out.x * far, y: on.y + out.y * far, z: on.z + out.z * far };
    const way = toWorld(w.craft, on);
    const at = toWorld(w.craft, eye);
    Object.assign(p!, { ...spot, vx: 0, vy: 0, vz: 0, out: true, suit: 0, yaw: Math.atan2(at.x - way.x, at.z - way.z), pitch: Math.atan2(way.y - at.y, Math.hypot(way.x - at.x, way.z - at.z)) });
  };
  p!.armed = true;
  aim();
  press(w, BUTTON.use);
  assert.ok(p!.armed && !w.sub().darts.length, 'not until it knows how');
  p!.practice = only('frogman');
  aim();
  press(w, BUTTON.use);
  assert.equal(p!.armed, false);
  run(w, 1.5);
  assert.notEqual(w.octopuses.all[0]?.mood, 'clinging');
  assert.equal(w.tally.get(p!.id)!.stabbed, 1);
  run(w, 3);
  assert.equal(w.sub().darts.length, 0);
});

test('trained ears put a name, a place and a direction to every sound', () => {
  const { w } = quiet();
  const c = Object.assign(w.craft, { x: 100, y: -60, z: 0, heading: 0 });
  Object.assign(w.hunter, { x: 100, y: -60, z: 52, heading: -Math.PI / 2, mood: 'hunting', act: 'circle' });
  c.heard = [{ kind: 'hunting', bearing: Math.PI / 2, loud: 1 }, { kind: 'bell', bearing: 0, loud: 0.5 }] as typeof c.heard;
  const said = readings(w.sub());
  assert.equal(said[0], 'The beast, to starboard, about 50 metres off, hunting us, coming this way');
  const bell = VOICES.find((v) => v.kind === 'bell')!;
  assert.match(said[1]!, new RegExp(`^The bell, .*about ${Math.round(Math.hypot(bell.x - 100, bell.z) / 10) * 10} metres off$`));
  w.hunter.act = 'windup';
  assert.match(readings(w.sub())[0]!, /drawing back to charge$/);
  c.heard = [];
  assert.deepEqual(readings(w.sub()), [], 'what the sonar does not hear, nobody does');
  assert.ok(!knows(undefined, 'ears'));
});
