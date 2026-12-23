"""Props the game moves by itself: public/models/props.glb. Everything else is placed by room.py."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import props_kit as kit, rig
from grot.glb import write_glb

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
write_glb('public/models/props.glb', shapes)
