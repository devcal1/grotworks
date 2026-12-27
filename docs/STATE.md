# Where the game stands

Stages 1 to 9 and 11 to 27 of `PLAN.md` are built, with all of `SHIP.md`, R1 to R7. The sub, both sailing ships, the gnomes, the race's wreck and course, the sailing wing, the goblins themselves, the hunter, and the sub's wreck, shelf and trench are finished art. A crew takes a job at the dock, steers a three-deck sub
across a deep, dark, open sea to a wreck, a drowned village or a steam works among geysers, dives for salvage while mending what breaks, and brings it home to be paid, or does not. A second vessel, a sailing ship, can be chosen, sailed round a marked course through a rising storm, stopped at a wreck to dive for salvage, and raced home against a ship of gnomes, who can be shot at.

## Running it

| Command | What it does |
|---|---|
| `npm install` | Once, after cloning. Needs Node 24 or newer |
| `npm run dev` | Development server at http://localhost:5173, reloading on changes |
| `npm run build`, then `npm start` | The built game. `PORT` and `HOST` can be set; it only listens to this computer by default |
| `npm run check` | Types, build and all tests, in two to three minutes. The long simulations go first, and tests that play in real time after them. Run it alone: some of those measure smoothness |
| `npm run playtest` | Builds if needed, runs the game with a temporary public link and opens the host's page. `-- --icon` puts it in the app menu. Uses the `cloudflared` in `~/.local/opt`, or the system's. See `PLAYTEST.md` |
| `node scripts/bang.ts shots/bang` | Pictures of the bomber's city and explosions. `speed` or `film` after the folder for those, `--webgl` for the fallback |
| `npm run review` | Sums up the newest recording; `-- --all` lists every event |
| `npm run dives` | 72 simulated dives in about four minutes, as a table; `--each=2` is 24. `--each`, `--temper`, `--size`, `--list`, and `--set=air.minutes=50` to try other numbers, `--owned` with everything Mungo sells, `--trained` with every trade learned, and `--meek` for crews who never use the decoys or the pulse. The last columns are how far one dive takes the best goblin in each trade |
| `npm run listen` | Records 68 scenes of sound to `shots/sounds/` as WAV files that can be played, and prints how loud each is, in under a minute. `-- --only=ping,jet` for some |
| `npm run races` | 24 simulated races against the gnomes in about a minute, as a table. `--each`, `--size`, `--stay` (seconds at the wreck), `--arm=cannon` or `--arm=harpoon` for crews who shoot, `--list`, and `--set=gnomes.eases=0.3` |
| `npm run raids` | Simulated flights in the aeroplane in about a minute, by crews who look after her, careless ones and crews who only steer, as a table. `--each`, `--job=8` (which of `RAIDS`), `--size`, `--stay` (seconds before they turn for home), `--passes` (over the city), `--guns=no` (nobody shoots), `--habit`, `--list`, and `--set=raid.hole.pace=1` |
| `npm run shots -- <folder>` | Pictures, frame rate and browser errors from a real Chrome window. `--sub` tours every room dry, leaking and flooded, then the sea, the wreck, the dock and the sailing ship; `--room` is the helm alone; `--goblins` poses the crew. `do-pump` and the like show somebody at each job, and `own-do-pump` the same through its eyes. Name views to take only those: `--sub=jets,under`. `--webgl` tests the fallback |
| `npm run soak` | A simulated dive by a crew of four, seen through one goblin's eyes in a real Chrome window, sampled in about a minute: frame rate, slow pictures, memory and browser errors. `-- --whole` plays all of it in real time. `--race` or `--raid`, `--shots=folder` for a picture of each look, `--webgl`, `--load`, `--profile` for where the time goes, `--memory` for what is never let go. With `--whole --profile --looks=1` it says what each stutter was spent on; the top of the script lists the rest |
| `npm run art` | Rebuilds every model, texture and light bake. Needs Blender; see `art/README.md` |

Add to the address: `lag=80&jitter=40` for a pretend slow connection (milliseconds each way),
`webgl` to force the fallback, `debug` to expose `window.grotworks`.

## What works

- The dock: three jobs on a board, the brass earned so far, and a gangplank. The sub casts off when all are aboard.
- Bots make up a crew's numbers. The menu lists the crew, with buttons to add a bot or send one away, on the dock or in the middle of a trip. A friend who joins a full crew takes a bot's place.
  They keep near people on the dock and answer waves, never choose the job, and board only once a person has. Under way, in the sub or the ship, they do whatever nobody else is doing: steer, ping, stoke, mend, pump, trim, dive, and go home when the job is done.
  A person who takes a post gets it at once, and keeps it for six seconds after letting go. Switches and the engine stay as a person set them for a minute. Holding the ballast up at the place of the job tells them it is time to go home, and working the windlass does on the ship.
- Mungo's wall, in the boathouse by the window, sells six things for the sub: a crate of fittings aboard every dive, 62 metres of winch rope, a lever in the helm that slams every hatch, second tanks, a quieter screw, and ribs that let her go 30 metres deeper. Each hangs over its price, is bought by holding E, and can then be seen on her.
- Goblins learn six trades by doing them aboard the sub, over two or three dives each, and keep them for good. Each brings one new ability, and a medal on the chest:
  Ears reads what each sound at the sonar is, how far and where it is going; Pilot leaps with Space at the wheel, over a ram or a rock; Stoker runs her flat out with F at the flywheel;
  Carpenter mends with barrels, boxes, pans and buckets; Sparks takes the wire from a box that is switched off; Frogman throws a harpoon with E. A board over the crates in the boathouse shows each player their own progress, and everyone hears when somebody learns one.
- A crew's brass, trips and fittings are kept under its code, through restarts. Anyone with the code can open that crew again, and the menu offers to carry on with the last one. A dozen wrong codes from one visitor make them wait.
- Losing the sub or the ship costs a small bill, never more than half the tin. Fittings are never lost.
- Through an archway is the sailing wing, with a board of its own, a boat being tarred, a sail being mended, the gnomes' cup in a locked case, and a gnome behind a little fence who watches whoever is about. The board a job was taken from decides the vessel for the whole crew:
  its gangplank is lit and the others are roped off. Taking a job on another board changes it, and clears anyone aboard back to the quay.
- Through a second archway, past the ship, is the flying wing, with the raid's board of three jobs and a stair up to the *Flying Fortnight*, a patchwork bomber on a cliff top. A crew can board her, walk from the glass nose by the flight deck, bomb bay, works and tail walk,
  climb to the crawl tunnel over the bombs, crawl out along each wing to its engines, and look out of the top turret. Bots fly her, feed and mend her, load, bomb and shoot, and leave alone whatever a person is doing.
- She flies. Two of her engines are cold at first: E at the pile in the works takes a fuel brick, and E at an engine out along the wing puts it in. At the wheel, W lets the brakes go, then S climbs, W dives, and A and D turn. She drops off the end of the runway before she flies.
  Clouds are all round her, and Grand Pompington is far below, 12 km from the runway. Dials over the wheel show height, climb, a compass with beads for the city and the runway, and each engine's fuel and heat. A line of text there says how high she is, and which way the runway and the nearest landmark are.
