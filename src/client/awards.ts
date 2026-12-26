import type { Result, Tally, Trip } from '../sim/voyage.ts';

type Mission = Trip['mission'];

/** What each kind of behaviour earns: how much of it counts as a lot, and what is said of it. */
const TITLES: { of: (t: Tally) => number; lot: number; title: string; why: (t: Tally) => string }[] = [
  { of: (t) => t.deaths, lot: 1.5, title: 'Most replaceable', why: (t) => `died ${times(t.deaths)} and was not missed` },
  { of: (t) => t.hauled, lot: 4, title: 'Strongest back', why: (t) => `hauled in ${t.hauled} ${t.hauled === 1 ? 'thing' : 'things'} and will be mentioning it` },
  { of: (t) => t.floored, lot: 3, title: 'Best acquainted with the floor', why: (t) => `was knocked flat ${times(t.floored)}` },
  { of: (t) => t.hammered, lot: 120, title: 'Hammer first, think later', why: (t) => `spent ${long(t.hammered)} hitting the hull` },
  { of: (t) => t.pumped, lot: 90, title: 'Chief bilge', why: (t) => `pumped for ${long(t.pumped)} and smells of it` },
  { of: (t) => t.pelted, lot: 3, title: 'Bad colleague', why: (t) => `threw things at the others and hit ${times(t.pelted)}` },
  { of: (t) => t.stoked, lot: 45, title: 'Black to the elbows', why: (t) => `put ${t.stoked} loads of fuel on fires and touched everything afterwards` },
  { of: (t) => t.stabbed, lot: 4, title: 'Fishmonger', why: (t) => `stabbed ${t.stabbed} ${t.stabbed === 1 ? 'thing' : 'things'} that lived there` },
  { of: (t) => t.pried, lot: 1, title: 'Good with ticks', why: (t) => `pulled ${t.pried === 1 ? 'a tick' : `${t.pried} ticks`} off the hull and has kept the legs` },
  { of: (t) => t.bailed, lot: 15, title: 'Smells of bucket', why: (t) => `threw ${t.bailed} ${t.bailed === 1 ? 'bucket' : 'buckets'} of sea back where it came from` },
  { of: (t) => t.doused, lot: 4, title: 'Slightly smoked', why: (t) => `put out ${t.doused} ${t.doused === 1 ? 'fire' : 'fires'}, and swears they did not start any` },
  { of: (t) => t.rewired, lot: 3, title: 'Does not need gloves', why: (t) => `mended ${t.rewired} ${t.rewired === 1 ? 'box' : 'boxes'} of live wires and now hums a little` },
  { of: (t) => t.fitted, lot: 8, title: 'Mostly nails', why: (t) => `carried ${t.fitted} ${t.fitted === 1 ? 'part' : 'parts'} to where the trouble was` },
  { of: (t) => t.wrecked, lot: 2, title: 'No eye for antiques', why: (t) => `broke up ${t.wrecked} ${t.wrecked === 1 ? 'treasure' : 'treasures'} for the nails` },
  { of: (t) => t.launched, lot: 3, title: 'Sent somebody else', why: (t) => `fired ${t.launched} ${t.launched === 1 ? 'thing' : 'things'} out of the roof to be eaten instead` },
  { of: (t) => t.pulsed, lot: 2, title: 'Shocking', why: (t) => `put the lights out ${times(t.pulsed)}, on purpose` },
  { of: (t) => t.pings, lot: 40, title: 'Told everything where we were', why: (t) => `pinged ${times(t.pings)}` },
  { of: (t) => t.steered, lot: 400, title: 'Blames the weather', why: (t) => `had the wheel for ${long(t.steered)}` },
  { of: (t) => t.hoisted, lot: 90, title: 'Knows the ropes', why: (t) => `pulled ropes for ${long(t.hoisted)}, some of them the right ones` },
  { of: (t) => t.fired, lot: 3, title: 'Started it', why: (t) => `let off a gun ${times(t.fired)} at people who were only sailing` },
  { of: (t) => t.downed, lot: 5, title: 'Has it in for bicycles', why: (t) => `shot down ${t.downed === 1 ? 'a gnome or a goose' : `${t.downed} gnomes and geese`}, all of whom had umbrellas` },
  { of: (t) => t.evicted, lot: 1.5, title: 'Doorman', why: (t) => `threw ${t.evicted === 1 ? 'a gnome' : `${t.evicted} gnomes`} out and did not open the door first` },
  { of: (t) => t.flattened, lot: 1.5, title: 'Town planner', why: (t) => `brought down ${t.flattened === 1 ? 'a landmark' : `${t.flattened} landmarks`} and calls it an improvement` },
  { of: (t) => t.burst, lot: 0.9, title: 'Let the air out', why: (t) => `burst ${t.burst === 1 ? 'a gas bag' : `${t.burst} gas bags`} belonging to somebody with a much bigger hat` },
  { of: (t) => t.dropped, lot: 6, title: 'Butterfingers', why: (t) => `dropped ${t.dropped === 1 ? 'a bomb' : `${t.dropped} bombs`}, all of them on purpose` },
  { of: (t) => t.outside, lot: 200, title: 'Prefers it out there', why: (t) => `spent ${long(t.outside)} in the sea` },
];

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const long = (s: number) => (s < 90 ? `${s} seconds` : `${Math.round(s / 60)} minutes`);

