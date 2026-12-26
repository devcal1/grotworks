"""The whole still room: hull and props placed to match src/sim/level.ts, with its light baked."""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit, glb
from grot.hull import (BEAM, FLOOR, WALL, backing, bays, beam_between, flat_boards, gauge, hung_coil, knee, patch, pipe, planking,
                       pole, porthole, rail, shelf, upright)
from grot.round import BARS, HULL, across, bow_spot, half, mount_at, mounted, on_hull, trim
from grot.shape import BRASS, COPPER, IRON, Shape, board, bolt, join, noise, rope, sheet, strap, tube
try:
    from grot import props_kit as kit
except ImportError:
    kit = None

PI = math.pi
WOOD_FINISH = (0.0, 0.8, 0.0)
with open(os.environ['GROTWORKS_LEVEL']) as f:
    LEVEL = json.load(f)
BOXES, FIT, DOOR, HOLE = LEVEL['boxes'], LEVEL['fittings'], LEVEL['doorway'], LEVEL['opening']
X0, X1, H = LEVEL['x0'], LEVEL['x1'], LEVEL['height']
BOW = LEVEL['bow']
NOSE = BOW['x0']
parts = []
# How far each kind of prop's wood greys, to sit with the hull around it.
MUTE = {'table': 0.45, 'wheel_stand': 0.45, 'barrel': 0.25}


def put(*shapes):
    parts.extend(shapes)


# Flames, and the light they give.
glowing, glows = [], []


def prop(name, seed, *args, at=(0, 0, 0), turn=0.0, out=False, **more):
    """A model from the kit, standing at a point. Skipped while the kit lacks it."""
    make = getattr(kit, name, None)
    if make is None:
        print(f'no {name} in the kit yet')
        return
    if name == 'candle':
        glowing.append(cabin_kit.flame().move(at[0] + 0.005, at[1] + 0.093, at[2] + 0.002))
        glows.append(((at[0], at[1] + 0.16, at[2]), '#ff9a4a', 0.75))
    s = make(np.random.default_rng(seed), *args, **more)
    wood = (s.mat[:, 0] < 0.1) & (s.mat[:, 2] < 0.5)
    s.tint[wood] += (s.tint[wood].mean(2, keepdims=True) - s.tint[wood]) * MUTE.get(name, 0.2)
    if out:  # From facing up to facing +Z.
        upright(s)
    put(s.turn('y', turn).move(*at))


# How each side is boarded between its frames, from stern to bow: colour, and whether boards stand.
OLD, NEW, GREEN = '#413638', '#7d6c5c', '#4c5048'
FRAMES = (4.36, 5.55, 7.35, 9.0, NOSE - 0.08)
PORT = ((X0, 5.55, OLD), (5.55, 7.35, WALL), (7.35, 9.0, '#6a5a55'), (9.0, NOSE, GREEN))
STARBOARD = ((X0, 5.55, '#6a5a55'), (5.55, 7.35, NEW), (7.35, 9.0, GREEN), (9.0, NOSE, WALL))


