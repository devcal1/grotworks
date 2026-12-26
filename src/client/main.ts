import { ASHORE } from '../sim/hull.ts';
import { SUB } from '../sim/level.ts';
import { vesselOf } from '../sim/levels.ts';
import { aboard } from '../sim/diving.ts';
import { findTarget } from '../sim/use.ts';
import { cleanGuise, type Guise } from '../sim/guise.ts';
import { cleanCode, cleanName, isCode } from '../net/protocol.ts';
import type { Ship } from '../sim/race.ts';
import { TUNING } from '../tuning.ts';
import { rehearse, Sound } from './audio.ts';
import { BUTTON } from '../sim/movement.ts';
import { crosshair, pointed, trained } from './aim.ts';
import { layGun } from '../sim/gunnery.ts';
import { Learned } from './learned.ts';
import { Calls } from './calls.ts';
import { Fate } from './fate.ts';
import { Guide } from './guide.ts';
import { BreathMeter } from './breath.ts';
import { Controls } from './input.ts';
import { keys, KeysPage, startKeys } from './keys.ts';
import { Mirror } from './mirror.ts';
import { Prompt } from './prompt.ts';
import { Menu } from './menu.ts';
import { NameTags } from './names.ts';
import { Settings } from './settings.ts';
import { View } from './scene/view.ts';
import { seaOf, Session, type TokenStore } from './session.ts';
import { hostKey, TuningPanel } from './tuning-panel.ts';

const query = new URLSearchParams(location.search);
const canvas = document.getElementById('view') as HTMLCanvasElement;
const host = hostKey();

/**
 * This tab's own token survives a refresh. The browser-wide copy lets someone who closed the
 * tab and reopened the link get their goblin back, without two open tabs fighting over it.
 */
const tokens: TokenStore = {
  load(crew) {
    try {
      const key = `grotworks:${crew}`;
      const own = sessionStorage.getItem(key);
      if (own) return { token: own, claim: 'tab' };
      return { token: localStorage.getItem(key) ?? undefined, claim: 'browser' };
    } catch {
      return {};
    }
  },
  save(crew, token) {
    try {
      sessionStorage.setItem(`grotworks:${crew}`, token);
      localStorage.setItem(`grotworks:${crew}`, token);
    } catch { /* Storage is blocked; only rejoining after a refresh is lost. */ }
  },
};

/** The crew this browser was last in, which can be come back to long after. */
const LAST = 'grotworks:last';
function lastCrew(): string {
  try {
    const code = cleanCode(localStorage.getItem(LAST) ?? '');
    return isCode(code) ? code : '';
  } catch {
    return '';
  }
}
function setLast(crew: string): void {
  try {
    if (crew) localStorage.setItem(LAST, crew);
    else localStorage.removeItem(LAST);
  } catch { /* Storage is blocked; the code has to be typed. */ }
}

function setLink(crew: string): void {
  const url = new URL(location.href);
  if (crew) url.searchParams.set('crew', crew);
  else url.searchParams.delete('crew');
  if (url.href !== location.href) history.replaceState(null, '', url);
}

