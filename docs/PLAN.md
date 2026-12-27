# Grotworks development plan

A first-person co-op game for two to four players, in the browser. A crew of goblins takes a
rickety timber submarine down for salvage, keeps it from falling apart, and hides from things
they can barely see. It has to look incredible and be fun.

**Next: nothing is planned.** The third mission, the bombing run in `BOMBER.md`, is all built: its explosions, city and clouds are built (B1), so is the aeroplane, with her own wing of the dock (B2), she flies, breaks down and lands (B3), she bombs a city that shoots back (B4), gnomes come after her and have to be shot down, dodged or thrown out (B5), and there is a whole run to fly, with jobs, pay, the *Decorum* on the way home, and bots who can do all of it (B6). She is finished to the standard of the ship, inside and out, with her sounds (B7). So are the city, the country round it, the gnomes' craft and the *Decorum* (B8). It has not been released: that is for Todd to say. Nothing else is planned after stage 27. Stages 1 to 9 and 11 to 27 are built. The race in `SHIP.md` is finished. All of it was released as v0.5.0 on 2026-12-26, and bots for short-handed crews as v0.6.0 the same day.
On 2026-12-24 Todd found a dive "fun and engaging" and asked for it to be made pretty, which closed stage 11.
Stage 12 is complete and released as v0.4.0. Stage 10's session has no answers written down yet.

## How we work

Each stage is one working session, with a `/clear` after it. Longer stages also have a marked
clear point in the middle.

**To start a stage**, type: `Start the next stage of docs/PLAN.md` (for the race, `docs/SHIP.md`; for the bombing run, `docs/BOMBER.md`)

Claude then reads this file, `docs/STATE.md` (from stage 1 on) and, on this computer,
`reference/` for the design document and art references. It builds only that stage.

**To end a stage or reach a clear point**, Claude:

1. Runs `npm run check` and fixes what fails.
2. Updates "Next stage" above, ticks the stage, and records any changed decision here.
3. Rewrites `docs/STATE.md`: what works, how to run it, known problems, what comes next.
   It describes the present only and stays under a page.
4. Commits and pushes to `main`.
5. Says "safe to /clear".

**Questions** come one at a time, each with a recommendation.

**Testing.** There is one playtest session, at stage 10. No other stage asks Todd to test
anything. Claude checks its own work with one short automated command and its own
screenshots. Todd may be shown pictures, but the build does not wait on a reply unless a
stage says so.

## Decisions

| Topic | Decision |
|---|---|
| Name | Grotworks. Todd confirmed it as final on 2026-12-25 |
| Platform | Browser, joined by link, nothing to install |
| Players' computers | Gaming PCs, 60 fps. Ordinary laptops are not a target |
| Crew | Winnable with two, up to four. Solo starts, for development only |
| Art | Original models built in Blender from scripts, with our own painted shader |
| Goblins | The scripted goblins built at stage 3 stay. Todd accepted them on 2026-12-24 |
| Order | Prove the look, make it fun, then do the full art pass |
| Testing | One playtest session |
| Hosting | Todd's Umbrel through a Cloudflare Tunnel on his own domain. See `HOSTING.md`. Todd's PC and a temporary link still work, for trying changes |
| Saving work | Commit and push to the public repo at the end of every stage |
| Sub's shape | Rounder, with stacked decks, so rising water takes the low rooms first. Todd asked for this after seeing the stage 4 layout, then approved the layout in `reference/sub-layout/`; built at stage 6b |
| Never in the repo | `reference/`, which holds the design document and other games' screenshots |

### Defaults Claude chose

Todd has not ruled on these. They stand unless he says otherwise.

- **Her whole nose is glass**, not a larger round window, which the height of the room does not allow. It cannot break or be boarded up. Added at stage 27.
- **Divers can be made out through the windows** up to about 55 metres off, less in the murk, and their lanterns further. Creatures and rock hide them. Added at stage 26.
- **Names show through everything**, walls, decks, hull and rock, up to 150 metres off, for the dead too. Behind something they are fainter. They are not shown between the sub and the dock. Added at stage 25.
- **Drummers, flares and the pulse are there from the first dive**, two drummers and three flares each time, and Mungo sells none. Added at stage 24, with the next three.
- **A drummer cannot call off a charge** that has begun. Only the pulse can, and only within 13 metres of the hull.
- **A pulse takes 45% of the jars** and drops the main. It knocks down divers within 3.5 metres and goblins standing in water, and burns out wet boxes.
- **Nothing makes the giant let go.** A flare only blinds it for ten seconds, and an engine it can feel through its hand still counts.
- **The pack is called lampjaws and the parasite a hull tick.** Added at stage 21, with the next three.
- **Lampjaws keep to shallow water** and never come with the great hunter, so that the two rules, dark and quiet, are met one at a time.
- **Nobody is told that a tick has come.** The dipping lamps, the falling charge and the thumping are the news. A hint explains after about 20 seconds.
- **Harpoons do nothing to a tick.** It has to be hands, and going out has to cost something.
- **A goblin can learn every trade**, in any order, and never loses one. Nobody chooses a class. Added at stage 20, with the next four.
- **A trade takes about two or three dives** of mostly doing that job. What it brings is one new thing to do, always with a price.
- **The browser remembers** what its goblin has learned, and is believed. Another computer starts afresh. It is a game among friends.
- **Trades belong to the sub only.** The race neither teaches nor uses them.
- **A leap fools a charging beast** if it is timed in the last seconds of the charge. It costs 3% of the shared air and cannot be done again for 25 seconds.
- **The code is the key.** Anyone with a crew's code can open it and spend its brass, and codes are never thrown away. Added at stage 19, with the next four.
- **Anyone in the crew can buy**, by holding E for 1.2 seconds. What is bought cannot be sold.
- **Prices** are 80 to 270 brass, 960 for all six. A careful dive brings home about 160, a greedy one up to 800.
- **Mungo sells for the sub only.** The race pays into the same tin and gets the same bill, but its ship cannot be fitted out.
- **The bill** is 20 brass, 4 for each open hole and 5 for each fitting, and at most half the tin. Giving up the race costs nothing.
- **Power and fire belong to the sub only**, not to the race. Added at stage 17, with the next three.
- **Wiring wears out by itself**, now and then while all is calm: a box crackles for 16 seconds and then shorts.
  Switching its circuit off settles it. Without this most dives never saw a fire.
