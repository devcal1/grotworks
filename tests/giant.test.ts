/** Rules of the giant, which goes by movement, and cannot be hurt. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAIST } from '../src/sim/diving.ts';
import { inView, watching } from '../src/sim/giant.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { LAMPS } from '../src/sim/power.ts';
import { SALVAGE, placeOf } from '../src/sim/salvage.ts';
import { groundAt, GULF } from '../src/sim/seafloor.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const G = TUNING.giant;
/** Hanging in the trench, with nothing going wrong but what the test brings. */
function down(goblins = 1, y = -182, z = 163) {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, teeming: false, clingy: false });
  w.undersea.sparking = false;
  // The hunter is kept off, and the giant is not.
  w.undersea.director.step = () => {};
  Object.assign(w.craft, { x: 603, y, z, moored: true, running: false, fire: 0, clock: 0 });
  return { w, is: w.undersea.watcher.is, crew: Array.from({ length: goblins }, () => w.addPlayer()) };
}
const run = (w: World, seconds: number, each?: () => void) => { for (let i = 0; i < seconds / STEP; i++) { each?.(); w.step(); } };
/** A diver swimming up and down a few metres of the trench, or hanging there. */
const swim = (w: World, p: Player, moving: boolean, x = 590, y = -190, z = 164) => {
  if (p.dead) return;
  const t = w.tick * STEP;
  Object.assign(p, { x: x + (moving ? Math.sin(t) * 2 : 0), y: y - WAIST, z, vx: moving ? 2.4 : 0, vy: 0, vz: 0, out: true, suit: 0, lamp: false });
  w.suits[0] = 1;
};
/** Straight to the moment it reaches out. */
const rouse = (w: World) => { Object.assign(w.undersea.watcher.is, { mood: 'curious', interest: 0.999 }); };

test('it is roused by what moves below the shelf while its eyes are open, and by nothing else', () => {
  const met = (moving: boolean, y: number, z: number, shut = false) => {
    const { w, is, crew: [p] } = down(1, -140, 124);
    let most = 0;
    run(w, 100, () => { swim(w, p!, moving && !(shut && watching(w.craft.clock)), 603, y, z); most = Math.max(most, is.interest); });
    return most;
  };
  assert.ok(met(true, -190, 164) > G.stirsAt, 'somebody swimming in the trench');
  assert.equal(met(false, -190, 164), 0, 'somebody hanging there');
  assert.ok(met(true, -190, 164, true) < 0.01, 'somebody who swims only while its eyes are shut');
  assert.equal(met(true, -155, 124), 0, 'somebody on the shelf');
});

test('a diver who goes on moving is taken, after a long warning, and one who stops is let be', () => {
  const met = (stopsAfter: number) => {
    const { w, is, crew: [p] } = down(2);
    rouse(w);
    let [began, taken] = [0, 0];
    run(w, 90, () => {
      if (!began && is.mood === 'hunting') began = w.tick;
      swim(w, p!, !began || (w.tick - began) * STEP < stopsAfter);
      if (!taken && p!.dead) taken = (w.tick - began) * STEP;
    });
    return { taken, cause: p!.dead, mood: is.mood };
  };
  const bold = met(Infinity);
  assert.ok(bold.taken > 10, `taken after ${bold.taken.toFixed(1)} seconds`);
  for (const after of [2, 8, bold.taken - 1]) {
    const meek = met(after);
    assert.equal(meek.taken, 0, `stopping after ${after.toFixed(1)} seconds`);
    assert.equal(meek.mood, 'away');
  }
});

/** It takes hold of a sub that would not lie still. */
function held(goblins = 1) {
  const got = down(goblins);
  const { w, is } = got;
  rouse(w);
  run(w, 60, () => { if (is.mood !== 'holding') Object.assign(w.craft, { vx: Math.sin(w.tick * STEP) * 1.8 }); });
  return got;
}
test('it takes hold of a sub that keeps moving, and puts her down if everyone keeps still', () => {
  const { w, is } = down();
  rouse(w);
  let [reached, grabbed, freed] = [0, 0, 0];
  run(w, 60, () => {
    const t = w.tick * STEP;
    if (is.mood === 'hunting') reached ||= t;
    if (is.mood === 'holding') grabbed ||= t;
    if (grabbed && is.mood === 'losing') freed ||= t;
    if (!grabbed) w.craft.vx = Math.sin(t) * 1.8;
  });
  assert.ok(grabbed - reached > 10, `${(grabbed - reached).toFixed(1)} seconds of warning`);
  assert.ok(freed && freed - grabbed < G.calms + 1);
  assert.equal(w.leaks.length, 0);
  assert.ok(w.craft.y > -205, 'and not dropped into the gulf');
});

test('walking about by lamplight gets her squeezed, and in the dark it does not', () => {
  const met = (lamps: boolean) => {
    const { w, is, crew: [p] } = down(1);
    w.leaking = true;
    Object.assign(w, { nextLeak: 9999 });
    w.undersea.grid.on[LAMPS] = lamps;
    rouse(w);
    let seq = 0;
    let squeezed = 0;
    run(w, 90, () => {
      if (is.mood !== 'holding' && !squeezed) w.craft.vx = Math.sin(w.tick * STEP) * 1.8;
      if (is.call.kind === 'squeeze') squeezed = 1;
      // Up and down the helm.
      const t = w.tick * STEP;
      w.queueInput(p!.id, { seq: ++seq, buttons: BUTTON.forward, yaw: Math.floor(t / 1.2) % 2 ? Math.PI / 2 : -Math.PI / 2, pitch: 0 });
    });
    return [...w.harm.values()].filter((h) => h.by === 'giant').length;
  };
  assert.ok(met(true) >= 2);
  assert.equal(met(false), 0);
});

test('a leap or the red lever gets her out of its hand, and it never keeps her for good', () => {
  for (const how of ['leap', 'lever'] as const) {
    const { w, is } = down();
    let highest = -999;
    rouse(w);
    run(w, 60, () => {
      if (is.mood === 'hunting' || is.mood === 'curious') w.craft.vx = Math.sin(w.tick * STEP) * 1.8;
      highest = Math.max(highest, w.craft.y);
      if (is.mood !== 'holding') return;
      if (how === 'lever') Object.assign(w.craft, { blown: true, moored: false });
      else w.undersea['jump']();
    });
    assert.ok(is.mood === 'losing' || is.mood === 'away', how);
    assert.ok(highest > -181, `${how}: up at ${highest}`);
  }
  const { w, is } = held();
  assert.notEqual(is.mood, 'hunting');
  // Somebody at the throttle who will not let go.
  is.mood = 'holding';
  run(w, 60, () => Object.assign(w.craft, { throttle: 1, running: true, fire: 1 }));
  assert.notEqual(is.mood, 'holding');
});

test('it leaves off when the great hunter is about, and the tooth can be got at', () => {
  const { w, is, crew: [p] } = down();
  w.undersea.hunter.mood = 'curious';
  w.undersea['prowler'].step = () => null;
  run(w, 30, () => swim(w, p!, true));
  assert.equal(is.mood, 'away');
  const tooth = placeOf(SALVAGE.find((k) => k.shape === 'tooth')!);
  assert.ok(groundAt(tooth.x, tooth.z) > -209 && tooth.z < GULF.z0, 'it lies on the floor of the trench');
  assert.ok(inView({ ...tooth, y: tooth.y + 3 }), 'in full view of anybody who swims to it');
  assert.ok(!inView({ ...tooth, y: tooth.y + 0.8 }), 'but the edge hides whoever keeps to the floor');
});
