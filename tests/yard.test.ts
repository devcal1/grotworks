/** Rules of Mungo's wall: what can be bought, what each thing does, and what losing the sub costs. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STALL } from '../src/sim/dock.ts';
import { strainAt } from '../src/sim/craft.ts';
import { SUB } from '../src/sim/level.ts';
import { BURNT } from '../src/sim/loose.ts';
import { PARTS } from '../src/sim/parts.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { billFor, cleanLedger, type Ledger, priceOf, WARES } from '../src/sim/yard.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const Y = TUNING.yard;
const ALL = WARES.map((w) => w.key);
const make = (ledger: Partial<Ledger> = {}, docked = false) =>
  Object.assign(new World({ random: seeded(5), docked, ledger: { bank: 0, trips: 1, owned: [], ...ledger } }), { leaking: false, prowling: false, teeming: false, clingy: false });
let seq = 0;
/** Hold E, looking at a place, for some seconds. */
function hold(w: World, p: Player, at: { x: number; y: number; z: number }, seconds: number) {
  const [dx, dy, dz] = [at.x - p.x, at.y - p.y - eyeHeight(p.crouched), at.z - p.z];
  const [yaw, pitch] = [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
  // The server holds back the first inputs to smooth out lag.
  for (let i = 0; i < 8; i++) { w.queueInput(p.id, { seq: ++seq, buttons: 0, yaw, pitch }); w.step(); }
  for (let i = 0; i < seconds / STEP; i++) { w.queueInput(p.id, { seq: ++seq, buttons: BUTTON.use, yaw, pitch }); w.step(); }
}
const run = (w: World, seconds: number) => { for (let i = 0; i < seconds / STEP; i++) w.step(); };

function shopper(ledger: Partial<Ledger>) {
  const w = make(ledger, true);
  const p = w.addPlayer();
  const buy = (index: number, seconds = Y.buySeconds + 0.6) => {
    const at = STALL[index]!;
    Object.assign(p, { x: at.x + 1.1, y: 0, z: at.z, vx: 0, vy: 0, vz: 0 });
    hold(w, p, at, seconds);
  };
  return { w, buy };
}

test('each thing on the wall can be bought from in front of it, once', () => {
  const { w, buy } = shopper({ bank: 1000 });
  let left = 1000;
  for (const i of WARES.keys()) {
    buy(i);
    left -= priceOf(i);
    assert.deepEqual([w.trip.bank, w.trip.owned.length], [left, i + 1], WARES[i]!.key);
  }
  assert.deepEqual(w.trip.owned, ALL);
  buy(0);
  assert.equal(w.trip.bank, left);
});

test('nothing is bought by a touch, by holding on, or without the brass', () => {
  const { w, buy } = shopper({ bank: priceOf(1) + 5 });
  buy(1, Y.buySeconds * 0.5);
  assert.deepEqual(w.trip.owned, []);
  buy(5);
  assert.deepEqual([w.trip.owned, w.trip.bank], [[], priceOf(1) + 5]);
  buy(1, Y.buySeconds * 5);
  assert.deepEqual([w.trip.owned, w.trip.bank], [['rope'], 5]);
});

test('the bill grows with the damage and the fittings, but leaves half', () => {
  const crew = { bank: 1000, owned: ['rope', 'slam'] as Ledger['owned'] };
  const { raise, hole, ware } = Y.bill;
  assert.equal(billFor({ ...crew, mission: 'dive' }, 3), raise + 3 * hole + 2 * ware);
  assert.equal(billFor({ ...crew, mission: 'race' }, 3), raise + 3 * hole);
  assert.equal(billFor({ ...crew, bank: 21, mission: 'dive' }, 9), 10);
  assert.equal(billFor({ ...crew, bank: 0, mission: 'dive' }, 9), 0);
});

test('a lost sub is paid for once, and keeps what is fitted to her', () => {
  const w = make({ bank: 200, owned: ['rope'] });
  const p = w.addPlayer();
  w.air = 0;
  for (let i = 0; i < 120 && !w.loss; i++) run(w, 1);
  const { bill } = w.loss!;
  assert.ok(bill > 0);
  run(w, 3);
  assert.deepEqual([w.trip.bank, w.trip.owned], [200 - bill, ['rope']]);
  assert.ok(p);
});

test('ribs let her go deeper, and only by what is said', () => {
  const D = [150, 180, 200, 220, 240];
  for (const d of D) assert.equal(strainAt(d + Y.braced, Y.braced), strainAt(d));
  assert.ok(strainAt(220, Y.braced) < strainAt(220));
});

test('a quiet screw is quieter at speed', () => {
  const noise = (owned: Ledger['owned']) => {
    const w = make({ owned });
    w.addPlayer();
    Object.assign(w.craft, { throttle: 1, fire: 0.6, running: true, moored: false, x: 0, y: -40, z: 0 });
    run(w, 1);
    return w.craft.noise;
  };
  assert.ok(noise(['screw']) < noise([]));
});

test('second tanks last half as long again', () => {
  const left = (owned: Ledger['owned']) => {
    const w = make({ owned });
    const p = w.addPlayer();
    Object.assign(w.craft, { x: 601, y: -144, z: 124, moored: false, running: false });
    Object.assign(p, { x: 601, y: -140, z: 140, out: true, suit: 0 });
    w.suits[0] = 1;
    run(w, 20);
    return 1 - w.suits[0]!;
  };
  const [plain, more] = [left([]), left(['tanks'])];
  assert.ok(plain > 0);
  assert.ok(Math.abs(plain / more - Y.tanks) < 0.05, `${plain} ${more}`);
});

test('a crate of fittings is aboard every dive, and only when bought', () => {
  const parts = (owned: Ledger['owned']) => {
    const w = make({ owned }, true);
    w.addPlayer();
    w.choose('dive');
    // Parts are never made, only taken out of hiding.
    const about = () => w.loose.filter((l) => PARTS.some((k) => k === l.kind) && l.by !== BURNT).length;
    const before = about();
    w.mission.castOff?.();
    return about() - before;
  };
  assert.equal(parts([]), 0);
  assert.equal(parts(['crate']), TUNING.parts.crate.reduce((a, b) => a + b, 0));
});

test('the lever slams every hatch but the one somebody is standing in', () => {
  const w = make({ owned: ['slam'] });
  const [p, other] = [w.addPlayer(), w.addPlayer()];
  for (const i of SUB.hatches.keys()) w.open[i] = true;
  const h = SUB.hatches[0]!;
  const middle = { x: (h.x0 + h.x1) / 2, y: h.y0, z: (h.z0 + h.z1) / 2 };
  const at = SUB.slam;
  const by = { x: at.x + 0.9, y: 0, z: at.z };
  Object.assign(p, by);
  Object.assign(other, middle);
  hold(w, p, at, Y.slamSeconds + 0.3);
  assert.deepEqual(SUB.hatches.map((_, i) => w.open[i]), SUB.hatches.map((_, i) => i === 0));
});

test('without the lever there is nothing to pull', () => {
  const w = make();
  const p = w.addPlayer();
  for (const i of SUB.hatches.keys()) w.open[i] = true;
  Object.assign(p, { x: SUB.slam.x + 0.9, y: 0, z: SUB.slam.z });
  hold(w, p, SUB.slam, 1);
  assert.ok(SUB.hatches.every((_, i) => w.open[i]));
});

test('a ledger is read back only if it makes sense', () => {
  assert.deepEqual(cleanLedger({ bank: 5, trips: 2, owned: ['rope', 'rope', 'anchor'], more: 1 }), { bank: 5, trips: 2, owned: ['rope'] });
  for (const bad of [null, 'x', [], {}, { bank: -1, trips: 0, owned: [] }, { bank: 1.5, trips: 0, owned: [] }, { bank: 1, trips: 0, owned: 'rope' }]) assert.equal(cleanLedger(bad), null);
});
