import { SPECIAL } from '../sim/bombs.ts';
import { RUNWAY } from '../sim/flight.ts';
import { canLeave } from '../sim/diving.ts';
import { PARTS } from '../sim/parts.ts';
import { priceOf, WARES } from '../sim/yard.ts';
import { canPulse, LAMPS, live } from '../sim/power.ts';
import { JOBS } from '../sim/salvage.ts';
import { type Chore, choresOf, doneOf, GEYSERS, type Site } from '../sim/sites.ts';
import { calmed, doing } from '../sim/geysers.ts';
import { WRECK } from '../sim/shallows.ts';
import type { Player, Sub } from '../sim/world.ts';

/** Where the crew's job is. */
const bound = ({ trip }: Sub): Site => JOBS[trip.job]?.site ?? 'wreck';
/** Is some of this still to be done for the job they took? */
const owing = ({ trip }: Sub, kind: Chore['kind']) => JOBS[trip.job]?.chore === kind && doneOf(kind, trip.chores) < choresOf(kind).length;

/** What a crew that has never been down is told, one line at a time, each when it first matters. The first that applies wins. */
const LINES: { key: string; words: string; when: (sub: Sub, me: Player, others: Player[]) => boolean }[] = [
  { key: 'job', words: 'Take a note from a board. That is the job. This one is for the sub. Through the archway is one for the sailing ship, and beyond that one for the aeroplane. The mirror changes how you look.', when: ({ trip }) => trip.phase === 'dock' && trip.job < 0 },
  { key: 'plank', words: 'Now over the gangplank. The sub leaves once everyone is aboard.', when: ({ trip }) => trip.phase === 'dock' && trip.mission === 'dive' },
  { key: 'ship plank', words: 'Now over the gangplank in the sailing wing. The ship leaves once everyone is aboard.', when: ({ trip }) => trip.phase === 'dock' && trip.mission === 'race' },
  { key: 'plane plank', words: 'Now up the steps at the end of the flying wing. She leaves once everyone is aboard.', when: ({ trip }) => trip.phase === 'dock' && trip.mission === 'raid' },
  { key: 'dump', words: 'The hold is empty and the sub is going up by itself. Hang on.', when: ({ craft }) => craft.blown },
  { key: 'quiet', words: 'Something heard you. Stop the engine, stop hammering, and wait for it to leave.', when: ({ hunter }) => hunter.mood === 'curious' || hunter.mood === 'hunting' },
  { key: 'drummer', words: 'It is after the sub. Tin drummers hang on the wall at the front of the loft, where the spare goblins are. Put one in the brass tube beside them, and the beast will chase that instead.', when: ({ hunter, hooks, lures }, me) => !me.out && hunter.mood === 'hunting' && hooks[0]! > 0 && !lures.some((l) => l.kind === 'drummer') },
  { key: 'giant holds', words: 'It has hold of the sub. Everybody stand still, and leave the engine alone. It sees you walk by the light of the lamps, so in the dark you may. Keep still long enough and it puts her down.', when: ({ giant }, me) => !me.out && giant.mood === 'holding' },
  { key: 'giant reaches diver', words: 'An arm is coming. It goes for whatever moves, and nothing hurts it. Hang quite still until it has gone.', when: ({ giant }, me) => me.out && giant.mood === 'hunting' },
  { key: 'giant reaches', words: 'An arm is coming up out of the gulf. It goes for whatever moves, and nothing hurts it. Bring the sub to a stop and let her lie.', when: ({ giant }, me) => !me.out && giant.mood === 'hunting' },
  { key: 'giant looks', words: 'Something enormous has seen you move. Its eyes look like lit windows. Keep still while they are open, and move while they are shut.', when: ({ giant }) => giant.mood === 'curious' },
  { key: 'shark', words: 'Sharks. When one stops and faces you it is about to charge. Meet it with the harpoon, or get out of its way.', when: ({ sharks }, me) => me.out && sharks.length > 0 },
  { key: 'lantern', words: 'Lampjaws! They come to light. Put yours out with F and stay in the dark until they go, or get back inside.', when: ({ pack }, me) => me.out && me.lamp && (pack.mood === 'curious' || pack.mood === 'hunting') },
  { key: 'pack', words: 'Lampjaws are circling. They come to light. Switch the lamps off at the board over the engine, and wait in the dark until they lose interest.', when: ({ pack, grid }, me) => !me.out && (pack.mood === 'curious' || pack.mood === 'hunting') && live(grid, LAMPS) },
  { key: 'flare', words: 'There are flares on the wall at the front of the loft. Send one out through the tube, and lampjaws follow it down and forget the sub.', when: ({ pack, hooks, lures }, me) => !me.out && pack.mood === 'hunting' && hooks[1]! > 0 && !lures.some((l) => l.kind === 'flare') },
  { key: 'pull', words: 'The tick is on the outside of the hull. Harpoons slide off it. Swim up to it and hold E to pull it off.', when: ({ ticks }, me) => me.out && ticks.some((t) => t.mood === 'feeding') },
  { key: 'tick', words: 'Something outside is drinking the current. Listen for the thumping to find where it sits. Then somebody has to go out and pull it off by hand.', when: ({ ticks }, me) => !me.out && ticks.some((t) => t.mood === 'feeding' && t.fat > 0.12) },
  { key: 'octopus', words: 'An octopus has hold of the hull. It slows the sub and squeezes until she leaks. Somebody has to take a harpoon from the lock, go out, and stab it off.', when: ({ octopuses }, me) => !me.out && octopuses.some((o) => o.mood === 'clinging') },
  { key: 'pulse', words: 'Or shock it off from inside. Hold F at the big red lever on the gallery over the engine. It takes half the jars and leaves her dark, and nobody should be standing in water, or swimming beside her.', when: ({ octopuses, grid }, me) => !me.out && canPulse(grid) && octopuses.some((o) => o.mood === 'clinging') },
  { key: 'stab', words: 'The octopus is on one of the windows. Swim up to it and click to stab.', when: ({ octopuses }, me) => me.out && me.armed && octopuses.some((o) => o.mood === 'clinging') },
  { key: 'fire', words: 'Fire! Hold E at it to beat it out, or throw a bucket of water on it. Left alone it spreads, and eats the air.', when: ({ fires }, me) => !me.out && fires.length > 0 },
  { key: 'smoke', words: 'Smoke hangs under the ceiling. Get down below it to breathe.', when: ({ smoke }, me) => !me.out && smoke.some((s) => s > 0.35) },
  { key: 'main', words: 'The main has fallen, and nothing has any current. The big red lever is on the gallery over the engine. Hold E to push it back up.', when: ({ grid }, me) => !me.out && !grid.main },
  { key: 'crackle', words: 'Something is crackling. One of the four wiring boxes is about to burn out. Switch it off at the board over the engine and it will settle.', when: ({ grid }, me) => !me.out && grid.boxes.some((b, i) => b.damp > 0.05 && live(grid, i)) },
  { key: 'burnt box', words: 'A wiring box has burnt out, and what it feeds is dead. Fetch a coil of wire from the rack in the stores, put it in the box and hold E to mend it.', when: ({ grid }, me) => !me.out && grid.boxes.some((b) => b.broken) },
  { key: 'no parts', words: 'There is none left of something you need. Hold E at the pen in the hold to break up salvage for more. The cheapest piece goes first.', when: ({ rack, leaks, grid, trip }, me) => !me.out && trip.stowed.length > 0 && PARTS.some((part, i) => !rack[i] && (leaks.some((l) => l.needs === part) || (part === 'coil' && grid.boxes.some((b) => b.broken && !b.wired)))) },
  { key: 'jars', words: 'The jars are nearly flat. Run the engine to fill them, or switch something off at the board.', when: ({ grid }, me) => !me.out && grid.main && grid.charge < 0.2 && grid.made < grid.drawn },
  { key: 'leak', words: 'Water is coming in. Split wood wants a plank and torn iron a plate, from the rack in the stores on the lowest deck. Fit it, then hold E to hammer.', when: ({ leaks }) => leaks.length > 0 },
  { key: 'rags', words: 'With empty hands, hold E at a leak to stuff it with rags. They slow it for half a minute, while somebody fetches the part.', when: ({ leaks }, me) => !me.out && leaks.some((l) => l.needs) },
  { key: 'pump', words: 'Water runs down to the lowest deck. The pumps in the hold and the engine room throw it back out.', when: ({ leaks, levels }, me) => !leaks.length && levels[3]! > -2.45 && !me.out },
  { key: 'job done', words: 'You have what you came for. Go up to the surface to get paid, or stay and get rich.', when: ({ trip }, me) => !me.out && !!JOBS[trip.job]?.done(trip) },
  { key: 'line', words: 'Something is tied to the rope. Somebody has to work the winch in the hold.', when: ({ trip }, me) => trip.rope.piece >= 0 && !me.out },
  { key: 'roped', words: 'Take the rope to something heavy and tie it on. Then somebody winds the winch.', when: ({ trip }, me) => trip.rope.by === me.id },
  { key: 'heavy', words: 'Too heavy for one. Get another diver, or fetch the rope that hangs under the sub and tie it on.', when: (_, me) => me.load === 3 },
  { key: 'carry', words: 'Carry it to the lit hatch under the sub. It goes up the chute into the hold.', when: (_, me) => me.load === 1 },
  { key: 'geyser', words: 'The ground rumbles and glows before it blows. Swim clear when it does, or go in just after.', when: ({ craft, trip }, me) => me.out && GEYSERS.some((g, i) => !calmed(i, trip.chores) && doing(g, craft.clock).rumble > 0 && Math.hypot(g.x - me.x, g.z - me.z) < 16) },
  { key: 'valves', words: 'Each red wheel is on the end of a pipe from the boiler. Swim to one and hold E until it is shut. If the blast throws you off, what you did still counts.', when: (sub, me) => me.out && owing(sub, 'valve') },
  { key: 'lanterns', words: 'Swim up to a street lantern and hold E to light it. Mind that lampjaws like a lit street.', when: (sub, me) => me.out && owing(sub, 'lantern') },
  { key: 'look', words: 'Good salvage glints. The best of it is further down the trench.', when: (sub, me) => me.out && bound(sub) === 'wreck' },
  { key: 'look sump', words: 'Good salvage glints, in the houses and out in the street. The chapel is behind the tower, with a gap in its side.', when: (sub, me) => me.out && bound(sub) === 'sump' },
  { key: 'look kettles', words: 'Good salvage glints. The best of it lies beside something that blows.', when: (sub, me) => me.out && bound(sub) === 'kettles' },
  { key: 'soundings', words: 'There are three blue crosses on the chart by the sonar. Bring the sub over each, and ping. The chalk in the hold keeps count.', when: (sub, me) => !me.out && sub.craft.through && owing(sub, 'sounding') },
  { key: 'suit', words: 'This is the place. Hang the sub over it, stop the engine, and get a suit on in the lock below the hold.', when: ({ craft }, me) => craft.through && me.suit < 0 && canLeave(craft) },
  { key: 'wreck', words: 'You have reached the bell. The wreck is on the shelf below, and a trench beside it.', when: (sub) => sub.craft.through && bound(sub) === 'wreck' },
  { key: 'village', words: 'You have reached the organ. This is Nether Sump, or was. Lampjaws live round here, so think before you show a light.', when: (sub) => sub.craft.through && bound(sub) === 'sump' },
  { key: 'works', words: 'You have reached the hammer. The ground blows here, every half a minute or so. It throws the sub about, so do not hang right over a kettle.', when: (sub) => sub.craft.through && bound(sub) === 'kettles' },
  { key: 'coal', words: 'The engine is cold. Go aft and down the ladder, and shovel coal into the firebox.', when: ({ craft }, me) => craft.fire < 0.2 && me.post < 0 && !me.out },
  { key: 'steer', words: 'One of you takes the wheel, in the bow. Another works the sonar, at the very top of the ladder aft.', when: (_, me) => me.post < 0 && !me.out },
  { key: 'ballast', words: 'The lever beside the engine takes the sub up and down. Somebody has to hold it there.', when: ({ craft }) => craft.fire > 0.2 && !craft.moored },
  { key: 'throw', words: 'Anything lying about can be picked up with E and thrown with a click. Wood also burns.', when: ({ craft }, me) => craft.fire > 0.2 && me.post < 0 && !me.out },
  { key: 'board', words: 'The board on the gallery over the engine feeds the lamps, the sonar, the fan that cleans the air, and a motor on the pumps. There is never enough for all four.', when: ({ craft }, me) => craft.fire > 0.2 && me.post < 0 && !me.out && craft.running },
  { key: 'alone', words: 'You are not alone down here. Most of them mean no harm.', when: ({ wild, craft }) => wild.some((w) => Math.hypot(w.x - craft.x, w.y - craft.y, w.z - craft.z) < 20) },
  { key: 'bell', words: 'Follow the bell on the sonar across the open sea. Silent water means nothing has heard you yet.', when: (sub) => !!sub.craft.ping && bound(sub) === 'wreck' },
  { key: 'organ', words: 'Follow the organ, the pink voice on the sonar. The chart beside it shows the way to the village. Silent water means nothing has heard you yet.', when: (sub) => !!sub.craft.ping && bound(sub) === 'sump' },
  { key: 'hammer', words: 'Follow the hammer, the orange voice on the sonar. The chart beside it shows the way to the Kettles. Silent water means nothing has heard you yet.', when: (sub) => !!sub.craft.ping && bound(sub) === 'kettles' },
];
/** The same for the race's wreck. */
const AT_WRECK: typeof LINES = [
  { key: 'ship-line', words: 'Something is tied to the rope. Somebody has to work the winch, to starboard by the mast.', when: ({ trip }, me) => trip.rope.piece >= 0 && !me.out },
  { key: 'ship-roped', words: 'Take the rope to something heavy and tie it on. Then somebody winds the winch.', when: ({ trip }, me) => trip.rope.by === me.id },
  { key: 'ship-heavy', words: 'Too heavy for one. Get another diver, or fetch the rope that hangs from the arm over her side.', when: (_, me) => me.load === 3 },
  { key: 'ship-carry', words: 'Carry it to the lantern at the foot of the rope ladder, and hand it up.', when: (_, me) => me.load === 1 },
  { key: 'ship-below', words: 'Good salvage glints. The lantern on the rope ladder is the way home, and if she drags her anchor it goes with her.', when: ({ ship }, me) => me.out && !!ship },
  { key: 'ship-suits', words: 'Two diving suits hang in the cabin. Put one on and go over the side by the rope ladder, to port. Leave somebody aboard to pump and to haul.', when: ({ ship }, me) => ship?.anchor.is === 'down' && me.suit < 0 },
  { key: 'ship-wreck', words: 'The buoy with the black flag marks the wreck. Stop beside it, take in the sail, and hold E at the windlass in the bow to drop anchor.', when: ({ ship, trip }) => ship?.anchor.is === 'home' && !trip.stowed.length && Math.hypot(ship.x - WRECK.x, ship.z - WRECK.z) < 170 },
  { key: 'ship-greed', words: 'It is only getting worse out here. When you have enough, heave in the anchor and go home. A sunk ship is paid nothing.', when: ({ ship, trip }) => ship?.anchor.is === 'down' && trip.stowed.length > 2 },
];
/** And for the sailing ship, once she is out. */
const ON_DECK: typeof LINES = [
  { key: 'ship', words: 'Set the sail, at the ropes either side of the mast. Then somebody takes the wheel, up at the stern.', when: ({ ship }) => !!ship && ship.sail < 0.3 && ship.passed < 1 },
  { key: 'ship-bolts', words: 'There are bolt throwers on the rail, two a side. Take hold of one with E, hold Space to wind it, and click to shoot at the gnomes. They will shoot back.', when: ({ ship }) => !!ship?.gnomes && ship.sail > 0.3 && ship.storm < 0.6 && Math.hypot(ship.x - ship.gnomes.x, ship.z - ship.gnomes.z) < 85 },
  { key: 'ship-gates', words: 'Go between each pair of lantern buoys, round the great light at the far end, and home the same way. Miss a pair and you have to turn back for it.', when: ({ ship }) => (ship?.speed ?? 0) > 1 },
  { key: 'ship-gnomes', words: 'The spotless white ship is the gnomes. Whoever is home first with something from the wreck gets the purse. They are the green arrow on the chart in the cabin.', when: ({ ship }) => !!ship?.gnomes && ship.passed >= 1 },
  { key: 'ship-guns', words: 'For more than bolts, there are cannons on the gun deck, and a harpoon gun in the bow. The gnomes never fire first, but they have a cannon too.', when: ({ ship }) => !!ship?.gnomes && ship.passed >= 1 && Math.hypot(ship.x - ship.gnomes.x, ship.z - ship.gnomes.z) < 90 },
  { key: 'ship-ports', words: 'The sea is coming in at a gun port. Hold F at the gun to shut it.', when: (sub) => !!sub.ship?.guns.some((g) => g.port) && (sub.ship.storm > 0.35 || sub.levels[1]! > 0.1) },
  { key: 'ship-gust', words: 'A gust is coming, as dark water. Take in sail before it gets here, or it will split.', when: ({ ship }) => !!ship?.gust && ship.clock < ship.gust.at && ship.sail > 0.5 },
  { key: 'ship-nest', words: 'The sail hides the way ahead from the wheel. Send somebody up the mast to look out and shout.', when: ({ ship }) => (ship?.passed ?? 0) >= 1 && ship?.anchor.is !== 'down' },
  { key: 'ship-storm', words: 'The weather is getting up. She slides about underfoot, so hold E to keep your feet, and turn her bow into the great waves.', when: ({ ship }) => (ship?.storm ?? 0) > 0.2 },
  { key: 'ship-leak', words: 'She is leaking. Find where, look at it and hold E to hammer boards over it.', when: (sub) => sub.leaks.length > 0 },
  { key: 'ship-wet', words: 'Water is running below. Hold E at the pump in the bottom, and fill buckets to throw over the side.', when: (sub) => sub.levels[0]! > -2.1 || sub.levels[1]! > 0.12 },
  { key: 'ship-rogue', words: 'There is a great wave coming! Get below, or hold E at the rail or the mast until it has gone.', when: (sub, me) => !!sub.ship?.rogue && sub.ship.clock < sub.ship.rogue.at && me.y > 1.5 },
  { key: 'ship-covers', words: 'The ladders\' holes have covers. Shut, they keep most of the sea on deck, until a great wave throws them open.', when: (sub) => (sub.ship?.storm ?? 0) > 0.6 },
  { key: 'ship-lost', words: 'Someone is overboard! Hold E at the rope on the rail to throw it, and keep holding to haul them in.', when: (_, me, others) => !me.adrift && others.some((p) => p.adrift && !p.dead) },
];
const AT_SEA = [...AT_WRECK, ...ON_DECK.map((l): typeof l => ({ ...l, when: (sub, me, others) => !me.out && l.when(sub, me, others) }))];
/** And for the aeroplane. */
const ALOFT: typeof LINES = [
  { key: 'fly-out', words: 'Somebody has fallen out! Hold E at the very back of the tail to haul them in, before the line parts.', when: (_, me, others) => !me.adrift && others.some((p) => p.adrift && !p.dead) },
  { key: 'fly-decorum', words: 'That is the Decorum, and it is far bigger than we are. When its gun ports open, turn, and its broadside goes where we would have been. Burst its three gas bags from the turrets, or lose it in a cloud.', when: ({ plane }) => plane?.decorum?.mood === 'comes' || plane?.decorum?.mood === 'busy' },
  { key: 'fly-gnome', words: 'There is a gnome aboard, undoing the screws that hold her together. Pick it up with E and throw it out of the tail, or through the bomb doors. Put down, it gets up again.', when: ({ plane, loose }) => !!plane?.stowaways.some((g) => loose[g.index]?.by === 0) },
  { key: 'fly-fire', words: 'An engine is on fire! Crawl out along the wing and hold E at it with empty hands. Left alone, it falls off.', when: ({ plane }) => !!plane?.engines.some((e) => e.blaze > 0) },
  { key: 'fly-hole', words: 'The wind has torn a hole in her. It pulls, and a big one pulls you out. Hold E near it to hang on. Fetch a plank off a wall and nail it over.', when: ({ leaks, plane }) => plane?.phase === 'flies' && leaks.some((l) => l.size > 0.15) },
  { key: 'fly-foes', words: 'Gnomes! There are three turrets: up the ladder in the works, in the floor there, and at the end of the tail. Take one with E, and hold the mouse button to shoot. Nobody need stay there once they have gone.', when: ({ plane }) => !!plane?.foes.some((f) => f.mood === 'comes' && f.kind !== 'goose') },
  { key: 'fly-goose', words: 'That honking is a rocket goose. It flies into an engine and sets it alight, unless it is shot first. Turn hard as it comes in and it may miss.', when: ({ plane }) => !!plane?.foes.some((f) => f.mood === 'comes' && f.kind === 'goose') },
  { key: 'fly-ice', words: 'Ice is growing on the engines. Fly lower to melt it, or hold E at an engine to chip it off. But nothing with pedals can follow her up here.', when: ({ plane }) => !!plane?.engines.some((e) => e.ice > 0.2) },
  { key: 'fly-cloud', words: 'They cannot find us in a cloud. A few seconds inside one and whatever is after us gives up.', when: ({ plane }) => !!plane?.foes.length && plane.hidden > 0.2 },
  { key: 'fly-hot', words: 'An engine is running hot. Hold E at it with empty hands to cool it. The fuller the firebox, the hotter it gets.', when: ({ plane }) => !!plane?.engines.some((e) => e.heat > 0.72 || e.fit) },
  { key: 'fly-start', words: 'Two of the engines are cold. Take fuel bricks from the pile in the works, crawl through the tunnel, and put one in each engine out along the wings.', when: ({ plane }) => plane?.phase === 'stands' && plane.engines.some((e) => !e.fire) },
  { key: 'fly-go', words: 'All four are lit. Take the wheel, and hold W to let the brakes go. Then hold S to climb.', when: ({ plane }) => plane?.phase === 'stands' && plane.engines.every((e) => e.fire > 0) },
  { key: 'fly-fuel', words: 'An engine is nearly out of fuel. Three keep her up, and two do not.', when: ({ plane }) => plane?.phase === 'flies' && plane.engines.some((e) => !e.gone && e.fire < 0.2) },
  { key: 'bay-jam', words: 'A bomb has caught on its hook. Hold E at it, in the bomb bay, to kick it loose. If the doors are open, stay on the catwalk.', when: ({ plane }) => !!plane?.racks.some((r) => r.jam) },
  { key: 'bay-doors', words: 'The bomb doors are open. Stay on the catwalk between the racks, or you go down with the bombs.', when: ({ plane }, me) => (plane?.doors ?? 0) > 0.1 && me.post < 0 && me.y < 0 },
  { key: 'bay-lit', words: 'The searchlights have us! Turn, and they lose us. While they have us, the guns hardly miss.', when: ({ plane }) => (plane?.lit ?? 0) > 0.7 },
  { key: 'bay-special', words: 'The Special is on its hook. Two of you hold E at it together to set its fuse, or it will not go off. Nothing less brings down the Guildhall.', when: ({ plane }) => !!plane?.racks.some((r) => r.holds === SPECIAL && r.wound >= 1 && r.armed < 1) },
  { key: 'bay-sight', words: 'That is Grand Pompington. Somebody goes down into the nose and looks through the bomb sight. F opens the doors, and a click drops one. Bombs land under the cross.', when: ({ plane }) => plane?.phase === 'flies' && plane.x > -5000 && !plane.been },
  { key: 'fly-land', words: 'That is the runway. Come in along it, low and level, sinking slower than 3 metres a second. W and S do that. Whoever is not flying can still nail things up.', when: ({ plane }) => plane?.phase === 'flies' && plane.been && Math.hypot(plane.x - RUNWAY.edge, plane.z) < 3000 },
  { key: 'bay-load', words: 'There is room for more bombs. Hold E at an empty rack in the bomb bay to winch one along to it. In the works you can say which kind comes next.', when: ({ plane }) => plane?.phase === 'flies' && plane.y > 260 && plane.racks.some((r) => r.holds < 0) && plane.stock.some((n) => n > 0) },
  { key: 'fly-over', words: 'Go round and try again, or go home. Each time we come back, the city shoots better. The wheel says which way the runway is.', when: ({ plane }) => plane?.phase === 'flies' && plane.been },
  { key: 'fly-heavy', words: 'She is sinking. Whatever is thrown out of the tail makes her lighter.', when: ({ plane }) => plane?.phase === 'flies' && plane.climb < -1.5 && plane.engines.filter((e) => e.fire > 0).length < 3 },
];
const STAYS = 11_000;
const REST = 2500;