- **Parts belong to the sub only.** Aboard the race's ship a leak is still only held at with E. Added at stage 18, with the next four.
- **The rack** holds 8 planks, 8 iron plates and 3 coils of wire. Two leaks in five are torn iron. Leaks grow half as fast as before,
  since each now takes a trip to the lowest deck, and wet boxes fail a little less.
- **Rags** stop three quarters of a leak and work loose in about 34 seconds. Past seven tenths of its full size a leak spits them out. They make no noise.
- **Breaking up salvage** takes the cheapest piece aboard and makes whatever is wanted most: one part, or three from a heavy piece.
- **Two crates of fittings** at the wreck each spill three planks, two plates and a coil into the hold.
- **Recharging at the wreck means running the engine**, which makes noise. The jars last about six minutes of one circuit.
- **Fires are gentler on small crews**, as leaks are, and leaks come a little slower than before fire was added.
- **After a wipe** the crew can retry the same mission, with its salvage reset.
- **A respawn** takes 20 seconds and uses 6% of the shared oxygen. The dead player waits inside the
  spare-crew barrel, looking out through its bunghole. With the tank empty nobody comes back.
- **A wipe** is every connected player dead at once. The next dive starts when all of them press E,
  or by itself after 40 seconds. Added at stage 5.
- **Oxygen** lasts a resting crew of any size 40 minutes; hammering and pumping use more. There is
  one gauge, in the hold, but its bell and the dimming lanterns are noticed everywhere.
- **Dive sites** are handmade first. Later sites rearrange handmade pieces.
- **Progress** is saved under a crew code. There are no player accounts.
- **Tilting sub:** the sub leans towards whichever rooms are flooded. Goblins still stand upright on level
  boxes in the simulation, so walking never jitters, but water lies along the slope, and goblins and loose
  things are dragged downhill. The lean itself is drawn by the camera. Changed on 2026-12-24 at Todd's request.
- **Goblins pass through each other** for now, which keeps movement smooth over the network.
- **Helm:** one goblin at the wheel also works the throttle and ballast levers beside it. E takes hold
  and lets go. The engine is stopped and started at its flywheel. Added at stage 6.
- **Heavy water:** water aboard makes the sub sink. Added at stage 6.
- **Bilge pumps:** water leaves only through hand-cranked pumps. The one in the hold draws from whichever low
  room is deepest, so water higher up must first be let down there. Changed at stage 6b.
- **Water between rooms:** door lips are gratings that shut with the hatch, and two open drains join the engine room and the lock. The engine
  room has a pump of its own, for its own water only; the one in the hold still draws from the fullest low room. Added at stage 11.
- **Music** has four tunes: funk that turns to techno with danger, a rest, two creeping notes while the hunter is about, and a boss theme
  once it hunts. Only the hunter counts as an enemy. Added at stage 11.
- **Ladders:** walk into one to climb. W climbs, Space goes on up, C goes down. Ladder holes have no
  hatches, so a deck cannot be sealed from the one below. Added at stage 6b.
- **The hunter** goes by noise alone. An idling engine is just under what it ignores, and one hammer beside it is
  over. It always calls at least seven seconds before it rams, and a ram floors everyone and opens up to two
  leaks. It first comes after about 70 seconds at the soonest. Added at stage 7.
- **Octopuses** are the reason to go outside on the way. One takes hold over a window, slows the sub, weighs it down and springs a small
  leak every minute or so. Three stabs with a harpoon send it off. Leaving it is a drag and not a defeat. Added at stage 11.
- **Sharks** come only while a diver is out and an octopus is on the hull. Each stops and faces its prey for two seconds before it charges.
  A bite costs half a tank of air, or kills a diver with less. A stab drives one away. They are not the hunter. Added at stage 11.
- **Two harpoons**, in the lock. Like a dead diver's suit, a dead diver's harpoon goes back by itself. Added at stage 11.
- **Wildlife is harmless**, and flees pings and the hunter, so an empty sea is a warning. The hunter now comes from any side and
  crosses open water, instead of keeping to the way to the wreck. Added at stage 11.
- **The sea is 60 metres deeper**, and the hull strains from 100 metres instead of 50, so that three or four players
  find a dive about as hard as before. Careless pairs find it harder. Changed at stage 11.
- **The giant** stands in a gulf that the trench now opens on, too deep for any sub. It shows from the trench, dimly from the shelf, and
  through the windows. It breathes, and its eyes, which look like lit windows, go out one by one and come back. Left alone, it is gone for
  anyone who goes to look. Added at stage 14, changed at stage 23.
- **The giant goes by movement**, below the shelf's lip only. Its eyes are open for 26 seconds and shut for 14 by the dive's own clock.
  Roused, it reaches with one arm, which comes on only while something moves. Its breath is on the sonar while its eyes are open. Added at stage 23, with the next three.
- **Being held is survivable.** Nine seconds of nobody stirring and it puts her down, and after four squeezes it gives up anyway. With the lamps
  off it cannot see who walks about. A leap or the red lever frees her at once. It kills only divers it reaches while they move.
- **Nothing hurts the giant**, and it and the great hunter are never about together.
- **The milk tooth** is worth 290 brass, the dearest thing in the sea, and lies at the edge of the gulf. It is heavy.
- **The hunter is blind**, with white eyes, and listens with fans beside its head that spread when it calls or means to strike. Added at stage 14.
- **Trouble is paced:** leaks slow while the crew is stretched and hurry after a calm, and the hunter stays
  away while the crew has too much on. Added at stage 7.
- **Voice** is Discord.
- **Name:** "Grotworks" is a working title. Claude asks before the game goes online.
- **Going outside** is through a copper pot over the hatch in the lock. It takes one suited goblin at a time and
  about five seconds, and each return leaves a tonne of sea in the lock. It will not open onto rock. Stage 8.
- **Two suits**, each with three and a half minutes of air, less if swum hard. On its peg a suit refills in 45
  seconds from the sub's own tank. Suits are slow to walk in, but keep a goblin alive in a flooded room. A diver
  who dies leaves the suit's tank empty; the suit itself comes back to its peg.
- **A diver swims slower than the sub.** Water close to the hull is dragged along with it, so holding near is easy
  and letting go is not. At speed, a crew can leave someone behind.
- **The hunter hears divers move.** Hanging still loses it. It stalks first, and always calls before it lunges.
  Sonar shows a stalking hunter in sickly green.
- **A dive ends at the surface**, anywhere at all, once the sub has been below 40 metres. Whatever is in the
  hold is banked. The bank is kept under the crew's code. Added at stage 9, changed at stage 19.
