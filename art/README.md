# Art scripts

Every model, brush texture and light bake is made by a script here. Nothing is edited by hand.

```bash
npm run art
```

rebuilds everything into `public/`. Add names to rebuild only those, such as `npm run art -- room`.
It needs Blender 5.2 LTS, unpacked at `~/.local/opt/blender-5.2.6`, or its path in `BLENDER`.

| File | Makes |
|---|---|
| `brushes.py` | The two brush-stroke textures laid over every painted surface |
| `props.py` | Pieces that move in the game: lanterns, the ship's wheel, things that float, repair planks, breaches |
| `goblin.py` | One goblin of the crew, 0 to 3: sculpted, painted and rigged. The looks are listed at the top |
| `moves.py` | Every goblin movement, and the player's own hands |
| `room.py` | The helm as one mesh, and its baked light. The other rooms are built in the browser for now |
| `grot/shape.py` | The building blocks: boards, turned shapes, tubes, rope, straps, rivets |
| `grot/props_kit.py`, `grot/hull.py` | What is built from those blocks |
| `grot/clay.py` | Sculpting by blending soft volumes, for living things |
| `grot/rig.py` | The goblin skeleton, posing by hand and foot position, and rigged model files |
| `grot/bake.py` | Packs the light map and bakes it in Cycles |
| `grot/glb.py` | Writes compact model files |
| `grot/pack.py` | Stores positions in half the space |
| `grot/stage.py` | `picture()` renders a model on its own, to judge it by |

- Scripts use game coordinates: metres, Y up. Room sizes come from `src/sim/level.ts`, so a
  model cannot drift from what goblins bump into. Rebuild `room` after changing `HELM` there.
- Models carry no textures. Each corner stores a colour, how worn the edge is, and how metallic,
  rough and grainy it is. `src/client/scene/painted.ts` turns that into paint.
- The live lantern's direct light is left out of the bake, because the game adds it. Its colour
  and strength are in both `grot/bake.py` and `src/client/scene/lantern.ts`; keep them equal.
