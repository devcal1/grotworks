"""The whole still room: hull and props placed to match src/sim/level.ts, with its light baked."""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, glb
from grot.hull import (BEAM, FLOOR, WALL, backing, bays, beam_between, facing, flat_boards, frame_rib, gauge, hung_coil, patch,
                       pillar, pipe, planking, pole, porthole, rail, shelf, upright, wall_post)
from grot.shape import COPPER, IRON, Shape, bolt, join, noise, rope, sheet, strap
try:
    from grot import props_kit as kit
except ImportError:
    kit = None

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    LEVEL = json.load(f)
ROOM, BOXES, FIT = LEVEL['room'], LEVEL['boxes'], LEVEL['fittings']
X, Z, H, LOW = ROOM['halfX'], ROOM['halfZ'], ROOM['height'], ROOM['low']
WATER = FIT['water']
BX, BZ = WATER['x1'], WATER['z0']  # Where the floor stops and the bilge begins.
# The way aft, through the west wall. Along that wall, u runs towards -Z.
DOOR = LEVEL['doorway']
D0, D1 = -DOOR['z1'], -DOOR['z0']
parts = []
# How far each kind of prop's wood greys, to sit with the hull around it.
MUTE = {'table': 0.45, 'wheel_stand': 0.45, 'barrel': 0.25}


def put(*shapes):
    parts.extend(shapes)


def prop(name, seed, *args, at=(0, 0, 0), turn=0.0, out=False, **more):
    """A model from the kit, standing at a point. Skipped while the kit lacks it."""
    make = getattr(kit, name, None)
    if make is None:
        print(f'no {name} in the kit yet')
        return
    s = make(np.random.default_rng(seed), *args, **more)
    wood = (s.mat[:, 0] < 0.1) & (s.mat[:, 2] < 0.5)
    s.tint[wood] += (s.tint[wood].mean(2, keepdims=True) - s.tint[wood]) * MUTE.get(name, 0.2)
    if out:  # From facing up to facing +Z.
        upright(s)
    put(s.turn('y', turn).move(*at))


# How each wall is boarded between its frames, in that wall's own direction.
OLD, NEW, GREEN = '#413638', '#7d6c5c', '#4c5048'
SPANS = {
    '-z': ((-X, -1.7, OLD, False), (-1.7, 1.7, WALL, False), (1.7, X, '#6a5a55', False)),
    '+z': ((-X, -1.7, '#6a5a55', False), (-1.7, 1.7, NEW, True), (1.7, X, GREEN, False)),
    '-x': ((-Z, D0, WALL, False), (D1, Z, '#54474a', True)),
    '+x': ((-Z, 0.55, WALL, False), (0.55, Z, '#66574f', False)),
}


def walls():
    rng = np.random.default_rng(21)
    holes = {'+x': [], '-z': []}
    for p in FIT['portholes']:
        side = {'-x': '+x', '+z': '-z'}[p['faces']]
        u = p['z'] if side == '+x' else p['x']
        holes[side].append((u, p['y'], p['radius']))
        put(facing(porthole(rng, p['radius']).move(u, p['y'], 0), side, X if side == '+x' else Z))
    for side, half, low in (('-z', X, None), ('+z', X, (-BX, X)), ('-x', Z, (-Z, -BZ)), ('+x', Z, None)):
        out = Z if side[1] == 'z' else X
        h = holes.get(side, [])
        put(facing(bays(rng, SPANS[side], 0, H, h), side, out))
        if side == '-x':  # Over the doorway, and nothing in it. The game draws its frame and hatch.
            put(facing(planking(rng, D0, D1, DOOR['top'], H, colour=WALL), side, out))
            for u0, u1, y0, y1 in ((-half - 0.1, D0, LOW - 0.1, H + 0.1), (D1, half + 0.1, LOW - 0.1, H + 0.1),
                                   (D0, D1, LOW - 0.1, DOOR['sill']), (D0, D1, DOOR['top'], H + 0.1)):
                put(facing(backing(u0, u1, y0, y1), side, out))
        else:
            put(facing(backing(-half - 0.1, half + 0.1, LOW - 0.1, H + 0.1, h), side, out))
        if low:
            put(facing(planking(rng, *low, LOW, 0, colour='#4c4648'), side, out))
    # Heavy timbers where walls meet floor and ceiling.
    put(facing(rail(rng, -X, 2.8, 0.07), '-z', Z), facing(rail(rng, -X, -BX, 0.07), '+z', Z))
    put(facing(rail(rng, -BZ, D0, 0.07), '-x', X), facing(rail(rng, D1, Z, 0.07), '-x', X), facing(rail(rng, 0.4, Z, 0.07), '+x', X))
    put(facing(rail(rng, 2.8, X, 0.66), '-z', Z), facing(rail(rng, -Z, 0.4, 0.66), '+x', X))
    for side, half, out in (('-z', X, Z), ('+z', X, Z), ('-x', Z, X), ('+x', Z, X)):
        put(facing(rail(rng, -half, half, H - 0.08, 0.15, 0.05), side, out))