def walls():
    rng = np.random.default_rng(21)
    sides = {-1: PORT, 1: STARBOARD}
    for side, spans in sides.items():
        flip = lambda a, b: (a, b) if side < 0 else (-b, -a)
        holes = []
        for p in FIT['portholes']:
            if p['z'] * side < 0:
                continue
            holes.append((p['x'] if side < 0 else -p['x'], p['y'], p['radius']))
            put(mounted(porthole(rng, p['radius']), p))
        for a, b, colour in spans:
            put(on_hull(planking(rng, *flip(a, b), 0, H, [h for h in holes if flip(a, b)[0] < h[0] < flip(a, b)[1]], colour), side))
        # Under the great window, and over it.
        for y0, y1 in ((0, BOW['y0']), (BOW['y1'], H)):
            put(on_hull(planking(rng, *flip(NOSE, X1), y0, y1, colour='#5f5450'), side))
        # The dark behind must bend with the hull, so it is cut into strips.
        us = [*np.linspace(X0 - 0.1, NOSE, 13), 10.4, X1 + 0.1]
        for u0, u1 in (flip(a, b) for a, b in zip(us, us[1:])):
            glazed = min(abs(u0), abs(u1)) >= NOSE - 0.01
            ys = [-0.1, BOW['y0'], BOW['y1'], H + 0.1] if glazed else np.linspace(-0.1, H + 0.1, 7)
            for y0, y1 in zip(ys, ys[1:]):
                if glazed and y0 == BOW['y0']:
                    continue
                if not any(u0 < h[0] + h[2] and u1 > h[0] - h[2] and y0 < h[1] + h[2] and y1 > h[1] - h[2] for h in holes):
                    put(on_hull(backing(u0, u1, y0, y1), side))
        for y, tall, out in ((0.07, 0.17, 0.035), (H - 0.08, 0.17, 0.05), (0.62, 0.11, 0.03)):
            if y == 0.62 and side > 0:
                continue
            put(on_hull(rail(rng, *flip(X0, NOSE if y == 0.62 else X1), y, tall, out), side))
    # The flat front of the bow is glass but for a sill and a lintel.
    wide = float(half(X1, HULL['axis'])) + 0.15
    for y0, y1 in ((0, BOW['y0']), (BOW['y1'], H)):
        put(trim(across(planking(rng, -wide, wide, y0, y1, colour='#5f5450'), X1, -1)))
        put(trim(across(backing(-wide, wide, *((y0 - 0.1, y1) if y0 == 0 else (y0, y1 + 0.1))), X1, -1), 0.3))
    glazing(rng)
    # The way aft, and nothing in it: the game draws its frame and hatch.
    wide = float(half(X0, HULL['axis'])) + 0.1
    d0, d1 = -DOOR['z1'], -DOOR['z0']
    for a, c, colour in ((-wide, d0, WALL), (d1, wide, '#54474a')):
        put(trim(across(planking(rng, a, c, 0, H, colour=colour), X0, 1)))
        put(across(backing(a - 0.1, c + 0.1 if c > 1 else c, -0.1, H + 0.1), X0, 1))
    put(across(planking(rng, d0, d1, DOOR['top'], H, colour=WALL), X0, 1))
    put(across(backing(d0, d1, -0.1, DOOR['sill']), X0, 1), across(backing(d0, d1, DOOR['top'], H + 0.1), X0, 1))
    for a, c in ((-wide + 0.2, d0 - 0.1), (d1 + 0.1, wide - 0.2)):
        for y in (0.07, H - 0.08):
            put(trim(across(rail(rng, a, c, y), X0, 1), 0.02))


def glazing(rng):
    """What holds the glass nose together: a brass rim all round it, and iron bars bent to the hull."""
    y0, y1 = BOW['y0'], BOW['y1']
    spot = lambda u, y, out=0.0: bow_spot(u, y, out, X1 + out, NOSE)
    ys = np.linspace(y0, y1, 9)
    us = np.concatenate([np.linspace(0, 1, 10), np.linspace(1, 2, 9)[1:], np.linspace(2, 3, 10)[1:]])
    for y, down in ((y0, -1), (y1, 1)):
        put(tube(np.array([spot(u, y) for u in us]), 0.042, 10, 0.5).paint('#9a6a2c', BRASS))
        # An iron band outside that, bolted down.
        put(tube(np.array([spot(u, y + down * 0.055) for u in us]), 0.03, 8, 0.5).paint('#2d2a30', IRON))
        for u in np.linspace(0.06, 2.94, 28):
            put(tube(np.array([spot(u, y, 0.02), spot(u, y, -0.056)]), 0.016, 6, 0.8).paint('#34323a', IRON))
    for u in (0, 3):
        put(tube(np.array([spot(u, y) for y in ys]), 0.042, 10, 0.5).paint('#9a6a2c', BRASS))
    for u in BARS:
        stout = u in (1, 2)
        put(tube(np.array([spot(u, y) for y in ys]), 0.05 if stout else 0.026, 10, 0.6).paint('#2d2a30', IRON))
        for y in (y0 + 0.02, y1 - 0.02):  # Collars where they meet the rim.
            up = 0.05 if y < 1 else -0.05
            put(tube(np.array([spot(u, y), spot(u, y + up)]), 0.075 if stout else 0.048, 10, 0.7).paint('#8a5d28', BRASS))


