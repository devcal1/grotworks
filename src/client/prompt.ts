import { keys } from './keys.ts';
import { drawing, loadOn, windAt, windFrom } from '../sim/sails.ts';
import type { LooseKind, Post } from '../sim/level.ts';
import { ROOM_NAMES, vesselOf } from '../sim/levels.ts';
import { canAnchor, RACES, type Ship } from '../sim/race.ts';
import { bowJob, type Cannon, gunJob, type Laid } from '../sim/gunnery.ts';
import type { Place } from '../sim/diving.ts';
import type { Plane } from '../sim/raid.ts';
import { RAIDS } from '../sim/raids.ts';
import { aimAt, hangs } from '../sim/bay.ts';
import { BOMB_NAMES, SPECIAL } from '../sim/bombs.ts';
import { LANDMARKS } from '../sim/city.ts';
import { bestClimb, powerOf, RUNWAY, running, STANDS } from '../sim/flight.ts';
import { SHIP } from '../sim/ship.ts';
import { TUNING } from '../tuning.ts';
import type { Target } from '../sim/use.ts';
import { cheapest, makes, PARTS, scarcest } from '../sim/parts.ts';
import { priceOf, WARES } from '../sim/yard.ts';
import { takesRags } from '../sim/repair.ts';
import { canLeave } from '../sim/diving.ts';
import { JOBS, LOOT } from '../sim/salvage.ts';
import { CHORES, choresOf, doneOf, PLACES } from '../sim/sites.ts';
import { knows, readings } from '../sim/trades.ts';
import { canPulse, live } from '../sim/power.ts';
import { LURES } from '../sim/lures.ts';
import { hasSteam } from '../sim/craft.ts';
import { isPart } from '../sim/parts.ts';
import type { Player, Pumping, Sub } from '../sim/world.ts';
import { bearsOn, TURRETS } from '../sim/turrets.ts';
import type { Trained } from './aim.ts';

const key = (k: string, what: string) => `<kbd>${k}</kbd> ${what}`;
/** What each switch feeds, in order. */
const FEEDS = ['the lamps', 'the sonar', 'the fan that cleans the air', 'the motor on the pumps'];
const HELP: Record<string, string> = {
  helm: [key('A', '') + key('D', 'steer'), key('W', '') + key('S', 'throttle'), key('E', 'let go')].join(' &ensp; '),
  leaper: [key('A', '') + key('D', 'steer'), key('W', '') + key('S', 'throttle'), key('Space', 'leap, for a gulp of air'), key('E', 'let go')].join(' &ensp; '),
  thrower: [key('Click', 'stab'), key('E', 'throw, at something you are looking at'), key('W', 'swim where you look')].join(' &ensp; '),
  ballast: [key('W', 'rise'), key('S', 'sink'), key('E', 'let go'), 'It drifts level when nobody holds it.'].join(' &ensp; '),
  wheel: [key('A', '') + key('D', 'steer'), key('E', 'let go'), 'She answers slowly, and hardly at all with no way on her.'].join(' &ensp; '),
  sonar: [key('Space', 'ping'), key('E', 'let go')].join(' &ensp; '),
  bucket: [key('Click', 'fill it from the water, or throw what is in it'), key('E', 'put it down, or hand it to a friend')].join(' &ensp; '),
  ladder: [key('W', 'climb'), key('Space', 'on up'), key('C', 'down')].join(' &ensp; '),
  suit: ['The suit is heavy. The copper pot leads out.', key('F', 'lantern')].join(' &ensp; '),
  pot: 'The hatch opens when the pot is full.',
  drain: 'Pumping out.',
  rail: ['The suit is heavy. Go over the side by the rope ladder, to port.', key('F', 'lantern')].join(' &ensp; '),
  out: [key('W', 'swim where you look'), key('Space', 'rise'), key('C', 'sink'), key('F', 'lantern')].join(' &ensp; '),
  hunt: [key('Click', 'stab'), key('W', 'swim where you look'), key('Space', 'rise'), key('C', 'sink')].join(' &ensp; '),
};

const NAMES: Record<LooseKind, string> = {
  cask: 'barrel', crate: 'crate', keg: 'keg', box: 'box', bucket: 'bucket', bottle: 'bottle', plank: 'plank', brick: 'fuel brick', pan: 'pan', boot: 'boot', duck: 'duck', buoy: 'life ring', fish: 'fish', skull: 'skull', ball: 'cannonball', charge: 'powder', harpoon: 'harpoon', plate: 'iron plate', coil: 'coil of wire', drummer: 'tin drummer', flare: 'flare', gnome: 'gnome',
};
const a = (kind: LooseKind) => `${/^[aeiou]/.test(NAMES[kind]) ? 'an' : 'a'} ${NAMES[kind]}`;

/** What a carpenter could use instead. */
const MAKESHIFT: Partial<Record<LooseKind, string>> = { plank: 'any barrel, crate, keg or box', plate: 'a pan or a bucket' };