- **Leaving the dock:** the sub goes 3 seconds after everyone is aboard, or 45 seconds after the first. The board
  has three jobs, one for each place, paying 50 to 180 brass on top of what the salvage is worth. Taking none is allowed. Changed at stage 22.
- **Light salvage** takes one diver, who sends it up a chute from the hatch. **Heavy salvage** takes two divers, or one
  who brings the winch's rope (38 metres), which always hangs under the sub, and ties it on while somebody aboard winds. Air flasks refill the sub's tank a little.
- **A full hold** slows the climb. The **red lever** in the hold drops all but a quarter of it and blows the ballast for good.
- **After a wipe** the crew chooses the same job in a new sub, or the dock. Salvage starts afresh on every dive.
- **Leaks** come about half as often as at stage 9, because simulated crews that hesitate like people did nothing but hammer.
  A ram opens three leaks against four players. Changed at stage 10.
- **Hints** show only until a crew has come home once.
- **Three places in one sea**, all there on every dive, whatever the job. The sonar's readings, the operator's ears and the chart are about the one the
  job is at; the other two still smear the sonar's rim. The nine jobs come round by how many trips a crew has made. Added at stage 22.
- **Geysers go by the clock**, so a crew can learn them. A blast floors a diver for under a second and never kills, and what was done to a valve is kept.
  The Kettles hide half of the sub's noise from the hunter. Added at stage 22.
- **The old wreck** was left alone, though careful simulated crews now come home from it 83 times in 100 instead of 91. That may be chance. Stage 22.
- **Lit street lanterns** draw lampjaws and cannot be put out again. Added at stage 22.
- **Mungo's nephew** is worth nothing but the job's pay, and the red lever never drops him. Added at stage 22.

## What makes it fun

Every gameplay stage is judged against these.

1. **Nobody has the full picture.** The pilot cannot see the sonar, the sonar operator cannot
   steer, and the engine room can see neither. Talking is the main control.
2. **Everything is done by hand.** Wheels, levers, valves, planks and a crank, not menus.
   Every action has weight, sound and a visible result others can see.
3. **Trouble arrives in pairs.** One problem is a chore; two at once is a decision. Quiet
   stretches are deliberate, so the next noise matters.
4. **Funny crew, serious ocean.** Goblins get blasted by leaks, bonked by swinging pots and
   carried off by floodwater. Nothing outside the hull is ever a joke.
5. **Fear comes from not seeing.** A sound, a blip or a shape across a porthole comes well
   before a creature does. Large things stay silhouettes.
6. **Greed is the players' own fault.** There is always visibly better salvage a bit deeper.
7. **Failure makes a story.** Players can always tell what killed them, and are back in
   another dive within a minute.

## The look

- **Inside:** chunky, crooked, hand-built timber and black iron, with rope, canvas and brass.
  Painted surfaces with visible brushwork and worn edges. Warm lantern pools in brown and
  purple shadow; dark teal floodwater. Crooked patches stay where players nailed them.
- **Goblins:** short and hunched, with big ears, noses, hands and feet. Each is recognisable
  by silhouette and colour. Ears droop, flatten and swivel with fear and sound.
- **Outside:** teal shallows falling to blue-violet and then near-black. Glowing life is both
  light and threat. The view is through a brass and glass helmet. The sub's portholes are the
  only warm colour in the water.
- **Interface:** almost none. Gauges are objects in the room; prompts are small.

Models, symbols and interface are original. The references set the style and are not copied.

## Technical approach

- **Language:** TypeScript everywhere. Node runs the server; Vite builds the browser side.
- **Rendering:** Three.js, pinned to an exact version (0.188.0 when this was written), using
  `WebGPURenderer` and its node materials (TSL). The older `ShaderMaterial` and
  `EffectComposer` do not work with it. Bloom, ambient occlusion, god rays and volumetric
  materials ship with the package. Read its source in `node_modules` before using an
  unfamiliar part; online examples are often for the older renderer.
- **Fallback:** browsers without WebGPU drop to WebGL 2 automatically. It should run there,
  but is not tuned for it.
- **Lighting:** a few baked lights for mood, with live shadows from one or two lanterns only.
  Fixed scenery takes its soft light from a light map; moving things are lit live.
  Every room has its own map, and the engine room a second one for its fire, which brightens and dims.
  Three lanterns, in the helm, hold and engine room, are live and cast moving shadows. Changed at stage 12.
- **Models** store colour, wear and metal at each corner instead of using textures. One painted
  material draws them all.
- **Networking:** WebSockets. The server owns the sub, water, oxygen, monsters and players,
  and browsers send inputs. Your own movement is predicted locally and corrected; other
  players are smoothed. Starting rates: 30 simulation steps and 20 updates a second.
- **Moving sub:** players inside are stored relative to the sub, so walking is the same
  whether or not it moves.
- **Simulation** has no rendering code and can run far faster than real time without a
  browser. The test bots at stage 10 depend on this.
- **Collision:** simple boxes, capsules and terrain heights written for this game. No physics
  engine unless a stage proves one is needed.
- **Tuning:** every balance number lives in one file.
- **Repair** sits behind its own interface, so fetched parts can replace holding E later
  without touching the damage system.

```
src/sim/       rules and simulation, no rendering
src/net/       messages shared by server and browser
src/server/    rooms, connections, simulation loop
src/client/    rendering, input, audio, interface
src/tuning.ts  every balance number
art/           Blender scripts, the source of all models
public/        exported models, textures and sounds
src/bots/      goblins the server plays, for tests and for short-handed crews
tests/         simulation tests and the two-player check
docs/          this plan and STATE.md
```

### Checks

`npm run check` runs type checking, the simulation tests and one automated two-player
connection, in parallel. Aim to keep it under a minute. Tests cover rules that would quietly
ruin a dive (water, oxygen, respawn, monster states, sync), not every function.

Screenshots need a real Chrome window: `npm run shots`. Headless Chrome does not reach WebGPU on
this computer, and a controlled window needs the flags in `scripts/shots.ts`.

## Stages

### Part A: prove the look

#### [x] Stage 1: Two goblins in a room

*Goal: a solid multiplayer base that everything else stands on.*

- Project setup, server, rooms, and a join link with a short crew code.
- First-person walking, crouching and jumping at goblin height (eyes at about 1.1 m).
- A plain timber room and simple stand-in goblins, each a different colour.
- Joining, leaving and reconnecting without breaking the room.
- The renderer running on WebGPU with basic fog, a warm lantern and bloom.