- She bombs. Six landmarks in the city pay when they come down, each in its own way: fireworks, gas tanks one after another, burning cheese, the Duke's rolling head, a clock tower that strikes as it falls, and the Guildhall, which only the Special brings down. In the nose is the bomb sight: F for the doors, click to drop, W and S for which bomb, A and D to call to the wheel, Space to watch one fall.
  In the bay, E winches bombs to empty racks, kicks jammed ones loose, and with two goblins sets the Special's fuse. The pile in the works says which comes next. The city answers with searchlights and flak, and shoots better on each pass.
  Three engines hold her up and two do not. Each burns its fuel in five minutes, runs hot, has fits, catches fire, and falls off if it is left burning. E with empty hands cools or beats out. The wind tears holes, which pull at whoever is near, and a big one takes them out: hold E to hang on, and nail a board from a wall over it.
  Whoever falls out dangles on a line until somebody holds E at the back of the tail to haul them in, or it parts after 75 seconds. Things thrown out of the tail make her lighter. Sinking slower than 2.6 metres a second is a good landing, and a rough one costs 30% of the pay. The bell at the back of the flight deck, held for three seconds, still goes home unpaid.
- Gnomes come after her, one lot at a time, on the way there and the way home. Pedal-copters keep forty metres off and shoot holes in her. Rocket geese are heard a long way off and fly into engines. Balloons rise from below and put gnomes aboard at the tail, who undo panels unless somebody picks them up with E and throws them out of the tail with E.
  E takes one of three turrets: up the ladder in the works, in the floor there, and at the end of the tail. Holding the mouse button shoots, and a gun held down too long stops to cool. A full turn begun early makes most geese miss. A few seconds in cloud loses all of them. Above 1,900 metres nothing with pedals follows, but above 1,800 ice grows on the engines, which E chips off and flying below 1,650 melts.
- The airship *Decorum* waits for her on the way home, once a run. It keeps 165 metres abeam, opens its gun ports for four seconds, and fires at where she would be if she flew straight on. Turning makes it miss, a cloud hides her for a while, and bursting its three gas bags from the turrets brings it down for 50 brass.
- Round Grand Pompington are fields, woods, villages, roads and barges, none of which can be hit. After each bomb the people on five hills outside the walls hold up cards that make a number from 0 to 10, and the news says it too. It pays nothing.
- Three jobs hang on the raid's board, one of each sort out of nine, and change after each run. Each landmark pays by itself, and the job pays on top if she comes back to the runway. A field pays nothing. The page at the end lists what came down, the *Decorum*, the job and the cost of a rough landing.
- The sailing ship: an old, patched pirate ship with a main deck, wheel deck, cabin, gun deck, powder room, bottom room and crow's nest, all furnished. Daylight below follows the weather, the lightning, and what is open. She lies low in a real swell.
  A minute after casting off the weather turns, and over nine minutes later it is night, with waves of over seven metres, foam, spray, rain and lightning. She heaves and tips, and slides goblins about; hold E to stay put. Holding E at the bell by the
  cabin door gives the race up, for nothing. Her barrel holds six spare goblins, and uses no air.
- The course: over a start line, through five gates of lanterned buoys between rocks, round a lighthouse, and back the same way. The next gate's lanterns are brighter, and a chart in the cabin shows where she is.
  Crossing the line again brings everyone home to a result page, 120 brass, and the worth of any salvage aboard.
- A ship of gnomes, white and spotless, sails the same course in the same weather. They pump, mend, sew, misjudge gusts, stop at the wreck, and shake their fists when we come close. One steers, one keeps a lookout, and others haul, sew, chop at our harpoon's rope, hold a match to their gun, or row when she is stuck. Far enough ahead, they have tea.
  The first ship home with something from the wreck gets a purse of 150 brass. They are the green arrow on the cabin chart, and text says who is ahead and what has gone wrong for them.
  Running into them hurts both ships.
- Four cannons on the gun deck. With empty hands, E at one does its next job: swab, ram, open the port, run it out, and take hold of it. Powder is aft, and balls are in the bottom room. Whoever takes hold looks out at the port along the barrel, points it with the mouse, and clicks to fire.
  The gun lays itself so the shot comes down on what is under the crosshair, allowing for the drop and the roll but not for how fast the gnomes are moving. The crosshair is red on the gnomes, and crossed out where the gun will not point. The line of text gives the distance. F shuts the port, which lets the sea in while it is open. Wet powder is useless, an unswabbed gun may go off early, and it floors whoever is behind it, but not its gunner.
- Four bolt throwers on the main deck's rail, two a side, always ready. E takes hold, holding Space winds one back in a second and a half, and a click shoots. Bolts stick in the gnomes' planks, make them duck and dawdle, and every sixth hit springs a leak, one at a time.
  The gnomes shoot bolts back for 25 seconds after the last one. A bolt floors a goblin on deck, and crouching makes a smaller mark. Bolts never bring out their cannon.
- A ball holes the gnomes or splits their sail. Ducks, boots, fish, skulls and bottles fit too, and only slow them down for a moment.
- The harpoon gun in the bow: harpoons hang at the fore end of the gun deck. Load, tie the rope, wind it back, take hold, and point and click as with a cannon. A hit ropes the ships together, dragging the gnomes back and us along. E winds the rope in and F cuts it.
  The gnomes chop through it in half a minute or so, and in a big sea it wrenches our bow about.
- The gnomes never fire first. Shot at with a cannon or the harpoon, they shoot back at anything abeam and near for the rest of the race, about once a minute, after seven seconds with a port open and a match glowing.
- Near the lighthouse, a buoy with a green lantern and a black flag marks a shallow wreck. At the windlass in the bow, E drops the anchor or heaves it in, and F cuts the cable for good.
  With her sail set, or in enough wind, she drags it.
- Two suits hang in her cabin. A diver holds E at the rope ladder to port to go over the side and to climb back. Small pieces are handed up at the ladder. Heavy ones take two divers, or the rope that hangs
  from an arm to starboard and somebody at the winch. Salvage piles up on deck. A diver not aboard at the finish is left behind, and a sunk ship is paid nothing.
- Down there it is teal and lit from above, with the underside of the waves, the ship's hull heaving overhead, her cable, fish and weed. It darkens with the storm and flashes with the lightning.
- At the wheel, A and D steer, with a compass beside it. At the ropes either side of the mast, W and S set or take in the sail and A and D swing it, and a line of text says how it is drawing.
  The wind comes from about north. She is slow straight into it, but never stuck.
- Gusts show as dark water ten seconds off. Too much sail splits it, or heels her rail under. A split sail is sewn up by holding E in the crow's nest.
- The sail hides the way ahead from the wheel, so somebody has to look out. Rocks spring leaks, floor everyone and shove her off.
- Waves break over her rail, sweep goblins along, and pour down the ladder holes to the bottom room, where the only pump is. They open leaks too, mended with planks.
  Hold E to shut a cover over either hole in the main deck. When the gun deck fills she sinks with everyone.
- Buckets: a click in water fills one, and another throws the water, over the side or in a friend's face. E passes one to a goblin with empty hands, up a ladder too. A full one slows its carrier.
- Great waves come now and then, seen 17 seconds off. Get below, or hold E at the rail or mast. A goblin swept overboard drifts away until a friend holds E at a rope on the rail to throw it and haul.
- Careful simulated crews that do not stop at the wreck get home in 11 to 15 minutes, though pairs only 9 times in 12. Those that stop for two and a half minutes got home in 20 of 24 races, in 14 to 21 minutes; staying five and a half, about two in three did. Of eight crews of four that never shorten sail, four were lost and the rest limped home. Ones that only pump sink.
  In 36 races against the gnomes, unarmed crews that stopped at the wreck took the purse in 20. With somebody on the cannon, crews of three and four took it in 12 of 20.
  Those figures are from before the waves were made a fifth higher on 2026-12-26. To make up for it, waves count for a little less than they look when they come aboard (`race.felt`), and small crews ship less (`race.crewed`).
  Since then 8 of 14 pairs got home, against 11 of 14 on the same seeds before, 10 of 14 threes against 11, and 8 of 8 fours. Of 12 crews of four that never shortened sail, 4 were lost, against 5. The gnomes were stuck for a minute in one race of 28.
  A low cannonball can hit a crest between the ships. On a calm sea about nine in ten shots with a red crosshair hit at 25 to 40 metres, and in a storm fewer.