/** Remembers what has been said, in this browser, and says nothing to anyone who has been home once. */
export class Guide {
  private readonly told: Set<string>;
  private now: { key: string; since: number } | null = null;
  private quietUntil = 0;

  constructor() {
    this.told = new Set(read());
  }

  /** Once, to a crew that has brass and has never spent any. */
  private shop({ trip }: Sub, now: number): string {
    const affords = !trip.owned.length && WARES.some((_, i) => trip.bank >= priceOf(i));
    if (this.now?.key !== 'shop') {
      if (!affords || this.told.has('shop')) return '';
      this.now = { key: 'shop', since: now };
      this.remember('shop');
    }
    return affords && now - this.now!.since < STAYS * 2 ? 'There is brass in the tin. Mungo sells things for the sub, on the wall by the window. Hold E at one to buy it, for the whole crew and for good.' : '';
  }

  /** And once to a goblin that has begun to be good at something. */
  private slate(me: Player, now: number): string {
    if (this.now?.key !== 'slate') {
      if (this.told.has('slate') || !me.practice.some((n) => n > 0.1)) return '';
      this.now = { key: 'slate', since: now };
      this.remember('slate');
    }
    return now - this.now!.since < STAYS * 2 ? 'You are getting good at something. The board over the crates shows how far you are with each trade, and what it will let you do.' : '';
  }

