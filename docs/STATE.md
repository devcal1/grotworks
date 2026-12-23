# Where the game stands

Stage 7 is finished: something in the canyon listens for the sub, hunts it when it is loud, and loses it when it
goes silent. The crew steers a three-deck sub through the dark by helm and sonar, and mends what breaks.

## Running it

| Command | What it does |
|---|---|
| `npm install` | Once, after cloning. Needs Node 24 or newer |
| `npm run dev` | Development server at http://localhost:5173, reloading on changes |
| `npm run build`, then `npm start` | The built game. `PORT` and `HOST` can be set; it only listens to this computer by default |
| `npm run check` | Types, build and all tests at once, about 10 seconds |
| `npm run shots -- <folder>` | Pictures, frame rate and browser errors from a real Chrome window. `--sub` tours every room dry, leaking and flooded; `--room` is the helm alone; `--goblins` poses the crew. Name views to take only those: `--sub=jets,under`. `--webgl` tests the fallback |
| `npm run art` | Rebuilds every model, texture and light bake. Needs Blender; see `art/README.md` |

Add to the address: `lag=80&jitter=40` for a pretend slow connection (milliseconds each way),
`webgl` to force the fallback, `debug` to expose `window.grotworks`.

## What works

- Top deck: sonar nest and crew loft. Middle: helm, hold with the pump, and a gallery over the engine room.
  Bottom: stores, diving lock and the engine room floor. Four hatches between rooms on the same deck.
  The diving hatch is scenery until stage 8.
- Three ladders. Walk into one to climb: W climbs, Space goes on up, C goes down.
- Water high up pours down the ladder holes. When a low room is full, water rises through the hole instead.
- At the wheel: A and D steer, W and S throttle, Space and C ballast, E lets go. The sub waits at
  anchor until a lever moves, coasts a long way, drifts with the current, and sinks with water aboard.
- At the sonar: Space pings. Solid echoes are walls, amber rings are rock low enough to rise over, and
  smears round the rim are sounds. The gold one is the bell at the canyon's end. Our own noise hides them.
- E at the flywheel stops or starts the engine.
- The hunter comes to steady noise. Curious: a rising call, asked twice, and slow violet on the sonar's rim. Hunting:
  clicks closing into a growl, stuttering red. Losing interest: a long falling moan, fading blue. It circles,
  scrapes along the hull, passes the windows as a dark shape, then roars and rams seven seconds or more later.
- Stopping the engine and the hammers sends it away in about half a minute, while the sub drifts. The noise dial
  has a green band for quiet enough. Rock between or close around hides the sub, and it needs a clear run to ram.
- A ping shows it as a pale smear, and is loud. Near it, lanterns gutter, ears flatten and the sea goes quiet.
- Leaks come faster with depth, and the hull creaks at the spot for five seconds first. Hitting rock
  springs leaks near the blow, and a hard hit floors everyone.
- The portholes show the real canyon. The camera, lanterns and water sway with the sub.
- Leaks start as drips and grow in a minute to jets that knock goblins flat. Hold E to nail planks
  over one; two goblins are twice as fast, and the planks stay.
- Water runs between rooms over sills, faster the deeper it is. It slows, floats and submerges
  goblins, and currents in doorways carry them. Kegs, buckets and bottles float about.
- Hold E at a hatch to shut or open it (slower against water), or at the pump in the hold, which
  empties the deepest low room.
  C dives while swimming, Space rises.
- One oxygen tank, read from the gauge in the hold. A bell rings at half, a quarter and a tenth, and
  every lantern gutters as it empties.
- 14 seconds under water drowns a goblin; an empty tank chokes everyone in 22. The dead float or lie
  where they fell. After 20 seconds the player climbs out of the spare-crew barrel, for 6% of the air.
