"""Props the game moves by itself: public/models/props.glb. Everything else is placed by room.py."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import cabin_kit, props_kit as kit, rig
from grot.glb import write_glb
from grot.hull import RAW, gauge, nail, needle, upright
from grot.shape import BRASS, WOOD, board, join, lathe, prism

level = json.load(open(os.environ['GROTWORKS_LEVEL']))
rng = np.random.default_rng(41)
shapes = {'lantern': kit.lantern(rng)}
for i, hook in enumerate(level['fittings']['lanterns']):
    length = hook['rope'] - kit.LANTERN_RING
    shapes[f'hang_{i}'] = kit.lantern_hang(rng, length).move(0, -length, 0)
shapes['wheel'] = kit.wheel(rng, level['fittings']['wheel']['radius'])
# What goblins hold, made to hang straight off the bones `grip_r` and `carry`. As built, the
# hammer's shaft runs along X and its face points to -Z, turned by one random angle.
grip = np.column_stack([rig.HAND_FRONT, np.cross(-rig.HAND_ALONG, rig.HAND_FRONT), -rig.HAND_ALONG])
shapes['hammer'] = (kit.hammer(np.random.default_rng(3)).turn('y', -np.random.default_rng(3).uniform(-0.4, 0.4))
                    .move(0.10, -0.033, 0).warp(lambda p: p @ grip.T))
shapes['bundle'] = kit.crate(rng, 0.34, 0.25, 0.28).move(0, -0.125, 0)

# What floats about, standing on y = 0.
shapes['keg'] = kit.barrel(np.random.default_rng(51), 0.4, 0.5, 'banded')
shapes['bucket'] = kit.bucket(np.random.default_rng(52))
shapes['box'] = kit.crate(np.random.default_rng(53), 0.44, 0.36, 0.42)
shapes['bottle'] = kit.bottle(np.random.default_rng(54))
# For filling the plain rooms, stretched to fit.
shapes['cask'] = kit.barrel(np.random.default_rng(55), 0.62, 0.85, 'roped')
shapes['crate'] = kit.crate(np.random.default_rng(56), 0.8, 0.8, 0.8)
shapes['handwheel'] = upright(kit.valve(np.random.default_rng(57)))

# The tank's gauge, made small and drawn three times the size, and the needle the game turns.
shapes['gauge'] = gauge(0.11, None, low=True)
shapes['needle'] = needle(0.11)
# The spare-crew barrel, wearing the crew's mark, and a loose lid hinged along its back edge (z = 0).
shapes['spares'] = kit.barrel(np.random.default_rng(58), 0.74, 0.95, 'roped')
r = np.random.default_rng(59)
wide, lid = 0.315, []
cuts = np.linspace(-wide, wide, 5)
for a, b in zip(cuts, cuts[1:]):
    xs = np.linspace(a + 0.003, b - 0.003, 5)
    edge = np.sqrt(np.maximum(wide ** 2 - xs ** 2, 0.004))
    outline = np.concatenate([np.column_stack([xs, -edge]), np.column_stack([xs, edge])[::-1]])
    lid.append(prism(outline, 0.032, 0.004).paint('#8a673c', WOOD, 0.24, r))
lid = [join(lid).turn('x', -np.pi / 2)]
for z in (-0.15, 0.15):
    lid.append(board(0.5, 0.03, 0.07, r).move(0, 0.045, z).paint('#6b4630', WOOD, 0.2, r))
shapes['lid'] = join(lid).move(0, 0, wide)

# Repairs, in a wall's own frame: facing +Z, middle at the leak. They go on one at a time.
for i, (long, wide, turn) in enumerate(((0.92, 0.2, 0.32), (0.8, 0.17, -0.5), (0.7, 0.15, 0.06))):
    r = np.random.default_rng(60 + i)
    s = upright(board(long, 0.045, wide, r, step=0.12, rough=0.012, bow=0.01, chips=0.7, wear_width=0.03))
    bits = [s.paint(RAW, WOOD, 0.12, r).move(0, 0, 0.034 + i * 0.03)]
    for e in (-1, 1):
        for v in (-0.25, 0.28):
            bits.append(upright(nail(0.017)).move(e * long * 0.4 + r.uniform(-0.03, 0.03), v * wide, 0.056 + i * 0.03))
    shapes[f'plank_{i}'] = join(bits).turn('z', turn)
# The hole: blackness with burst splinters round it.
r = np.random.default_rng(70)
angles = np.linspace(0, 2 * np.pi, 13)[:-1]
reach = np.array([0.15, 0.05, 0.1, 0.045, 0.07, 0.05, 0.16, 0.055, 0.09, 0.04, 0.075, 0.05])
hole = prism(np.column_stack([np.cos(angles) * reach, np.sin(angles) * reach * 0.8]), 0.004, 0.001, 0).paint('#060405', (0, 1, 0)).move(0, 0, 0.012)
shards = [hole]
for a in np.linspace(0, 2 * np.pi, 10)[:-1]:
    long = r.uniform(0.1, 0.2)
    tip = np.array([(-long / 2, -0.018), (long * 0.2, -0.022), (long / 2, 0), (long * 0.15, 0.018), (-long / 2, 0.014)])
    shard = prism(tip, 0.014, 0.003).paint('#8d7664', WOOD, 0.2, r).turn('y', -r.uniform(0.3, 0.8))
    shards.append(shard.turn('z', a + r.uniform(-0.3, 0.3)).move(np.cos(a) * 0.1, np.sin(a) * 0.075, 0.03))
shapes['breach'] = join(shards)
# The gears on the engine room's wall, whose teeth mesh, and the rods that work up and down on the engine.
shapes['cog_large'] = cabin_kit.cog(0.5, 28, 0.06, '#4a464c', spokes=6)
shapes['cog_middle'] = cabin_kit.cog(0.3214, 18, 0.06, '#a8742f', BRASS)
shapes['cog_small'] = cabin_kit.cog(0.1786, 10, 0.06, '#6b4a35', spokes=3)
shapes['rod'] = lathe([(0.03, -0.3), (0.03, 0.1), (0.055, 0.105), (0.06, 0.13), (0.055, 0.155), (0.02, 0.165), (1e-4, 0.168)], 14).paint('#b98a3a', BRASS)
write_glb('public/models/props.glb', shapes)