def frames():
    rng = np.random.default_rng(22)
    for x in (-X + 0.14, -1.7, 1.7, X - 0.14):
        bottoms = [0.6 if x > 2.8 else 0, LOW if x < BX else 0]
        put(frame_rib(rng, ROOM, bottoms).move(x, 0, 0))
    put(facing(wall_post(rng, ROOM, 0).move(0.55, 0, 0), '+x', X))
    # Lighter beams the length of the room, passing over the frames.
    for z in (-1.5, 1.4):
        cut = [-X, -1.7, 1.7, X]
        for a, b in zip(cut, cut[1:]):
            put(beam_between(rng, (a, H - 0.05, z), (b, H - 0.05, z), 0.12, 0.17))
    for b in BOXES:
        if b['kind'] == 'post':
            put(pillar(rng, (b['x0'] + b['x1']) / 2, (b['z0'] + b['z1']) / 2, b['x1'] - b['x0'], H))
    # Hooks for the lanterns.
    for lamp in FIT['lanterns']:
        plate = strap(0.2, 0.08, 0.012, rng, 2).turn('x', PI).turn('y', 0.4)
        put(plate.move(lamp['x'], H - 0.001, lamp['z']))


def floors():
    rng = np.random.default_rng(23)
    put(flat_boards(rng, BX, 2.86, BZ, Z, 0, FLOOR), flat_boards(rng, 2.86, X, 0.4, Z, 0, FLOOR))
    put(flat_boards(rng, -X, 2.86, -Z, 0.36, 0, FLOOR), flat_boards(rng, -X, 2.86, 0.36, BZ, 0, FLOOR))
    put(flat_boards(rng, -X, X, -Z, Z, H, '#52474a', 0.24, 0.4, (1.4, 3.2), 0.05, down=True, nails=False))
    dark = lambda x0, x1, z0, z1, y: sheet([[(x0, y, z0), (x0, y, z1)], [(x1, y, z0), (x1, y, z1)]], [[(x0, z0), (x0, z1)], [(x1, z0), (x1, z1)]], flip=True).paint('#0a0709', (0, 1, 0))
    x, z = X + 0.1, Z + 0.1  # Reaching past the walls' own backing, so no corner is left open.
    put(dark(BX, x, -z, z, -0.055), dark(-x, BX, -z, BZ, -0.055), dark(-x, BX + 0.1, BZ - 0.1, z, LOW - 0.055))
    put(backing(BZ - 0.1, z, LOW - 0.06, -0.05).turn('y', -PI / 2).move(BX, 0, 0), backing(-x, BX + 0.1, LOW - 0.06, -0.05).move(0, 0, BZ))
    put(dark(-x, x, -z, z, H + 0.05).scale(1, -1, 1).move(0, 2 * H + 0.1, 0))

    # The bilge: wet boards, a step, and thick timbers around the edge.
    wet = '#4d443a'
    put(flat_boards(rng, -X, BX, BZ, Z, LOW, wet, 0.24, 0.36, (0.9, 2.0)))
    side = lambda a, b, tall: planking(rng, a, b, LOW, tall, colour=wet)
    put(side(BZ, Z, -0.02).turn('y', -PI / 2).move(BX, 0, 0))
    put(side(-X, BX, -0.02).move(0, 0, BZ))
    step = next(b for b in BOXES if b['kind'] == 'step' and b['y1'] < 0)
    middle = (step['x0'] + step['x1']) / 2
    put(beam_between(rng, (middle, step['y1'] - 0.05, BZ + 0.02), (middle, step['y1'] - 0.05, Z), 0.1, step['x1'] - step['x0'], '#5c5146'))
    put(side(BZ, Z, step['y1'] - 0.08).turn('y', -PI / 2).move(step['x0'] + 0.03, 0, 0))
    put(beam_between(rng, (BX + 0.1, -0.075, BZ - 0.2), (BX + 0.1, -0.075, Z), 0.19, 0.22, '#6b5a4c'))
    put(beam_between(rng, (-X, -0.077, BZ - 0.1), (BX + 0.02, -0.077, BZ - 0.1), 0.19, 0.22, '#6b5a4c'))
    for x in (-4.7, -3.6, -2.5):
        put(strap(0.24, 0.07, 0.01, rng, 2).turn('y', PI / 2).move(x, 0.017, BZ - 0.1))
    for z in (1.3, 2.2, 3.1):
        put(strap(0.24, 0.07, 0.01, rng, 2).move(BX + 0.1, 0.019, z))