/** Less flow than this and a pump is only sucking air. */
export const DRY_AT = 0.12;
/** Whether it is worth pumping, and whether it is working. */
function pumping(sub: Sub, p: Pumping): string {
  const room = ROOM_NAMES[vesselOf(sub).rooms[p.room]!.name];
  const tonnes = Math.ceil(p.left);
  const much = `${tonnes} ${tonnes === 1 ? 'tonne' : 'tonnes'}`;
  if (!p.on) return p.left > 0.3 ? `Hold to pump out the ${room}, ${much}` : 'Pump. There is nothing to pump out';
  if (p.flow < DRY_AT) return `Sucking air. The ${room} is dry`;
  return p.left > 0.3 ? `Pumping. ${much} left in the ${room}` : `Pumping. The ${room} is nearly dry`;
}

/** At the sail's ropes: which keys, and how the sail is doing. */
function sailing(ship: Ship): string {
  const { way, strong } = windAt(ship.clock, ship.storm, ship.gust);
  const from = windFrom(ship.heading, way);
  const load = loadOn(ship, strong);
  const off = drawing(ship.brace, from);
  const how = ship.torn ? 'It is split. Somebody has to sew it up from the nest'
    : load > 1 ? 'Too much for this wind. It will split'
      : ship.sail < 0.03 ? 'It is all taken in'
        : off < 0.75 ? 'It is flapping. Swing it' : load > 0.8 ? 'It is straining' : 'It is drawing well';
  return [key('W', 'set more'), key('S', 'take it in'), key('A', '') + key('D', 'swing it'), key('E', 'let go'), `Sail ${Math.round(ship.sail * 20) * 5}%. ${how}.`].join(' &ensp; ');
}

const bearing = (off: number) => (Math.abs(off) < 0.08 ? 'dead ahead' : Math.abs(off) > 2.4 ? 'behind us' : `${Math.round((Math.abs(off) * 180) / Math.PI / 5) * 5}° to ${off > 0 ? 'starboard' : 'port'}`);
/** The landmarks nobody has brought down yet: how far off each is, and how far round from her nose. */
const standing = (is: Plane) => LANDMARKS.map((m, index) => ({ ...m, index })).filter(({ index }) => !is.downs.some((d) => d.mark === index)).map((m) => {
  const way = Math.atan2(m.z - is.z, m.x - is.x) - is.heading;
  return { ...m, far: Math.hypot(m.x - is.x, m.z - is.z), off: Math.atan2(Math.sin(way), Math.cos(way)) };
});

/** At the bomb sight: which keys, what is ready to go, and what is coming up under the cross. */
function sighting(is: Plane): string {
  const picked = is.racks[is.pick];
  const ready = picked && hangs(picked) ? `Next: the ${BOMB_NAMES[picked.holds]}${picked.holds === SPECIAL && picked.armed < 1 ? ', and nobody has set its fuse' : ''}.` : is.racks.some((r) => r.jam) ? 'A bomb has caught on its hook. Somebody has to kick it.' : 'Nothing is ready. Somebody has to winch a bomb into a rack.';
  if (is.phase !== 'flies') return [key('E', 'let go'), `${ready} The doors stay shut until she flies.`].join(' &ensp; ');
  const at = aimAt(is);
  const [cos, sin] = [Math.cos(is.heading), Math.sin(is.heading)];
  const mark = standing(is).map((m) => ({ name: m.name, ahead: (m.x - at.x) * cos + (m.z - at.z) * sin, side: (m.z - at.z) * cos - (m.x - at.x) * sin })).filter((m) => m.ahead > -40).sort((a, b) => a.ahead + Math.abs(a.side) * 1.5 - b.ahead - Math.abs(b.side) * 1.5)[0];
  const near = (n: number) => (n > 950 ? `${(n / 1000).toFixed(1)} km` : `${Math.round(n / 20) * 20} metres`);
  const where = mark ? ` The ${mark.name}: ${near(Math.max(0, mark.ahead))} ahead of the cross${Math.abs(mark.side) < 15 ? '' : `, ${near(Math.abs(mark.side))} to ${mark.side > 0 ? 'starboard' : 'port'}`}.` : '';
  const doors = is.doors >= 1 ? 'shut the doors' : is.opening ? 'the doors are opening' : 'open the doors';
  return [key('F', doors), ...(is.doors >= 1 ? [key('Click', 'drop')] : []), key('W', '') + key('S', 'another bomb'), key('A', '') + key('D', 'call to the wheel'), key('Space', 'watch it fall'), key('E', 'let go'), `${ready}${where}`].join(' &ensp; ');
}

/** At a bomb rack: what there is to be done to it. */
function racked(is: Plane, index: number): { words: string; done: number } {
  const r = is.racks[index]!;
  const [name, next] = [BOMB_NAMES[r.holds], BOMB_NAMES[is.stock[is.next] ? is.next : is.stock.findIndex((n) => n > 0)]];
  if (r.jam) return { words: `Hold to kick the ${name} off its hook${is.doors >= 1 ? '. It goes the moment it is loose' : ''}`, done: 0 };
  if (r.holds === SPECIAL && r.wound >= 1) return { words: `Hold to set the Special's fuse. It takes two of you${r.armed ? `. ${Math.round(r.armed * 100)}%` : ''}`, done: r.armed };
  return { words: r.holds < 0 ? `Hold to winch the ${next} along to this rack` : `Hold to winch the ${name} along. Two are quicker`, done: r.holds < 0 ? 0 : r.wound };
}