/** One title for each goblin, no two the same, going to whoever deserves it most. */
export function awards(result: Pick<Result, 'tally' | 'left'>, mission: Mission = 'dive'): { look: number; title: string; why: string }[] {
  const given = new Map<number, { look: number; title: string; why: string }>();
  const { tally, left } = result;
  for (const [i, t] of tally.entries()) if (left.includes(t.look)) given.set(i, { look: t.look, title: 'Still out there', why: { race: 'was in the sea when we crossed the line, and says it is fine', dive: 'was outside when the sub went up, and says it is fine', raid: 'was on the end of a line when we landed, and says it is fine' }[mission] });
  const claims = tally.flatMap((t, i) => TITLES.map((title, k) => ({ i, k, score: title.of(t) / title.lot }))).filter((c) => c.score > 0.12).sort((a, b) => b.score - a.score);
  const used = new Set<number>();
  for (const { i, k } of claims) {
    if (given.has(i) || used.has(k)) continue;
    used.add(k);
    given.set(i, { look: tally[i]!.look, title: TITLES[k]!.title, why: TITLES[k]!.why(tally[i]!) });
  }
  return tally.map((t, i) => given.get(i) ?? { look: t.look, title: 'Ballast', why: 'was aboard, by all accounts' });
}

/** What the harbour makes of it. */
export function headline(r: Result, mission: Mission = 'dive'): string {
  if (mission === 'raid') {
    if (r.down?.how === 'astray') return 'Down in a field. The cows are upset';
    if (!r.down?.been) return 'Back already? You went nowhere near it';
    if (r.down.downs.length > 5) return 'Grand Pompington needs a new name';
    if (r.down.sunk) return 'The Decorum has come down in the world';
    if (r.down.downs.includes(5)) return 'There is no Guild without a hall';
    if (!r.down.downs.length) return 'Home, and so is everybody down there';
    if (r.down.how === 'rough') return 'Any landing you can hobble away from';
    return r.woken ? 'Home, with new faces' : 'Home, and all of you the same ones';
  }
  if (mission === 'race') {
    if (r.purse) return r.left.length ? 'First home, more or less' : 'First home! The gnomes are furious';
    if (r.gnomes?.home) return 'Home, behind the gnomes';
    if (r.left.length) return 'Home, more or less';
    if (r.woken >= 4) return 'Home, with new faces';
    if (r.worth >= 400) return 'Home, and low in the water';
    if (r.stowed.length) return r.worth >= 200 ? 'Home, and worth the soaking' : 'Home, with something to show for it';
    return r.seconds < 660 ? 'Home, and the paint is still wet' : r.seconds < 840 ? 'Home, and still afloat' : 'Home, in the end';
  }
  if (!r.stowed.length) return r.dumped ? 'Alive, and poor' : 'You went down there for nothing';
  if (r.dumped) return 'Most of it is still down there';
  if (r.pay && r.worth >= 250) return 'Drinks are on you';
  if (r.pay) return 'The job is done';
  return r.worth >= 150 ? 'Wrong things, but nice ones' : 'It is a living';
}