**Done when** two automated players see each other move smoothly, including with added
network delay, and one can drop and rejoin.

`/clear`

#### [x] Stage 2: The finished room

*Goal: one corner of the sub at final quality. This sets the standard for the whole game.*

Blender 5.2.6, the long-term release, is unpacked at `~/.local/opt/blender-5.2.6`. Todd approved
the download. `npm run art` rebuilds every model.

- Blender scripts for planks, beams, iron straps, rivets, rope, barrels, a lantern, a pipe
  run, a porthole and the ship's wheel. Edges are bevelled and worn; nothing is straight.
- One command that rebuilds every model from its script.

*Clear point: the models are built and exported.*

- The painted shader: brushed colour, worn edges, warm light and purple shadow.
- Baked light, a swinging lantern with live shadows, dust in the light, and colour grading.
- Murky water beyond the porthole, and a patch of teal floodwater with ripples and foam.

**Done when** Claude's screenshots hold up beside the three interior references, and the room
runs at 60 fps on this computer.

`/clear`

#### [x] Stage 3: The goblin, and the look decision

*Goal: settle the riskiest piece of art early.*

- One rigged goblin: body, face, ears, hands, boots and overalls.
- Idle, walk, run, crouch, jump, carry, hammer, use-a-station and knocked-over animations.
- Ears that react to sound and danger. Colour, hair and ear variations for four players.
- First-person hands and arms.

**Done when** the goblin stands in the finished room beside the references. Claude sends Todd
pictures and one question: keep this goblin, or buy or commission one? Later stages can go
ahead with this goblin while a replacement is found, since they rely only on its skeleton and
animation names.

`/clear`

### Part B: make it fun

These stages use quick, plain shapes under the lighting and materials from part A. They will
look moody, not finished.

#### [x] Stage 4: The sub floods

*Goal: the first real game: water is coming in and there are not enough hands.*

- The whole sub in plain shapes: helm, sonar nook, engine room, hold, and diving hatch.
  Stations are far enough apart that crew must shout. Space is reserved for the power board
  and parts store that come later.
- Leaks that start as drips and grow. Water rises by compartment and flows through doorways;
  hatches can be shut. Deep water slows, floats and finally submerges you.
- Hold E to nail a crooked plank over a leak. The patch stays for the rest of the dive.
- Jets that knock goblins over, and props that float.
- First sounds: hull groans, drips, rushing water, hammering, footsteps on wood and in water.

**Done when** both players see the same leak and water level, either can fix it, and an
ignored leak floods the sub.

`/clear`

#### [x] Stage 5: Air, death and coming back

*Goal: mistakes compound, but nobody sits out for long.*

- Shared oxygen, read from a big brass gauge in the room.
- Drowning and suffocation. A dead goblin's teammates see and hear it happen.
- Respawn after a delay, at a cost in oxygen. Proposed: the replacement goblin climbs, cross,
  out of a barrel marked as spare crew.
- Whole-crew failure, a short "what killed you" summary, and a fast restart.
- Leak rate and oxygen scaled for two, three and four players.

**Done when** simulated crews that ignore leaks die, and crews that repair survive, at every
crew size.

`/clear`

#### [x] Stage 6: Helm, depth and sonar

*Goal: the crew needs each other to get anywhere.*

- The sub moves through a dark test canyon while people walk around inside it.
- Helm: wheel, throttle and ballast lever. The pilot has a depth gauge and a small, murky
  window.
- Sonar: passive listening shows rough directions, and an active ping shows shapes but is
  loud. Seen only at the sonar station.
- Hull strain that grows with depth, heard before it breaks. Collisions cause leaks.
- One noise level for the whole sub, fed by engine, pings, impacts and hammering. Shutting
  the engine down lets the sub drift.
- Faked tilt: sway, swinging lanterns, sloshing water.

**Done when** an automated pilot steers a route while another player walks inside without
jitter, and a scripted crew with sonar gets through the canyon.

`/clear`

#### [x] Stage 6b: A rounder, taller sub

*Goal: water takes the low rooms first, so the crew must choose what to give up.*

- Todd approves drawings of the new layout before anything is built.
  The approved layout is `reference/sub-layout/`: a round hull 23 m long with three
  decks. Sonar and crew loft on top; hold, pump and helm in the middle; diving lock and stores below;
  and an engine room two decks tall. `shape.js` there has the measurements
  as drawn; `src/sim/level.ts` has them as built.
- A rounded hull with decks above one another, joined by ladders and openings that water falls through.
- Water, movement, collision and leaks on curved walls and stacked rooms. The finished helm is rebuilt
  to fit. Simulated crews are retuned.

**Done when** water entering high up runs down and fills the sub from the bottom, goblins climb between
decks without jitter, and the stage 5 and 6 crews still pass.

`/clear`

#### [x] Stage 7: The thing that listens

*Goal: one monster that makes a room of people go quiet.*

- The sound hunter: curious, hunting, losing interest. It is drawn by the noise level.
- A distinct call for each state, so a sonar operator can read it and be right.
- It circles, brushes the hull, passes a porthole as a shape, and then rams.
- Going silent works, but costs drift and time. Terrain also blocks it.
- Lanterns gutter and ears flatten when it is close.
- A director that spaces out leaks and monster pressure, so tension rises and falls.

**Done when** simulated crews that go silent shake it off reliably, crews that stay loud get
rammed, and it never attacks without warning.

`/clear`

#### [x] Stage 8: Out of the sub

*Goal: leaving the sub is beautiful and a terrible idea.*

- The diving hatch: suit up, flood the lock, swim out, and come back in. This is where a
  player's position changes from sub-relative to world.
- Swimming with weight, suit air, a hand lantern, and a brass and glass helmet view with
  breath sounds.

*Clear point: a player can leave a moving sub, swim and return.*

- Underwater atmosphere by depth: colour, thickening murk, drifting specks, light shafts near
  the surface, and glowing life in the dark.
- The hunter can notice, stalk and take a diver.
- The sub's warm portholes stay visible from outside as the way home.

**Done when** automated players leave and re-enter a moving sub cleanly, and screenshots at
three depths hold up beside the diving references, but darker and scarier.

`/clear`

#### [x] Stage 9: One complete dive

*Goal: the whole game, once through, in 30 to 40 minutes.*

- A dock where the crew gathers, takes a job and launches.
- One handmade site: a wreck on a shelf, with a trench beside it. Better salvage is visible
  further down.