/** At the aeroplane's wheel: which keys, how she is doing, and which way to what matters next. */
function flying(is: Plane, job: number): string {
  const keysNow = [key('A', '') + key('D', 'turn'), key('S', 'climb'), key('W', 'dive'), key('E', 'let go')];
  if (is.phase === 'stands') return is.engines.some((e) => powerOf(e) > 0) ? [key('W', 'let the brakes go'), key('E', 'let go'), `${lit(is)} of 4 engines lit. She needs three to climb.`].join(' &ensp; ') : 'Every engine is out. Somebody has to put fuel in them, out in the wings.';
  if (is.phase === 'runs') return [key('A', '') + key('D', 'keep her straight'), `${Math.round(is.speed)} metres a second. She drops off the end before she flies. Hold S as she does.`].join(' &ensp; ');
  if (is.phase === 'down') return 'Down. Hang on until she stops.';
  // The city first, and then a place in line with the runway, so that she comes at it straight.
  const home = is.been;
  const far = home ? Math.hypot(is.x - RUNWAY.edge, is.z) : Math.hypot(is.x, is.z);
  const lined = Math.abs(is.z) < 60 + Math.max(0, is.x - RUNWAY.edge) * 0.12;
  const aim = home ? { x: RUNWAY.edge + (lined ? -120 : Math.min(2500, far * 0.6)), z: 0 } : { x: 0, z: 0 };
  const way = Math.atan2(aim.z - is.z, aim.x - is.x) - is.heading;
  const off = Math.atan2(Math.sin(way), Math.cos(way));
  const turn = bearing(off);
  const over = Math.round((is.y - STANDS - (home ? RUNWAY.high : 0)) / 10) * 10;
  const rate = Math.round(is.climb);
  const how = `${over} metres above the ${home ? 'runway' : 'city'}, ${rate > 0 ? `climbing ${rate}` : rate < 0 ? `sinking ${-rate}` : 'level'}`;
  const where = `The ${home ? 'runway' : 'city'} is ${turn}, ${far > 950 ? `${(far / 1000).toFixed(1)} km` : `${Math.round(far / 50) * 50} metres`} off`;
  const best = bestClimb(is, 0, 0);
  const worry = home && far < 2600 ? 'Touch down slower than 3 a second, wings level' : best < 0 ? `Only ${lit(is)} engines. She cannot stay up` : '';
  const guns = is.decorum && is.decorum.ports > 0 ? '<b>The Decorum is opening its gun ports. Turn!</b> ' : '';
  const called = is.call ? `<b>The sight says: to ${is.call > 0 ? 'starboard' : 'port'}!</b> ` : '';
  // While there is something left to drop, what there is to drop it on, and first of all what they were asked to.
  const wanted = RAIDS[job]?.mark;
  const mark = is.racks.some(hangs) || is.stock.some((n) => n > 0) ? standing(is).filter((m) => m.far > 900).sort((a, b) => Number(b.index === wanted) - Number(a.index === wanted) || Math.abs(a.off) - Math.abs(b.off))[0] : undefined;
  const also = mark && Math.hypot(is.x, is.z) < 3500 ? ` The ${mark.name} is ${bearing(mark.off)}, ${(mark.far / 1000).toFixed(1)} km off.` : '';
  return [...keysNow, `${guns}${called}${where}. ${how}.${worry ? ` ${worry}.` : also}`].join(' &ensp; ');
}
const lit = (is: Plane) => is.engines.filter(running).length;

/** At an engine with empty hands: how it is, and what may be done about it. */
function motor(e: Plane['engines'][number]): string {
  const fuel = e.fire <= 0 ? 'It is out. It wants fuel, from the works' : `Fuel ${Math.round(e.fire * 20) * 5}%`;
  if (e.blaze) return `Hold to beat out the engine${e.blaze > 0.75 ? '. It is about to fall off!' : ''}`;
  if (e.ice > 0.05) return `Hold to chip the ice off. It takes ${Math.round(e.ice * TUNING.raid.ice.costs * 20) * 5}% of its power. ${fuel}`;
  if (e.fit) return `Hold to calm it down. It is racing. ${fuel}`;
  return e.heat > TUNING.raid.engine.cooled ? `Hold to cool it${e.heat > 0.75 ? '. It is about to catch!' : ''} ${fuel}`.replace('it Fuel', 'it. Fuel') : `${fuel}. It is cool enough`;
}

