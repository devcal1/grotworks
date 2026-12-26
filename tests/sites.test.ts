/** The village and the Kettles: where they are, what there is to do there, and what the ground does. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seeded } from '../src/bots/crew.ts';
import { WAIST } from '../src/sim/diving.ts';
import { calmed, countOf, doing, jetAt } from '../src/sim/geysers.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { JOBS, NEPHEW, offersAfter, SALVAGE } from '../src/sim/salvage.ts';
import { clearance, groundAt, ROADS } from '../src/sim/seafloor.ts';
import { CHORES, choresOf, from, GEYSERS, KETTLES, nearestSite, PLACES, SITES, SUMP, voiceOf } from '../src/sim/sites.ts';
import { readings } from '../src/sim/trades.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

const G = TUNING.geyser;
/** Hanging well over somewhere with nothing going wrong. */
function over(site: typeof SUMP, job: number, up = 19) {
  const w = Object.assign(new World({ random: seeded(9) }), { leaking: false, prowling: false });
  w.voyage.is.job = job;
  Object.assign(w.craft, from(site, 0, 0, up), { moored: false, running: false });
  return { w, p: w.addPlayer() };
}
let seq = 0;
/** Keep a diver at a place, holding these buttons and looking down at what is there. */
function labour(w: World, p: Player, at: { x: number; y: number; z: number }, seconds: number, buttons: number = BUTTON.use) {
  for (let i = 0; i < seconds / STEP; i++) {
    Object.assign(p, { x: at.x, y: at.y - WAIST, z: at.z + 0.9, vx: 0, vy: 0, vz: 0, out: true, suit: 0, down: 0 });
    w.queueInput(p.id, { seq: ++seq, buttons, yaw: 0, pitch: -0.2 });
    w.step();
  }
}

test('the board has one job for each place, and every job comes round', () => {
  const seen = new Set<number>();
  for (let trips = 0; trips < 9; trips++) {
    const offers = offersAfter(trips);
    assert.deepEqual(offers.map((i) => JOBS[i]!.site), SITES);
    for (const i of offers) seen.add(i);
  }
  assert.equal(seen.size, JOBS.length);
  assert.deepEqual(new World().trip.offers, offersAfter(0));
});

test('nothing asked for is out of reach', () => {
  for (const [i, c] of CHORES.entries()) if (c.kind !== 'sounding') {
    const free = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => clearance(c.x + Math.cos(k * 0.785) * 1.1, c.y, c.z + Math.sin(k * 0.785) * 1.1).gap > 0.45);
    assert.ok(free, `${c.kind} ${i}`);
  }
  for (const site of SITES) {
    const road = ROADS[site];
    const end = road.at(-1)!;
    assert.equal(nearestSite(end), site);
    assert.ok(Math.hypot(end.x - PLACES[site].beacon.x, end.z - PLACES[site].beacon.z) < 60, `the road to ${site} stops short`);
  }
  // Soundings are taken from over the crosses, so there must be water there for a sub.
  for (const i of choresOf('sounding')) assert.ok(groundAt(CHORES[i]!.x, CHORES[i]!.z) < -120);
});

test('a lantern and a valve take two hands and a while, and count towards the job', () => {
  for (const [site, job, kind] of [[SUMP, 4, 'lantern'], [KETTLES, 7, 'valve']] as const) {
    const { w, p } = over(site, job);
    const all = choresOf(kind);
    labour(w, p, CHORES[all[0]!]!, TUNING.chores[kind] / 2);
    const half = w.trip.chores[all[0]!]!;
    assert.ok(half > 0.3 && half < 0.7, `${kind} ${half}`);
    // Letting go loses nothing.
    labour(w, p, CHORES[all[0]!]!, 1, 0);
    const kept = w.trip.chores[all[0]!]!;
    // The server had an input or two still in hand.
    assert.ok(kept >= half && kept < half + 0.05, `${kind} ${half} then ${kept}`);
    assert.ok(!JOBS[job]!.done(w.trip));
    for (const i of all) {
      labour(w, p, CHORES[i]!, 0.5, 0);
      labour(w, p, CHORES[i]!, TUNING.chores[kind] + 1);
      assert.equal(w.trip.chores[i], 1, `${kind} ${i}`);
    }
    assert.ok(JOBS[job]!.done(w.trip));
  }
});