def deck():
    rng = np.random.default_rng(24)
    b = next(b for b in BOXES if b['kind'] == 'deck')
    x0, x1, z0, z1, top = b['x0'], b['x1'], b['z0'], b['z1'], b['y1']
    # Boards run across the deck, against the grain of the floor below.
    boards = flat_boards(rng, z0, z1 - 0.12, x0 + 0.14, x1, top, '#96846b', 0.2, 0.32, (1.0, 2.4))
    put(boards.turn('y', -PI / 2).scale(1, 1, 1).move(0, 0, 0).warp(lambda p: np.column_stack([x0 + 0.14 + x1 + p[:, 0], p[:, 1], p[:, 2]])))
    put(beam_between(rng, (x0 + 0.07, top - 0.06, z0), (x0 + 0.07, top - 0.06, z1), 0.13, 0.17, '#6b5a4c'))
    put(beam_between(rng, (x0, top - 0.06, z1 - 0.07), (x1, top - 0.06, z1 - 0.07), 0.128, 0.17, '#6b5a4c'))
    front = planking(rng, z0, z1, 0, top - 0.1, colour='#5b4e4c').turn('y', -PI / 2).move(x0 + 0.02, 0, 0)
    put(front, planking(rng, x0, x1, 0, top - 0.1, colour='#5b4e4c').move(0, 0, z1 - 0.02))
    steps = sorted((s for s in BOXES if s['kind'] == 'step' and s['y1'] > 0), key=lambda s: s['y1'])
    for s in steps:
        a, c, y = s['z0'], s['z1'], s['y1']
        put(beam_between(rng, ((s['x0'] + s['x1']) / 2 - 0.005, y - 0.04, a), ((s['x0'] + s['x1']) / 2 - 0.005, y - 0.04, c), 0.08, 0.32, '#8f7c62', 0.8))
        put(planking(rng, a + 0.03, c - 0.03, 0, y - 0.07, colour='#463c3a').turn('y', -PI / 2).move(s['x0'] + 0.04, 0, 0))
        for z, turn in ((a + 0.03, PI), (c - 0.03, 0)):
            cheek = planking(rng, -(s['x1'] - s['x0']) / 2, (s['x1'] - s['x0']) / 2, 0, y - 0.07, colour='#594b45')
            put(cheek.turn('y', turn).move((s['x0'] + s['x1']) / 2, 0, z))
        for z in (a + 0.14, c - 0.14):
            put(strap(0.3, 0.06, 0.009, rng, 2).move((s['x0'] + s['x1']) / 2, y, z))
    # A mooring post at the deck corner, wound with rope.
    stub = beam_between(rng, (x0 + 0.09, top - 0.1, z1 - 0.09), (x0 + 0.09, top + 0.52, z1 - 0.09), 0.13, 0.13, '#6d5a48', 0.8)
    a = np.linspace(0, 10 * PI, 80)
    r = 0.065 * np.minimum((np.abs(np.cos(a)) ** 5 + np.abs(np.sin(a)) ** 5) ** (-1 / 5), 1.3) + 0.013
    coil = rope(np.column_stack([x0 + 0.09 + np.cos(a) * r, top + 0.2 + a / (2 * PI) * 0.034, z1 - 0.09 + np.sin(a) * r]), 0.016)
    put(stub, coil)


