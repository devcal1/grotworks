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
| `goblin.py` | A goblin's body with one of four faces, 0 to 3, or `heads`, all the hair and hats, or `suit`, the diving suit. Skin, cloth and hair hold shares of three inks, coloured in the game by `body.ts` |
| `moves.py` | Every goblin movement, and the player's own hands |
| `room.py` | The helm as one mesh, and its baked light |
| `cabin.py` | Any other room, by name: `hold`, `engine`, `lock`, `stores`, `sonar`, `loft` |
| `rigging.py` | What is nailed, lashed and hung on the outside of the sub |
| `berth.py` | A room below the sailing ship's decks, by name: `bottom`, `guns`, `powder`, `cabin`. Its second light map is the daylight that gets in, which the game dims with the weather |
| `ship.py` | A whole sailing ship from outside, `ours` or `theirs`, with her decks and standing rigging. Shade is baked into her colours |
| `tackle.py` | What moves on the ships: guns, lids, yards, flags, wheels, anchor, winches, covers |
| `gnomes.py` | The gnomes, four looks in jointed pieces that the game poses, and what they hold |
| `wreckage.py` | The race's wreck, on the bones and boards that divers bump into |
| `hulk.py` | The sub's wreck, her bell, and what spilled out of her |
| `sunk.py` | What stands at the two newer places, by name: `sump`, the drowned village, or `kettles`, the steam works. Built over the walls, beams and drums in `src/sim/ruins.ts` |
| `growth.py` | Everything that grows or crawls on the sea floor. Corners hold sway, glow and beat, for `growth.ts` |
| `monsters.py` | The `hunter`, in pieces the game moves, or the `giant` that stands past the trench, with its arm and hand in pieces. Corners hold thin skin, trailing and bone, for `beast.ts` and `giant.ts` |
| `marks.py` | Buoys, the lighthouse, and their lamps |
| `air.py` | A room of the aeroplane, by name: `flight`, `bay`, `wings`, `works`, `tail`. Its second light map is daylight, or in the wings the glow of the fireboxes |
| `flyers.py` | `flyers`: the gnomes' pedal-copter, goose, balloon and umbrella, and our turrets' guns. `decorum`: their airship. `GROTWORKS_LOOK=folder` leaves pictures, and `GROTWORKS_VIEWS=copter,goose` says which. Each picture takes far longer than the models do |
| `plane.py` | The aeroplane from outside, and her engines, propellers, turret frames, bomb doors and wheel. Shade is baked into her colours. `GROTWORKS_LOOK=folder` leaves pictures of her, and `GROTWORKS_VIEWS=bow,door` says which |
| `field.py` | What stands about in the flying wing, as `wing.py` does for the sailing one |
| `wing.py` | What stands about in the sailing wing. Anything big needs a box in `src/sim/dock.ts` too |
| `grot/outdoor.py` | Crooked boards and timbers for ships, wrecks and quays |
| `grot/sunken.py` | What both wrecks share: splinters, weed, barnacles, starfish, boxes and barrels |
| `grot/shape.py` | The building blocks: boards, turned shapes, tubes, rope, straps, rivets |
| `grot/props_kit.py`, `grot/cabin_kit.py`, `grot/hull.py` | What is built from those blocks |
| `grot/round.py` | The hull's round shape, and ways of bending and standing things on it |
| `grot/clay.py` | Sculpting by blending soft volumes, for living things |
| `grot/rig.py` | The goblin skeleton, posing by hand and foot position, and rigged model files |
| `grot/bake.py` | Packs the light map and bakes it in Cycles |
| `grot/glb.py` | Writes compact model files |
| `grot/pack.py` | Stores positions in half the space |
| `grot/stage.py` | `picture()` renders a model on its own, to judge it by |

- Scripts use game coordinates: metres, Y up. Room sizes come from `src/sim/level.ts`, so a
  model cannot drift from what goblins bump into. Rebuild `room` after changing `HELM` there, and a
  room by its name after changing anything in it.
- `GROTWORKS_FAST=1` bakes a rough draft of a room in about 15 seconds. Always build at full quality before committing.
- Models carry no textures. Each corner stores a colour, how worn the edge is, and how metallic,
  rough and grainy it is. `src/client/scene/painted.ts` turns that into paint.
- The live lantern's direct light is left out of the bake, because the game adds it. Its colour
  and strength are in both `grot/bake.py` and `src/client/scene/lantern.ts`; keep them equal.