- The wreck lies on a shelf at about 160 metres beside a bell with a green lantern, and a trench drops away beside it.
  Salvage glints from far off, and the best is deepest. There are 21 pieces, two of them crates of parts, set out in `salvage.ts`.
- There are two more places in the same sea, always there. Nether Sump is a drowned goblin village 400 metres off and 74 deep, in lampjaw water: a street of houses, washing on lines, four lanterns, a chapel with its tower, and an organ that something keeps turning.
  The Kettles are a steam works 490 metres off and 172 deep, with a boiler still alight, a steam hammer still going, and five geysers. A geyser glows and rumbles for five seconds, then blows for four, throwing divers, loose salvage and the sub upwards. The hunter hears less of the sub there.
- The board has one job for each place, and they change after every trip. Six are for fetching something, one of them somebody in a barrel. The others are to light the village's lanterns, to shut three valves, which stops three geysers for good, and to ping over three crosses on the chart. The slate in the hold says how much is done.
- E picks a piece up. At the hatch, E sends it up the chute into a pen in the hold, where it piles up beside a slate
  with the total. Heavy pieces need two divers, or the rope.
- The winch's rope hangs from a block under the hold, with a glowing hook. A diver takes the end with E, swims it up to 38 metres (62 with the longer rope), and ties
  it to any piece with E. Then somebody holds E at the winch. An empty rope can be wound back too.
- Now and then below 25 metres an octopus takes hold over a window, its arms spread across the glass. It slows the sub and squeezes leaks open.
  A diver with one of the two harpoons from the lock stabs it three times (click or E). Sharks circle meanwhile, stop, stare with red eyes, and charge.
- Between 16 and 115 metres lampjaws come to light: pale fish with great underslung jaws and eyes that shine. They circle, chattering, then throw themselves one at a time at lit windows or a diver's lantern.
  Every fifth blow on the windows starts a leak, and a bite lets out a fifth of a suit's air. With the lamps switched off at the board and lanterns out (F), they lose interest in about ten seconds. They can be seen through the windows and heard on the sonar.
- Below 30 metres a hull tick may bite into the wiring and drink the current. Nothing says so: the lamps dip with each swallow, the jars run down, and the planks thump where it sits. Fat, it bites holes, four at most before it drops off gorged.
  Harpoons do nothing to it. A diver holds E beside it for 4 to 9 seconds, or two in half that, and it digs back in if let go.
- With the lamps off, the sub is dark from outside too.
- Three things send creatures away, one for each sense. On the loft's forward wall hang two wind-up tin drummers and three flares; E takes one, and E at the brass tube beside them sends it out through the roof, once every three seconds.
  A drummer swims off banging its drum for about half a minute, and the great hunter leaves the sub or a diver to maul it, unless it is already charging. Sent off with nothing about, it brings the hunter. A flare burns red as it sinks: lampjaws leave windows and lanterns for it, and the giant is blinded for ten seconds.
- Holding F at the main lever lets the jars go through the hull. Octopuses let go, sharks and lampjaws close by flee, and the hunter turns tail, even in a charge, if it is near. It takes nearly half the jars and drops the main, and it is loud. Divers beside her and goblins standing in water are knocked flat, wet boxes burn out, and a hull tick only gets fatter.
- She sounds like a ship: wind, a howl in the rigging, rain, the hull slapping down, timbers, a flapping sail, gusts, thunder that comes after its lightning, great waves heard coming, gulls, buoy bells, and gnomes laughing or complaining. Below deck all of it is dulled.
- On the ship the band plays a shanty of its own. In a calm it is a squeezebox, a whistle and stamping feet; with the storm it speeds up and the fiddle, voices, kick drum and squelch pile in. Trouble aboard does the same.
- Painted boards beside everything that is used say which keys do what, by the names of the player's own keys.
- Each pump has a flow dial and a lamp: green lifts water, red sucks air, and slow amber means there is water to pump. It sounds different
  too, and the prompt says how many tonnes are left.
- The red lever in the hold drops most of the haul and shoots the sub to the surface.
- Surfacing banks the haul and shows a result page with an award for each goblin. Losing the sub says what went down
  with it, and offers the same job again or the dock.
- Short hints for a crew that has not yet come home once.
- Top deck: sonar nest and crew loft. Middle: helm, hold with a pump, and a gallery over the engine room.
  Bottom: stores, diving lock and the engine room floor. Four hatches between rooms on the same deck.
- Two suits hang in the lock, with air dials. E puts one on. The copper pot beside them floods, opens under the keel,
  and drains again on the way in. Outside: W swims where you look, Space rises, C sinks, F is the lantern.
- Outside there is a helmet view with an air gauge, breath, bubbles and a low-air whistle. Drops sit on its glass and run down it, bending what is behind them, scratches catch the lantern, and each breath clouds it, more when afraid or short of air.
  First come teal shallows with shafts of
  light that soon give way to blue, then near-black depths with glowing jellies and plants. The sub's windows, bow and hatch glow.
- The hunter stalks a noisy diver, calls, lunges, and carries the body off. Hanging still loses it. It is long, starved and blind, with too many teeth, webbed hands, a torn sail, a row of green lights,
  and fans either side of its head that spread when it calls. Mostly it is an outline; a lantern shows a part of it at a time. In the windows it has the same outline.
- The trench opens on a gulf 340 metres deep. Something stands in it, seen from the trench, faintly from the shelf, and through the windows. It does nothing, and is not there for anyone who goes close.
- Three ladders. Walk into one to climb: W climbs, Space goes on up, C goes down.
- Water high up pours down the ladder holes. When a low room is full, water rises through the hole instead.
- At the wheel: A and D steer, W and S throttle, E lets go. A lettered compass stands beside it. The sub is dead still
  until somebody lights the fire, coasts a long way, drifts with the current, and sinks with water aboard.
- In the engine room, bottom deck aft: E at the firebox shovels coal, F rakes some out. The fire burns down in minutes, and the
  sub slows with it; a roaring fire is fast and loud, and water puts it out. The ballast levers beside it take the sub up and
  down (Space and C) and drift back to level when let go. The engineer has dials for depth, water under the keel, and the fire.
- At the sonar: a chart of wherever the job is, with a red cross on it, the track so far and inked echoes, and a compass. Space pings. Solid echoes are walls, amber rings are rock low enough to rise over, and
  smears round the rim are sounds. The gold one is the bell at the wreck, the pink one the village's organ, and the orange one the hammer at the Kettles. Our own noise hides them.
- E at the flywheel stops or starts the engine.
- The engine also makes current, and a row of glass jars on the gallery stores it. The board above them has a big red main lever, a dial for the jars, one for current in or out, and a switch and lamp
  each for the lamps, the sonar, the fan that cleans the air, and a motor on the pumps. All four want more than is made. Flat jars drop the main, and holding E at the lever puts it back.
- Without lamps the lanterns only glimmer, and candles, fires and hand lanterns are what is left. Without the sonar its glass and tubes go dark. Without the fan the air goes faster and smoke stays.
- Each circuit has a box on a wall: lamps in the helm, sonar in the nest, fan in the stores, pump in the lock. A live one that is wet, sprayed, scorched, knocked or simply worn crackles and spits, then burns out with a bang,
  drops the main and often starts a fire. Switched off in time, it settles. A burnt one shows charred sticks inside, and wants a coil of wire before E mends it.