def repairs():
    rng = np.random.default_rng(25)
    put(facing(patch(rng, 1.15, 0.24, 0.42).move(3.05, 1.12, 0), '+z', Z))
    put(facing(patch(rng, 0.95, 0.2, -0.3, 2).move(0.55, 1.05, 0), '-z', Z))
    put(facing(patch(rng, 1.0, 0.22, -0.5).move(-1.75, 1.3, 0), '-x', X))


def plumbing():
    rng = np.random.default_rng(26)
    copper, black = '#6d6a50', '#33323a'
    a, b = -Z + 0.17, X - 0.16
    r = 0.058
    line = [(-2.25, 0, a), (-2.25, 2.12, a), (b, 2.12, a), (b, 2.12, -2.2), (b, 0.98, -2.2), (b, 0.98, -0.35), (b, 0.55, -0.35)]
    joints = [((-2.25, 0.05, a), 'y'), ((-2.25, 0.95, a), 'y'), ((-1.2, 2.12, a), 'x'), ((0.2, 2.12, a), 'x'), ((2.3, 2.12, a), 'x'),
              ((3.7, 2.12, a), 'x'), ((b, 2.12, -2.7), 'z'), ((b, 1.5, -2.2), 'y'), ((b, 0.98, -1.35), 'z'), ((b, 0.63, -0.35), 'y')]
    clips = [((x, 2.12, a), 'x') for x in (-1.84, -1.56, 1.56, 1.84)]
    put(pipe(rng, line, r, copper, COPPER, joints, clips))
    c = -Z + 0.12
    thin = [(-4.6, 2.36, c), (0.95, 2.36, c), (0.95, 0.0, c)]
    put(pipe(rng, thin, 0.032, black, IRON, [((-3.0, 2.36, c), 'x'), ((-0.4, 2.36, c), 'x'), ((0.95, 1.9, c), 'y'), ((0.95, 0.6, c), 'y')], []))
    # A gauge fed from the copper pipe, and one on the thin line.
    put(pipe(rng, [(1.25, 2.12, a), (1.25, 1.78, a)], 0.016, black, IRON))
    put(gauge(0.13, 0.62).move(1.25, 1.67, a + 0.06))
    put(gauge(0.085, 0.3).move(0.95, 1.3, c + 0.05))
    for x in (-0.7, 3.0):
        put(upright(strap(0.05, 0.3, 0.01, rng)).move(x, 2.12, -Z + 0.012))
        put(upright(bolt(0.014)).move(x, 2.24, -Z + 0.02), upright(bolt(0.014)).move(x, 2.0, -Z + 0.02))
        put(rope([(x, 2.18, -Z + 0.03), (x, 2.19, a + 0.03), (x, 2.12, a + 0.068), (x, 2.05, a + 0.03), (x, 2.06, -Z + 0.03)], 0.008))
    prop('valve', 5, at=(-2.25, 1.35, a + r - 0.01), out=True)


