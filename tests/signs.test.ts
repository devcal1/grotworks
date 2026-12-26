/** Gestures, and what the rest of the crew are told about what somebody's hands are on. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Doings } from '../src/client/scene/acts.ts';
import { MID, SUB } from '../src/sim/level.ts';
import { BUTTON, SIGN_SHIFT, STEP } from '../src/sim/movement.ts';
import { type Player, SIGNS, type Sub, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const sign = (name: (typeof SIGNS)[number]) => (SIGNS.indexOf(name) + 1) << SIGN_SHIFT;
let seq = 0;
const run = (w: World, p: Player, seconds: number, buttons = 0) => {
  const { yaw, pitch } = p;
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    w.queueInput(p.id, { seq: ++seq, buttons, yaw, pitch });
    w.step();
  }
};
const standing = (spot: Partial<Player>) => {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false, prowling: false });
  const p = Object.assign(w.addPlayer(), { x: 0, y: MID, z: 0.9, yaw: 0, pitch: 0 }, spot);
  run(w, p, 0.3);
  return { w, p };
};

test('a tap makes a whole gesture, and another changes it', () => {
  const { w, p } = standing({});
  run(w, p, STEP * 2, sign('wave'));
  assert.equal(SIGNS[p.sign - 1], 'wave');
  run(w, p, 0.5);
  assert.equal(SIGNS[p.sign - 1], 'wave', 'and goes on once the key is up');
  run(w, p, STEP * 2, sign('taunt'));
  assert.equal(SIGNS[p.sign - 1], 'taunt');
  run(w, p, TUNING.goblin.signSeconds + 0.2);
  assert.equal(p.sign, 0);
  run(w, p, STEP * 2, 7 << SIGN_SHIFT);
  assert.equal(p.sign, 0, 'there are only so many');
});

test('work and a knock put an end to a gesture', () => {
  const pump = SUB.pumps[0]!;
  const { w, p } = standing({ x: pump.x, z: pump.z - 0.7, yaw: Math.PI });
  run(w, p, STEP * 2, sign('cheer'));
  run(w, p, 0.2, BUTTON.use);
  assert.equal(p.sign, 0);
  run(w, p, 0.2);
  run(w, p, STEP * 2, sign('cheer'));
  assert.ok(p.sign);
  p.down = 30;
  run(w, p, 0.1);
  assert.equal(p.sign, 0);
});

test('everyone is told what is being worked, and the hands go round with its crank', () => {
  const pump = SUB.pumps[0]!;
  const { w, p } = standing({ x: pump.x, z: pump.z - 0.7, yaw: Math.PI });
  const doings = new Doings();
  const hands = () => {
    doings.update(w as unknown as Sub, SUB, () => assert.fail('no hatch here'), 0);
    return doings.of(p)?.hands[0]?.at;
  };
  assert.equal(p.at, null);
  assert.equal(hands(), undefined);
  run(w, p, 0.2, BUTTON.use);
  assert.deepEqual(p.at, { kind: 'pump', index: 0 });
  const first = hands()!;
  assert.ok(first.distanceTo(pump as never) < 0.6);
  run(w, p, 0.4, BUTTON.use);
  assert.ok(hands()!.distanceTo(first) > 0.1);
  run(w, p, 0.1);
  assert.equal(p.at, null);
});

test('hands are within reach of everything there is to stand at', () => {
  for (const [post, { x, y, z, yaw }] of SUB.posts.entries()) {
    const { w, p } = standing({ x, y, z, yaw });
    p.post = post;
    const doings = new Doings();
    doings.update(w as unknown as Sub, SUB, () => assert.fail('no hatch here'), 1);
    const act = doings.of(p)!;
    const [right] = act.hands;
    // From where it will have shuffled up to.
    const far = Math.hypot(act.at!.x - x, act.at!.z - z);
    const nearer = Math.max(0, far - act.stand!) / far;
    const chest = { x: x + (act.at!.x - x) * nearer, y: y + 0.75, z: z + (act.at!.z - z) * nearer };
    assert.ok(right!.at.distanceTo(chest as never) < 0.72, `post ${post}: ${right!.at.distanceTo(chest as never)}`);
  }
});