let oriented = false;
const session = new Session({
  url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`,
  tokens,
  lag: Number(query.get('lag')) || 0,
  jitter: Number(query.get('jitter')) || 0,
  onStatus(status, why) {
    if (status === 'playing') {
      setLink(session.crew);
      setLast(session.crew);
    }
    // A crew that never earned anything is not kept.
    if (why === 'no-crew' && session.crew === lastCrew()) setLast('');
    if (status !== 'playing') menu.setLast(lastCrew());
    if (status === 'idle' || status === 'refused') {
      oriented = false;
      if (document.pointerLockElement) document.exitPointerLock();
    }
    menu.setStatus(status, session.crew, why);
  },
});
const controls = new Controls(canvas, (captured) => menu.setPlaying(captured));
const sound = new Sound();
/** How the player likes to see things, for the view to follow. */
const sight = { wide: 75, sway: 1 };
const settings = new Settings(({ music, sounds, voices, mouse, view, sway }) => {
  sound.tunes = music / 100;
  sound.effects = sounds / 100;
  sound.voices = voices / 100;
  controls.speed = mouse / 100;
  Object.assign(sight, { wide: view, sway: sway / 100 });
});
startKeys();
new KeysPage();
addEventListener('keydown', (e) => {
  if (keys.action(e.code) === 'music' && !e.repeat && controls.captured) settings.toggleMusic();
});
/** The player's name, kept for next time. */
const nameBox = document.getElementById('name') as HTMLInputElement;
try {
  nameBox.value = cleanName(localStorage.getItem('grotworks:name') ?? '');
} catch { /* Storage is blocked; it has to be typed again. */ }
session.name = nameBox.value;
try {
  session.guise = cleanGuise(JSON.parse(localStorage.getItem('grotworks:guise') ?? 'null')) ?? null;
} catch { /* As above, or not written by this game. */ }
const mirror = new Mirror((guise: Guise) => {
  session.dress(guise);
  try {
    localStorage.setItem('grotworks:guise', JSON.stringify(guise));
  } catch { /* As above. */ }
});
/** Is our goblin close enough to the mirror to use it? */
let atMirror = false;
const names = new NameTags();
const prompt = new Prompt();
const fate = new Fate();
const guide = new Guide();
const calls = new Calls();
const learned = new Learned();
session.practice = learned.practice;
const breath = new BreathMeter();
const panel = host ? new TuningPanel((dials) => session.tune(host, dials)) : null;
const menu: Menu = new Menu({
  start: () => session.join(),
  resume: () => session.join(lastCrew()),
  join: (code) => session.join(cleanCode(code)),
  play: () => {
    sound.start();
    void controls.capture();
  },
  rename: (typed) => {
    const name = cleanName(typed);
    session.rename(name);
    try {
      localStorage.setItem('grotworks:name', name);
    } catch { /* As above. */ }
  },
  bot: (dismiss) => session.bot(dismiss),
  leave: () => {
    sound.stop();
    session.leave();
    setLink('');
  },
});

menu.setLast(lastCrew());

async function run(): Promise<void> {
  const view = await View.create(canvas, SUB, query.has('webgl'), (part) => menu.setLoading(part));
  view.likes = sight;
  menu.setLoading(null);
  console.info(`Drawing with ${view.backend}`);
  rehearse();

  const linked = cleanCode(query.get('crew') ?? '');
  if (linked) session.join(linked);

  const STEP_MS = 1000 / TUNING.net.stepsPerSecond;
  let last = performance.now();
  let owed = 0;
  let frames = 0;
  let dive = 0;
  let wasDead = false;
  let wasPost = -1;
  /** The ship whose gun we are at, as last drawn. */
  let aboardOf: Ship | null = null;
  /** Which way the player is looking. At a gun that is where the crosshair is, whatever the sea does to the picture. */
  const facing = (on = aboardOf): [yaw: number, pitch: number] => {
    if (!on) return [controls.yaw, controls.pitch];
    const { yaw, pitch } = view.along(on, controls);
    return [yaw, pitch];
  };
  /** Still to be turned, to face along a gun. */
  let turning = { yaw: 0, pitch: 0 };
  let wasOut = false;
  let wasAshore = false;
  /** In the sub one looks round relative to it, and outside, to the world. */
  const turnWithSub = () => {
    if (session.outside === wasOut) return;
    wasOut = session.outside;
    const heading = session.reckon(1)?.heading ?? 0;
    controls.yaw += wasOut ? -heading : heading;
  };
  view.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const elapsed = Math.min(now - last, 250);
    last = now;
    owed += elapsed;
    const self = session.self(1);
    if (self && !oriented) {
      controls.yaw = self.yaw;
      controls.pitch = self.pitch;
      oriented = true;
    }
    // A new goblin looks where it is put, not where the last one was looking.
    if (self) {
      const { latest } = session;
      const level = latest ? vesselOf(latest) : SUB;
      if (wasDead && !self.dead) {
        controls.yaw = self.climbing > 0 ? level.spares.yaw : level.spawns[self.look % level.spawns.length]!.yaw;
        controls.pitch = 0;
      } else if (latest && dive && latest.dive !== dive) {
        const spawns = latest.trip.phase === 'dock' ? level.dock.spawns : level.spawns;
        controls.yaw = spawns[self.look % spawns.length]!.yaw;
        controls.pitch = 0;
        fate.blink();
      } else if (wasAshore && self.x < ASHORE) {
        controls.yaw = level.aboard[0]!.yaw;
        controls.pitch = 0;
        fate.blink();
      } else if (dive && !wasAshore && self.x > ASHORE) {
        // Somebody chose the other vessel, and this one has been cleared.
        controls.yaw = level.dock.spawns[0]!.yaw;
        controls.pitch = 0;
        fate.blink();
      }
      // Taking hold of a gun turns one to face out along it.
      const at = latest?.ship || latest?.plane ? level.posts[self.post] : undefined;
      if (self.post !== wasPost && at && (at.gun !== undefined || at.thrower !== undefined || at.turret !== undefined)) turning = { yaw: Math.atan2(Math.sin(at.yaw - controls.yaw), Math.cos(at.yaw - controls.yaw)), pitch: -controls.pitch };
      wasPost = self.post;
      const share = 1 - Math.exp(-elapsed / 70);
      for (const k of ['yaw', 'pitch'] as const) {
        controls[k] += turning[k] * share;
        turning[k] *= 1 - share;
      }
      wasAshore = self.x > ASHORE;
      wasDead = !!self.dead;
      dive = latest?.dive ?? dive;
    }
    for (; owed >= STEP_MS; owed -= STEP_MS) {
      const crew = session.others(now).map((p) => p.guise);
      session.step(mirror.step(controls.take(), atMirror, self && self.x > ASHORE && controls.captured ? self.guise : null, crew), ...facing());
      turnWithSub();
    }
    turnWithSub();
    const part = owed / STEP_MS;
    const scene = session.scene(now);
    if (scene) {
      scene.others = scene.others.map((p) => aboard(scene.sub.craft, p));
      // Our own diver is drawn a little ahead of everything else, so the sub it swims beside must be too.
      if (session.outside) scene.sub = { ...scene.sub, craft: session.reckon(part) ?? scene.sub.craft };
    }
    const swimmer = session.self(part);
    const me = swimmer && scene ? aboard(scene.sub.craft, swimmer) : swimmer;
    const look = { yaw: controls.yaw + (me?.out ? scene?.sub.craft.heading ?? 0 : 0), pitch: controls.pitch };
    // One's own gun points where one looks at once, and not when the server says so.
    const post = me && scene?.sub.ship && !me.dead ? vesselOf(scene.sub).posts[me.post] : undefined;
    const laid = post && (post.gun !== undefined || post.thrower !== undefined) ? layGun(scene!.sub.ship!, post, ...facing(aboardOf = scene!.sub.ship!)) : null;
    if (!laid) aboardOf = null;
    if (laid) scene!.sub = { ...scene!.sub, ship: pointed(scene!.sub.ship!, post!, laid) };
    const turret = me && scene?.sub.plane && !me.dead ? vesselOf(scene.sub).posts[me.post]?.turret : undefined;
    const aimed = turret === undefined ? null : trained(scene!.sub.plane!, turret, look.yaw, look.pitch);
    if (aimed) scene!.sub = { ...scene!.sub, plane: aimed.plane };
    crosshair(laid, laid && scene!.sub.ship!, post, aimed);
    view.primping = mirror.open;
    view.following = controls.holds(BUTTON.jump);
    view.code = session.crew;
    mirror.draw(me?.guise ?? null, scene?.others.map((p) => p.guise) ?? []);
    view.draw(me, look, scene?.others ?? [], now / 1000, elapsed / 1000, scene?.sub, session.patches);
    const { latest } = session;
    names.update(view.peeringDown ? [] : scene?.others ?? [], scene?.sub ?? null, view.camera, view.abroad, elapsed / 1000, view.drawnAt);
    const able = me && latest && controls.captured && !me.adrift && !me.down && !me.climbing && !me.lock && !latest.loss && !latest.trip.result;
    // Bots give up their places.
    const taken = new Set(scene?.others.filter((p) => !p.bot).map((p) => p.post));
    const worn = new Set(scene?.others.map((p) => p.suit));
    const target = able && me.post < 0 && !mirror.open ? findTarget(vesselOf(latest), latest.leaks, me, { trip: latest.trip, craft: scene!.sub.craft, pose: scene!.sub.craft, sea: seaOf(scene!.sub), practice: latest.trip.mission === 'dive' ? me.practice : undefined, sharks: latest.sharks, ticks: latest.ticks, lampjaws: latest.pack.fish, gone: latest.ship?.anchor.is === 'gone', arms: latest.ship, id: session.id, loose: latest.loose, octopuses: latest.octopuses, crew: scene!.others, torn: (latest.ship?.torn ?? 0) > 0, engines: latest.plane?.engines, bay: latest.plane, fires: latest.ship ? [] : latest.fires, boxes: latest.ship ? [] : latest.grid.boxes }) : null;
    atMirror = target?.kind === 'mirror';
    prompt.show(target, latest, me, { posts: taken, suits: worn, pot: !!scene?.others.some((p) => p.lock), armed: new Set(scene?.others.filter((p) => p.armed).map((p) => p.id)) }, !!scene?.others.some((p) => p.adrift && !p.dead));
    // What it learned in another crew is told to the next, and to this one if the server starts afresh.
    if (session.status === 'playing') learned.update(me, scene?.others ?? [], now);
    else learned.forget();
    session.practice = learned.practice;
    const going = latest?.trip.going;
    const called = latest ? calls.say(latest, now, !!me?.out || !!scene?.others.some((p) => p.out && !p.dead)) : '';
    const news = !able ? (me?.adrift && !me.dead && latest?.plane ? 'You are out on the end of a line! Shout for somebody to haul you in from the tail.' : me?.adrift && !me.dead ? 'Overboard! Swim at the ship to stay near, and shout for a rope.' : '') : going ? `Casting off in ${Math.ceil(going)}.` : called || keys.say(learned.say() || guide.say(latest, me, scene?.others ?? [], now));
    prompt.advise(me && !me.dead && (able || me.lock || me.adrift) ? me : null, laid ? scene!.sub : latest, mirror.open && !going ? '' : news, now, laid, aimed);
    breath.update(me, latest, view.under);
    fate.update(me, latest, view.watching, [...(scene?.others ?? []), ...(me ? [me] : [])]);
    if (!controls.captured) menu.setCrew(session.everyone, session.id);
    if (!controls.captured) panel?.update(session.status === 'playing' ? latest?.dials : undefined);
    if (me && scene) sound.update(me, view.watching ? view.ears : me, scene.others, scene.sub, session.patches.length, view, elapsed / 1000);
    frames++;
  });

  // Begun once there is a picture to look at. Going somewhere before it is done only means a stall.
  view.warmRest().then(() => performance.mark('all ready'), (error) => console.error(error));

  // Lets the screenshot script look around and measure. Not used by the game.
  if (query.has('debug')) Object.assign(window, { grotworks: { session, controls, view, sound, mirror, frames: () => frames } });
}

run().catch((error) => {
  console.error(error);
  menu.fail('This browser could not start 3D graphics. A current version of Chrome, Edge or Firefox should work.');
});