const FOES = { copter: 'A pedal-copter', goose: 'A rocket goose', balloon: 'A balloon' } as const;
/** At one of the aeroplane's turrets: what the gun is up to, and what is in front of it. */
function gunning({ plane, turret, bears, on }: Trained): string {
  const { jammed, heat } = plane.turrets[turret]!;
  const { eye } = TURRETS[turret]!;
  const off = (f: Place) => Math.round(Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z) / 10) * 10;
  const about = plane.foes.filter((f) => f.mood === 'comes' || f.mood === 'busy').sort((a, b) => off(a) - off(b));
  const mark = plane.foes[on];
  const ship = plane.decorum && plane.decorum.mood !== 'sinks' && plane.decorum.mood !== 'goes' ? plane.decorum : null;
  // Whatever is nearer matters more than what is bigger.
  const theirs = ship && !about.length ? `The Decorum is ${off(ship)} metres off, ${wayTo(turret, ship)}. Burst its gas bags.` : '';
  const what = !bears ? 'It will not point there.' : jammed ? 'Too hot. Let it cool.' : mark ? `${FOES[mark.kind]}, ${off(mark)} metres off.` : on >= 0 && ship ? `One of the Decorum's gas bags, ${off(ship)} metres off.` : theirs ? theirs : about.length ? `${FOES[about[0]!.kind]} is ${off(about[0]!)} metres off, ${wayTo(turret, about[0]!)}.` : 'Nobody is after us. There is plenty to do below.';
  return [key('Click', heat > 0.7 && !jammed ? 'hold to shoot, but it is getting hot' : 'hold to shoot'), key('E', 'let go'), what].join(' &ensp; ');
}
/** Where to look for something from a turret, and whether to leave it to another. */
function wayTo(turret: number, f: Place): string {
  const { eye } = TURRETS[turret]!;
  if (!bearsOn(turret, f).bears) return `out of reach from here`;
  const way = Math.atan2(f.z - eye.z, f.x - eye.x);
  const side = Math.abs(way) > 2.6 ? 'astern' : Math.abs(way) < 0.5 ? 'ahead' : way > 0 ? 'to starboard' : 'to port';
  const up = Math.atan2(f.y - eye.y, Math.hypot(f.x - eye.x, f.z - eye.z));
  return `${side}${up > 0.35 ? ' and above' : up < -0.35 ? ' and below' : ''}`;
}

/** At a gun: what the mouse would do, and what is under the crosshair. */
function aiming(ship: Ship, { gun = 0, thrower }: Post, laid: Laid): string {
  const own = thrower !== undefined ? ship.throwers[thrower]! : null;
  const ready = own ? own.wound >= 1 : gun < 0 ? ship.bow.step === 3 : gunJob(ship.guns[gun]!) === 'aim';
  const how = own ? [...(own.wound < 1 ? [key('Space', 'hold to wind it')] : []), ...(ready ? [key('Click', 'shoot')] : [])] : ready ? [key('Click', gun < 0 ? 'let fly' : 'fire')] : ['It is empty.'];
  const what = !laid.bears ? 'It will not point there.' : laid.on === 'gnomes' ? `The gnomes, ${Math.round(laid.far)} metres off.` : laid.on === 'sea' ? `${Math.round(laid.far)} metres off.` : '';
  return [...how, key('E', 'let go'), ...(what ? [what] : [])].join(' &ensp; ');
}

/** What E does at a cannon, and F. */
function gunner(g: Cannon): string {
  const shut = g.port ? '. Hold F to shut its port' : '';
  const job = gunJob(g);
  if (job === 'swab') return `Hold to swab it out, or it may go off early${shut}`;
  if (job === 'ram') return g.step === 1 ? 'Hold to ram the powder home' : `Hold to ram the ${NAMES[g.shot!]} home`;
  if (job === 'haul') return 'Hold to open the port and run it out';
  if (job === 'aim') return `Take aim${shut}`;
  return g.step === 2 ? `It wants a cannonball, from the bottom of the ship${shut}` : `Cannon. It wants powder first, from aft on this deck${shut}`;
}
const BOW = { tie: 'Hold to tie its rope on', wind: 'Hold to wind it back', aim: 'Point it', heave: 'Hold to wind in the rope. Hold F to cut it' };
const STORES = { charge: 'Take some powder', ball: 'Take a cannonball', harpoon: 'Take a harpoon', brick: 'Take a fuel brick', plank: 'Take a plank' };

/** The one line of help on screen: what E would do to the thing in front of you. */
export class Prompt {
  private readonly box = document.getElementById('prompt')!;
  private readonly words = this.box.querySelector('span')!;
  private readonly key = this.box.querySelector('kbd')!;
  private readonly bar = this.box.querySelector('i')!;
  private said = '';

  private readonly help = document.getElementById('help')!;
  private helpFor = '';
  private helpUntil = 0;
  private post = -1;
  private keysUntil = 0;

  constructor() {
    // Write everything again with the new names.
    keys.onChange(() => { this.said = this.helpFor = '\0'; });
  }

