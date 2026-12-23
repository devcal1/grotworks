# Where the game stands

Stage 1 is finished: up to four stand-in goblins walk around one timber room together.

## Running it

| Command | What it does |
|---|---|
| `npm install` | Once, after cloning. Needs Node 24 or newer |
| `npm run dev` | Development server at http://localhost:5173, reloading on changes |
| `npm run build`, then `npm start` | The built game. `PORT` and `HOST` can be set; it only listens to this computer by default |
| `npm run check` | Types, build and all tests at once, about 10 seconds |
| `npm run shots -- <folder>` | Pictures, frame rate and browser errors from a real Chrome window. `--webgl` tests the fallback |

Add to the address: `lag=80&jitter=40` for a pretend slow connection (milliseconds each way),
`webgl` to force the fallback, `debug` to expose `window.grotworks`.

## What works

- Start a crew and share the link (`/?crew=CODE`), or type its five-letter code.
- Walk, jump, crouch, climb steps, stand on crates, crawl under the table.
- Your own movement is immediate; others stay smooth with 80-120 ms of delay each way.
- A dropped player's goblin falls asleep where it stood, and wakes when they return. This works
  after a network drop, a refresh, or reopening the link. After 90 seconds it is removed.
- WebGPU at about 160 fps on this computer with four goblins, WebGL 2 at about 140.

## How it fits together

- `src/sim/movement.ts` moves a goblin one step. Server and browser both run it, so
  predictions match exactly. Anything new that moves players belongs there or in `World`.
- `src/sim/level.ts` is one list of boxes, used for both collision and drawing.
- `src/client/session.ts` is all of the browser's netcode, with no rendering. Tests and bots use it.
- `World` queues each player's inputs and grows a small cushion for uneven connections.
- `src/client/scene/` only draws. Goblins there are placeholders until stage 3.

## Known limits

- Goblins walk through each other. Shoving would need predicting other players.
- Rooms live in memory. After a server restart, returning players reopen their room but start
  at the spawn points.
- `shots` needs its Chrome flags on this computer: Chrome hangs under Wayland when controlled,
  and has no WebGPU under X11 without Vulkan. The reasons are beside each flag.

## Next

Stage 2, the finished room. It begins by confirming the Blender download with Todd.