- Salvage that is carried by hand, heavy pieces that need two goblins or a slow winch, and a
  hold that everyone can see filling.

*Clear point: salvage can be collected and brought aboard.*

- Returning to the surface, banking the haul, and a result screen worth laughing at.
- Emergency ascent: dump most of the salvage to save the crew.
- Wipe, retry and next-dive flow.
- Short prompts on a first dive, so new players need no explanation.

**Done when** automated crews of two and four can finish the dive, and can fail it.

`/clear`

#### [ ] Stage 10: The playtest

*Ready for the session: `docs/PLAYTEST.md`. Todd approved `cloudflared` on 2026-12-24; it is unpacked in `~/.local/opt`.*

*Goal: make the one test session count.*

Before the session, Claude:

- Runs many simulated dives at high speed with careful, careless and greedy crews. It fixes
  dead ends and impossible or trivial difficulty first, so people's time goes on whether the
  game is fun.
- Adds a tuning panel for changing leak rate, oxygen and monster pressure during a dive.
- Records each dive (events, deaths, positions, noise) so problems can be traced later.
- Sets up the temporary link, after confirming the tool and download with Todd, and writes a
  half-page guide for the session.

*Clear point: ready for the playtest. Reached.*

**The session:** Todd and one to three friends, about 90 minutes on Discord. A first dive with
no help, a short break to adjust numbers, and a second dive. Afterwards Todd answers these:

1. When did you laugh, and when were you scared?
2. When were you bored, or waiting for something to do?
3. Did you need each other, or could one person run the sub?
4. Did you know why you died?
5. Did anyone ask for another dive?

`/clear`

### Part C: make it beautiful

#### [x] Stage 11: Act on the playtest

*Begun early: Todd's first list, 2026-12-24, all built.*

- [x] A meter for held breath.
- [x] Music: 90s techno synth that quickens with danger.
- [x] Everything lying about can be carried and thrown, and there is much more of it.
- [x] The sub leans as rooms flood.
- [x] It starts dead still, needs coal, and slows as the fire burns down. The engineer also works the ballast.
- [x] A compass at the wheel; a chart and a compass at the sonar.

*Todd's second list: asked for on 2026-12-24, after playing on the lasting server.*

- [x] The sea is more open and less of a valley.
- [x] A more exciting ocean bed.
- [x] Deeper, darker water.
- [x] Random wildlife, so that the crew feels it is not alone in the water.
- [x] Music: slightly more 80s funky beats, with occasional pauses for ambience when all is going well.
- [x] Ominous boss music when enemies are near, and "Jaws music" when the shark (the hunter) is around.
- [x] Water aboard flows between rooms.
- [x] The engine room has its own pump.
- [x] Players have names, shown above their goblins.

*Todd's third list: asked for on 2026-12-24.*

- [x] A settings menu with sliders for music and sounds. Mouse speed is there too.
- [x] A rope outside the sub that ties to treasure, for the winch to pull.
- [x] A short how-to on a board beside each thing that is used.
- [x] Each pump shows whether it is working.
- [x] A harpoon below, octopuses that have to be stabbed off the hull, and sharks while doing it.

Still to come, from the session's answers:

- Turn the answers and recordings into a short ranked list, then fix the top items.
- Check the changes with simulated dives.
- Freeze the sub's layout and the dive site, so art can be built on them.

**Decision for Todd:** is a dive fun enough to dress up? If not, this stage repeats before any
art is made. A second playtest would be offered only then, and only if Todd wants it.

`/clear`

#### [x] Stage 12: The sub, finished

- Every compartment at the standard of stage 2, each with its own character: cramped helm,
  glowing sonar nook, filthy engine room, cluttered hold, dripping lock.

*Clear point: helm, sonar and engine room finished.*

- Final floodwater, leak sprays, broken planks, patches and wet surfaces.
- The outside of the sub: a crooked timber-and-iron contraption with lit portholes.

**Done when** screenshots of every compartment, dry and flooded, match the stage 2 standard at
60 fps.

`/clear`

#### [x] Stage 13: The crew, finished

First half, built:

- [x] Final goblins, finished from the scripted ones, diving suit, faces and expressions.
- [x] Choosing a goblin at the dock: face, skin, hair or hat, ears and clothing, at a mirror. No two of a crew have the same skin.

`/clear`

Second half, built:

- [x] Better animation for stations, carrying, panic, death and the spare-crew barrel, plus a few
  gestures. Hands that reach the real wheel, crank, levers and carried things, and a pose for swimming inside.
  The gestures are wave, point, cheer, hush and taunt, on keys 1 to 5, and work ends them.

**Done when** four goblins are told apart at a glance in lantern light, and every action reads
clearly from across the sub.

`/clear`

#### [x] Stage 14: The deep, finished

First half, built:

- [x] The wreck, shelf and trench, with plants, glowing life and small harmless creatures.

`/clear`

Second half, built:

- [x] The final hunter, built to be seen in pieces and silhouette.
- [x] Something enormous, far off past the trench, that does nothing at all.
- [x] Final helmet view: droplets, scratches, breath fog.

**Done when** the descent from surface to trench floor looks beautiful, then wrong, at 60 fps.

`/clear`

#### [x] Stage 15: Sound, feel and speed

First half, built:

- [x] A full sound pass: hull, machinery, sonar, monster, muffled water and goblin gibberish.
  Every sound is generated by script. `npm run listen` records and measures them.
- [x] Music that stays out of the way: it is the band Todd asked for at stage 11, and it stands back for the hunter's calls, guns and hard knocks.

`/clear`

Second half, built:

- [x] Weight on every action: camera, hands, particles, sound.
- [x] Settings for keys, field of view, camera sway and goblin voices, beside volume and mouse speed.
- [x] Loading time, steady frame rate and long-session stability. `npm run soak` measures all three.

**Done when** a full four-player simulated dive holds 60 fps and leaves no errors.

`/clear`

#### [x] Stage 16: Online

*Mostly done early, on 2026-12-24: the game runs on Todd's Umbrel at a permanent address, and restarts on failure. See `HOSTING.md`. The abuse limits were finished on 2026-12-25, and Todd kept the name Grotworks.*

- Ask Todd for the final name.
- Compare small servers near the players, with current prices, and let Todd choose. Todd
  creates the account and enters any payment details.
- Deploy, add restart on failure and basic abuse limits, and give Todd one permanent link.