- Fires grow, spread, burn loose things, eat the shared air, scorch whoever is close and leave black marks. Smoke fills a room from the ceiling down and rolls through doorways: crouch to breathe under it, or wear a suit.
  Hold E to beat a fire with a wet sack, throw a bucket of water on it, or let the water rise. An overfed firebox spits embers.
- The hunter comes to steady noise. Curious: a rising call, asked twice, and slow violet on the sonar's rim. Hunting:
  clicks closing into a growl, stuttering red. Losing interest: a long falling moan, fading blue. It circles,
  scrapes along the hull, passes the windows as a dark shape, then roars and rams seven seconds or more later.
- Stopping the engine and the hammers sends it away in about half a minute, while the sub drifts. The noise dial
  has a green band for quiet enough. Rock between or close around hides the sub, and it needs a clear run to ram.
- A ping shows it as a pale smear, and is loud. Near it, lanterns gutter, ears flatten and the sea goes quiet.
- Leaks come faster with depth, and the hull creaks at the spot for five seconds first. Hitting rock
  springs leaks near the blow, and a hard hit floors everyone.
- The sea is open for more than 100 metres on every side of the way to the wreck, over hills, ledges, rifts, craters and some 60 to 120
  rock stacks, alone or in crowds a sub can hide in. Cliffs shut it in far out. The straight way to the bell is kept clear of stacks.
- On the bottom: kelp forests in the shallows, coral, sponges, anemones, sea whips, feather stars, urchins, starfish, clams with a light inside, crabs, five whale skeletons, and black chimneys smoking
  over each vent, with red worms round them. Most of it glows further down. Eels sink into the sand and worms pull in when a diver comes near. Seahorses and nautiluses drift about.
- In the trench the rock turns black, and thin threads of light beat in it, teal at the top, then violet, then red at the floor.
- The wreck is an old ship broken in two: masts down, topsail in ribbons, small lights along her rails and ropes, and what spilled out of her lying down the steps of the trench.
- Whales, rays, oarfish, squid and anglers come out of the dark every half minute or so, pass close or stop to look, and leave. All players
  see the same ones, from the windows, outside, and as soft green marks on a ping. Whales sing. None does harm. They flee a ping or a
  hard knock, and all of them, and the shoals of small fish, vanish while the hunter is about.
- The helm's whole nose is glass, so the pilot sees ahead and out to both sides. From the water it is a lamplit mouth full of teeth.
- The portholes show the real sea floor, with the wreck, the houses and the works as dark shapes on it, and the glow of lit street lanterns and geysers.
  Divers are seen through them as they are, with their lanterns, harpoons, breath and salvage, out to about 55 metres and behind any rock or creature. The camera, lanterns and water sway with the sub.
- Leaks start as drips and grow in about two minutes to jets that knock goblins flat. In the sub each wants a part first: split planking a plank, torn iron an iron plate. E puts it on, then holding E hammers it home;
  two goblins are twice as fast, and the patch stays. With empty hands, holding E stuffs a leak with rags, which slows it for half a minute unless it is already too big. On the ship planks are always to hand.
- A rack in the stores holds 8 planks, 8 plates and 3 coils of wire, and shows exactly what is left. Parts can be dropped, thrown, and put back.
  When something runs short, holding E at the pen in the hold breaks up the cheapest salvage for whatever is wanted most. Crates of fittings from the wreck spill parts into the hold.
- Water runs between rooms through doorways, faster the deeper it is, and through the grating in each door's lip while the hatch is
  open. Two drains, which cannot be shut, join the engine room and the diving lock. Ripples and froth show which way it runs. It slows, floats and submerges
  goblins, and currents in doorways carry them. The sub leans towards
  the flooded end: water pools there, and goblins and loose things slide after it.
- 62 loose things, from barrels to rubber ducks. E picks one up or puts it down, and a click throws it. A good throw floors a goblin
  and makes noise. Heavy ones slow the carrier, wooden ones burn in the firebox, and all of them jump when the sub is hit.
- Hold E at a hatch to shut or open it (slower against water), or at a pump. The one in the hold
  empties the deepest low room, and the one in the engine room its own.
  C dives while swimming, Space rises.
- One oxygen tank, read from the gauge in the hold. A bell rings at half, a quarter and a tenth, and
  every lantern gutters as it empties.
- Players type a name in the menu, which the browser remembers, and it floats over their goblin in its colour. It shows through
  walls, decks and the hull, smaller and fainter with distance and fainter again behind something, so those aboard see where a diver is. Results and losses use it too. Without one, a goblin goes by its colour. Recordings hold no names.
- A mirror on the boathouse wall changes how a goblin looks: four faces, eight skins, five kinds of ears, nine things on top, and hair, overalls and shirts.
  W and S choose what, A and D change it, E leaves. The browser remembers. The server keeps skins apart, so two who want the same one get different ones.
- Goblins turn to what they work and put their hands on it: wheels, cranks, levers, ropes, hatches, guns, rungs and whatever they carry. The player's own hands do too.
- They run about with their arms up in a panic, cower, fold up and die, swim indoors, and clamber out of the barrel. Keys 1 to 5 wave, point, cheer, hush and taunt; the point is at whatever its goblin is looking at.
- Goblins pull faces: fear, strain, shouting, grins and sulks, snoring and chattering teeth. Divers wear a canvas suit with bands in the colour of their overalls.
- Bubbles on the screen count down held breath.
- Music, made in the browser. 80s funk while all is well, turning to techno as things go wrong, from 106 to 160 beats a minute.
  After a minute or more of calm at sea the band rests for half a minute or so and only soft ambience is left. While the hunter is about, two low notes
  creep closer together as it nears; once it hunts, a boss theme. M switches it off. 
- Settings, in the menu, has sliders for music, sounds, goblin voices, mouse speed, field of view (60 to 95 degrees) and camera sway, and a page of keys. Click a key's button and press another; taking one in use swaps the two.
  Every hint, board and page then shows the new keys, by what is printed on that country's keyboard. The browser keeps it all. Camera sway starts at 20% for anyone whose computer asks for less movement.
- Actions have weight. The view dips on landing, jars at each hammer blow, and is shoved by throws, hatches, stabs, cranks, rungs and nearby leaks bursting; the hands drop under a load.
  Hammers strike sparks, splinters fly from a new leak, coal throws embers, landings and thrown things raise dust or splashes, and a hard knock shakes dust from the ceilings. The sound of a hammer comes as it is seen to land.
- Past the trench stands a giant, which nothing hurts. It goes by movement, and only below the shelf's lip. Its eyes, like lit windows, are open for 26 seconds and shut for 14.
  Seeing something move, it groans and leans nearer. Seeing more, it stops shutting its eyes and a long arm comes up out of the gulf, which advances only while something moves. A diver it reaches while moving is gone.
  A sub it reaches is drawn out over the gulf with its engine useless. Whoever then walks about by lamplight gets her squeezed, which opens a leak. Nine still seconds and it puts her down; a leap or the red lever pulls her free.
  It shows through the windows, fingers and all, and its breath is on the sonar while its eyes are open. The dearest salvage in the sea, its milk tooth, lies at the gulf's edge.
- 14 seconds under water drowns a goblin; an empty tank chokes everyone in 22. The dead float or lie
  where they fell. After 20 seconds the player climbs out of the spare-crew barrel, for 6% of the air.