def frames():
    """Great ribs bent to the hull, with a beam and grown knees overhead."""
    rng = np.random.default_rng(22)
    for i, x in enumerate(FRAMES):
        for side in (-1, 1):
            u = x if side < 0 else -x
            post = board(H, 0.15, 0.24, rng, step=0.2, rough=0.009, bow=0.003, chips=0.5, wear_width=0.03, radius=0.02)
            post.turn('z', PI / 2).turn('y', -PI / 2).move(u, H / 2, 0.035).paint(BEAM, WOOD_FINISH, 0.12, rng)
            post.keep(post.flat_normals[:, 2] > -0.3)
            bits = [post, knee(rng, 0.62, 0.66, 0.16, top=H - 0.16, out=0.07).move(u, 0, 0)]
            for y in (0.3, 1.36):
                bits.append(upright(strap(0.27, 0.075, 0.012, rng, 2)).move(u, y, 0.111))
            put(on_hull(join(bits), side))
        reach = float(half(x, H - 0.1))
        put(beam_between(rng, (x, H - 0.09, -reach), (x, H - 0.09, reach), 0.2, 0.24))
    # Lighter beams the length of the room, passing over the frames.
    for z in (-1.35, 1.35):
        cut = [X0, *FRAMES[1:4], NOSE]
        for a, b in zip(cut, cut[1:]):
            put(beam_between(rng, (a, H - 0.05, z), (b, H - 0.05, z), 0.11, 0.15))
    # Hooks for the lanterns.
    for lamp in FIT['lanterns']:
        plate = strap(0.2, 0.08, 0.012, rng, 2).turn('x', PI).turn('y', 0.4)
        put(plate.move(lamp['x'], H - 0.001, lamp['z']))


def floors():
    rng = np.random.default_rng(23)
    wide = 4.2
    h = HOLE
    lay = lambda x0, x1, z0, z1: put(trim(flat_boards(rng, x0, x1, z0, z1, 0, FLOOR)))
    lay(X0, h['x0'], -wide, wide)
    lay(h['x0'], h['x1'], -wide, h['z0'])
    lay(h['x0'], h['x1'], h['z1'], wide)
    lay(h['x1'], 8.0, -wide, wide)
    lay(8.0, X1, -wide, wide)
    put(trim(flat_boards(rng, X0, X1, -wide, wide, H, '#52474a', 0.24, 0.4, (1.4, 3.2), 0.05, down=True, nails=False)))
    dark = lambda x0, x1, z0, z1, y: sheet([[(x0, y, z0), (x0, y, z1)], [(x1, y, z0), (x1, y, z1)]], [[(x0, z0), (x0, z1)], [(x1, z0), (x1, z1)]], flip=True).paint('#0a0709', (0, 1, 0))
    a, b, z = X0 - 0.1, X1 + 0.1, 4.3
    put(dark(a, h['x0'], -z, z, -0.055), dark(h['x1'], b, -z, z, -0.055))
    put(dark(h['x0'], h['x1'], -z, h['z0'], -0.055), dark(h['x0'], h['x1'], h['z1'], z, -0.055))
    put(dark(a, b, -z, z, H + 0.05).scale(1, -1, 1).move(0, 2 * H + 0.1, 0))
    # Boards laid athwart where the pilot stands, worn pale by boots.
    mat = flat_boards(rng, -0.95, 0.95, 0, 1.15, 0.035, '#a89472', 0.14, 0.24, (1.0, 1.9), 0.035)
    put(mat.turn('y', PI / 2).move(7.35, 0, 0))
    for z in (-0.82, 0.82):
        put(strap(1.15, 0.05, 0.008, rng, 5).move(7.92, 0.036, z))


def repairs():
    rng = np.random.default_rng(25)
    put(on_hull(patch(rng, 1.0, 0.22, 0.42).move(-8.2, 0.75, 0.02), 1))
    put(on_hull(patch(rng, 0.9, 0.2, -0.3, 2).move(8.35, 1.05, 0.02), -1))
    put(on_hull(patch(rng, 0.8, 0.2, -0.5).move(-4.95, 0.9, 0.02), 1))
    put(across(patch(rng, 0.9, 0.2, 0.35).move(-1.9, 1.5, 0), X0, 1))


