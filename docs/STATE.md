# Where the game stands

Stage 5 is finished: the sub floods and its air runs down, goblins drown or choke, new ones climb out
of a barrel, and a dead crew sees what killed it and dives again. The sub does not move yet.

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

- Bow to stern: helm, hold, a gangway with the sonar nook and diving lock either side, engine room.
  Five hatches. The sonar, engine and diving hatch are scenery until their stages.
- Leaks start as drips and grow in a minute to jets that knock goblins flat. Hold E to nail planks
  over one; two goblins are twice as fast, and the planks stay.
- Water runs between rooms over sills, faster the deeper it is. It slows, floats and submerges
  goblins, and currents in doorways carry them. Kegs, buckets and bottles float about.
- Hold E at a hatch to shut or open it (slower against water), or at the pump in the engine room.
  C dives while swimming, Space rises.
- One oxygen tank, read from the gauge in the hold. A bell rings at half, a quarter and a tenth, and
  every lantern gutters as it empties.
- 14 seconds under water drowns a goblin; an empty tank chokes everyone in 22. The dead float or lie
  where they fell. After 20 seconds the player climbs out of the spare-crew barrel, for 6% of the air.
- When everyone is dead: what killed you, then E to dive again.
- Sounds, all made in the browser, now with bubbles, choking, heartbeat, bell and barrel.
- Simulated crews of two, three and four that ignore leaks die in about four minutes. Ones that mend
  them survive 30 with 5 to 20% of the air left. They play better than people will, and never died.
- On this computer 125 to 200 fps with WebGPU, over 100 with the WebGL 2 fallback.

## How it fits together

- `src/sim/level.ts` is the whole sub: boxes, rooms, hatches, and the hull panels that can leak.
  `HELM` in it is the finished room; after changing that, run `npm run art -- room`.
- `src/sim/world.ts` runs everything. `water.ts` moves water, `damage.ts` is leaks and jets, `repair.ts`
  is how leaks are mended (kept separate so fetched parts can replace it), `use.ts` picks what E
  does, `loose.ts` is floating props, and `lungs.ts` is breath and oxygen. Death, waking and wipes are
  in `world.ts`; `leaking` and `mortal` there switch off trouble for tests and pictures.
- `tests/crew.ts` is the simulated crew: it finds its way about and presses the same buttons as people.
- `stepBody` in `movement.ts` runs on server and browser alike. It takes `Surroundings`, which
  `water.ts` builds from water levels and hatches, so swimming is predicted too. Jets are decided
  only by the server.
- Snapshots carry the whole `Sub` each time; patches are sent only when there are new ones.
- `src/client/session.ts` is the netcode. `scene()` gives the crew and sub from one smoothed moment.
- `src/client/scene/`: `quarters.ts` and `timber.ts` build the plain rooms from `level.ts`; `flood.ts`,
  `leaks.ts`, `afloat.ts`, `bubbles.ts` and `spares.ts` (barrel and gauge) draw their namesakes; `view.ts` ties it together.
- Per-object shader values (wetness, lamps, leak size) sit in a mesh's `userData`.
- `src/client/fate.ts` is everything the page says about breath, death and defeat.
- `src/client/audio.ts` works out every sound from changes in state. The server sends no sound events.

## Known limits

- Whether to keep these goblins or buy or commission one is Todd's open decision (see the plan).
- Nobody has listened to the sounds. Only their level and freedom from errors were checked.
- Swimming uses the jumping pose, and station hands do not reach for the real wheel or crank.
- Water in a room is one flat level; it does not slosh. Only the helm has dust in its light.
- A goblin that wakes in a flooded hold can drown again before it gets out.
- Goblins walk through each other, and small clutter does not block them.
- The models are about 29 MB and are downloaded again on each visit, because the server does not
  compress files or let browsers keep them. Fix before the stage 10 playtest.
- Rooms live in memory. After a server restart, a returning crew gets a fresh, dry sub.
- `shots` needs its Chrome flags on this computer; the reasons are beside each flag. Do not run
  it while Blender is baking: they share the graphics card, and frame rates mean nothing.

## Next

Stage 6, helm, depth and sonar.