- When everyone is dead: what killed you, then E to dive again.
- Sounds are all made in the browser: boards, iron, glass, coal, steam, water and creaking timber, four takes of each. Every room has an echo of its own, from the snug helm to the ringing engine room, the boathouse and the open sea.
  Walls, decks and shut hatches dull what is behind them, so shutting a hatch on a leak or the engine can be heard. The hunter, whales and pings echo away through the sea. Deep down, bolts let go and the hull hums.
- Goblins talk gibberish, each in its own voice: they mutter, grunt at pumps and winches, yelp, panic, snore, complain on waking, and put a noise to each gesture. In a helmet it is tinny and under water it bubbles. Near the hunter they fall silent, but for their teeth.
- In simulated dives by crews of two, three and four, careful ones got home 24 times in 30, in 16 to 23 minutes, fitting 12 to 19 parts. On the same dives before the decoys it was 23. Greedy ones, that go to the bottom of the trench, got home 12 times in 24, and broke up 3 to 7 pieces of their haul for parts.
  Noisy ones got home 3 times in 18 and careless ones never. A dive meets lampjaws once or twice and one or two ticks. Nobody in them was killed by lampjaws, and careful crews of three and four, who go dark, had no leaks from them. Most dives by pairs and threes have a fire or two.
- The tuning panel is in the Esc menu of whoever opens the link the server prints: leaks, water, oxygen, hunter and fire, live.
- `npm start` and `npm run playtest` record every crew in `recordings/`, which stays out of git.
- Each room has its own character: glowing sonar nook, filthy engine room with turning gears and firelight that follows the fire, cluttered
  hold, wet lock, larder and crew loft. Outside, the sub has painted planks, a toothed bow, a shed for a tower, a mast with bunting, and lamps.
- Simulated crews that ignore leaks die, and ones that mend them last a dive. Crews of two, three and four
  cross to the wreck using only sonar, and go silent when they hear the hunter. Loud crews are rammed. Pairs must stop the sub to mend.
- On this computer, uncapped, a full simulated dive with a crew of four took 15.7 minutes in real time without a browser error: 144 fps on average, 103 in the slowest minute, 99.5% of pictures within 17 ms and the worst 59. Memory stayed nearly level, from 387 to 398 MB.
  Aboard the racing ship it is about 100 to 170. A first visit downloads about 74 MB, some 15 of them the aeroplane and the flying wing, and later ones almost nothing.
- A bar shows how loading is going. Besides the download, the dock and sub are drawn after about 8 seconds here, and the sea, ship and shallows get ready over the next 3 while the game runs, so that no place stalls the first time it is seen.

## How it fits together

- A `Level` (`level.ts`) is a vessel: `SUB` there, `SHIP` in `ship.ts`, `PLANE` in `plane.ts`. Each has a `Hull` for its outer shape. `levels.ts` finds the one a crew is using
  from its trip (`vesselOf`). `dock.ts` is the dock, which every level includes: three wings in a row, `DOCK`, `WING` and `FIELD`.
- A `Mission` (`mission.ts`) is what only one vessel has: `dive.ts` runs the engine, air, suits, hunter, octopuses, sharks and salvage; `race.ts` the ship, and `raid.ts` the aeroplane.
  `World` runs what they share, and `World.choose()` changes from one to another. `hearth.ts` is what any of them with a fire can use: stoking, burning things, scorching, beating and dousing. `World.craft`, `air`, `hunter` and so on are the dive's.
- `Sub.ship` is the ship's own state and `Sub.plane` the aeroplane's, or null when it is not theirs. The sub's fields are then sent at rest.
- `plane.ts` joins a body and two wings into one hull (`JOINED`). Her rooms are `dry`, so no water is ever looked for or stands in them, and `wide` says how far out the wings' room goes. She has no panels, so nothing leaks. `Ladder` has `fore` for climbers who face the bow, `low` where it comes out with only room to crawl, and `passed` where people walk by it.
- `flight.ts` is how the aeroplane flies, a pure step with no crew in it, and `raid.ts` runs her engines, holes, lines and landing. `bay.ts` is her racks, rail, doors and sight, `bombs.ts` how bombs fall and what they bring down, and `flak.ts` the city's lights and guns. `LANDMARKS` are in `city.ts`. `turrets.ts` is her guns and what is under them, which browsers and the server work out alike, `hunters.ts` what the gnomes send, all of it in her own coordinates, `decorum.ts` the airship, and `stowaways.ts` those aboard, who are loose things with somewhere to go. `clouds.ts` says where there is cloud, for hiding in and for drawing. Bombs and fallen landmarks are sent as when and where they were let go or hit, and everything seen or heard of them is worked out from the clock. `Sub.holes` is where the wind pulls, which browsers need to predict their own goblin. `raids.ts` is the jobs, and which three are on the board. `src/bots/fliers.ts` is the simulated crews for her, and the bots who fly with people.
- `flying.ts` is the aeroplane in the air, a scene of its own like `aloft.ts`. She lies still in it. `overcity.ts` with `aerodrome.ts` is drawn first, by a camera posed as she flies, and laid behind her. It is made when a crew first takes the raid. `shows.ts` is what else goes on outside: falling bombs, fireworks, burning cheese, coins, searchlights and shells. `bombbay.ts` is the doors and bombs aboard. `skirmish.ts` is the gnomes' craft, her guns, and the shots between them, and `airship.ts` the *Decorum*, from the models of `art/flyers.py`, with the gnomes of `gnomefolk.ts` in them. `country.ts` is all that is round the city, its barges, and the people on the hills: only browsers know of these. `score.ts` is what those people think of a bomb, worked out alike in every browser. `instruments.ts` is the dials over her wheel. At the bomb sight only `overcity.ts` is drawn, by a camera under her. `airstream.ts` is the flames off her engines, the dust at holes, and the lines. `airsounds.ts` is her engines, creaks and alarms, the wind, bombs and guns. `aircraft.ts` puts together her outside and her rooms from the models of `art/plane.py` and `art/air.py`, which take their sizes from `plane.ts` and `airshape.ts`, and `field.ts` is the flying wing of the dock. Two of the dock's lights are the boathouse's or the flying wing's, by where the player is, and the painted night keeps its distance from whoever walks along the wings.
- `src/sim/hull.ts` is the sub's round shape (`ROUND`). Its walls, collision, leaks and windows all take it from there, and
  `art/grot/round.py` has a copy. Things on the hull have a `yaw` and a `tilt`.
- `src/sim/level.ts` is the whole sub: boxes, rooms, hatches, ladders and their openings, and the hull panels that can leak.
  After changing `HELM` in it, run `npm run art -- room`; after changing anything in another room, `npm run art --` and its name.
- `src/sim/world.ts` runs everything. `water.ts` moves water, `damage.ts` is leaks and jets, `repair.ts`
  is how leaks are mended (`holdToRepair` on the ship, `fetchToRepair` in the sub), `parts.ts` is what parts there are and which is scarcest, `use.ts` picks what E
  does, `loose.ts` is everything that can be carried or thrown (sent as bare whole numbers, see `packLoose`), and `lungs.ts` is breath and oxygen. Death, waking and wipes are
  in `world.ts`; `leaking` and `mortal` there switch off trouble for tests and pictures.
- `src/sim/seafloor.ts` is the sea floor as a grid of heights, shared by collision, sonar and portholes. `MARKS` is the low road across it;
  `landAt` is everything but the stacks. It takes about 0.4 seconds to work out, once.
- `src/sim/wildlife.ts` is the large creatures, run by the server and sent as `Sub.wild`; `teeming` in `world.ts` switches them off.
  `creatures.ts` draws them outside, and `SHAPES` in `porthole.ts` draws simpler ones in the windows. Shoals and crabs exist only in the browser.
  `craft.ts` moves the sub, and makes pings. World +X is the way the sub first points; `heading` is clockwise.