def plumbing():
    rng = np.random.default_rng(26)
    copper, black = '#6d6a50', '#33323a'
    # Along the port side under the beams, then down to the pilot's feet.
    r = 0.055
    line = [(x, 1.98, -(float(half(x, 1.98)) - 0.17)) for x in np.linspace(X0 + 0.02, 9.6, 9)]
    put(tube(np.array(line), r, 14).paint(copper, COPPER))
    # Down the hull's own curve.
    down = [line[-1]] + [(9.6, y, -(float(half(9.6, y)) - 0.17)) for y in np.linspace(1.8, 0.1, 9)]
    put(tube(np.array(down), r, 14).paint(copper, COPPER))
    for i, p in enumerate(line):
        if i % 2 == 0 or i == len(line) - 1:
            put(tube(np.array([(p[0] - 0.03, *p[1:]), (p[0] + 0.03, *p[1:])]), r * 1.55, 14, 0.5).paint(copper, COPPER))
    thin = [(x, 2.12, float(half(x, 2.12)) - 0.12) for x in np.linspace(X0 + 0.02, 9.6, 9)]
    put(tube(np.array(thin), 0.03, 10).paint(black, IRON))
    # A gauge fed from the copper pipe, and one on the thin line.
    x = 7.75
    z = float(half(x, 1.6)) - 0.14
    put(pipe(rng, [(x, 1.98, -z), (x, 1.7, -z)], 0.016, black, IRON))
    put(gauge(0.12, 0.62).move(x, 1.6, -z + 0.03))
    x = 6.95
    z = float(half(x, 1.8)) - 0.13
    put(pipe(rng, [(x, 2.1, z), (x, 1.9, z)], 0.014, black, IRON))
    put(gauge(0.085, 0.3).turn('y', PI).move(x, 1.8, z - 0.03))
    prop('valve', 5, at=(5.0, 1.98, -(float(half(5.0, 1.98)) - 0.17 - r)), out=True)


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
    prop('wheel_stand', 7, at=(wheel['x'], 0, wheel['z']))
    table = next(b for b in BOXES if b['kind'] == 'tabletop')
    top, tx, tz = table['y1'], (table['x0'] + table['x1']) / 2, (table['z0'] + table['z1']) / 2
    prop('chart', 8, at=(tx + 0.1, top, tz - 0.03), turn=0.2)
    prop('candle', 9, at=(tx - 0.7, top, tz + 0.25))
    prop('mug', 10, at=(tx - 0.68, top, tz - 0.22), turn=2.2)
    prop('mug', 11, at=(tx + 0.72, top, tz + 0.28), turn=0.7)
    prop('plate', 12, at=(tx + 0.74, top, tz - 0.16))
    prop('bottle', 13, at=(tx - 0.42, top, tz + 0.33))
    prop('hammer', 14, at=(4.65, 0.55, -3.1), turn=0.6)
    prop('bottle', 15, at=(4.98, 0.8, 3.2))
    prop('pan', 16, at=(8.9, 0.8, 2.3), turn=0.5)
    prop('rope_coil', 17, at=(6.7, 0, -3.1))
    prop('rope_coil', 18, at=(10.45, 0, 1.0))
    prop('bucket', 19, at=(8.15, 0, 2.75), turn=1.0)
    prop('hanging_pots', 20, at=(6.5, H, 2.35))
    prop('swag', 21, at=(8.1, H - 0.13, 1.75), turn=0.12)
    prop('swag', 22, 1.5, 0.26, at=(6.4, H - 0.13, -1.9), turn=-0.1)