**Done when** two computers on different networks complete a dive through that link.

`/clear`

### Part D: make it deeper

Each is its own stage, built with finished art and checked by simulated dives. The order will
be revisited after the playtest; each gets a detailed plan when it starts.

- [x] **17. Power and fire.** Detailed plan below.
- [x] **18. Fetched parts.** Detailed plan below.
- [x] **19. Crew codes, earnings and the sub's upgrades.** Detailed plan below.
- [x] **20. Specialties.** Practice at a station unlocks new abilities, not bigger numbers. Detailed plan below.
- [x] **21. Pack hunters and hull parasite.** Lights attract one; the other must be pried off
  by hand, outside. Detailed plan below.
- [x] **22. More dive sites and jobs.** Detailed plan below.
- [x] **23. The giant.** It cannot be hurt. Detailed plan below.
- [x] **24. Decoys, flares and the hull pulse.** Three ways to send a creature off, each at a price. Detailed plan below.
- [x] **25. Names through walls.** Asked for by Todd on 2026-12-26. Detailed plan below.
- [x] **26. Divers seen through the windows.** Asked for by Todd on 2026-12-26. Detailed plan below.
- [x] **27. A much bigger front window.** Asked for by Todd on 2026-12-26. Detailed plan below.

#### [x] Stage 17: Power and fire

One goblin too few, and one switch too many. The crew has to choose what runs, and live with it.

**Power**
- A dynamo on the engine makes current and jars store it. The harder the engine pulls, the less is left
  for the dynamo; with the engine stopped, or the fire out, there is only what is in the jars.
- Four circuits on a board by the gallery in the engine room, each with a knife switch: lamps, sonar,
  scrubber and pump motor. Together they always want more than is made.
- Empty jars trip the main, and everything goes dark until somebody holds the main lever.
- Without lamps the lanterns only glimmer. Without the sonar nobody hears or pings. Without the scrubber
  air goes faster and smoke stays. The motor works the hold pump, slower than a goblin and not silently.
- Each circuit has a box somewhere: pump in the lock, scrubber in the stores, sonar in the nest, lamps in
  the helm. Water, spray, fire or a hard knock shorts a live one after it has crackled a while. Switched off, it is safe.
- A short trips the main, breaks the box until it is mended dry, and usually starts a fire.

**Fire**
- Fires grow, spread, burn loose things, eat the shared air and fill rooms with smoke from the ceiling down.
- They are beaten out by hand, doused with a bucket, or drowned by letting water rise.
- Too near is a scorching and a fall. In the smoke breath runs out; crouching gets under it, and suits do not care.
- An overfed firebox spits embers.

**How it is built**
1. Simulation: `power.ts`, `fire.ts`, the board and boxes in `level.ts`, targets, tests.
2. Simulated crews run the board, mend boxes and beat fires; balance with `npm run dives`.
3. Board, boxes, flames, smoke, lamps by circuit, sounds, prompts, hints and notices; pictures and recordings to check them.

**Done when** simulated careful crews still come home, careless ones lose dives to fire as well as water, and
the board, a short, a fire and a smoky room all look and sound right in pictures and recordings.

`/clear`

#### [x] Stage 18: Fetched parts

Seeing the leak is no longer enough. Somebody has to know what it wants, run for it, and get back before
the room does not need mending any more. And there are only so many.

**Damage wants the right part**
- Split planking wants a plank. A sprung iron seam wants an iron plate. A burnt-out box wants a copper coil.
  Each looks different from across the room, so a crew can shout for the right one.
- Fitting it is one touch, and then it is hammered home as before, two goblins twice as fast.
- With nothing to fit, bare hands stuff a leak with rags. That slows it for half a minute, unless it is already too big.

**Parts are finite**
- They hang in a rack in the stores, on the lowest deck, where water goes first. What is left can be seen and counted.
- One goblin carries one part. They can be put down anywhere, thrown, handed on by leaving them, and put back.
  Planks lying about will do, but they also burn.
- When they run out, salvage is broken up at the pen for whatever is wanted most: the cheapest piece first, a heavy one for three parts.
  So a crew can spend its haul to stay afloat.
- A crate of fittings lies on the shelf and another down the trench. Sent up, it spills its parts into the hold.

The race keeps its hammers: aboard the ship a leak is still only held at with E.

**How it is built**
1. Simulation: `parts.ts`, another `Repair` in `repair.ts`, the rack in `level.ts`, targets, tests.
2. Simulated crews fetch, stuff, fit and break up salvage; balance with `npm run dives`.
3. The rack, plates and coils, torn iron, rags, prompts, hints, notices, sounds and recordings; pictures to check them.

**Done when** simulated careful crews still come home about as often as before, the rack runs low on a bad dive, and each kind of
damage and part can be told apart in pictures.

`/clear`

#### [x] Stage 19: Crew codes, earnings and upgrades

The brass buys something, and the crew that earned it can come back to it another day.

**The crew's code is its save**
- The server writes down each crew's brass, trips and fittings under its code, once it has come home or been billed.
  Anyone with the code can open that crew again, days later or after a restart. There are no accounts.
- The menu remembers the last crew and offers to carry on with it. The slate by the tin shows the code.
- Guessing codes is slowed down, and a crew that has never earned anything is not kept.

**Mungo's wall**, in the boathouse by the window: six things for the sub, each hanging over its price. Hold E to buy one.
It is fitted for good, for everyone, and can be seen on her. As the design document asks, they are tools and options, not raw power.

| Ware | What it changes |
|---|---|
| Crate of fittings | Every dive starts with more planks, plates and wire lying in the hold |
| Longer rope | The winch reaches the trench from over the shelf |
| Slamming lever | One pull in the helm shuts every hatch in the sub |
| Second tanks | Each suit carries half as much air again |
| Quiet screw | Going fast is much harder to hear |
| Iron ribs | The hull starts to strain 30 metres deeper |

**The bill.** After a wipe Mungo raises her and puts her right, for a little brass: more for open holes and for fittings, never over half the tin,
and nothing is ever taken back. The race pays into the same tin and gets the same bill.

**How it is built**
1. Simulation: `yard.ts` with wares, bills and the ledger, each ware's effect, targets, tests.
2. Server: `ledgers.ts` keeps the files. Reopening, refusing and saving, tests.
3. The wall, the fittings on the sub, menu, prompts, hints, sounds, pictures; and simulated crews with everything fitted.

**Done when** a crew can earn, buy, leave, restart the server and come back to the same sub; every ware can be seen and does what it says;
and simulated careful crews can afford something after a dive or two.