- `hunter.ts` is the hunter: moods come from `interest`, and acts are the steps of each mood. `director.ts` paces leaks
  and visits. `prowling` in `world.ts` switches the hunter off. Its shape is drawn inside `porthole.ts`'s shader.
- `power.ts` is the board, jars and boxes, and `fire.ts` the fires and smoke. `dive.ts` joins them to the rest, and `sparking` there switches off trouble. They are sent as `Sub.grid`, `fires` and `smoke`.
  `board.ts` draws the first, `blazes.ts` the second. The rack is `Diving.rack`, sent as `Sub.rack` and drawn by `parts.ts` in `scene/`. Parts in it are loose things that are nowhere, and `make` in `dive.ts` never uses up the ones it has promised. `hearth.ts` is firelight on walls, worked out for each room so that it does not shine through them.
- `sites.ts` is where the three places are and what there is to do at the newer two (`CHORES`, how far on each is being `trip.chores`); `ruins.ts` is what is solid there, over which `art/sunk.py` builds them, so rebuild `sump` and `kettles` after changing it; `geysers.ts` is when the ground blows, worked out from `craft.clock` alone.
  `ROADS` in `seafloor.ts` is the way to each. `scene/sunk.ts` draws both and their steam. `trip.offers` is which of `JOBS` are on the board.
- `src/sim/giant.ts` is what the giant sees and does (`Watcher`), sent as `Sub.giant`; `stepGiant` in `dive.ts` joins it to the sub and the divers. `prowling` switches it off with the hunter. `dreadOf` is the worst of both, for music, voices and shaking hands.
- `src/sim/lures.ts` is the drummers and flares, on their hooks and in the sea, sent as `Sub.hooks`, `tube` and `lures`. Each creature is handed them in its own `step`. `pulse` in `dive.ts` is the hull pulse, counted in `Grid.pulses`. All that is seen of the three is in `src/client/scene/lures.ts`, and the windows draw flares as the first of their five fires.
- `octopus.ts`, `sharks.ts`, `pack.ts` (lampjaws) and `ticks.ts` are those; `stepArms`, `stepPack` and `stepTicks` in `dive.ts` join them to the sub and the divers. `clingy` switches off octopuses, sharks and ticks, and `teeming` lampjaws with the other wildlife.
  `Lampjaws.step` is told what is alight and nothing else. A tick's spots are `SPOTS`, worked out from the hull. What it drinks is `Grid.leech`, and `swallow` in `board.ts` is the beat that the lamps, the tick and its sound all keep. In `porthole.ts` lampjaws take the place of other creatures at the windows.
  `raiders.ts` draws them all, the arms on the glass, and the harpoon. `Sub.pumps` is how each pump is doing.
- `voyage.ts` is the trip: dock, dive, result, bank, and who holds which piece. `salvage.ts` lists the pieces and jobs, and
  `wreck.ts` is the wreck's solid shape. Goblins ashore are in the sub's coordinates too, far off at x past `ASHORE`.
- `divers.ts` is suits, air, carrying and the winch's rope for both missions. `Waters` in `diving.ts` is what a sea is like to a diver: `DEEP` is the sub's, and `shallows.ts` has the race's, with the wreck's solid shape.
  `LOOT` in `salvage.ts` lists each mission's pieces. `World.pose` is where the crew's vessel is, and on a race it is what `Sub.craft` carries.
- `diving.ts` is the pot, swimming, and the change of coordinates. `Body.out` means a body is kept in world coordinates
  and world yaw; `aboard()` gives it in the sub's. The view only ever sees the sub's. `Body.lock` counts through the
  pot (above 0 going out), and `Body.suit` is which suit is worn, or -1.
- `session.reckon()` is where the sub is at the moment our own diver is drawn; outside, use that and not the smoothed sub.
- `Body.post` is the station a goblin is holding; `stepBody` keeps it still there. `Body.ladder` is the ladder it is on.
- `src/bots/` is every simulated goblin, for tests and for the bots people add. `bots.ts` runs a crew's bots on the server, `company.ts` is how they leave people to what they are doing, and a brain is made for each trip: `Salvors`, `Wreckers` or `Fliers`.
  Each brain takes either a size, and makes a world it plays alone, or a world with people in it, where it plays only those with `Player.bot` set. Numbers are `bots` in `tuning.ts`. A browser asks with a `bot` message.
- `src/bots/crew.ts` is the simulated crew: it finds its way about and presses the same buttons as people.
  It also goes out to stab octopuses and pull off ticks, and careful ones go dark for lampjaws. `src/bots/salvors.ts` adds diving for salvage. Long dives are split over several test files so that they run side by side.
- `trades.ts` in `src/sim` is the six trades, `practise`, and `readings`, which is what trained ears are told; numbers are `trades` in `tuning.ts`. `Player.practice` is six shares from 0 to 1, and learned at 1. `World.practise` adds to one and `World.can` asks for one, and both only in the sub.
  The browser keeps its goblin's in `grotworks:trades` (`learned.ts`), sends it in `hello`, and the server takes the greater of each. `medals.ts` draws the medals and the board. `Craft.leapt` and `Craft.steam` time the leap and the steam, and `Sub.darts` are harpoons in flight.
- `yard.ts` in `src/sim` is Mungo's six wares, the bill, and the `Ledger` that is kept; prices and effects are `yard` in `tuning.ts`. `fitted(trip, ware)` says whether the crew has one. What is owned is in `Trip.owned`, so every client sees it. `stall.ts` in `scene/` draws the wall, and `fitted.ts` what is on the sub; pieces on the hull are found by name, so the copy of her at the dock shows them too. `ledgers.ts` in `src/server` keeps the files: `saves/`, or `SAVES`.
- `tests/tempers.ts` says how careful, careless, noisy and greedy crews behave, and how long they dither. Bots know where every leak
  is, so real crews will do worse.
- `World.dials` are the live adjustments, multiples of `tuning.ts`. `recorder.ts` compares the world before and after each step.
- `startServer({ docked: false })` starts crews already under way, which most tests and pictures want.
- `stepBody` in `movement.ts` runs on server and browser alike. It takes `Surroundings`, which
  `water.ts` builds from water levels and hatches, so swimming is predicted too. Jets are decided
  only by the server.
- Snapshots carry the whole `Sub` each time; patches are sent only when there are new ones.
- `src/client/session.ts` is the netcode. `scene()` gives the crew and sub from one smoothed moment.
- `src/client/scene/`: `quarters.ts` draws the rooms that `art/cabin.py` built, with their fires, ladders and hatches; `timber.ts` makes boards in the browser; `flood.ts`,
  `falls.ts`, `leaks.ts`, `afloat.ts`, `bubbles.ts` and `spares.ts` (barrel and gauge) draw their namesakes; `view.ts` ties it together.
- `outside.ts` is the sea round the sub and `below.ts` the race's shallows: separate scenes, drawn only while the camera is out. `depths.ts` is what they share. The vessel stands still in them
  and the world moves. `sea.ts` has the water's colours by depth, `seabed.ts` the rock and where things grow on it, `growth.ts` how those plants and small creatures move and glow, `drifters.ts`
  specks, jellies, shoals, seahorses and nautiluses, `beast.ts` the hunter, `giant.ts` the giant (`GIANT` in `seafloor.ts` is where) with its eyes, its leaning and its arm, `subshell.ts` the hull. `helmet.ts` is the diver's view of the helmet.