def fixtures():
    """What the crew has hung on the walls and leaned in the corners."""
    rng = np.random.default_rng(27)

    def ledge(side, x, y, length, seed, things):
        """A shelf on the hull with things along it."""
        z = float(half(x, y - 0.1)) - 0.05
        slope = math.atan2(float(half(x + 0.3, y) - half(x - 0.3, y)), 0.6)
        put(shelf(rng, length).turn('y', slope if side < 0 else PI - slope).move(x, y, side * z))
        for i, (name, off) in enumerate(things):
            prop(name, seed + i, at=(x + off, y, side * (float(half(x + off, y - 0.1)) - 0.16)), turn=i * 1.7)
    ledge(1, 6.45, 1.55, 1.1, 80, (('plate', -0.38), ('mug', -0.15), ('bottle', 0.06), ('mug', 0.24), ('bottle', 0.42)))
    ledge(-1, 8.2, 1.42, 0.85, 70, (('mug', -0.3), ('mug', -0.14), ('bottle', 0.08), ('bottle', 0.27)))
    # Either side of the way aft.
    put(across(shelf(rng, 0.95).move(-1.75, 1.42, 0), X0, 1))
    for i, (name, off) in enumerate((('bottle', -0.32), ('bottle', -0.16), ('candle', 0.04), ('mug', 0.24))):
        prop(name, 60 + i, at=(X0 + 0.1, 1.42, 1.75 - off), turn=i * 1.3)
    put(across(hung_coil(rng, 0.6, 0.32, 0.02).move(1.55, 1.72, 0), X0, 1))
    put(across(hung_coil(rng, 0.42, 0.24, 0.014).move(2.15, 1.6, 0), X0, 1))
    put(on_hull(hung_coil(rng, 0.42, 0.24, 0.014).move(9.3, 1.72, 0.02), -1))
    put(on_hull(hung_coil(rng, 0.5, 0.3, 0.018).move(-9.4, 1.75, 0.02), 1))
    put(pole(rng, (4.4, 0, 2.2), (4.27, 2.0, 2.4)), pole(rng, (4.42, 0, 2.05), (4.27, 1.9, 2.22), False))
    put(pole(rng, (7.05, 0, -3.0), (7.15, 1.95, -3.62)))
    prop('bucket', 90, at=(4.6, 0, 1.45), turn=2.0)
    prop('rope_coil', 91, at=(4.8, 1.3, 2.9))
    prop('mug', 93, at=(7.6, 0.85, -2.9), turn=2.6)
    prop('candle', 95, at=(8.25, 0.85, -2.68))
    # The sill of the great window has gathered things to look at.
    prop('candle', 96, at=(10.75, 0.0, -0.95))
    prop('bottle', 97, at=(10.8, 0.0, -0.72))
    prop('mug', 98, at=(10.7, 0.0, 0.62), turn=1.0)


def weather(s):
    """Soot and stains, laid over everything at once."""
    def stains(p):
        k = np.ones(len(p))
        side = half(p[:, 0], p[:, 1]) - np.abs(p[:, 2])
        for hole in FIT['portholes']:  # Rust and drips under every window.
            along, off = p[:, 0] - hole['x'], np.where(p[:, 2] * hole['z'] > 0, np.abs(side), 9)
            below = hole['y'] - hole['radius'] - p[:, 1]
            streak = np.clip(1 - np.abs(along) / hole['radius'], 0, 1) * np.clip(1 - below / 1.0, 0, 1) * (below > -0.1) * (off < 0.06)
            k -= 0.45 * streak * (0.7 + 0.3 * noise(along * 14, 8))
        for lamp in FIT['lanterns']:  # Soot above every flame.
            d = np.hypot(p[:, 0] - lamp['x'], p[:, 2] - lamp['z'])
            k -= 0.45 * np.clip(1 - d / 0.7, 0, 1) * (p[:, 1] > H - 0.25)
        k -= 0.16 * np.clip(1 - np.abs(p[:, 1] - 0.1) / 0.45, 0, 1) * ((side < 0.1) | (p[:, 0] < X0 + 0.1))
        return np.clip(k, 0.2, 1)
    return s.shade(stains)


for build in (walls, frames, floors, repairs, plumbing, clutter, fixtures):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
room = weather(join(parts))
SIZE = 2048 if bake.FAST else 4096
uv = bake.unwrap(room, SIZE)
# The sea's light through the glass nose: one lamp for the front of it, and one for each side.
NOSE_LIGHT = [{'x': X1, 'y': 1.2, 'z': 0, 'yaw': -PI / 2, 'tilt': 0, 'radius': 1.05}]
NOSE_LIGHT += [{**mount_at(10.4, 1.2, s), 'radius': 0.6} for s in (-1, 1)]
seen = bake.bake(room, uv, SIZE, {**FIT, 'portholes': FIT['portholes'] + NOSE_LIGHT}, 'public/textures/room-light.webp', glows)
seen |= room.mat[:, 1] > 0.99  # Blackness behind gaps stays.
print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
room.keep(seen)
uv = uv[seen]
glb.write_glb('public/models/room.glb.tmp', {'room': room, 'glow': join(glowing)}, {'room': np.stack([uv[..., 0], 1 - uv[..., 1]], -1)})
os.replace('public/models/room.glb.tmp', 'public/models/room.glb')
print('public/models/room.glb written')

if os.environ.get('GROTWORKS_LOOK'):
    # Pictures for judging: GROTWORKS_LOOK=/some/folder
    np.savez(os.path.join(os.environ['GROTWORKS_LOOK'], 'room.npz'), light=uv, **{f: getattr(room, f) for f in Shape.FIELDS})