`/clear`

#### [x] Stage 20: Specialties

A goblin that keeps doing a job gets good at it. Skill is built up over dives and never chosen from a list, and it brings
a new thing to do rather than a better number, so that a friend who joins late is still as useful.

| Trade | Learned by | What it brings | What that costs |
|---|---|---|---|
| Ears | Sitting at the sonar | Words for each sound: what it is, how far, which way it is going, and when the beast draws back to charge | Only that goblin sees them, and has to shout |
| Pilot | Steering | Space makes her leap, over a rock or a charging beast | A gulp of everyone's air, noise, and a wait |
| Stoker | Shovelling coal | F at the flywheel runs her flat out for 16 seconds | A third of the fire, and noise |
| Carpenter | Fitting parts to leaks | A barrel, crate, keg or box does for a plank, and a pan or bucket for a plate | The thing is used up |
| Sparks | Mending or saving wiring boxes | Takes the wire out of one box to mend another | The first circuit is dead |
| Frogman | Being out in the sea | Throws a harpoon, and one is enough | It is gone, back to the rack |

- Practice counts only under way in the sub. Drowning and losing the sub take nothing away.
- A learned trade shows as a medal on the goblin's chest. A board in the boathouse shows each player their own progress.

**How it is built**
1. Simulation: `trades.ts` with the six, practice and what trained ears make of a sound; each ability; targets; tests.
2. Server and browser: practice sent, kept by the browser, and told to the next crew.
3. Medals, the board, prompts, the news when somebody learns something, sounds, pictures; and simulated crews who know everything.

**Done when** each trade can be earned and outlives a restart and a change of crew; each ability does what it says; and simulated
careful crews come home about as often as before.

`/clear`

#### [x] Stage 21: Pack hunters and hull parasite

Two creatures that are each beaten by something the crew already has, and that make trouble for each other: getting rid
of one takes a diver, and a diver's lantern brings the other.

**Lampjaws** live between 16 and 115 metres, so they meet the sub on the way out and on the way home, not at the wreck.
- Light draws them: the lamps aboard, which show at every window, and any diver's lantern. A crew that runs dark never meets them.
- They have three moods, each with its own signs. *Curious*: a few circle well off, teeth chattering, eyes shining. *Hunting*: they close
  in, and one at a time turns, stares and throws itself at a light. *Losing interest*: with no light for a while, they go.
- At a window they jolt the sub and make noise, and every fifth blow starts a small leak. A lantern gets its diver bitten, which lets out
  some of the suit's air, or kills if there is hardly any left.
- The answer is the lamp switch, and F for a lantern. The price is working in the dark. A diver in the dark beside a lit sub is left alone.
  A harpoon sees off one at a time.
- They never come while the great hunter is about.

**Hull ticks** come below 30 metres, and nobody is told.
- One bites through to the wiring and drinks current. The lamps dip with each swallow, the jars run down, and the planks thump where it sits,
  so it can be found by ear from inside.
- It fattens as it drinks, and when full it bites holes, and drops off after four. With the main off it gets nothing and does not grow.
- Harpoons slide off its shell. A diver holds E beside it for 4 seconds, or 9 when it is fat. Two are twice as quick, and it digs back in if let go.

**How it is built**
1. Simulation: `pack.ts` and `ticks.ts`; what they do to the sub, the current and the divers; targets; tests; simulated crews who go dark and go out.
2. Browser: both creatures outside, the pack through the windows, windows that really go dark, the pose for pulling, prompts, hints, sonar and sounds.
3. Balance by simulated dives, pictures and sound recordings.

**Done when** going dark sends the pack away and staying lit costs something; every place a tick can sit can be reached and cleared by one
diver; both can be found by their signs alone; and simulated careful crews come home about as often as before.

`/clear`

#### [x] Stage 22: More dive sites and jobs

Two more places in the same sea, each asking for something else, and six more jobs. All three places are there on every dive, so a crew can go
where it likes. The board always has one job for each, and they change after every trip home.

| Place | Where | What is different there |
|---|---|---|
| The wreck | 610 metres off, 160 deep | Rich, deep, and the trench beside it |
| Nether Sump | 400 metres off, 74 deep | A drowned goblin village. Shallow and easy on the hull, but in lampjaw water, so it is searched in the dark |
| The Kettles | 490 metres off, 172 deep | An abandoned steam works among geysers. They rumble for five seconds and then blow, throwing divers, salvage and the sub upwards |

Each calls in its own voice on the sonar: a bell, a street organ, and a steam hammer that never stopped.

**Jobs that are not fetching.** Lighting the village's four street lanterns, which lampjaws then come to. Shutting three valves beside
geysers, which calms those three for good. And taking soundings: a ping at three crosses on the chart, for the pilot and the sonar.
**Fetching.** Mungo's nephew, who is in a barrel in the chapel; the chapel's bell; and the heart of the steam works.

- A geyser's blast lifts whatever is loose in it, so a heavy thing can be sent up to meet the rope.
- The Kettles are loud, and the great hunter hears less of the sub there.

**How it is built**
1. Simulation: `sites.ts`, `ruins.ts` and `geysers.ts`, a larger sea floor, salvage, jobs and chores; targets; tests; simulated crews for each place.
2. Models of the village and the works, geysers, lanterns, valves; the board, a chart for each place, sonar, prompts, hints, sounds.
3. Balance by simulated dives, pictures and sound recordings.

**Done when** simulated careful crews can do every job and mostly come home, each place can be told apart in pictures and by ear, and the old wreck
is as hard as it was.

`/clear`

#### [x] Stage 23: The giant

It stops being scenery. What stands in the gulf goes by neither light nor noise, but by **movement**: the third rule of the sea, after
dark and quiet, is to **hold still**.

**Where.** Only below the shelf's lip, in the trench and out over the gulf. A crew that stays on the shelf never meets it. It is the price of the best salvage.

**Its eyes** are open for 26 seconds and shut for 14, by the dive's own clock, so that everyone sees the same. Shut, it sees nothing: that is the time to move.

| Mood | What brings it | Signs | Answer |
|---|---|---|---|
| Curious | Something moving while its eyes are open. The sub counts for far more than a diver | A groan; the eyes brighten and lean nearer | Slow down, wait for the eyes to shut |
| Hunting | More of the same | The eyes stop shutting. An arm comes up out of the gulf, and moves only while something else does | Everybody stops: divers hang, the sub drifts to a halt |
| Holding | The hand reaches the sub | Fingers over the windows; she is drawn out over the gulf, and the engine is no use | It looks in at the windows. Stand still, or put out the lamps and it cannot see who moves. Then it puts her down |
| Losing interest | Nothing moving for a while | A long sigh; the arm sinks; the eyes go out | |

