/**
 * Records the game's sounds, a scene at a time, and measures them, since nobody here can listen.
 * Usage: npm run listen -- [output folder] [--only=name,name]
 * Leaves a WAV of each scene, to be played, and prints its loudness, its peak, where its middle pitch
 * lies, and how many short sounds overlapped. Needs Chrome, but no window and no graphics card.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const out = resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'shots/sounds');
mkdirSync(out, { recursive: true });

/** Runs in the browser. Everything it needs, it imports there. */
const record = async (name: string): Promise<{ samples: string; rate: number; crowd: number }> => {
  const load = (path: string) => import(/* @vite-ignore */ path);
  const [{ Sound }, { World }, { SUB }, sites, { NEPHEW }, { landing }, { LANDMARKS }] = await Promise.all(['/src/client/audio.ts', '/src/sim/world.ts', '/src/sim/level.ts', '/src/sim/sites.ts', '/src/sim/salvage.ts', '/src/sim/bombs.ts', '/src/sim/city.ts'].map(load));
  const world = new World();
  if (name.startsWith('air-')) world.trip.mission = 'raid';
  const crew = [0, 1, 2, 3].map(() => world.addPlayer());
  const sub = structuredClone(world.sub());
  sub.trip.phase = 'dive';
  const [self, a, b, c] = crew.map((p) => ({ ...structuredClone(p), awake: true, grounded: true }));
  const room = (of: string) => SUB.rooms.find((r: { name: string }) => r.name === of);
  const stand = (p: typeof self, of: string, dx = 0, z = 0) => Object.assign(p, { x: (room(of).x0 + room(of).x1) / 2 + dx, y: room(of).floor, z, vx: 0, vy: 0, vz: 0 });
  stand(self, 'helm');
  for (const [i, p] of [a, b, c].entries()) stand(p, 'loft', i);
  const seen = { under: false, abroad: false, breaths: [] as object[], beats: [] as object[] };
  let others = [a, b, c];
  const sound = new Sound();
  sound.tunes = 0;
  const depth = (of: string, deep: number) => { sub.levels[SUB.rooms.indexOf(room(of))] = room(of).floor + deep; };
  const steam = (t: number) => Object.assign(sub.craft, { running: true, fire: 0.75, throttle: 1, turns: t * 1.7, vx: 4 });
  const walk = (p: typeof self, t: number) => Object.assign(p, { x: p.x, vx: 3.2 * Math.sign(Math.sin(t)), grounded: true });
  const call = (kind: string, mood: string) => (t: number) => {
    Object.assign(sub.hunter, { mood, x: sub.craft.x + 18, y: sub.craft.y, z: sub.craft.z + 10, call: { ...sub.hunter.call, kind, id: t > 0.6 ? 2 : 1 } });
  };
  const signs = (sign: number) => (t: number) => {
    const turn = Math.floor(t / 1.6);
    for (const [i, p] of [a, b, c].entries()) Object.assign(stand(p, 'helm', 0.5 + i * 0.4, 0.6), turn === i ? { sign, signing: 60 } : { sign: 0, signing: 0 });
  };
  const leak = (id: number, of: string, size: number) => ({ id, room: SUB.rooms.indexOf(room(of)), size, fixed: 0, x: room(of).x0 + 1.5, y: room(of).floor + 1.2, z: 2, yaw: 0, tilt: 0 });
  const blaze = (id: number, of: string, size: number) => ({ id, room: SUB.rooms.indexOf(room(of)), size, x: room(of).x0 + 1.5, y: room(of).floor, z: 1 });
  // One beat every so often, on the frame it falls due.
  const beat = (t: number, every: number, b: object, from = 0): object[] => {
    const turn = t < from ? -1 : Math.floor((t - from) / every) + from * 1000;
    if (turn < 0 || done.has(turn)) return [];
    done.add(turn);
    return [b];
  };
  const done = new Set<number>();
  /** Out in the water this far from something, at this time of the dive. */
  const abroad = (at: { x: number; y: number; z: number }, far: number, t: number, from = 20) => {
    Object.assign(sub.craft, { x: at.x + far, y: at.y + 14, z: at.z, heading: 0, clock: from + t });
    Object.assign(self, { x: 0, y: -14, z: 0, out: true, suit: 0, grounded: false });
    seen.abroad = true;
  };
  /** Down in the trench, at this second of the dive. */
  const gulf = (clock: number) => Object.assign(sub.craft, { x: 603, y: -186, z: 165, heading: 0, clock });
  const scenes: Record<string, (t: number) => void> = {
    still: () => {},
    'engine-beside': (t) => { stand(self, 'engine', 1); steam(t); },
    'engine-from-helm': (t) => steam(t),
    'engine-hatches-shut': (t) => { steam(t); sub.open = sub.open.map(() => false); },
    walking: (t) => walk(self, t),
    wading: (t) => { depth('helm', 0.35); walk(self, t); },
    hammering: () => { Object.assign(stand(a, 'helm', 0.8), { task: 'hammer' }); },
    'pump-wet': (t) => { stand(self, 'hold'); Object.assign(sub.pumps[0], { on: true, flow: 0.8 }); sub.cranks[0] = t * 0.9; },
    'pump-dry': (t) => { stand(self, 'hold'); Object.assign(sub.pumps[0], { on: true, flow: 0 }); sub.cranks[0] = t * 0.9; },
    dripping: () => { depth('helm', 0.1); sub.leaks = [leak(1, 'helm', 0.08)]; },
    jet: () => { sub.leaks = [leak(1, 'helm', 0.9)]; },
    // Power and fire.
    humming: () => { stand(self, 'engine'); Object.assign(self, { x: -3.2, y: 0, z: -1.7 }); },
    switches: (t) => { Object.assign(self, { x: -3.2, y: 0, z: -1.7 }); sub.grid.on[3] = Math.floor(t / 0.8) % 2 === 1; seen.beats = beat(t, 0.8, { what: 'flip', at: SUB.board.switches[3], hard: 1, who: 0, index: 3, open: !sub.grid.on[3] }); },
    'main-falls': (t) => { sub.grid.main = t < 1 || t > 4; seen.beats = [...beat(t, 9, { what: 'main', at: SUB.board.main, hard: 1, who: 0, open: true }, 1), ...beat(t, 9, { what: 'main', at: SUB.board.main, hard: 1, who: a.id, open: false }, 4)]; },
    crackling: (t) => { sub.grid.boxes[0].damp = Math.min(1, 0.1 + t / 6); },
    giantBreath: (t) => { gulf(t < 7 ? 38 + t : 19 + t); },
    giantStirs: (t) => { gulf(5 + t); Object.assign(sub.giant, { mood: t > 1 ? 'curious' : 'away', call: { id: t > 1 ? 2 : 1, kind: 'stir' } }); },
    giantReaches: (t) => { gulf(5 + t); Object.assign(sub.giant, { mood: t > 1 ? 'hunting' : 'curious', hand: { x: 603, y: -210, z: 215 }, call: { id: t > 1 ? 2 : 1, kind: 'reach' } }); },
    giantHolds: (t) => { gulf(5 + t); Object.assign(sub.giant, { mood: 'holding', grip: 1, hand: { x: 603, y: -185, z: 169.4 }, call: { id: t > 5 ? 3 : t > 1 ? 2 : 1, kind: t > 5 ? 'squeeze' : 'grab' } }); },
    giantGoes: (t) => { gulf(5 + t); Object.assign(sub.giant, { mood: t > 1 ? 'losing' : 'holding', hand: { x: 603, y: -190, z: 175 }, call: { id: t > 1 ? 2 : 1, kind: 'sigh' } }); },
    lampjaws: (t) => {
      const mood = t < 2 ? 'curious' : 'hunting';
      const fish = [0, 1, 2].map((i) => ({ id: i + 1, x: sub.craft.x + Math.cos(t * 0.4 + i) * 13, y: sub.craft.y, z: sub.craft.z + Math.sin(t * 0.4 + i) * 13, heading: 0, pitch: 0, mood: i === 0 && t > 2 ? (t % 2 < 1 ? 'turning' : 'darting') : 'circling' }));
      Object.assign(sub.pack, { mood, interest: 1, fish, blows: Math.max(0, Math.floor((t - 1.5) / 2)), struck: 1 });
    },
    'tick-beside': () => { stand(self, 'engine', 0); sub.ticks = [{ id: 1, spot: 14, far: 0, mood: 'feeding', fat: 0.6, loose: 0 }]; },
    'tick-from-helm': () => { sub.ticks = [{ id: 1, spot: 14, far: 0, mood: 'feeding', fat: 0.6, loose: 0 }]; },
    'tick-off': (t) => { Object.assign(self, { x: -1.6, y: -0.9, z: 6.2, out: true, suit: 0 }); seen.abroad = true; sub.ticks = [{ id: 1, spot: 14, far: t > 3 ? t - 3 : 0, mood: t > 3 ? 'leaving' : 'feeding', fat: 0.8, loose: Math.min(1, t / 3) }]; },
    shorting: (t) => { const gone = t > 1.5; Object.assign(sub.grid.boxes[0], { damp: gone ? 0 : 0.8, broken: gone, sparks: gone ? Math.max(0, 4 - t) : 0 }); sub.grid.main = !gone; seen.beats = beat(t, 9, { what: 'zap', at: SUB.junctions[0], hard: 1, who: 0, index: 0 }, 1.5); },
    fan: () => { stand(self, 'stores'); Object.assign(self, { x: 4, z: -1 }); },
    'fire-small': () => { sub.fires = [blaze(1, 'helm', 0.2)]; },
    'fire-big': () => { sub.fires = [blaze(1, 'helm', 1), blaze(2, 'helm', 0.8)]; },
    'fire-next-door': () => { sub.fires = [blaze(1, 'hold', 1)]; },
    beating: (t) => { sub.fires = [blaze(1, 'helm', 0.6)]; seen.beats = beat(t, 0.62, { what: 'beat', at: sub.fires[0], hard: 1, who: a.id }); },
    dousing: (t) => { sub.fires = t < 2 ? [blaze(1, 'helm', 0.6)] : []; const at = blaze(1, 'helm', 0.6); seen.beats = [...beat(t, 9, { what: 'douse', at, hard: 1, who: a.id }, 1.9), ...beat(t, 9, { what: 'out', at, hard: 0.7, who: a.id }, 2)]; },
    hatches: (t) => { stand(self, 'hold', 1); sub.open = sub.open.map((_: boolean, i: number) => i > 0 || Math.floor(t / 1.5) % 2 === 0); },
    waving: signs(1), pointing: signs(2), cheering: signs(3), hushing: signs(4), taunting: signs(5),
    dying: (t) => { for (const [i, p] of [a, b, c].entries()) Object.assign(stand(p, 'helm', 0.6), { dead: t > 0.5 + i * 1.5 ? 'choked' : null }); },
    floored: (t) => { for (const [i, p] of [a, b, c].entries()) Object.assign(stand(p, 'helm', 0.6), { down: t > 0.5 + i * 1.2 ? 20 : 0 }); },
    hauling: () => { for (const p of [a, b]) Object.assign(stand(p, 'helm', 0.6), { task: 'station', at: { kind: 'pump', index: 0 } }); },
    sleeping: () => { Object.assign(stand(a, 'helm', 0.6), { awake: false }); },
    'call-curious': call('curious', 'curious'), 'call-hunting': call('hunting', 'hunting'), 'call-losing': call('losing', 'losing'),
    'call-charge': call('charge', 'hunting'), 'call-stalking': call('stalking', 'stalking'), 'call-lunge': call('lunge', 'stalking'),
    'call-fooled': call('fooled', 'fooled'), 'call-stung': call('stung', 'losing'),
    // What is sent off to draw things away, and the pulse.
    'tube-fired': (t) => { stand(self, 'loft', 2); if (t > 0.6) sub.lures = [{ id: 1, kind: 'flare', x: sub.craft.x + 9, y: sub.craft.y + 3 - t * 0.5, z: sub.craft.z + 5, heading: 0, age: t - 0.6, left: 34 - t }]; seen.beats = beat(t, 99, { what: 'launch', at: SUB.tube, hard: 1, who: 0 }, 0.6); },
    drumming: (t) => { sub.lures = [{ id: 1, kind: 'drummer', x: sub.craft.x + 6 + t * 1.5, y: sub.craft.y + 2, z: sub.craft.z + 6 + t, heading: 0, age: 1 + t, left: 31 - t }]; },
    'drummer-bitten': (t) => { sub.lures = t < 5 ? [{ id: 1, kind: 'drummer', x: sub.craft.x + 14, y: sub.craft.y + 2, z: sub.craft.z + 12, heading: 0, age: 9 + t, left: t < 1.5 ? 23 - t : 6 - t }] : []; if (t > 1.2) call('fooled', 'fooled')(t); },
    pulse: (t) => { stand(self, 'engine', 0); seen.beats = beat(t, 99, { what: 'pulse', at: SUB.board.main, hard: 1, who: 0 }, 0.6); sub.grid.main = t < 0.6; },
    'pulse-from-helm': (t) => { seen.beats = beat(t, 99, { what: 'pulse', at: SUB.board.main, hard: 1, who: 0 }, 0.6); sub.grid.main = t < 0.6; },
    // Trades.
    leap: (t) => { sub.craft.leapt = t > 0.6 ? t - 0.6 : 25; sub.craft.jolt = { id: t > 0.6 ? 1 : 0, x: 0, y: -2.6, z: 0, hard: 0.8 }; },
    'flat-out': (t) => { stand(self, 'engine', 1); steam(t); sub.craft.steam = t > 0.6 ? Math.max(0, 5 - t) : 0; },
    learned: (t) => { stand(a, 'helm', 0.8); self.practice = self.practice.map((_: number, i: number) => (i === 0 && t > 0.6 ? 1 : 0)); a.practice = a.practice.map((_: number, i: number) => (i === 1 && t > 3 ? 1 : 0)); },
    thrown: (t) => { Object.assign(self, { out: true, suit: 0, grounded: false }); seen.abroad = true; sub.darts = t > 0.6 && t < 1.5 ? [{ id: 1, x: sub.craft.x + 3, y: sub.craft.y, z: sub.craft.z + 5, vx: 17, vy: 0, vz: 0, age: 0 }] : []; },
    // The village and the Kettles. Each is heard from a diver a few metres off, with the sub overhead.
    organ: (t) => abroad(sites.PLACES.sump.beacon, 6, t),
    'organ-far': (t) => abroad(sites.PLACES.sump.beacon, 45, t),
    hammer: (t) => abroad(sites.PLACES.kettles.beacon, 9, t),
    geyser: (t) => abroad({ ...sites.GEYSERS[0], y: sites.KETTLES.floor + 1 }, 9, t, 101),
    'geyser-aboard': (t) => { abroad({ ...sites.GEYSERS[0], y: sites.KETTLES.floor + 1 }, 9, t, 101); stand(self, 'helm'); self.out = seen.abroad = false; },
    'valve-turning': (t) => { abroad(sites.CHORES[4], 1.2, t, 112); sub.trip.chores[4] = Math.min(1, t / 4); },
    'lantern-lit': (t) => { abroad(sites.CHORES[0], 1.2, t); sub.trip.chores[0] = Math.min(1, t / 2.5); },
    nephew: (t) => { abroad(sub.trip.pieces[NEPHEW], 3, t); },
    'nephew-aboard': (t) => { stand(self, 'hold'); sub.craft.clock = t; sub.trip.stowed = [NEPHEW]; },
    ...Object.fromEntries([['bell', 0], ['organ', 3], ['hammer', 7]].map(([kind, job]) => [`ears-${kind}`, (t: number) => {
      Object.assign(self, { ...SUB.posts.find((p: { kind: string }) => p.kind === 'sonar').at, post: SUB.posts.findIndex((p: { kind: string }) => p.kind === 'sonar') });
      sub.trip.job = job;
      Object.assign(sub.craft, { clock: t, heard: [{ kind, bearing: 0.4, loud: 0.5 }] });
    }])),
    ping: (t) => { if (t > 0.4) sub.craft.ping = { id: 1, age: 0, x: 0, y: 0, z: 0, echoes: [30, 45, 80], shape: null }; },
    rammed: (t) => { sub.craft.jolt = { id: t > 0.5 ? 1 : 0, x: 6, y: 0, z: 2, hard: 2 }; },
    strained: () => { sub.craft.strain = 0.9; },
    outside: () => { Object.assign(self, { out: true, suit: 0, grounded: false }); Object.assign(seen, { abroad: true, breaths: Math.random() < 0.012 ? [{ id: self.id, way: Math.random() < 0.5 ? 'in' : 'out' }] : [] }); },
    // The aeroplane. Everything of hers begins with air-, which is what gives this crew one.
    ...Object.fromEntries(Object.entries({
      cruise: () => {},
      wing: () => { Object.assign(self, { x: 1.6, y: 0.72, z: 4.4 }); },
      tail: () => { Object.assign(self, { x: -11, y: -0.2, z: 0 }); },
      nose: () => { Object.assign(self, { x: 10, y: -1.35, z: 0 }); },
      stands: () => { Object.assign(sub.plane, { phase: 'stands', speed: 0 }); },
      runs: (t: number) => { Object.assign(sub.plane, { phase: 'runs', speed: 6 + t * 3 }); },
      weaving: (t: number) => { Object.assign(sub.plane, { bank: Math.sin(t * 1.3) * 0.5, climb: Math.sin(t) * 4 }); },
      hot: (t: number) => { Object.assign(sub.plane.engines[1], { heat: 0.75 + t * 0.04 }); },
      fit: () => { Object.assign(sub.plane.engines[1], { heat: 0.95, fit: true }); },
      alight: () => { Object.assign(sub.plane.engines[1], { heat: 1, blaze: 0.8 }); },
      fire: () => { sub.fires = [{ id: 1, room: 1, size: 0.8, x: 7, y: -0.45, z: 0.8 }]; },
      falling: (t: number) => { Object.assign(sub.plane, { climb: -9, y: 110 - t * 9 }); },
      home: (t: number) => { Object.assign(sub.plane, { climb: -2.5, y: 170 - t * 2.5, been: true, x: -11800 }); },
      holed: () => { sub.holes = [{ x: 6.6, y: 0.4, z: 1.7, pull: 0.9 }]; },
      // The tune, as it is and with everything wrong, and with the gentry about.
      march: () => { sound.tunes = 0.7; },
      'march-gentry': () => { sound.tunes = 0.7; sub.plane.decorum = { x: 60, y: 10, z: 160, heading: 0, mood: 'busy', bags: [0, 0, 0], ports: 0, bangs: 0 }; },
      sirens: (t: number) => { Object.assign(sub.plane, { x: -3760 + t * 42, z: 0 }); },
      // Something brought down, a miss in a field, and one that did not go off.
      ...Object.fromEntries(([['cheers', 0, false], ['groans', 9000, false], ['cough', 0, true]] as const).map(([kind, off, dud]) => [kind, () => {
        const m = LANDMARKS[0]!;
        const drop = { id: 1, kind: 0, at: 10, x: m.x + off, y: 1500, z: m.z, vx: 0, vy: 0, vz: 0, seed: 0.3, dud };
        const lands = drop.at + landing(drop).after;
        // The bang itself is over before this starts.
        Object.assign(sub.plane, { clock: sub.plane.clock - 40 + lands + 1.2, x: 0, z: 0, been: true, drops: [drop], downs: off || dud ? [] : [{ mark: 0, at: lands, way: 0, seed: 0.1 }] });
      }])),
      everything: (t: number) => {
        sound.tunes = 0.7;
        Object.assign(sub.plane, { bank: Math.sin(t * 1.3) * 0.5, climb: -9, y: 110 - t * 9 });
        Object.assign(sub.plane.engines[0], { heat: 1, blaze: 0.8 });
        Object.assign(sub.plane.engines[1], { heat: 0.95, fit: true });
        sub.holes = [{ x: 6.6, y: 0.4, z: 1.7, pull: 0.9 }];
      },
    }).map(([kind, does]) => [`air-${kind}`, (t: number) => {
      if (!sub.plane) return;
      Object.assign(self, { x: 7.3, y: -0.45, z: 0.1 });
      for (const e of sub.plane.engines) Object.assign(e, { fire: 0.6, heat: 0.4 });
      Object.assign(sub.plane, { phase: 'flies', x: -2600, y: 1500, z: 240, speed: 42, clock: 40 + t });
      does(t);
    }])),
    music: () => { sound.tunes = 0.7; },
    'music-and-engine': (t) => { sound.tunes = 0.7; steam(t); },
    everything: (t) => {
      sound.tunes = 0.7;
      steam(t);
      for (const name of ['helm', 'hold', 'engine', 'lock']) depth(name, 0.5);
      sub.leaks = ['helm', 'hold', 'engine', 'lock', 'stores', 'loft'].map((of, i) => leak(i + 1, of, 0.3 + i * 0.1));
      Object.assign(stand(a, 'helm', 0.7), { task: 'hammer' });
      Object.assign(stand(b, 'hold', 0.7), { task: 'station', at: { kind: 'pump', index: 0 } });
      Object.assign(sub.pumps[0], { on: true, flow: 0.8 });
      sub.cranks[0] = t;
      walk(self, t);
      Object.assign(stand(c, 'helm', -0.5), { sign: 1 + (Math.floor(t / 1.5) % 5), signing: 60 });
      call(t > 3 ? 'charge' : 'hunting', 'hunting')(t);
      sub.hunter.call.id = t > 3 ? 3 : 2;
      sub.craft.jolt = { id: t > 5 ? 1 : 0, x: 6, y: 0, z: 2, hard: 2 };
    },
  };
  if (name === '?') return { samples: Object.keys(scenes).join(), rate: 0, crowd: 0 };
  const act = scenes[name]!;
  // What was so before the ears opened is not news.
  act(0);
  sound.start();
  const context = sound.context as AudioContext;
  const tap = context.createScriptProcessor(4096, 2, 2);
  const heard: Float32Array[] = [];
  let going = false;
  tap.onaudioprocess = (e) => { if (going) heard.push(e.inputBuffer.getChannelData(0).slice(), e.inputBuffer.getChannelData(1).slice()); };
  sound.master.connect(tap).connect(context.destination);
  await context.resume();
  let [crowd, last] = [0, performance.now()];
  const began = last + 700;
  const seconds = 6;
  await new Promise<void>((done) => {
    const timer = setInterval(() => {
      const now = performance.now();
      const t = Math.max(0, (now - began) / 1000);
      going = now > began;
      act(t);
      sound.update(self, self, others, structuredClone(sub), 0, seen, (now - last) / 1000);
      crowd = Math.max(crowd, sound.live);
      last = now;
      if (t > seconds) { clearInterval(timer); done(); }
    }, 16);
  });
  const both = new Int16Array(heard.length * 4096);
  for (let i = 0; i < heard.length; i += 2) for (let k = 0; k < 4096; k++) for (const s of [0, 1]) both[(i * 4096) + k * 2 + s] = Math.max(-1, Math.min(1, heard[i + s]![k]!)) * 32767;
  const bytes = new Uint8Array(both.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  others = [];
  return { samples: btoa(text), rate: context.sampleRate, crowd };
};

function wav(data: Buffer, rate: number): Buffer {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Loudness of the whole and of its loudest tenth of a second, its peak, and the pitch half its changes lie under, by counting them. */
function measure(data: Buffer, rate: number) {
  const s = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
  const db = (x: number) => (20 * Math.log10(Math.max(x, 1e-6))).toFixed(1);
  let [sum, peak, slope, full] = [0, 0, 0, 0];
  const parts: number[] = [];
  const part = Math.floor(rate / 10) * 2;
  for (let i = 0; i < s.length; i++) {
    const v = s[i]! / 32768;
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
    if (Math.abs(v) > 0.999) full++;
    if (i > 1) slope += (v - s[i - 2]! / 32768) ** 2;
    parts[Math.floor(i / part)] = (parts[Math.floor(i / part)] ?? 0) + v * v;
  }
  return { loud: db(Math.sqrt(sum / s.length)), burst: db(Math.sqrt(Math.max(...parts) / part)), peak: db(peak), pitch: Math.round((Math.sqrt(slope / Math.max(sum, 1e-9)) * rate) / (2 * Math.PI)), clipped: full };
}

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', appType: 'custom' });
await server.listen();
const chrome = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome-stable', headless: true,
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--password-store=basic'],
});
let failed = false;
try {
  const { port } = server.httpServer!.address() as { port: number };
  const visit = async (name: string) => {
    const page = await chrome.newPage();
    page.on('pageerror', (e) => { failed = true; console.error(`${name}: ${e}`); });
    await page.goto(`http://127.0.0.1:${port}/src/client/foley.ts`);
    const got = await page.evaluate(record, name);
    await page.close();
    return got;
  };
  const names = (await visit('?')).samples.split(',').filter((n) => !only || only.includes(n));
  console.log(`${'scene'.padEnd(22)}loudness  burst   peak  pitch  at once`);
  // A few at a time, or they get in one another's way.
  for (let i = 0; i < names.length; i += 9) await Promise.all(names.slice(i, i + 9).map(async (name) => {
    const { samples, rate, crowd } = await visit(name);
    const data = Buffer.from(samples, 'base64');
    writeFileSync(join(out, `${name}.wav`), wav(data, rate));
    const m = measure(data, rate);
    console.log(`${name.padEnd(22)}${m.loud.padStart(8)}${m.burst.padStart(7)}${m.peak.padStart(7)}${String(m.pitch).padStart(7)}${String(crowd).padStart(9)}${m.clipped ? `  CLIPPED ${m.clipped}` : ''}`);
  }));
} finally {
  await chrome.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
