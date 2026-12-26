/** The sub under way: its controls, the rock, the sonar, and what the sea hears. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundAt, MARKS, stacks } from '../src/sim/seafloor.ts';
import { sendPing } from '../src/sim/craft.ts';
import { LOW, MID, SUB } from '../src/sim/level.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';
import { type Player, World } from '../src/sim/world.ts';
import { seeded } from '../src/bots/crew.ts';

const quiet = () => Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false, prowling: false });
let seq = 0;
const run = (w: World, seconds: number, buttons: (p: Player) => number = () => 0) => {
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { seq, buttons: buttons(p), yaw: p.yaw, pitch: p.pitch });
    w.step();
  }
};
/** A goblin with its hands on the wheel or the sonar. */
const manning = (w: World, post: number) => {
  const { x, y, z, yaw } = SUB.posts[post]!;
  const p = Object.assign(w.addPlayer(), { x, y, z, yaw, pitch: -0.2 });
  run(w, 0.3);
  run(w, 0.3, () => BUTTON.use);
  assert.equal(p.post, post);
  run(w, 0.2);
  return p;
};

test('the pilot stands still, works wheel and throttle, and lets go with E', () => {
  const w = quiet();
  const p = manning(w, 0);
  const { craft } = w;
  run(w, 1.5, () => BUTTON.forward | BUTTON.right | BUTTON.jump);
  assert.ok(craft.throttle > 0.6 && craft.wheel === 1);
  assert.equal(craft.ballast, 0, 'the ballast is not up here');
  assert.ok(Math.abs(p.x - SUB.posts[0]!.x) < 0.01);
  run(w, 2);
  assert.equal(craft.wheel, 0, 'a loose wheel comes back');
  assert.ok(craft.throttle > 0.6, 'levers stay where they are put');
  run(w, 0.3, () => BUTTON.use);
  run(w, 0.3);
  assert.equal(p.post, -1);
  run(w, 0.5, () => BUTTON.back);
  assert.ok(p.x < SUB.posts[0]!.x - 0.5, 'walks away');
});

test('the engineer works the ballast beside the engine, and it drifts level when let go', () => {
  const w = quiet();
  manning(w, 2);
  const { craft } = w;
  run(w, 1.5, () => BUTTON.forward);
  assert.ok(craft.ballast > 0.6);
  run(w, 2);
  assert.ok(craft.ballast > 0.6, 'stays while held');
  run(w, 0.3, () => BUTTON.use);
  run(w, 9);
  assert.equal(craft.ballast, 0);
  run(w, 0.3, () => 0);
});

test('nothing moves until coal goes in; then the sub slows as the fire burns down', () => {
  const w = quiet();
  const { craft } = w;
  craft.fire = 0;
  craft.throttle = 1;
  const p = Object.assign(w.addPlayer(), { x: SUB.firebox.x + 0.75, y: LOW, z: SUB.firebox.z, yaw: Math.PI / 2, pitch: -0.3 });
  run(w, 10);
  assert.equal(craft.x, 0, 'a cold engine goes nowhere');
  run(w, 7, () => BUTTON.use);
  assert.ok(craft.fire > 0.7, `${craft.fire}`);
  assert.ok(w.tally.get(p.id)!.stoked >= 7);
  run(w, 14);
  const fast = Math.hypot(craft.vx, craft.vz);
  assert.ok(fast > 2, `${fast}`);
  run(w, 3, () => BUTTON.lamp);
  assert.ok(craft.fire < 0.45, `F rakes it out, ${craft.fire}`);
  Object.assign(craft, { x: 0, z: 0, heading: 0, fire: 0.1 });
  run(w, 8);
  assert.ok(Math.hypot(craft.vx, craft.vz) < fast * 0.7, 'weak with little fire');
  run(w, 40);
  assert.equal(craft.fire, 0);
  // Water over the coals puts them out at once.
  craft.fire = 1;
  w.volumes[2] = 40;
  run(w, 9);
  assert.equal(craft.fire, 0);
});

test('two goblins cannot hold one wheel', () => {
  const w = quiet();
  manning(w, 0);
  const q = Object.assign(w.addPlayer(), { x: 7.8, z: -0.7, y: MID, yaw: -Math.PI / 2 });
  run(w, 0.5, (p) => (p === q ? BUTTON.use : 0));
  assert.equal(q.post, -1);
});