- Whoever stirs while it holds her gets the sub squeezed: a leak, and everything jumps. So a crew has holes to mend and may not run for a plank.
- A diver it reaches is gone. The hand is slow and is seen coming for ten seconds or more.
- Nothing hurts it. Harpoons, rams and pings do nothing. A leap, or the red lever, pulls her out of its hand.
- It never comes at the same time as the great hunter.
- One new piece lies at the very edge of the gulf: a milk tooth, heavy, and the dearest thing in the sea.

**How it is built**
1. Simulation: `giant.ts`; what it does to the sub and divers; targets; tests; simulated crews who stop when it reaches.
2. Browser: eyes kept to the dive's clock, the arm and hand from Blender, both through the windows, sonar, hints, words and sounds.
3. Balance by simulated dives, pictures and sound recordings.

**Done when** crews that hold still are always let alone or let go, crews that do not are caught, it never catches without warning, crews on
the shelf get home as often as before, and it can be read from inside the sub as well as outside.

`/clear`

#### [x] Stage 24: Decoys, flares and the hull pulse

So far the only answer to a creature is to hide from it: go quiet, go dark, hold still. This stage adds three things to send a creature
away with, one for each sense. None of them kills anything, there are only a few of each, and every one has a price.

| Thing | Answers | What it does | Price |
|---|---|---|---|
| **The drummer**, a wind-up tin goblin | Noise | Swims off banging a drum. The great hunter leaves the sub, or a diver, and goes to maul it. It cannot call off a charge that has begun | Two a dive. Sent off with nothing about, it brings the hunter |
| **A flare** | Light | Burns and sinks for half a minute. Lampjaws leave windows and lanterns for it, and forget the sub. The giant is dazzled for some seconds, and sees nobody move | Three a dive. It lights up the sea for whatever else comes to light |
| **The hull pulse** | Whatever touches her | F held at the main lever puts the jars through her iron hoops. Octopuses let go, sharks and lampjaws near her flee, and the hunter turns tail if it is close, even in the middle of a charge | Nearly half the jars, and the main falls, so she is dark until somebody heaves it up. It is loud. Divers beside her, and goblins standing in water, are knocked flat. Wet boxes burn out |

- The drummers and flares hang on a rack at the forward end of the loft, which had nothing to do in it. Across from it is the launching
  tube: carry one over, press E, and it goes out through the roof. The tube needs three seconds between shots.
- A hull tick drinks a pulse and gets fatter. It still has to be hands.
- Nothing moves the giant's hand. A flare only blinds it.
- Everybody has all this from the first dive. Mungo sells none of it.

**How it is built**
1. Simulation: `lures.ts`; what each creature makes of them; the pulse; targets; tests; simulated crews who use them.
2. Browser: rack, tube, the drummer and the flare in the hand and in the sea, the flare through the windows, the flash along the hull,
   prompts, hints, notices, sonar and sounds.
3. Balance by simulated dives, pictures and sound recordings.

**Done when** each of the three turns what it is meant for and nothing else, each costs something that can be felt, careful crews come home
at least as often as before without the sea becoming safe, and all three can be read by eye and by ear.

`/clear`

#### [x] Stage 25: Names through walls

A player's name shows wherever their goblin is: behind a wall, on another deck, or out in the sea while the reader is aboard, and the other
way about. Nobody has to ask where somebody is, though what they are doing there still has to be said.

- The further off, the smaller and fainter. It stops shrinking at about 14 metres, to stay readable, and goes on fading to 50. From 120 metres it fades away, and at 150 it is gone.
- Behind something it is fainter than in plain view, so it can be told whether a goblin is in this room or the next.
- It fades between the two, so that a doorway does not make it flicker.

**Done when** a crew aboard can see where a diver is, a diver can see where the crew is, and pictures of both can be read.

`/clear`

#### [x] Stage 26: Divers seen through the windows

Whoever is aboard sees the others swimming about outside, as they really are: the same goblins, in the same suits, doing the same things.

- Lantern, harpoon, breath, and whatever salvage they carry are all seen. A dead diver hangs limp.
- They are lit by daylight, their own lanterns, and the window they are looked at through. They fade with distance as everything there does, and a lantern
  shows from further off than whoever holds it.
- Rock, passing creatures, the hunter and the giant's hand hide them.
- When the sub leans they stay level with the sea, and so do their names.
- Only the sub has windows to look out of, so nothing changes in the race.

**How it is built.** The goblins are drawn from where the eye is into a picture of their own, only while somebody is out, and the windows' shader lays that
into the sea it paints.

**Done when** pictures show a diver close, far, deep, carrying, behind a creature and from a leaning sub, on both WebGPU and the fallback, and it costs no speed that can be felt.

`/clear`

#### [x] Stage 27: A much bigger front window

The helm is 2.3 metres high, so a round window could hardly have grown. Instead the nose itself is glass: across the front and back along both
sides, from just above the floor to just under the beams, in seven panes between iron bars. From the wheel it fills about 100 degrees, where the old window
filled 35.

- The sea behind it is one sea, which does not break from pane to pane.
- The dials stay where they were, above it. The wheel's notice hangs beside them, and the lantern, pipes and beams that would have been in the way have moved.
- From outside she has a mouth: an iron brow and chin, teeth above and below the glass, and the lamplit helm seen through it.
- Nothing about it changes the rules. The two leaks nearest the bow moved aft to where there is still planking.
- A pilot who looks aside lets go with the hand that would have reached across their face.

**Done when** the pilot sees far more from the wheel, it looks right from inside, from the water and on the fallback, and it costs no speed that can be felt.

`/clear`

## Main risks

| Risk | What we do about it |
|---|---|
| Scripted goblins look crude | Settled: Todd accepted them |
| One playtest may miss problems | Simulated dives first, live tuning and recordings during it |
| Players drift out of sync | Multiplayer from stage 1, with a two-player check at every stage |
| Going in and out of the sub is fiddly | It has its own stage before the full dive |
| Three.js's newer renderer changes | Exact version pinned; upgraded only on purpose |
| Art is wasted on a layout that changes | Layout frozen at stage 11, before the full art pass |