test('a sounding is a ping over the cross, and nowhere else', () => {
  const { w } = over(KETTLES, 6, 30);
  const [first, ...rest] = choresOf('sounding').map((i) => CHORES[i]!);
  const pingAt = (x: number, z: number) => { Object.assign(w.craft, { x, z, ping: null }); w.ping(); };
  pingAt(first!.x + TUNING.chores.sounding + 3, first!.z);
  assert.ok(w.trip.chores.every((c) => c === 0));
  for (const c of [first!, ...rest]) pingAt(c.x + 5, c.z);
  assert.ok(JOBS[6]!.done(w.trip));
  assert.equal(JOBS[6]!.sofar!(w.trip), 'three of three');
});

test('every geyser rumbles before it blows, blows by the clock, and stops for good once shut', () => {
  const open = CHORES.map(() => 0);
  for (const [i, g] of GEYSERS.entries()) {
    const at = g.start + g.every * 4;
    assert.equal(doing(g, at - G.warns - 0.5).rumble, 0);
    assert.ok(doing(g, at - 0.5).rumble > 0.8);
    assert.ok(doing(g, at + G.blows / 2).blast === 1);
    assert.equal(doing(g, at + G.blows + 0.5).blast, 0);
    assert.equal(countOf(g, at + 1), countOf(g, at - 1) + 1);
    const jet = jetAt(g.x, KETTLES.floor + 2, g.z, at + 1.5, open)!;
    assert.ok(jet.y > G.speed * 0.6, `geyser ${i} hardly blows`);
    assert.equal(jetAt(g.x + G.wide + 3, KETTLES.floor + 2, g.z, at + 1.5, open), null);
    const shut = CHORES.map((c) => (c.kind === 'valve' ? 1 : 0));
    // Two have no valve.
    assert.equal(calmed(i, shut), i < 3);
    assert.equal(jetAt(g.x, KETTLES.floor + 2, g.z, at + 1.5, shut) === null, i < 3);
  }
});

test('a blast throws a diver off, hurts nobody for long, and lifts the sub', () => {
  const { w, p } = over(KETTLES, 7);
  const g = GEYSERS[4]!;
  w.craft.clock = g.start + g.every * 2 - 0.2;
  Object.assign(w.craft, { x: g.x, z: g.z, y: KETTLES.floor + 16, vy: 0 });
  Object.assign(p, { x: g.x + 0.5, y: KETTLES.floor + 2.5, z: g.z, out: true, suit: 0 });
  let [down, high, jolted] = [0, p.y, 0];
  const [was, jolt] = [w.craft.y, w.craft.jolt.id];
  for (let i = 0; i < 3 / STEP; i++) {
    w.step();
    down = Math.max(down, p.down);
    high = Math.max(high, p.y);
    jolted = w.craft.jolt.id - jolt;
  }
  assert.ok(down > 0 && down * STEP <= G.downSeconds + 0.1);
  assert.ok(high > KETTLES.floor + 6, `thrown only to ${(high - KETTLES.floor).toFixed(1)}`);
  assert.ok(!p.dead);
  assert.ok(w.craft.y > was && jolted > 0);
});

test('the sonar\'s readings name the voice of the place they are bound for', () => {
  const { w } = over(SUMP, 0);
  w.craft.heard = SITES.map((s, i) => ({ kind: voiceOf(s), bearing: i, loud: 0.5 }));
  for (const [i, job] of JOBS.entries()) {
    w.voyage.is.job = i;
    const said = readings(w.sub()).join();
    for (const s of SITES) assert.equal(said.includes(`The ${voiceOf(s)}`), s === job.site, `${job.title}: ${said}`);
  }
});

test('Mungo\'s nephew is paid for by the job alone, and is never thrown overboard', () => {
  assert.equal(SALVAGE[NEPHEW]!.worth, 0);
  const { w } = over(SUMP, 3);
  const { is } = w.voyage;
  is.stowed = [20, 21, 22, 23, 24, 25].filter((i) => i !== NEPHEW).concat(NEPHEW);
  for (const i of is.stowed) is.pieces[i]!.at = 'hold';
  w.voyage.dump();
  assert.ok(is.stowed.includes(NEPHEW));
  assert.ok(is.stowed.length < 6);
  assert.ok(JOBS[3]!.done(is));
});