- When everyone is dead: what killed you, then E to dive again.
- Sounds, all made in the browser, now with bubbles, choking, heartbeat, bell and barrel.
- Simulated crews that ignore leaks die, and ones that mend them last a dive. Crews of two, three and four
  get through the canyon using only sonar, and go silent when they hear the hunter. Loud crews are rammed. Pairs must stop the sub to mend.
- On this computer about 95 to 185 fps with WebGPU, 140 or more with the WebGL 2 fallback.

## How it fits together

- `src/sim/hull.ts` is the hull's round shape. Walls, collision, leaks and windows all take it from there, and
  `art/room.py` has a copy. Things on the hull have a `yaw` and a `tilt`.
- `src/sim/level.ts` is the whole sub: boxes, rooms, hatches, ladders and their openings, and the hull panels that can leak.
  `HELM` in it is the finished room; after changing that, run `npm run art -- room`.
- `src/sim/world.ts` runs everything. `water.ts` moves water, `damage.ts` is leaks and jets, `repair.ts`
  is how leaks are mended (kept separate so fetched parts can replace it), `use.ts` picks what E
  does, `loose.ts` is floating props, and `lungs.ts` is breath and oxygen. Death, waking and wipes are
  in `world.ts`; `leaking` and `mortal` there switch off trouble for tests and pictures.
- `src/sim/canyon.ts` is the canyon as a grid of heights, shared by collision, sonar and portholes.
  `craft.ts` moves the sub, and makes pings. World +X is the way the sub first points; `heading` is clockwise.
- `hunter.ts` is the hunter: moods come from `interest`, and acts are the steps of each mood. `director.ts` paces leaks
  and visits. `prowling` in `world.ts` switches the hunter off. Its shape is drawn inside `porthole.ts`'s shader.
- `Body.post` is the station a goblin is holding; `stepBody` keeps it still there. `Body.ladder` is the ladder it is on.
- `tests/crew.ts` is the simulated crew: it finds its way about and presses the same buttons as people.
- `stepBody` in `movement.ts` runs on server and browser alike. It takes `Surroundings`, which
  `water.ts` builds from water levels and hatches, so swimming is predicted too. Jets are decided
  only by the server.
- Snapshots carry the whole `Sub` each time; patches are sent only when there are new ones.
- `src/client/session.ts` is the netcode. `scene()` gives the crew and sub from one smoothed moment.
- `src/client/scene/`: `quarters.ts` and `timber.ts` build the plain rooms from `level.ts`; `flood.ts`,
  `falls.ts`, `leaks.ts`, `afloat.ts`, `bubbles.ts` and `spares.ts` (barrel and gauge) draw their namesakes; `view.ts` ties it together.
- `works.ts` draws levers, dials, flywheel and the sonar's glass. `motion.ts` is all the faked tilt.
- Per-object shader values (wetness, lamps, leak size) sit in a mesh's `userData`.
- `src/client/fate.ts` is everything the page says about breath, death and defeat.
- `src/client/audio.ts` works out every sound from changes in state. The server sends no sound events.

## Known limits

- Whether to keep these goblins or buy or commission one is Todd's open decision (see the plan).
- Nobody has listened to the sounds. Only their level and freedom from errors were checked.
- The hunter can only be seen through portholes; it has no model until stage 14.
- Swimming uses the jumping pose, and station hands do not reach for the real wheel or crank.
- Water in a room is one flat level that leans with the sub. Only the helm has dust in its light.
- A goblin that wakes when even the loft is flooded can drown again before it gets out.
- Every room but the helm is sparsely furnished until the art stages.
- Goblins walk through each other, and small clutter does not block them.
- The models are about 29 MB and are downloaded again on each visit, because the server does not
  compress files or let browsers keep them. Fix before the stage 10 playtest.
- Rooms live in memory. After a server restart, a returning crew gets a fresh, dry sub.
- `shots` needs its Chrome flags on this computer; the reasons are beside each flag. Do not run
  it while Blender is baking: they share the graphics card, and frame rates mean nothing.

## Next

Stage 8, leaving the sub.