  /** Which keys do what at a post, on a ladder or in a suit, for a few seconds after taking it. What `news` there is comes before any of that. */
  advise(me: Player | null, sub: Sub | null, news: string, now: number, laid: Laid | null = null, turret: Trained | null = null): void {
    // Whoever has just taken hold of something needs its keys more than advice.
    const post = me && !me.dead ? me.post : -1;
    if (post !== this.post) [this.post, this.keysUntil] = [post, post >= 0 ? now + 7000 : 0];
    // The sail wants watching the whole time, and the state of it is the news.
    const at = (sub?.ship || sub?.plane) && post >= 0 ? vesselOf(sub).posts[post] : undefined;
    if (sub?.ship && at && (at.kind === 'sails' || laid)) {
      const words = laid ? aiming(sub.ship, at, laid) : sailing(sub.ship);
      if (words !== this.helpFor) this.help.innerHTML = keys.mark(this.helpFor = words);
      this.help.hidden = false;
      return;
    }
    if (sub?.plane && turret) {
      const words = gunning(turret);
      if (words !== this.helpFor) this.help.innerHTML = keys.mark(this.helpFor = words);
      this.help.hidden = false;
      return;
    }
    if (sub?.plane && (at?.kind === 'yoke' || at?.kind === 'sight')) {
      const words = at.kind === 'yoke' ? flying(sub.plane, sub.trip.job) : sighting(sub.plane);
      if (words !== this.helpFor) this.help.innerHTML = keys.mark(this.helpFor = words);
      this.help.hidden = false;
      return;
    }
    // Trained ears hear more than the glass shows, and it changes all the time.
    if (me && sub && post >= 0 && !news && knows(me.practice, 'ears') && vesselOf(sub).posts[post]!.kind === 'sonar') {
      const heard = readings(sub);
      const words = heard.length ? `${heard.join('.<br>')}.` : HELP.sonar!;
      if (words !== this.helpFor) this.help.innerHTML = keys.mark(this.helpFor = words);
      this.help.hidden = false;
      return;
    }
    if (now < this.keysUntil) news = '';
    const what = news ? `news ${news}` : !me ? '' : me.out ? (me.armed ? (sub && !sub.ship && knows(me.practice, 'frogman') ? 'thrower' : 'hunt') : 'out') : me.lock ? (me.lock > 0 ? 'pot' : 'drain') : me.post >= 0 ? this.keysAt(sub, me) : me.ladder >= 0 ? 'ladder' : sub?.loose.some((l) => l.by === me.id && l.kind === 'bucket') ? 'bucket' : me.suit >= 0 ? (sub?.ship ? 'rail' : 'suit') : '';
    if (what !== this.helpFor) {
      this.helpFor = what;
      this.helpUntil = news ? Infinity : now + 12_000;
      if (news) this.help.textContent = news;
      else this.help.innerHTML = keys.mark(HELP[what] ?? '');
    }
    this.help.hidden = !what || now > this.helpUntil;
  }

  private keysAt(sub: Sub | null, me: Player): string {
    const kind = (sub && vesselOf(sub).posts[me.post]?.kind) ?? '';
    return kind === 'helm' && knows(me.practice, 'pilot') ? 'leaper' : kind;
  }

