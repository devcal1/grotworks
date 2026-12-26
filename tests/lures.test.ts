/** What is sent off to draw creatures away, and what goes through the hull. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toWorld, WAIST } from '../src/sim/diving.ts';
import { awayFrom } from '../src/sim/hunter.ts';
import { SUB, TOP } from '../src/sim/level.ts';
import { isLure } from '../src/sim/lures.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { LAMPS } from '../src/sim/power.ts';
import { groundAt, MARKS } from '../src/sim/seafloor.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';
import { facing } from '../src/bots/paths.ts';

const L = TUNING.lures;
/** Hanging in open water over the road, with nothing going wrong but what the test brings. */
function down(goblins = 1, high = 18, seed = 5) {
  const w = Object.assign(new World({ random: seeded(seed) }), { leaking: false, teeming: false, clingy: false });
  w.undersea.sparking = false;
  w.undersea.director.step = () => {};
  const { x, z } = MARKS[20]!;
  Object.assign(w.craft, { x, z, y: groundAt(x, z) + high, moored: true, running: false, fire: 0 });
  return { w, crew: Array.from({ length: goblins }, () => w.addPlayer()) };
}
const run = (w: World, seconds: number, each?: () => unknown) => { for (let i = 0; i < seconds / STEP; i++) { if (each?.()) return i * STEP; w.step(); } return Infinity; };
let seq = 0;
/** Stand somewhere and hold keys, looking at something, until something is so. */
const press = (w: World, p: Player, at: { x: number; y: number; z: number }, look: { x: number; y: number; z: number }, buttons: number, seconds: number, done?: () => boolean) => run(w, seconds, () => {
  Object.assign(p, at, { vx: 0, vz: 0 });
  w.queueInput(p.id, { seq: ++seq, ...facing(p, look, buttons) });
  return done?.();
});
const HOOKS = SUB.hooks.map((h) => ({ x: 6.7, y: TOP, z: h.z }));
const TUBE = { x: 6.75, y: TOP, z: 1.1 };
const BOARD = { x: -3.2, y: 0, z: SUB.board.main.z };
const send = (w: World, kind: 'drummer' | 'flare') => assert.ok(w.undersea.lures.launch(w.craft, kind));

test('a goblin takes one from its hook, carries it over, and sends it out through the roof', () => {
  const { w, crew: [p] } = down();
  const { lures } = w.undersea;
  press(w, p!, HOOKS[0]!, SUB.hooks[0]!, BUTTON.use, 1);
  assert.deepEqual(lures.left, [1, 3]);
  assert.ok(w.loose.some((l) => l.by === p!.id && l.kind === 'drummer'));
  press(w, p!, TUBE, SUB.tube, 0, 0.3);
  press(w, p!, TUBE, SUB.tube, BUTTON.use, 0.5);
  assert.equal(lures.all.length, 1);
  assert.ok(!w.loose.some((l) => l.by > 0));
  run(w, 5);
  const [drummer] = lures.all;
  assert.ok(awayFrom(drummer!, w.craft) > 15, 'well clear of her');
  run(w, L.drummer.seconds);
  assert.equal(lures.all.length, 0);
  // Hung up again if it is not wanted.
  press(w, p!, HOOKS[1]!, SUB.hooks[1]!, 0, 0.3);
  press(w, p!, HOOKS[1]!, SUB.hooks[1]!, BUTTON.use, 1);
  assert.deepEqual(lures.left, [1, 2]);
  press(w, p!, HOOKS[1]!, SUB.hooks[1]!, 0, 0.3);
  press(w, p!, HOOKS[1]!, SUB.hooks[1]!, BUTTON.use, 1);
  assert.deepEqual(lures.left, [1, 3]);
  assert.equal(w.loose.filter((l) => isLure(l.kind) && l.by !== -1).length, 0);
});

/** The hunter, sure of her and close by. */
const hunted = (w: World) => {
  const { hunter } = w;
  Object.assign(hunter, { mood: 'hunting', act: 'circle', interest: 0.9, x: w.craft.x + 25, y: w.craft.y, z: w.craft.z });
};
test('the hunter leaves her for a drummer, and mauls it, and forgets her', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const { w } = down(1, 18, seed);
    hunted(w);
    send(w, 'drummer');
    let [struck, bitten] = [0, 0];
    run(w, 3);
    assert.equal(w.hunter.mood, 'fooled');
    run(w, 70, () => {
      if (w.hunter.act === 'charge') struck++;
      const [d] = w.undersea.lures.all;
      if (d && awayFrom(w.hunter, d) < L.drummer.bite + 0.5) bitten++;
    });
    assert.ok(bitten > 30, `seed ${seed}: it never got to it`);
    assert.equal(struck, 0);
    assert.equal(w.hunter.mood, 'away', `seed ${seed}`);
  }
});

test('it does not turn aside from a charge, and a drummer with nothing about brings it', () => {
  const { w } = down();
  hunted(w);
  w.hunter.act = 'charge';
  send(w, 'drummer');
  run(w, 0.5);
  assert.equal(w.hunter.mood, 'hunting');
  const comes = (drum: boolean) => {
    const { w } = down();
    Object.defineProperty(w.undersea.director, 'welcome', { get: () => true });
    if (drum) send(w, 'drummer');
    return run(w, 60, () => w.hunter.mood !== 'away');
  };
  assert.ok(comes(true) < L.drummer.seconds);
  assert.equal(comes(false), Infinity);
});

