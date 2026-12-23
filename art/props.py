"""Props the game moves by itself: public/models/props.glb. Everything else is placed by room.py."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import props_kit as kit
from grot.glb import write_glb

level = json.load(open(os.environ['GROTWORKS_LEVEL']))
rng = np.random.default_rng(41)
shapes = {'lantern': kit.lantern(rng)}
for i, hook in enumerate(level['fittings']['lanterns']):
    length = hook['rope'] - kit.LANTERN_RING
    shapes[f'hang_{i}'] = kit.lantern_hang(rng, length).move(0, -length, 0)
shapes['wheel'] = kit.wheel(rng, level['fittings']['wheel']['radius'])
write_glb('public/models/props.glb', shapes)