def clutter():
    seed, count = 100, 0
    styles = ('banded', 'banded', 'mended', 'roped', 'roped')
    for b in BOXES:
        w, h, d = b['x1'] - b['x0'], b['y1'] - b['y0'], b['z1'] - b['z0']
        at = ((b['x0'] + b['x1']) / 2, b['y0'], (b['z0'] + b['z1']) / 2)
        seed += 1
        if b['kind'] == 'barrel':
            count += 1
            prop('barrel', seed, w, h, styles[count % len(styles)], at=at, turn=seed * 1.7)
        elif b['kind'] == 'crate':
            prop('crate', seed, w, h, d, at=at)
        elif b['kind'] == 'tabletop':
            legs = [((l['x0'] + l['x1']) / 2 - at[0], (l['z0'] + l['z1']) / 2 - at[2]) for l in BOXES if l['kind'] == 'leg']
            prop('table', seed, w, b['y1'], d, legs, at=(at[0], 0, at[2]))
    wheel = FIT['wheel']
    deck_top = next(b['y1'] for b in BOXES if b['kind'] == 'deck')
    prop('wheel_stand', 7, at=(wheel['x'], deck_top, wheel['z']))
    top = next(b['y1'] for b in BOXES if b['kind'] == 'tabletop')
    prop('chart', 8, at=(-0.5, top, 2.65), turn=0.2)
    prop('candle', 9, at=(-1.25, top, 2.95))
    prop('mug', 10, at=(-1.2, top, 2.4), turn=2.2)
    prop('mug', 11, at=(0.2, top, 2.95), turn=0.7)
    prop('plate', 12, at=(0.12, top, 2.42))
    prop('bottle', 13, at=(-0.95, top, 3.02))
    prop('hammer', 14, at=(-3.5, 0.55, -3.05), turn=0.6)
    prop('bottle', 15, at=(-4.75, 0.8, -2.68))
    prop('pan', 16, at=(0.95, 0.5, 3.05), turn=0.5)
    prop('rope_coil', 17, at=(-0.75, 0, -3.15))
    prop('rope_coil', 18, at=(4.62, 0.6, 0.05))
    prop('bucket', 19, at=(2.15, 0, 3.2), turn=1.0)
    prop('hanging_pots', 20, at=(-0.6, H, 2.95))
    prop('swag', 21, at=(3.3, H - 0.14, 2.25), turn=0.12)
    prop('swag', 22, 1.5, 0.26, at=(-3.3, H - 0.14, -2.1), turn=-0.1)


def fixtures():
    """What the crew has hung on the walls and leaned in the corners."""
    rng = np.random.default_rng(27)
    on = lambda s, side, u, y: put(facing(s.move(u, y, 0), side, X if side[1] == 'x' else Z))
    ledge = lambda side, u, y: {'-z': (u, y, -Z + 0.1), '+z': (-u, y, Z - 0.1), '-x': (-X + 0.1, y, -u), '+x': (X - 0.1, y, u)}[side]
    # Above the crates, by the window.
    on(shelf(rng, 1.0), '-x', 1.45, 1.52)
    for i, (name, off) in enumerate((('bottle', -0.36), ('bottle', -0.2), ('mug', 0.02), ('candle', 0.2), ('bottle', 0.38))):
        prop(name, 60 + i, at=ledge('-x', 1.45 + off, 1.52), turn=i * 1.3)
    put(pole(rng, (-4.72, 0, -2.42), (-4.93, 2.25, -2.2)), pole(rng, (-4.78, 0, -2.3), (-4.93, 2.05, -2.42), False))
    # Middle of the long wall, beside the pipes.
    on(shelf(rng, 0.85), '-z', -0.95, 1.36)
    for i, (name, off) in enumerate((('mug', -0.3), ('mug', -0.14), ('bottle', 0.08), ('bottle', 0.27))):
        prop(name, 70 + i, at=ledge('-z', -0.95 + off, 1.36), turn=i * 2.1)
    on(hung_coil(rng, 0.42, 0.24, 0.014), '-z', -0.2, 1.5)
    # Behind the mess table.
    on(shelf(rng, 1.1), '+z', -0.75, 1.5)
    for i, (name, off) in enumerate((('plate', -0.38), ('mug', -0.15), ('bottle', 0.06), ('mug', 0.24), ('bottle', 0.42))):
        prop(name, 80 + i, at=ledge('+z', -0.75 + off, 1.5), turn=i * 1.9)
    # By the barrels, and at the helm.
    on(hung_coil(rng, 0.6, 0.32, 0.02), '+z', -2.45, 1.7)
    on(hung_coil(rng, 0.4, 0.24, 0.014), '-z', 2.75, 1.75)
    put(pole(rng, (2.5, 0, -3.32), (2.42, 2.05, -3.4)))
    # The deck's front: a coil, and iron across the boards.
    front = lambda s, z, y: put(s.turn('y', -PI / 2).move(2.8, y, z))
    front(hung_coil(rng, 0.32, 0.22, 0.013), -0.28, 0.46)
    front(upright(strap(0.09, 0.44, 0.012, rng)), 0.1, 0.26)
    front(patch(rng, 0.7, 0.17, 0.2), -2.75, 0.3)
    prop('bucket', 90, at=(2.6, 0, 0.02), turn=2.0)
    prop('rope_coil', 91, at=(-4.45, 0.8 + 0.5, -3.0))
    prop('hammer', 92, at=(3.2, 0.6, -3.2), turn=0.9)
    prop('mug', 93, at=(4.55, 1.45, -2.95), turn=2.6)
    prop('bottle', 94, at=(4.45, 0.85, 3.02))
    prop('candle', 95, at=(3.75, 0.85, 3.05))