/** Lampjaws, sure of their light. */
function lampjawed() {
  const got = down(1, 18);
  const { w } = got;
  Object.assign(w.craft, { y: Math.max(w.craft.y, -90) });
  w.undersea.hunter.mood = 'away';
  Object.assign(w.undersea, { prowling: false });
  w.undersea.lampjaws.come(w.craft, 4);
  w.undersea.lampjaws.is.mood = 'hunting';
  w.undersea.lampjaws.is.interest = 1;
  return got;
}
test('lampjaws leave the windows for a flare, and forget her while they stare at it', () => {
  const blows = (flare: boolean) => {
    const { w } = lampjawed();
    const { is } = w.undersea.lampjaws;
    run(w, 6);
    const before = is.blows;
    if (flare) send(w, 'flare');
    run(w, 1.5);
    const near: number[] = [];
    run(w, 25, () => { const [f] = w.undersea.lures.all; if (f) near.push(...is.fish.map((j) => awayFrom(j, f))); });
    if (flare) assert.ok(near.filter((n) => n < 10).length > near.length / 3, 'gathered round it');
    return { blows: is.blows - before, mood: is.mood };
  };
  const [lit, drawn] = [blows(false), blows(true)];
  assert.ok(lit.blows >= 3, `${lit.blows}`);
  assert.ok(drawn.blows <= 1, `${drawn.blows}`);
  assert.ok(drawn.mood === 'losing' || drawn.mood === 'away');
});

test('a flare blinds the giant for a while, and it lets a moving sub alone', () => {
  const met = (flare: boolean) => {
    const { w } = down();
    Object.assign(w.craft, { x: 603, y: -182, z: 163 });
    const { is } = w.undersea.watcher;
    Object.assign(is, { mood: 'curious', interest: 0.999 });
    let seen = 0;
    run(w, 3, () => { w.craft.vx = 1.8; });
    assert.equal(is.mood, 'hunting');
    if (flare) send(w, 'flare');
    run(w, 1.5);
    run(w, L.flare.dazzles - 1.5, () => { w.craft.vx = Math.sin(w.tick * STEP) * 1.8; seen += Number(is.sees); });
    return seen;
  };
  assert.ok(met(false) > 50);
  assert.equal(met(true), 0);
});

/** F at the main, for as long as it takes. */
const pulse = (w: World, p: Player) => press(w, p, BOARD, SUB.board.main, BUTTON.lamp, 3, () => !w.undersea.grid.main);
test('the pulse shakes off whatever touches her, and costs the jars, the main and some noise', () => {
  const { w, crew: [p, swimmer, wader] } = down(3);
  const { grid } = w.undersea;
  Object.assign(w.undersea, { prowling: false });
  w.octopuses.come(1);
  Object.assign(w.octopuses.all[0]!, { far: 0, mood: 'clinging' });
  w.ticks.come(2);
  Object.assign(w.ticks.all[0]!, { far: 0, mood: 'feeding', fat: 0.3 });
  w.undersea.lampjaws.come(w.craft, 3);
  for (const f of w.undersea.lampjaws.is.fish) Object.assign(f, toWorld(w.craft, { x: 2, y: 9, z: 3 }));
  const beside = toWorld(w.craft, { x: 0, y: 0, z: 6 });
  Object.assign(swimmer!, { ...beside, y: beside.y - WAIST, out: true, suit: 0 });
  Object.assign(wader!, { x: 5, y: SUB.rooms[4]!.floor, z: 0 });
  w.volumes[4] = 12;
  run(w, 0.1);
  const charge = grid.charge;
  assert.ok(pulse(w, p!) < 2);
  run(w, 0.1);
  assert.equal(w.octopuses.all[0]!.mood, 'leaving');
  assert.ok(w.undersea.lampjaws.is.fish.every((f) => f.mood === 'leaving'));
  assert.ok(w.ticks.all[0]!.mood === 'feeding' && w.ticks.all[0]!.fat > 0.6, 'a tick only gets fatter');
  assert.ok(swimmer!.down > 0 && wader!.down > 0 && !p!.down, 'and whoever is in the water is floored');
  assert.ok(charge - grid.charge > TUNING.pulse.takes - 0.02 && !grid.main && grid.pulses === 1);
  assert.ok(w.craft.noise > 0.1);
  // Dark, and not again until somebody has pushed it up and the jars are full enough.
  press(w, p!, BOARD, SUB.board.main, BUTTON.lamp, 3);
  assert.equal(grid.pulses, 1);
  grid.main = true;
  grid.charge = TUNING.pulse.takes - 0.05;
  press(w, p!, BOARD, SUB.board.main, BUTTON.lamp, 3);
  assert.equal(grid.pulses, 1);
});

test('it turns the hunter out of a charge if it is close, does nothing if it is not, and nothing at all to the giant', () => {
  const met = (gap: number) => {
    const { w, crew: [p] } = down();
    hunted(w);
    w.hunter.act = 'charge';
    w.undersea['prowler'].step = () => null;
    Object.assign(w.hunter, toWorld(w.craft, { x: 0, y: 1, z: 4.4 + gap }));
    pulse(w, p!);
    return w.hunter.mood;
  };
  assert.equal(met(8), 'losing');
  assert.equal(met(25), 'hunting');
  const { w, crew: [p] } = down();
  Object.assign(w.craft, { x: 603, y: -182, z: 163 });
  w.undersea.watcher.is.mood = 'holding';
  w.undersea.grid.on[LAMPS] = true;
  pulse(w, p!);
  assert.equal(w.undersea.watcher.is.mood, 'holding');
});
