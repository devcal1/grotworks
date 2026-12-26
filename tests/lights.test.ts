/** Rules of the lampjaws, which come to light, and the ticks, which drink the current. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listen } from '../src/sim/craft.ts';
import { toWorld, WAIST } from '../src/sim/diving.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { middleOf } from '../src/sim/pack.ts';
import { LAMPS } from '../src/sim/power.ts';
import { SPOTS, tickAt } from '../src/sim/ticks.ts';
import { readings } from '../src/sim/trades.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const P = TUNING.pack;
const T = TUNING.tick;
/** In open water at some depth, with nothing going wrong but what the test brings. */
function at(depth: number, goblins = 1, seed = 5) {
  const w = Object.assign(new World({ random: seeded(seed) }), { leaking: false, prowling: false, teeming: false, clingy: false });
  w.undersea.sparking = false;
  Object.assign(w.craft, { x: 601, y: -depth, z: 124, moored: false, running: true, fire: 1 });
  return { w, crew: Array.from({ length: goblins }, () => w.addPlayer()) };
}
let seq = 0;
const send = (w: World, p: Player, buttons: number) => w.queueInput(p.id, { seq: ++seq, buttons, yaw: p.yaw, pitch: p.pitch });
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) { w.craft.fire = 1; each?.(); w.step(); }
};
/** Hold a diver still in the water, somewhere about the sub. */
const hang = (w: World, p: Player, x: number, y: number, z: number, lamp: boolean) =>
  Object.assign(p, { ...toWorld(w.craft, { x, y: y - WAIST, z }), vx: 0, vy: 0, vz: 0, out: true, suit: p.id % 2, lamp });

test('lampjaws come to a lit sub in shallow water, batter her windows, and lose interest in the dark', () => {
  const { w } = at(50);
  const { is } = w.undersea.lampjaws;
  w.teeming = w.leaking = true;
  Object.assign(w, { nextLeak: 9999 });
  run(w, P.first + 2);
  assert.equal(is.mood, 'curious');
  assert.equal(is.fish.length, P.many[0]);
  run(w, P.rouse);
  assert.equal(is.mood, 'hunting');
  run(w, 45);
  assert.ok(is.blows >= P.cracks, `${is.blows} blows`);
  assert.ok(w.leaks.some((l) => w.harm.get(l.id)!.by === 'pack'), 'and something gives');
  w.undersea.grid.on[LAMPS] = false;
  run(w, 2);
  const { blows } = is;
  run(w, P.forget);
  assert.equal(is.mood, 'losing');
  assert.equal(is.blows, blows, 'nothing is hit in the dark');
  run(w, P.gone + 1);
  assert.equal(is.mood, 'away');
  assert.equal(is.fish.length, 0);
});

test('they stay away from the deep, and from a sub that shows no light', () => {
  for (const [depth, lit] of [[160, true], [50, false]] as const) {
    const { w } = at(depth);
    w.teeming = true;
    w.undersea.grid.on[LAMPS] = lit;
    run(w, P.first + 60);
    assert.equal(w.undersea.lampjaws.is.mood, 'away', `${depth} metres, ${lit}`);
  }
});

test('a lantern gets its diver bitten, and a dark one is left alone', () => {
  const met = (lamp: boolean) => {
    const { w, crew: [p] } = at(50, 1, 7);
    w.undersea.grid.on[LAMPS] = true;
    w.undersea.lampjaws.come(w.craft, 4);
    Object.assign(w.undersea.lampjaws.is, { interest: 1 });
    run(w, 60, () => hang(w, p!, 0, -3, 9, lamp && !p!.dead));
    return { air: w.suits[p!.id % 2]!, bites: w.did(p!).floored, dead: p!.dead };
  };
  const [lit, dark] = [met(true), met(false)];
  assert.ok(lit.bites >= 1, `${lit.bites} bites`);
  assert.equal(dark.bites, 0);
  assert.ok(dark.air > 0.6);
  // With hardly any air left, a bite is the end.
  const { w, crew: [p] } = at(50, 2, 7);
  w.undersea.lampjaws.come(w.craft, 4);
  w.undersea.lampjaws.is.interest = 1;
  let end: Player['dead'] = null;
  run(w, 60, () => { end ??= p!.dead; if (!end) { w.suits.fill(0.15); hang(w, p!, 0, -3, 9, true); } });
  assert.equal(end, 'torn');
});