  private remember(key: string): void {
    this.told.add(key);
    try {
      localStorage.setItem('grotworks:told', JSON.stringify([...this.told]));
    } catch { /* Storage is blocked; it will all be said again another day. */ }
  }

  private vast(sub: Sub, me: Player, others: Player[], now: number): string {
    const line = LINES.find((l) => l.key.startsWith('giant') && l.when(sub, me, others));
    if (!line) return '';
    if (this.now?.key !== line.key) {
      if (this.told.has(line.key)) return '';
      this.now = { key: line.key, since: now };
      this.remember(line.key);
    }
    return now - this.now!.since < STAYS ? line.words : '';
  }

  say(sub: Sub, me: Player, others: Player[], now: number): string {
    if (sub.trip.trips > 0 && !sub.trip.result && !me.dead && sub.trip.phase === 'dock') return this.shop(sub, now) || this.slate(me, now);
    // Hardly anybody meets it on a first dive, so it is explained whenever they do.
    if (!sub.loss && !sub.trip.result && !me.dead && sub.giant.mood !== 'away') {
      const line = this.vast(sub, me, others, now);
      if (line) return line;
    }
    // Whoever has learned a trade has been down before, whatever this crew has done.
    if (sub.trip.mission === 'dive' && sub.trip.phase !== 'dock' && me.practice.some((n) => n >= 1)) return '';
    if (sub.trip.trips > 0 || sub.loss || sub.trip.result || me.dead) return '';
    const lines = sub.trip.phase === 'dock' ? LINES : { dive: LINES, race: AT_SEA, raid: ALOFT }[sub.trip.mission];
    const line = lines.find((l) => l.key === this.now?.key);
    if (line && this.now) {
      // What to do ashore stays until it is done.
      const ashore = sub.trip.phase === 'dock';
      if (line.when(sub, me, others) && (ashore || now - this.now.since < STAYS)) return line.words;
      this.now = null;
      this.quietUntil = now + (ashore ? 0 : REST);
    }
    if (now < this.quietUntil) return '';
    const next = lines.find((l) => (sub.trip.phase === 'dock' || !this.told.has(l.key)) && l.when(sub, me, others));
    if (!next) return '';
    this.now = { key: next.key, since: now };
    this.remember(next.key);
    return next.words;
  }
}

function read(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem('grotworks:told') ?? '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}
