# Where the game stands

Stage 3 is finished: up to four rigged goblins, each with its own face, build and clothes, live in
the finished room. Players see their own hands. Nothing to do in there yet; stage 4 is the first game.

## Running it

| Command | What it does |
|---|---|
| `npm install` | Once, after cloning. Needs Node 24 or newer |
| `npm run dev` | Development server at http://localhost:5173, reloading on changes |
| `npm run build`, then `npm start` | The built game. `PORT` and `HOST` can be set; it only listens to this computer by default |
| `npm run check` | Types, build and all tests at once, about 10 seconds |
| `npm run shots -- <folder>` | Pictures, frame rate and browser errors from a real Chrome window. `--room` shows only the room. `--goblins` poses the crew, every movement and the player's hands; `--goblins=run,hit` takes only those. `--webgl` tests the fallback |
| `npm run art` | Rebuilds every model, texture and light bake. Needs Blender; see `art/README.md` |

Add to the address: `lag=80&jitter=40` for a pretend slow connection (milliseconds each way),
`webgl` to force the fallback, `debug` to expose `window.grotworks`.

## What works

- Everything from stage 1: crew codes, walking, crouching, jumping, dropping and rejoining.
- The room: helm deck with wheel and porthole, table, crates, pipes, and a flooded bilge corner
  that goblins can wade into and out of.
- One painted material for everything built, one swinging lantern with live shadows, two fixed
  lanterns and window light baked in, murky sea outside, floodwater, dust and a colour grade.
- Four goblins sharing one skeleton: bosun, stoker, cook and diver. They walk, run, crouch, creep,
  jump, sleep, get knocked over and get up, and can carry, hammer or work a station while moving.
- Ears turn to sounds (for now, a crewmate landing), flatten in fear and flop with movement.
- On this computer, about 195 fps with WebGPU and four goblins in view.
  The WebGL 2 fallback looks the same.

## How it fits together

- `src/sim/movement.ts` moves a goblin one step. Server and browser both run it, so
  predictions match exactly. Anything new that moves players belongs there or in `World`.
- `src/sim/level.ts` is one list of boxes plus fittings. Goblins collide with it, and the
  Blender scripts build from it. After changing it, run `npm run art -- room`.
- `src/client/session.ts` is all of the browser's netcode, with no rendering.
- `src/client/scene/` only draws. `painted.ts` is the look: colour, edge wear and metal come from
  the model, brushwork from two stroke textures, soft light from the light map.
- `goblin.ts` draws a crewmate and `hands.ts` the player's own arms. Both lay clips over each other
  with `animator.ts`; a clip moves only the bones it lists, so tasks work over any walk.
- To make a goblin act, set its `Mood` in `View.moods`: a task, `down`, and `fear`. `View.hear()`
  makes a noise for ears. Only screenshots set moods today; stage 4 should fill them from `World`.
- A replacement goblin needs the bones and clips listed in `tests/models.test.ts`, with each bone's
  axes lined up with the game's at rest.
- `flood.ts` takes any rectangle, a `level` that can rise, and up to two lamps. Stage 4 can use it.

## Known limits

- Whether to keep these goblins or buy or commission one is Todd's open decision (see the plan).
- Faces do not change expression beyond eyes and lids. That is stage 13.
- Station hands work an imaginary wheel; they do not reach for the real one yet.
- The room is one fixed mesh with baked light. Anything that will move, break or float later
  must be its own model, like the wheel, and lit live.
- The room model is about 16 MB and the goblins about 10 MB more. Browsers download it again on each visit, because the server
  does not yet compress files or let browsers keep them. Fix before the stage 10 playtest.
- Small clutter (buckets, rope coils, leaning poles, shelves, pipes) does not block goblins.
- Goblins walk through each other. Shoving would need predicting other players.
- Rooms live in memory. After a server restart, returning players start at the spawn points.
- `shots` needs its Chrome flags on this computer; the reasons are beside each flag. Do not run
  it while Blender is baking: they share the graphics card, and frame rates mean nothing.

## Next

Stage 4, the sub floods.