test('a harpoon sees one off at a time, and the last of them ends it', () => {
  const { w, crew: [p] } = at(50);
  const pack = w.undersea.lampjaws;
  pack.come(w.craft, 3);
  p!.armed = true;
  for (let i = 0; i < 3; i++) {
    const f = pack.is.fish.find((k) => k.mood !== 'leaving')!;
    Object.assign(p!, { x: f.x - 1.5, y: f.y - WAIST, z: f.z, vx: 0, vy: 0, vz: 0, out: true, suit: 0, yaw: -Math.PI / 2, pitch: 0 });
    for (const buttons of [0, BUTTON.throw, 0]) for (let k = 0; k < 3; k++) { Object.assign(p!, { x: f.x - 1.5, y: f.y - WAIST, z: f.z }); send(w, p!, buttons); w.step(); }
    run(w, 1, () => send(w, p!, 0));
  }
  assert.equal(w.did(p!).stabbed, 3);
  assert.equal(pack.is.mood, 'losing');
});

test('the sonar hears them, and trained ears say what they are doing', () => {
  const { w } = at(50);
  w.undersea.lampjaws.come(w.craft, 3);
  w.craft.noise = 0;
  w.craft.heard = listen(w.craft, w.hunter, [], middleOf(w.undersea.lampjaws.is));
  assert.ok(w.craft.heard.some((v) => v.kind === 'pack'));
  assert.ok(readings(w.sub()).some((s) => /^3 lampjaws, .*looking at our lights$/.test(s)));
});

test('a tick drinks the jars dry, grows, and bites holes', () => {
  const left = (tick: boolean) => {
    const { w } = at(80);
    if (tick) w.ticks.come(5);
    run(w, 120);
    return w.undersea.grid;
  };
  const [with_, without] = [left(true), left(false)];
  assert.ok(with_.charge < without.charge - 0.05, `${with_.charge} and ${without.charge}`);
  assert.ok(with_.leech > 0 && without.leech === 0);
  const { w } = at(80);
  w.leaking = true;
  Object.assign(w, { nextLeak: 9999 });
  const t = w.ticks.come(5);
  // With the main down there is nothing for it.
  w.undersea.grid.main = false;
  run(w, 40);
  assert.equal(t.mood, 'feeding');
  assert.equal(t.fat, 0);
  w.undersea.grid.main = true;
  run(w, T.fattens + T.bites[1]! + 5, () => { w.undersea.grid.charge = 1; });
  assert.equal(t.fat, 1);
  assert.ok(w.leaks.some((l) => w.harm.get(l.id)!.by === 'tick'));
});

test('every tick can be reached and pulled off by hand, two are quicker, and it digs in again if let go', () => {
  const pull = (spot: number, hands: number, fat: number, pause = false) => {
    const { w, crew } = at(80, hands);
    const t = Object.assign(w.ticks.come(spot), { far: 0, mood: 'feeding' as const, fat });
    const { out } = SPOTS[spot]!;
    let taken = 0;
    for (let i = 0; i < 40 / STEP && t.mood === 'feeding'; i++) {
      const on = tickAt(t);
      const letGo = pause && i > 60 && i < 60 + 6 / STEP;
      if (letGo && i === 60 + 6 / STEP - 1) assert.equal(t.loose, 0, 'dug in again');
      for (const p of crew) { hang(w, p, on.x + out.x * 1.2, on.y + out.y * 1.2, on.z + out.z * 1.2, false); send(w, p, letGo ? 0 : BUTTON.use); }
      w.step();
      taken += STEP;
    }
    assert.equal(t.mood, 'leaving', `spot ${spot}`);
    assert.equal(crew.reduce((sum, p) => sum + w.did(p).pried, 0), 1);
    return taken;
  };
  for (const spot of SPOTS.keys()) assert.ok(pull(spot, 1, 0) < T.pry[0]! + 1);
  const [one, two] = [pull(5, 1, 1), pull(5, 2, 1)];
  assert.ok(one > T.pry[1]! - 1.5 && two < one * 0.65, `${one} and ${two}`);
  assert.ok(pull(5, 1, 1, true) > one + 5);
});