  /** `taken` is what other goblins are using: posts, suits, and the pot. */
  show(target: Target | null, sub: Sub | null, me: Player | null, taken: { posts: Set<number>; suits: Set<number>; pot: boolean; armed: Set<number> }, overboard = false): void {
    const work = me?.work ?? 0;
    let words = '';
    let use = true;
    let done = 0;
    const kinds = LOOT[sub?.trip.mission ?? 'dive'];
    const ship = sub?.ship;
    if (target?.kind === 'leak') {
      const leak = sub?.leaks.find((l) => l.id === target.id);
      const rags = !!leak?.needs && takesRags(leak);
      words = !leak?.needs ? 'Hold to hammer' : `${rags ? 'Hold to stuff it with rags' : 'Too big for rags'}. It wants ${a(leak.needs)}, ${sub!.plane ? 'off a wall' : 'from the stores'}${me && knows(me.practice, 'carpenter') ? `, or ${MAKESHIFT[leak.needs]}` : ''}`;
      use = !leak?.needs || rags;
      done = (leak?.needs ? leak.rags : leak?.fixed) ?? 0;
    } else if (target?.kind === 'fit') {
      const held = sub!.loose.find((l) => l.by === me?.id)?.kind ?? 'plank';
      const rough = target.to === 'leak' && !isPart(held);
      words = rough ? `Make do with the ${NAMES[held]}, then hold to hammer` : target.to === 'box' && sub!.grid.boxes[target.index]!.sparks > 0 ? 'It is still spitting. Give it a moment' : `Put the ${NAMES[held]} in, then hold to hammer`;
      use = target.to === 'leak' || !(sub!.grid.boxes[target.index]!.sparks > 0);
    } else if (target?.kind === 'wrong') {
      const wants = target.to === 'box' ? 'coil' : sub!.leaks.find((l) => l.id === target.index)?.needs;
      words = wants ? `Wrong thing. It wants ${a(wants)}, ${sub!.plane ? 'off a wall' : 'from the stores'}` : '';
      use = false;
    } else if (target?.kind === 'rack') {
      const kind = PARTS[target.index]!;
      const left = sub!.rack[target.index]!;
      const back = sub!.loose.some((l) => l.by === me?.id);
      use = back || left > 0;
      words = back ? `Put the ${NAMES[kind]} back` : left ? `Take ${a(kind)}, ${left} left` : `No ${NAMES[kind].replace('coil', 'coils').replace(/(plank|plate)$/, '$1s')} left. Break up some of the haul, at the pen in the hold`;
    } else if (target?.kind === 'hook') {
      const kind = LURES[target.index]!;
      const left = sub!.hooks[target.index]!;
      const back = sub!.loose.some((l) => l.by === me?.id);
      use = back || left > 0;
      words = back ? `Hang the ${NAMES[kind]} up again` : left ? `Take ${a(kind)}, ${left} left. ${kind === 'drummer' ? 'It draws off what listens' : 'It draws off what comes to light'}` : `No ${NAMES[kind]}s left`;
    } else if (target?.kind === 'tube') {
      const kind = sub!.loose.find((l) => l.by === me?.id)?.kind ?? 'flare';
      use = !sub!.tube;
      words = use ? `Send the ${NAMES[kind]} out through the roof` : 'The tube is still filling';
      done = use ? 0 : 1 - sub!.tube / TUNING.lures.reload;
    } else if (target?.kind === 'wreck') {
      const { stowed } = sub!.trip;
      const kind = kinds[cheapest(stowed)];
      const part = scarcest({ rack: sub!.rack, loose: sub!.loose, leaks: sub!.leaks, boxes: sub!.grid.boxes });
      const many = kind ? makes(kind) : 0;
      words = kind ? `Hold to break up the ${kind.name}, ${kind.worth} brass, for ${many > 1 ? 'parts' : a(part)}` : '';
      done = work;
    } else if (target?.kind === 'hatch') {
      words = sub?.open[target.index] ? 'Shut hatch' : 'Open hatch';
      done = work;
    } else if (target?.kind === 'cover') {
      const { hatches } = vesselOf(sub!);
      words = sub!.open[hatches.length + target.index] ? 'Cover the hole' : 'Take the cover off';
      done = work;
    } else if (target?.kind === 'main') {
      const { main, charge, made } = sub!.grid;
      words = main ? canPulse(sub!.grid) ? 'The main. Hold F to let the jars go through the hull, and shock whatever is near her' : 'The main. The jars are too low to shock anything' : charge < 0.02 && made < 0.5 ? 'Hold to push the main up. The jars are flat, so it will not stay long' : 'Hold to push the main back up';
      use = !main;
      done = work;
    } else if (target?.kind === 'switch') {
      const { on, boxes } = sub!.grid;
      const box = boxes[target.index]!;
      words = `${on[target.index] ? 'Switch off' : 'Switch on'} ${FEEDS[target.index]}${box.broken ? '. Its box has burnt out' : on[target.index] && box.damp > 0.04 ? '. Its box is crackling' : ''}`;
    } else if (target?.kind === 'box') {
      const box = sub!.grid.boxes[target.index]!;
      words = box.wired ? `Hold to mend the box for ${FEEDS[target.index]}` : `The box for ${FEEDS[target.index]} has burnt out. It wants ${a('coil')}, from the stores`;
      use = box.wired;
      done = box.fixed;
    } else if (target?.kind === 'strip') {
      const hot = live(sub!.grid, target.index);
      words = hot ? `The box for ${FEEDS[target.index]}. Switch it off to take its wire out` : `Hold to take the wire out of the box for ${FEEDS[target.index]}. That will stop working`;
      use = !hot;
      done = work;
    } else if (target?.kind === 'throw') words = `Throw the harpoon at the ${target.at}`;
    else if (target?.kind === 'blaze') {
      words = 'Hold to beat out the fire';
      done = 1 - (sub!.fires.find((f) => f.id === target.id)?.size ?? 1);
    } else if (target?.kind === 'engine') {
      words = sub?.craft.running ? 'Stop engine' : 'Start engine';
      if (sub?.craft.running && me && knows(me.practice, 'stoker')) words += sub.craft.steam > 0 ? '. She is running flat out' : hasSteam(sub.craft) ? '. Hold F to open the valve and run flat out' : '. The fire is too low to run flat out';
      done = work;
    } else if (target?.kind === 'fire') {
      const fire = sub?.craft.fire ?? 0;
      words = fire >= 1 ? 'The firebox is full. Hold F to rake coal out' : `Hold to shovel coal${fire > TUNING.craft.roarAt ? '. It is roaring already' : fire < 0.02 ? '. The fire is out' : ''}${fire > 0.02 && me && me.suit < 0 ? '. F rakes it out' : ''}`;
      done = work;
    } else if (target?.kind === 'loose') words = `Pick up the ${NAMES[sub!.loose[target.index]!.kind]}`;
    else if (target?.kind === 'burn') words = `Burn the ${NAMES[sub!.loose[target.index]!.kind]}`;
    else if (target?.kind === 'put') {
      const item = sub!.loose[target.index]!;
      words = item.kind === 'charge' && item.full ? 'The powder is wet, and no use. Change it where you got it' : item.kind !== 'bucket' ? 'Put it down. Click to throw it' : item.full ? `Click to throw the water.${ship ? ' Over the rail is best' : ''}` : `Put it down.${sub!.plane ? '' : ' Click in water to fill it'}`;
      use = !(item.full && item.kind === 'bucket');
    } else if (target?.kind === 'pass') words = `Hand over the ${NAMES[sub!.loose.find((l) => l.by === me?.id)?.kind ?? 'bucket']}`;
    else if (target?.kind === 'hold') words = 'Hold on';
    else if (target?.kind === 'sew') {
      words = 'Hold to sew up the sail';
      done = 1 - (sub!.ship?.torn ?? 0);
    } else if (target?.kind === 'line' && sub!.plane) {
      const worst = Math.max(0, ...sub!.plane.lines.map((l) => l.part));
      words = `Hold to haul them in${worst > 0.6 ? '. The line is parting!' : ''}`;
    } else if (target?.kind === 'line') {
      const { to = 0, part = 0 } = sub!.ship?.lines[target.index] ?? {};
      words = to ? (part < 1 ? 'Throwing the rope' : 'Hold to haul them in') : overboard ? 'Hold to throw them the rope' : 'A rope, for when somebody goes overboard';
      use = !!to || overboard;
    }
    else if (target?.kind === 'post') {
      if (!taken.posts.has(target.index)) words = { helm: 'Take the wheel', sonar: 'Work the sonar', ballast: 'Work the ballast', wheel: 'Take the wheel', sails: 'Work the sail', cannon: '', harpoon: '', thrower: 'Take hold of the bolt thrower', yoke: 'Take the wheel', sight: 'Look through the bomb sight', turret: `Man the ${TURRETS[vesselOf(sub!).posts[target.index]!.turret ?? 0]!.name} turret` }[vesselOf(sub!).posts[target.index]!.kind];
    } else if (target?.kind === 'suit') {
      if (!taken.suits.has(target.index)) {
        const air = Math.round((sub?.suits[target.index] ?? 0) * 100);
        words = me && me.suit >= 0 ? 'Take off the suit' : air < 5 ? 'Put on the suit. Its tank is empty' : `Put on the suit, ${air}% air`;
      }
      done = work;
    } else if (target?.kind === 'pot') {
      const why = ship ? '' : taken.pot ? 'Someone is in the pot' : !me || me.suit < 0 ? 'You need a suit to go out' : !me.out && sub && !canLeave(sub.craft) ? 'Rock is blocking the hatch' : '';
      words = why || (ship ? (me?.out ? 'Hold to climb aboard' : ship.anchor.is === 'down' ? 'Go over the side' : 'Go over the side. The anchor is not down') : me?.out ? 'Climb back in' : 'Go outside');
      if (ship && me?.out) done = work;
      use = !why;
    } else if (target?.kind === 'winch') {
      const { rope } = sub!.trip;
      const out = Math.ceil(rope.long);
      use = !rope.by && (rope.piece >= 0 || rope.long > TUNING.salvage.hangs);
      words = rope.piece >= 0 ? `Hold to wind in the ${kinds[rope.piece]!.name}, ${out} metres out`
        : rope.by ? `A diver has the end of the rope, ${out} metres out`
          : use ? `Hold to wind the empty rope back in, ${out} metres out` : `Winch. Its rope hangs ${ship ? 'over the side' : 'under the sub'}. A diver has to tie it to something`;
    } else if (target?.kind === 'slam') {
      const { hatches } = vesselOf(sub!);
      use = hatches.some((_, i) => sub!.open[i]);
      words = use ? 'Hold to slam every hatch shut' : 'Every hatch is shut';
      done = work;
    } else if (target?.kind === 'ware') {
      const { owned, bank } = sub!.trip;
      const { key, title } = WARES[target.index]!;
      const price = priceOf(target.index);
      use = !owned.includes(key) && bank >= price;
      words = owned.includes(key) ? `${title}. It is fitted already` : use ? `Hold to buy: ${title}, ${price} brass of the crew's ${bank}` : `${title}, ${price} brass. There is only ${bank} in the tin`;
      done = use ? work : 0;
    } else if (target?.kind === 'dump' && sub!.plane) words = `Throw the ${NAMES[sub!.loose.find((l) => l.by === me?.id)?.kind ?? 'crate']} out${sub!.loose.find((l) => l.by === me?.id)?.kind === 'gnome' ? '. It has an umbrella' : '. She flies better light'}`;
    else if (target?.kind === 'bomb') {
      const { words: what, done: part } = racked(sub!.plane!, target.index);
      words = what;
      done = me?.work || part;
    } else if (target?.kind === 'pile') words = `Next along the rail is the ${BOMB_NAMES[sub!.plane!.next]}. Press for another kind`;
    else if (target?.kind === 'motor') {
      const e = sub!.plane!.engines[target.index]!;
      words = motor(e);
      use = e.blaze > 0 || e.fit || e.ice > 0.05 || e.heat > TUNING.raid.engine.cooled;
      done = e.blaze ? 1 - Math.min(1, e.blaze) : 0;
    } else if (target?.kind === 'dump') {
      const { stowed } = sub!.trip;
      const kept = Math.ceil(stowed.length * TUNING.salvage.keep);
      words = sub!.craft.blown ? '' : stowed.length > 1 ? `Hold to dump ${stowed.length - kept} of ${stowed.length} pieces and shoot to the surface` : 'Hold to blow every tank and shoot to the surface';
      done = work;
    } else if (target?.kind === 'piece') {
      const kind = kinds[target.index]!;
      words = `${sub!.trip.pieces[target.index]!.by.length ? 'Help with' : 'Take'} the ${kind.name}, ${kind.worth} brass`;
    } else if (target?.kind === 'stow') words = `${ship ? 'Hand' : 'Send'} up the ${kinds[target.index]!.name}`;
    else if (target?.kind === 'tie') words = `Tie the rope to the ${kinds[target.index]!.name}`;
    else if (target?.kind === 'rope') words = 'Take the end of the rope';
    else if (target?.kind === 'slack') words = 'Swim to some treasure to tie it on, or let go of the rope';
    else if (target?.kind === 'octopus') {
      const hurt = sub!.octopuses.find((o) => o.id === target.id)?.hurt ?? 0;
      use = !!me?.armed;
      words = use ? `Stab the octopus, ${TUNING.octopus.stabs - hurt} more` : 'You need a harpoon. They are on the wall of the diving lock';
      done = hurt / TUNING.octopus.stabs;
    } else if (target?.kind === 'tick') {
      const t = sub!.ticks.find((k) => k.id === target.id);
      words = (t?.fat ?? 0) > 0.7 ? 'Hold to pull off the tick. It is fat, and two would be quicker' : 'Hold to pull off the tick';
      done = t?.loose ?? 0;
    } else if (target?.kind === 'chore') {
      const { chores } = sub!.trip;
      const { kind } = CHORES[target.index]!;
      words = `${kind === 'lantern' ? 'Hold to light the lantern' : 'Hold to shut the valve'}. ${doneOf(kind, chores)} of ${choresOf(kind).length} done`;
      done = chores[target.index]!;
    } else if (target?.kind === 'harpoon') {
      use = !!me?.armed || TUNING.harpoon.count - [...taken.armed].length > 0;
      words = me?.armed ? 'Put the harpoon back' : use ? 'Take a harpoon' : 'Both harpoons are taken';
    }
    else if (target?.kind === 'drop') {
      const why = me?.load !== 3 ? '' : 'Too heavy alone. Get another diver, or bring the rope from ' + (ship ? 'the ship\'s side. ' : 'under the sub. ');
      words = `${why}Let go`;
    } else if (target?.kind === 'note') {
      const { job, mission } = sub!.trip;
      const at = { dive: sub!.trip.offers, race: [0], raid: sub!.trip.raids }[target.mission][target.index]!;
      use = job !== at || mission !== target.mission;
      words = use ? `Take the job: ${target.mission === 'race' ? RACES[at]!.title : target.mission === 'raid' ? RAIDS[at]!.title : `${JOBS[at]!.title}, at ${PLACES[JOBS[at]!.site].title}`.replace('at The', 'at the')}` : 'This is the job you took';
    } else if (target?.kind === 'mirror') words = 'Look in the mirror, and change your looks';
    else if (target?.kind === 'plank') {
      use = sub!.trip.job >= 0 && sub!.trip.mission === target.mission;
      words = use ? 'Go aboard' : 'Take a job from the board first';
    } else if (target?.kind === 'anchor') {
      const { is } = ship!.anchor;
      const deep = !canAnchor(ship!);
      words = is === 'down' ? 'Hold to heave in the anchor. Hold F to cut it loose' : deep ? 'Windlass. It is too deep to anchor here' : 'Hold to drop the anchor';
      use = is === 'down' || !deep;
      done = is === 'down' && !work ? 1 - Math.min(1, ship!.anchor.cable / TUNING.anchor.scope) : work;
    } else if (target?.kind === 'gun') {
      const g = ship!.guns[target.index]!;
      words = gunner(g);
      const job = gunJob(g);
      use = !!job && !(job === 'aim' && taken.posts.has(SHIP.posts.findIndex((p) => p.gun === target.index)));
      done = g.work;
    } else if (target?.kind === 'bowgun') {
      const job = bowJob(ship!);
      words = job ? BOW[job] : 'Harpoon gun. It wants a harpoon, from the fore end of the gun deck';
      use = !!job;
      done = job === 'heave' ? 0 : ship!.bow.work;
    } else if (target?.kind === 'store' && (target.of === 'brick' || target.of === 'plank')) {
      const back = sub!.loose.some((l) => l.by === me?.id);
      const left = sub!.plane![target.of === 'brick' ? 'bricks' : 'boards'];
      use = back || left > 0;
      words = back ? `Put the ${NAMES[target.of]} back` : left ? `${STORES[target.of]}, ${left} left` : `No ${NAMES[target.of]}s left`;
    } else if (target?.kind === 'store') words = sub!.loose.some((l) => l.by === me?.id) ? 'Change it for dry powder' : STORES[target.of];
    else if (target?.kind === 'feed') {
      const { kind } = sub!.loose.find((l) => l.by === me?.id) ?? { kind: 'ball' as const };
      const e = sub!.plane?.engines[target.index];
      if (e) {
        use = e.fire < 1;
        words = use ? `Put the ${NAMES[kind]} in. Fuel ${Math.round(e.fire * 20) * 5}%${e.fire > 0.55 ? '. Any fuller and it will run hot' : ''}` : 'The firebox is full';
      } else words = target.index < 0 ? 'Load the harpoon' : kind === 'charge' && ship!.guns[target.index]!.foul ? 'Put the powder in. It has not been swabbed' : `Put the ${NAMES[kind]} in`;
    } else if (target?.kind === 'bell') {
      words = `Hold to ring the bell, give up the ${sub!.plane ? 'raid' : 'race'} and go home`;
      done = work;
    } else if (target?.kind === 'pump') words = pumping(sub!, sub!.pumps[target.index]!);
    if (words !== this.said) {
      this.said = words;
      this.key.hidden = !use;
      this.box.hidden = !words;
      this.words.textContent = keys.say(words);
    }
    if (words) this.bar.style.width = `${Math.round(done * 100)}%`;
  }
}