- `hulk.ts` is the wreck, from `art/hulk.py`, which reads the bones and boards of `src/sim/wreck.ts`: rebuild it after changing those or the sea floor near it.
  `art/growth.py` makes everything that grows. Its corners store second colour, sway, glow and beat instead of paint; the top of the script says which is which.
  `Seabed.dress` puts those models in once they have loaded.
- `art/monsters.py` makes the hunter in five pieces, which `beast.ts` moves, and the giant with its arm in six. `bearing` in `beast.ts` says how wide its mouth is, how spread its fans are and where its arms are for each act, for the portholes too.
  `giant.ts` also draws the giant's outline into a picture at loading, for the portholes. `apparent` is where it can be seen from. Its hand at the windows is made of balls by `hand` in `porthole.ts`, so change both.
- `treasure.ts` the salvage, `hold.ts` the pen, winch and lever, `pile.ts` the heap of it, `tackle.ts` the ship's windlass, winch, rope and anchor, `dock.ts` the dock and `signs.ts`
  anything written on. `notices.ts` has the words and places of the how-to boards. The dock borrows four of the sub's lights, because every light costs the same wherever it is.
- `src/sim/ocean.ts` is the sea's surface: one formula of place, clock and how wild the weather is. `ride` floats a ship on it, and `lightning` is there too. `Sub.ship` carries
  the clock, the weather and how she lies; nothing else about the sea is sent. `World.racing.weather` holds the weather still, for tests and pictures.
- `race.ts` is also the sea coming aboard: waves over the rail, sweeping, going overboard, ropes and sinking. `World.racing.breaking` set to false keeps the sea out, and `hold()` keeps her at anchor, for tests. `Body.adrift` is a goblin in the sea,
  still in the ship's coordinates. `Level.covers` and `lines` are the hole covers and ropes, which `deckwork.ts` draws.
- `course.ts` is the gates, light and rocks, in metres from her berth, and `sails.ts` the wind, sail and wheel. Both are only sums; `race.ts` moves the ship with them. +X is north on her compass and chart. `Sub.ship` carries where she is.
- `gnomes.ts` is the gnomes' ship: `Rival` steers, trims, pumps, anchors and rows her, and `Sub.ship.gnomes` is what is sent. `pilot.ts` is how to find the way round the course, shared with the simulated crews, and
  `seamanship.ts` is rocks, cables and bumps, shared by both ships. `World`'s `luck` option is the gnomes' own random numbers. `World.racing.alone()` sends them away, for tests and pictures. `rival.ts` draws them.
- `gunnery.ts` is the guns' state and the sums of flight and hits, and `armoury.ts` the crew's side of them: stores, loading, pointing, firing, open ports and the harpoon's rope. The gnomes' gun is `retort` in `gnomes.ts`.
  A shot is sent as when, where and how fast it left, and browsers work out the rest. Powder, balls and harpoons are loose things that start `stored`, which is nowhere, until taken. Gun posts are reached by way of the gun, so `findTarget` leaves them out.
  `layGun` turns where a gunner looks into where the gun points, on the server and, so there is no lag, in the browser (`aim.ts`). `battery.ts` draws all of it but the bolt throwers, which are `throwers.ts` on both ships. `buildShip(…, true)` leaves out guns and cuts real ports; without it she has them shut, for the dock and for divers. `spray.ts` also does smoke and splinters.