def weather(s):
    """Damp, soot and stains, laid over everything at once."""
    c = s.centres
    inside = (c[:, 0] < BX + 0.06) & (c[:, 2] > BZ - 0.06)
    line = WATER['y'] + 0.1 + 0.05 * noise(c[:, 0] * 2 + c[:, 2] * 2.3, 5)
    soaked = inside & (c[:, 1] < line) & (s.mat[:, 1] < 0.99)
    s.mat[soaked, 1] = np.minimum(s.mat[soaked, 1], 0.32)
    s.tint[soaked] *= np.array([0.42, 0.55, 0.5])

    def stains(p):
        k = np.ones(len(p))
        for hole in FIT['portholes']:  # Rust and drips under every window.
            along, off = (p[:, 2] - hole['z'], np.abs(p[:, 0] - X)) if hole['faces'] == '-x' else (p[:, 0] - hole['x'], np.abs(p[:, 2] + Z))
            below = hole['y'] - hole['radius'] - p[:, 1]
            streak = np.clip(1 - np.abs(along) / hole['radius'], 0, 1) * np.clip(1 - below / 1.0, 0, 1) * (below > -0.1) * (off < 0.06)
            k -= 0.45 * streak * (0.7 + 0.3 * noise(along * 14, 8))
        for lamp in FIT['lanterns']:  # Soot above every flame.
            d = np.hypot(p[:, 0] - lamp['x'], p[:, 2] - lamp['z'])
            k -= 0.45 * np.clip(1 - d / 0.7, 0, 1) * (p[:, 1] > H - 0.25)
        k -= 0.16 * np.clip(1 - np.abs(p[:, 1] - 0.1) / 0.45, 0, 1) * ((np.abs(p[:, 0]) > X - 0.1) | (np.abs(p[:, 2]) > Z - 0.1))
        return np.clip(k, 0.2, 1)
    return s.shade(stains)


for build in (walls, frames, floors, deck, repairs, plumbing, clutter, fixtures):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
room = weather(join(parts))
SIZE = 2048 if bake.FAST else 4096
uv = bake.unwrap(room, SIZE)
seen = bake.bake(room, uv, SIZE, LEVEL, 'public/textures/room-light.webp')
seen |= room.mat[:, 1] > 0.99  # Blackness behind gaps stays.
print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
room.keep(seen)
uv = uv[seen]
glb.write_glb('public/models/room.glb.tmp', {'room': room}, {'room': np.stack([uv[..., 0], 1 - uv[..., 1]], -1)})
os.replace('public/models/room.glb.tmp', 'public/models/room.glb')
print('public/models/room.glb written')

if os.environ.get('GROTWORKS_LOOK'):
    # Pictures for judging: GROTWORKS_LOOK=/some/folder
    np.savez(os.path.join(os.environ['GROTWORKS_LOOK'], 'room.npz'), light=uv, **{f: getattr(room, f) for f in Shape.FIELDS})