test('the sub waits at anchor, then steers, climbs, and sinks when flooded', () => {
  const w = quiet();
  w.addPlayer();
  const { craft } = w;
  run(w, 20);
  assert.equal(craft.x, 0);
  Object.assign(craft, { moored: false, throttle: 0.7 });
  for (let i = 0; i < 12; i++) {
    // As if somebody held it there.
    craft.ballast = 0.5;
    run(w, 1);
  }
  assert.ok(craft.x > 12 && craft.y > -22, `${craft.x}, ${craft.y}`);
  Object.assign(craft, { throttle: 0, ballast: 0, vy: 0 });
  w.volumes[1] = 160;
  run(w, 6);
  assert.ok(craft.vy < -0.5, 'heavy with water');
});

test('hitting rock never puts the hull inside it, and a hard knock springs a leak close by', () => {
  const w = quiet();
  const p = w.addPlayer();
  const { craft } = w;
  w.leaking = true;
  Object.assign(w, { nextLeak: 1e9 });
  // Straight at the first pillar of rock.
  const rock = stacks()[0]!;
  Object.assign(craft, { moored: false, throttle: 1, heading: Math.PI / 2, x: rock.x, z: rock.z - 45, y: rock.top - 12 });
  let floored = false;
  for (let i = 0; i < 40 && !w.leaks.length; i++) { run(w, 0.5); floored ||= p.down > 0; }
  assert.ok(craft.jolt.hard > TUNING.craft.leakAt);
  assert.ok(craft.jolt.x > 6, 'struck at the bow');
  assert.equal(w.leaks[0]!.room, 0);
  run(w, 30);
  const [bowX, bowZ] = [craft.x + Math.cos(craft.heading) * 11, craft.z + Math.sin(craft.heading) * 11];
  assert.ok(groundAt(bowX, bowZ) < craft.y + 2.5, 'the bow is in open water');
  assert.ok(craft.noise > 0.3, 'and it was loud');
});

test('a ping shows rock and open water, and is loud; the bell is heard only when the sub is quiet', () => {
  const w = quiet();
  w.addPlayer();
  const { craft } = w;
  const rock = stacks()[0]!;
  const { echoes, under } = sendPing({ ...craft, x: rock.x, z: rock.z + 40, y: rock.top - 14, heading: -Math.PI / 2 });
  assert.ok(echoes[0]! > 20 && echoes[0]! < 40, `${echoes[0]} m to the rock ahead`);
  assert.ok(echoes.filter((e) => e === 0).length > 48, 'and open water most of the way round');
  assert.ok(under > 5 && under < 45, `${under}`);
  run(w, 2);
  const before = craft.noise;
  assert.ok(w.ping());
  assert.ok(!w.ping(), 'must wait for the last');
  run(w, 0.6);
  assert.ok(craft.noise > before + 0.3);

  Object.assign(craft, MARKS.at(-30)!, { y: -170, throttle: 1, moored: true });
  run(w, 15);
  const loud = craft.heard.find((h) => h.kind === 'bell')?.loud ?? 0;
  craft.running = false;
  run(w, 5);
  assert.ok(craft.noise < 0.02, `${craft.noise}`);
  assert.ok(craft.heard.find((h) => h.kind === 'bell')!.loud > loud * 1.5);
});

test('the engine stops at a pull on its flywheel, and then nothing drives the sub', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: -4.2, y: LOW, z: 0, yaw: Math.PI / 2, pitch: -0.3 });
  run(w, 1, () => BUTTON.use);
  assert.equal(w.craft.running, false);
  assert.equal(p.post, -1);
  Object.assign(w.craft, { moored: false, throttle: 1 });
  run(w, 5);
  assert.ok(Math.hypot(w.craft.vx, w.craft.vz) < 0.4, 'only drifts');
});

test('a strained hull leaks more often, and always creaks first', () => {
  const leaks = (y: number) => {
    // An octopus or a lampjaw opens leaks too, without a creak.
    const w = Object.assign(new World({ random: seeded(5) }), { mortal: false, clingy: false, teeming: false });
    w.addPlayer();
    w.craft.y = y;
    let count = 0;
    let creaking = false;
    for (let i = 0; i < 1200 / STEP; i++) {
      w.step();
      if (w.leaks.length) {
        assert.ok(creaking, 'no warning');
        count += w.leaks.length;
        w.leaks.length = 0;
      }
      creaking = !!w.sub().omen;
    }
    return count;
  };
  const [shallow, deep] = [leaks(-20), leaks(-215)];
  assert.ok(deep > shallow * 1.6, `${shallow} shallow, ${deep} deep`);
});