- `rigging.ts` draws what moves on her: yard, sail, ropes, flag, wheel and compass. `seamarks.ts` draws buoys, rocks and the light, and `seachart.ts` the cabin chart. `calls.ts` is the news of marks, splits and rocks.
- `src/bots/sailors.ts` is the simulated ship's crew, with habits: hands, reckless, menders, pumpers and idle. `src/bots/wreckers.ts` adds the wreck, and `tests/gunners.ts` a gunner in crews of three or four. `tests/races.ts` sails them round the course, `tests/rivals.ts` sails the gnomes round by themselves, `tests/storms.ts` puts them through a storm at anchor, and `src/bots/paths.ts` finds the way for every kind of bot.
- `aloft.ts` is the sailing ship and the air round her, a third scene with its own pipeline, drawn while the camera is aboard her. She stays level there, and its `world` group, with the sea, sky, rain
  and spray, is tipped the other way. `swell.ts` draws the sea (and cuts the ship's shape out of it, so none shows in her rooms) and the rain, `weather.ts` the sky and lightning, and `spray.ts` the spray. `vessel.ts` builds both ships
  in code, and `wing.ts` is the dock's sailing wing.
- Each room's timbers have a layer of their own (`roomLayer`), so a lantern redraws shadows only of the room it hangs in.
- `subshell.ts` planks the hull and `art/rigging.py` makes everything fixed to it. `SUB.riding` is where its lamps hang.
- Lantern shadows are the dearest thing to draw. `shade` in `view.ts` lets one lantern at a time redraw its own, 30 times a second at most.
- `npm run build` also leaves `.br` and `.gz` copies of files, which the server sends. Browsers keep files and ask if they are current.
- Models store positions as 16-bit steps: `art/grot/pack.py` packs them and `assets.ts` unpacks them.
- A canvas that is redrawn during play needs `willReadFrequently`, or sending it to the graphics card stalls the game.
  Even then, painting a big one again takes over 10 ms. So the charts only have new ink added, and their arrows are little pieces lying on them (`pointer.ts`).
- With instanced meshes, a `positionNode` must start from `positionLocal`, or every copy lands on one spot.
- `gear.ts` is suits and hand lanterns, `pot.ts` the pot. `breathing.ts` times breaths for both bubbles and sound.
- `works.ts` draws levers, dials, compasses, flywheel and the sonar's glass, and `chart.ts` the chart. `motion.ts` is how the lean looks.
- `Surroundings.slope` is the real lean, worked out in `world.ts`; `heightAt` in `water.ts` is the water's height at a spot on it.
- `src/sim/guise.ts` lists every choice of looks. A `Guise` is one number for each. `look` is only a goblin's seat in the crew. `mirror.ts` is the choosing, all in the browser but for the result.
- `body.ts` joins a goblin's pieces into one mesh and mixes its colours. The models hold shares of three inks and, in `_SHADE`, how dark the creases are, so any piece takes any colour.
  All goblin files must have the same bones in the same order: after a change to `rig.py`, rebuild them all, with `goblin-moves`. `face.ts` moves brows, jaw and lips after the clips.
- `acts.ts` says what each goblin's hands are on, from `Player.at`, `post` and `ladder` and the same numbers that turn the machines; if a wheel or crank is moved or resized, change it there too. `reach.ts` then bends the arms to it, over whatever movement `goblin.ts` or `hands.ts` has laid.
  First-person hands are drawn nearer or further along the line of sight until an arm can reach, which looks the same. `Player.sign` and `signing` are the gesture and the steps left of it.
- `beats.ts` compares each frame with the last and lists what has just happened: blows, landings, throws, hatches, leaks, knocks. `kick.ts` moves the camera by that list, `grit.ts` throws dust and sparks, and `audio.ts` makes the hammer and loose-thing sounds.
  Something new that should be felt goes in `beats.ts` first.
- `keys.ts` is the only place that knows a key. The game's own words still say E, F, W and so on: pass them through `keys.say` (prose, where only E and F count) or `keys.mark` (`<kbd>`), and give static page elements a `<kbd>` or `data-keys`.
- `sight.ts` works out which rooms can be seen through open hatches, ladder holes and gratings, and the sub draws only those. Whatever is put in the sub should be given its rooms' layers, with `settle` if it stays put and `carry` if it moves; without either it is drawn from everywhere.
- Take things out of a scene with `letGo` (`letgo.ts`). three.js keeps every mesh it has drawn, geometry and all, until told otherwise.
- `HELM.bow` in `level.ts` says where the glass nose begins and how tall it is, and `src/client/scene/bow.ts` is its shape and where its bars stand. `bow_spot` and `BARS` in `art/grot/round.py` repeat that for the frame and the teeth, so change both and rebuild `room` and `rigging`.
  From inside it is drawn by the same shader as the portholes. From outside, `bowMaterial` in `subshell.ts` works the helm out along the line of sight, without its crew.
- `src/client/scene/swimmers.ts` draws divers for whoever is aboard: the same `Goblin`s, moved to a scene of their own and drawn into `swum.picture`, which `porthole.ts` lays into its sea. `tip` keeps them level when the sub leans, and must undo `upright` in `porthole.ts`.
  In that shader, what is inside an `If` is read after everything else, so it must write to a constant of its own and never to `paint`.
- `names.ts` puts names over heads, as page text over the picture. `showing` says how large and how plain by distance, and `inSight` whether anything is in the way. `cleanName` in `protocol.ts` is what the server lets through.
- `music.ts` is the band: funk, a shanty for the ship and a march for the aeroplane. `moodOf()` says how things stand, and `Leader` picks the tune on each beat. It can be rendered offline to measure it.
- Per-object shader values (wetness, lamps, leak size) sit in a mesh's `userData`.
- `src/client/fate.ts` is everything the page says about breath, death, defeat and coming home. `awards.ts` picks the jokes,
  `prompt.ts` says what E will do, and `guide.ts` gives the hints.
- `src/client/audio.ts` works out every sound from changes in state. The server sends no sound events. `cast` plays one of the takes that `foley.ts` works out while loading, `puff` and `ring` are bare noise and tones, and `say` is a goblin.
  `acoustics.ts` is echoes, and how clearly each room is heard from another (`clearness`); `gibberish.ts` is what goblins say and the throat that says it. A reach of 8 or more carries through walls. Sounds too faint to hear are never made.
  While `seaward` is set, sounds are made out in the sea, and while `inHelmet` is, in one's own helmet. `chatting` in `face.ts` moves the jaw and starts the muttering.

## Known limits

- WGSL keeps words such as `where` for itself. An attribute of that name breaks its material, and pictures then hang.
- The aeroplane has only been flown by simulated goblins and seen in pictures. Her sounds have been measured, not heard. Whoever stands in the top turret is seen from outside with their head in the glass, but the gunner underneath only leans over a ring in the floor. With a simulated person who only flies, bots bring her home 7 times in 10 or better. With one who does nothing, one or two bots do not. Pairs hardly ever bring the *Decorum* down. Choosing the raid stalls the picture for about half a second, once, while the city is made. The upper parts of her two tunnel ladders are only pegs beside the doorways, and climbing hands do not follow them.
- Bots have only been tried beside simulated people: idle ones, and ones pressing keys at random. Three bots with an idle person brought 6 of 9 kinds of dive home, two brought 6 of 9, and one alone always lost the sub on the way. In the race three managed it twice in two tries, two never did. A bot leaves the guns, Mungo's wall and the bell to people, and never uses a trade.
- Bots are forgotten when the server restarts.
- The tests of smooth movement (`two-players.test.ts`) play in real time and fail now and then while other programs keep the computer busy. Run them again when it is quiet.
- Bots steer by knowing where everything is, so real crews will hit more rocks. Pairs find the race hardest, and the simulated ones often leave the wreck with nothing.
- Whoever boards the ship early sees open sea, not the dock, until everyone is aboard.
- Frame rate has only been measured on this computer's strong graphics card. A weak one may struggle in the hold.
- Only the sub leaves out rooms that cannot be seen. The ship is drawn whole.
- Nobody has played with the new camera movement, nor listened to the sounds or the music. Only their level, pitch, tempo and freedom from errors were checked. `npm run listen` leaves files to play.
- Divers do not see the sub lean from outside.
- Skeletons, chimneys, kelp and creatures are not solid to divers, and kelp, skeletons and chimneys cannot be seen from the portholes.
- The hunter in the portholes is a flat outline worked out in the shader, not the model, so it only looks right from the side. If its pose or shape changes, change both.
- No simulated crew has roused the giant in a whole dive, so how often real ones will is not known. Tests cover what it does. The arm passes through rock and the hull's fittings.
- From inside, sharks, ticks, and salvage nobody is carrying cannot be seen through the windows, and only the two nearest lampjaws can. The winch's rope cannot either.
- How long a dive takes real people is a guess. The aim is 30 to 40 minutes; the playtest will tell.
- The salvage and the dock are shapes made in code.
- The old wreck may have become slightly harder at stage 22: careful simulated crews got home from it in 100 of 120 dives, against 109 of 120 before. That could be chance, and nothing was changed for it.
- How the geysers feel to real divers is not known. Simulated ones wait for a blast to pass, and never use one to lift anything.
- Simulated crews hardly ever get to fire the harpoon gun, so what it is worth in a race is not known.
- The gnomes have one gun a side, in the after port. When they pump or mend, they do it below, out of sight.
- Crews' files are never cleared away, and nothing shows how many there are. Only the last crew is remembered by the menu.
- Mungo sells nothing for the sailing ship.
- What a goblin has learned is kept only by its browser, which is believed. Another computer or a cleared browser starts afresh, and a made-up message could claim every trade. Two goblins played from one browser share what they learn.
- Simulated crews learn trades but never use the leap, the steam, the stripped wire or the thrown harpoon, so how much those help a real dive is not known. Tests cover what each does.
- A goblin at work is drawn up to 0.75 m from where the simulation has it, to stand close enough. Hands do not feel for solid things in between, so an arm can pass through a door left open beside the winch.
- In first person a hand lets go when what it holds goes behind, or right across the face.
- A goblin that wakes when even the loft is flooded can drown again before it gets out.
- Goblins walk through each other, and small clutter does not block them.
- Rooms live in memory. After a server restart, a returning crew is at the dock with a dry sub, and has lost the dive it was on but not its brass or fittings.
- Tests with two real connections, in `tests/two-players.test.ts` and `tests/aboard.test.ts`, can fail in a full `npm run check`, when every core is busy. Run the file alone before believing it.
- `shots` needs its Chrome flags on this computer; the reasons are beside each flag. Do not run
  it while Blender is baking: they share the graphics card, and frame rates mean nothing.

## Next

Nothing is planned. The bombing run of `BOMBER.md` is all built and released. Its explosions can also be tried at `/bombing.html` on the dev server.

No stage is planned after 27 of `PLAN.md`. v0.5.0 was released on 2026-12-26 with everything since v0.4.0: the race, the finished art, and stages 13 to 27. Players with the game open have to reload, as the protocol changed.
v0.6.0 followed the same day with bots for short-handed crews, and changed the protocol again.
v0.7.0 was released on 2026-12-27 with the bombing run, and the ship's clearer view, crosshair cannon, bolt throwers and bigger waves. A first visit downloads about 75 MB.

The lasting server is live and Todd and friends have reached it from their own networks. v0.7.0 runs there once Todd
installs the update in Umbrel. Pushing to `main` does not change it:
a finished list needs a release, see `HOSTING.md`. Its recordings are on the Umbrel, not in this folder.

Watch for: on the temporary link, Todd's goblin once walked by itself with nobody at the keys. The cause was never found, and it has not
happened on the lasting server. Recordings now note each goblin's `keys` every second, which would show whether a key was being received.

Stage 10's five answers in `PLAYTEST.md` are still wanted.
