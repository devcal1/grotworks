"""One of the rooms behind the helm: hull, decks and everything fixed in them, with its light baked. Name the room."""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, glb, props_kit as kit
from grot.hull import (BEAM, aged, backing, beam_between, flange, flat_boards, gauge, hung_coil, knee, patch, pipe, planking, pole, porthole, rail,
                       shelf, upright)
from grot.round import HULL, Girth, across, half, mount_at, mounted, on_hull, radius, trim
from grot.shape import BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, board, bolt, join, lathe, noise, rgb, rivet, rope, sheet, smooth_path, strap, tube

PI = math.pi
NAME = sys.argv[-1]
with open(os.environ['GROTWORKS_LEVEL']) as f:
    SUB = json.load(f)['sub']
INDEX = next(i for i, r in enumerate(SUB['rooms']) if r['name'] == NAME)
ROOM = SUB['rooms'][INDEX]
X0, X1, LOW, HIGH = ROOM['x0'], ROOM['x1'], ROOM['floor'], ROOM['ceiling']
# The top deck has no ceiling but the hull itself.
OPEN = HIGH > HULL['axis'] + HULL['radius'] - 0.1
within = lambda p, y: X0 < p['x'] < X1 and LOW < y < HIGH + 0.2
LAMPS = [{**l, 'power': l.get('power', 15 if l['live'] else 5 if i < 3 else 6)} for i, l in enumerate(SUB['fittings']['lanterns']) if within(l, l['y'] - l['rope'])]
PORTS = [p for p in SUB['fittings']['portholes'] if within(p, p['y'])]
MID, TOP, THICK = 0.0, 2.5, 0.2
LEDGE = next(b['x0'] for b in SUB['boxes'] if b['kind'] == 'rail')
rng = np.random.default_rng(500 + INDEX * 37)

# Colours of the hull between one frame and the next, as different hands patched it, then floor and ceiling.
LOOKS = {
    'hold': (('#5b4f55', '#7d6c5c', '#4c5048', '#6a5a55'), '#9c8c74', '#52474a'),
    'engine': (('#51403d', '#6b4a3a', '#443c42', '#5c4438'), '#6d5a4c', '#41383a'),
    'lock': (('#4c5a60', '#5f665f', '#3f4e58', '#6b6357'), '#6c7068', '#454a50'),
    'stores': (('#6b5a45', '#7f6a4c', '#4f5741', '#5b4f49'), '#8a765c', '#4e4640'),
    'sonar': (('#43525a', '#5b5058', '#37494c', '#6a5a50'), '#6d6258', '#3f4448'),
    'loft': (('#7a5a48', '#6b4e48', '#8a6a4c', '#574c58'), '#93795c', '#5a4a48'),
}
RIBS = {
    'hold': [-1.98, -1.12, 2.82, 3.78], 'engine': [-9.18, -7.7, -6.1, -2.52], 'lock': [-1.98, 1.95, 2.48],
    'stores': [3.02, 6.15, 7.4, 8.48], 'sonar': [-7.48, -5.75, -2.52], 'loft': [-1.98, -0.95, 4.12, 5.3, 6.4, 7.28],
}[NAME]
# What little light has no source: colder below, warmer above.
AIR = {'hold': (0.04, 0.028, 0.055), 'engine': (0.055, 0.032, 0.05), 'lock': (0.012, 0.05, 0.075), 'stores': (0.045, 0.034, 0.05), 'sonar': (0.012, 0.045, 0.055), 'loft': (0.065, 0.038, 0.062)}[NAME]
WALLS, FLOOR, CEILING = LOOKS[NAME]
parts, glowing, glows, fires, ghosts = [], [], [], [], []


def put(*shapes):
    parts.extend(shapes)


def seeded(name, seed, *args, **more_):
    return getattr(kit, name)(np.random.default_rng(seed), *args, **more_)


def shine(shape, at, colour, candela):
    """Something that glows by itself, and the light it gives."""
    glowing.append(shape)
    glows.append((tuple(np.asarray(at, float)), colour, candela))


def candle(x, y, z, seed=9):
    put(seeded('candle', seed).move(x, y, z))
    shine(more.flame().move(x + 0.005, y + 0.093, z + 0.002), (x, y + 0.16, z), '#ff9a4a', 0.75)


def on_wall(s, x, facing, z, y):
    """Hang something, made facing +Z, on a wall across the sub."""
    return s.turn('y', facing * PI / 2).move(x, y, z)


def beside(s, x, y, side, out=0.0):
    """Hang or stand something upright against the hull."""
    slope = math.atan2(float(half(x + 0.2, y) - half(x - 0.2, y)), 0.4)
    return s.turn('y', slope if side < 0 else PI - slope).move(x, y, side * (float(half(x, y)) - out))


def flat_on(s, x, y, side, out=0.0):
    """Lay something flat against the hull, leaning with it."""
    return mounted(s, mount_at(x, y, side, out))


def ledge(x, y, side, length, things, seed):
    """A shelf on the hull with things along it. `things` are (maker, how far along)."""
    deep = 0.2
    # Where the hull closes in below, the shelf stands off it.
    back = float(min(half(x, y), half(x, y - 0.2))) - 0.02
    slope = math.atan2(float(half(x + 0.3, y) - half(x - 0.3, y)), 0.6)
    turn = slope if side < 0 else PI - slope
    put(shelf(rng, length, deep).turn('y', turn).move(x, y, side * back))
    for i, (make, off) in enumerate(things):
        spot = np.array([off * math.cos(turn) + 0.1 * math.sin(turn), 0, -off * math.sin(turn) + 0.1 * math.cos(turn)])
        at = spot + (x, y + 0.002, side * back)
        if make == 'candle':
            candle(*at, seed + i)
        else:
            made = make(np.random.default_rng(seed + i)) if callable(make) else seeded(make, seed + i)
            put(made.turn('y', turn).move(*at))


# --- the room itself --------------------------------------------------------------------------------

def hull():
    dark = '#0a0709'
    for part in ('over',) if OPEN else ('port', 'starboard'):
        girth = Girth(X0, X1, LOW, HIGH, part)
        holes = []
        for p in PORTS:
            side = -1 if p['z'] < 0 else 1
            if part == 'over' or (part == 'port') == (side < 0):
                holes.append((girth.u(p['x']), girth.v(p['x'], p['y'], side), p['radius']))
        cuts = sorted(girth.u(x) for x in [X0, *[r for r in RIBS if X0 + 0.5 < r < X1 - 0.5], X1])
        for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
            colour = WALLS[(i * 3 + (2 if part == 'starboard' else 0)) % len(WALLS)]
            put(girth.bend(planking(rng, a, b, 0, girth.long, [h for h in holes if a - 0.5 < h[0] < b + 0.5], colour)))
        us, vs = np.linspace(cuts[0] - 0.1, cuts[-1] + 0.1, 17), np.linspace(-0.1, girth.long + 0.1, max(7, int(girth.long / 0.35)))
        for u0, u1 in zip(us, us[1:]):
            for v0, v1 in zip(vs, vs[1:]):
                if not any(u0 < h[0] + h[2] and u1 > h[0] - h[2] and v0 < h[1] + h[2] and v1 > h[1] - h[2] for h in holes):
                    put(girth.bend(backing(u0, u1, v0, v1)))
        ends = [(0.08, 0.18), (girth.long - 0.08, 0.18)] + ([(girth.long * s, 0.14) for s in (0.3, 0.7)] if OPEN else [])
        for v, tall in ends:
            put(girth.bend(rail(rng, cuts[0], cuts[-1], v, tall, 0.045)))
        for x in RIBS:
            rib = board(girth.long, 0.16, 0.24, rng, step=0.2, rough=0.009, bow=0.0, chips=0.6, wear_width=0.03, radius=0.02)
            rib.turn('z', PI / 2).turn('y', -PI / 2).move(girth.u(x), girth.long / 2, 0.04).paint(BEAM, WOOD, 0.12, rng)
            rib.keep(rib.flat_normals[:, 2] > -0.3)
            bits = [rib]
            for v in np.arange(0.45, girth.long - 0.3, 1.15):
                bits.append(upright(strap(0.27, 0.075, 0.012, rng, 2)).move(girth.u(x), v, 0.121))
            put(girth.bend(join(bits)))
    for p in PORTS:
        put(mounted(porthole(rng, p['radius']), p))
    if not OPEN:
        holes = [o for o in SUB['openings'] if o['rooms'][0] == INDEX and o['y1'] > HIGH]
        for x in RIBS:
            for side in (-1, 1):
                if HIGH > 0 or abs(x) < 6:
                    put(on_hull(knee(rng, 0.6, 0.62, 0.15, top=HIGH - 0.16, out=0.08).move(x if side < 0 else -x, 0, 0), side))
            if not any(o['x0'] - 0.15 < x < o['x1'] + 0.15 for o in holes):
                reach = float(half(x, HIGH - 0.1))
                put(beam_between(rng, (x, HIGH - 0.09, -reach), (x, HIGH - 0.09, reach), 0.2, 0.22))
        # Lighter beams the length of the room, clear of the ladder's hole.
        for z in (-1.5, 1.5) if HIGH > 0 else (-1.75, 1.75):
            stops = [X0, *[r for r in RIBS if X0 + 0.5 < r < X1 - 0.5], X1]
            for a, b in zip(stops, stops[1:]):
                if not any(a < o['x1'] and b > o['x0'] and o['z0'] - 0.1 < z < o['z1'] + 0.1 for o in holes):
                    put(beam_between(rng, (a, HIGH - 0.05, z), (b, HIGH - 0.05, z), 0.11, 0.14))
    for lamp in LAMPS:
        put(strap(0.2, 0.08, 0.012, rng, 2).turn('x', PI).turn('y', 0.4).move(lamp['x'], lamp['y'] - 0.001, lamp['z']))
        if OPEN:  # Hung from a chain hook in the hull overhead.
            put(tube([(lamp['x'], lamp['y'], lamp['z']), (lamp['x'], 5.05, lamp['z'])], 0.012, 6).paint('#2b2a30', IRON))


def bulkheads():
    for x, out, tone in ((X0, 1, WALLS[0]), (X1, -1, WALLS[-1])):
        doors = sorted((h['y0'], h['y1']) for h in SUB['hatches'] if INDEX in h['rooms'] and min(abs(h['x0'] - x), abs(h['x1'] - x)) < 0.01)
        high = HULL['axis'] + float(radius(x)) if OPEN else HIGH
        wide = float(half(x, max(LOW, min(high, HULL['axis'])))) + 0.12
        bands, y = [], LOW
        for a, b in doors:
            bands += [(y, a, None), (a, b, 0.6)]
            y = b
        bands.append((y, high, None))
        for a, b, door in bands:
            for u0, u1 in ((-wide, -door), (door, wide)) if door else ((-wide, wide),):
                if b - a > 0.05 and u1 - u0 > 0.05:
                    if b - a > 0.15:
                        put(trim(across(planking(rng, u0, u1, a, b, colour=tone), x, out), 0.08))
                    put(trim(across(backing(u0 - (0.1 if u0 == -wide else 0), u1 + (0.1 if u1 == wide else 0), a - 0.05 * (a == LOW), b + 0.05 * (b == high)), x, out), 0.3))
        for y in [LOW + 0.08] + ([] if OPEN else [HIGH - 0.09]):
            reach = float(half(x, y)) - 0.05
            spans = ((-reach, -0.72), (0.72, reach)) if any(a < y + 0.2 and b > y - 0.2 for a, b in doors) else ((-reach, reach),)
            for a, b in spans:
                if b - a > 0.4:
                    put(trim(across(rail(rng, a, b, y), x, out), 0.03))


def deck(y, x0, x1, hole, colour, down=False):
    """Boards with their top, or their underside, at y, round at most one hole."""
    wide = 4.15
    def lay(a, b, z0, z1):
        if b - a < 0.02 or z1 - z0 < 0.02:
            return
        if down:
            put(trim(flat_boards(rng, a, b, z0, z1, y, colour, 0.24, 0.4, (1.4, 3.2), 0.05, down=True, nails=False)))
        else:
            put(trim(flat_boards(rng, a, b, z0, z1, y, colour)))
        s = sheet([[(a - 0.05, 0, z0), (a - 0.05, 0, z1)], [(b + 0.05, 0, z0), (b + 0.05, 0, z1)]], [[(a, z0), (a, z1)], [(b, z0), (b, z1)]], flip=True).paint('#0a0709', (0, 1, 0))
        put(flipped(s, y + 0.05) if down else s.move(0, y - 0.055, 0))
    if hole is None:
        return lay(x0, x1, -wide, wide)
    lay(x0, hole['x0'], -wide, wide)
    lay(hole['x0'], hole['x1'], -wide, hole['z0'])
    lay(hole['x0'], hole['x1'], hole['z1'], wide)
    lay(hole['x1'], x1, -wide, wide)


def flipped(s, y):
    """The same sheet seen from below."""
    for f in ('co', 'uv', 'tint', 'wear'):
        setattr(s, f, getattr(s, f)[:, ::-1])
    return s.move(0, y, 0)


def decks():
    hole = lambda end, y1: next((o for o in SUB['openings'] if o['rooms'][end] == INDEX and abs(o['y1'] - y1) < 0.01), None)
    deck(LOW, X0, X1, hole(1, LOW), FLOOR)
    if not OPEN:
        deck(HIGH, X0, X1, hole(0, HIGH + THICK), CEILING, down=True)
    if NAME != 'engine':
        return
    # The gallery, on its own legs.
    o = hole(1, MID)
    deck(MID, LEDGE, X1, o, '#8a705a')
    deck(MID - THICK, LEDGE, X1, o, CEILING, down=True)
    reach = float(half(LEDGE, MID - 0.1))
    put(beam_between(rng, (LEDGE, MID - THICK / 2, -reach), (LEDGE, MID - THICK / 2, reach), THICK + 0.06, 0.15))
    for z in (-2, 0.4, 2.55):
        put(beam_between(rng, (LEDGE + 0.1, LOW, z), (LEDGE + 0.1, MID - THICK, z), 0.16, 0.16, '#6b5647', 0.8))
        put(more.hoop(lambda v: np.full(np.shape(v), 0.115), LOW + 0.02, LOW + 0.14, 0.01, 4).turn('y', PI / 4).move(LEDGE + 0.1, 0, z))
    # A rail to lean on, wound with rope where hands go.
    end = float(half(LEDGE, 0.5)) - 0.05
    put(beam_between(rng, (LEDGE + 0.04, 0.665, -end), (LEDGE + 0.04, 0.665, end), 0.07, 0.11, '#96784f'), beam_between(rng, (LEDGE + 0.04, 0.34, -end), (LEDGE + 0.04, 0.34, end), 0.05, 0.07, '#6b5642'))
    for z in np.linspace(-end + 0.12, end - 0.12, 8):
        post = lathe([(0.045, 0), (0.045, 0.1), (0.028, 0.15), (0.04, 0.28), (0.046, 0.4), (0.026, 0.52), (0.04, 0.57), (0.04, 0.64)], 10).paint('#7a5136', WOOD, 0.2, rng)
        put(post.move(LEDGE + 0.04, 0, z))
    for z in (-1.4, 0.9):
        t = np.linspace(0, 9 * 2 * PI, 9 * 8)
        put(rope(np.column_stack([LEDGE + 0.04 + np.cos(t) * 0.075, 0.665 + np.sin(t) * 0.052, z + t * 0.0052]), 0.015, step=1.8))


def plumbing(high):
    """A copper pipe to port and a black one to starboard, with a flange now and then."""
    copper, black = '#7a5f42', '#33323a'
    for side, r, y, off, colour, mat in ((-1, 0.055, high, 0.19, copper, COPPER), (1, 0.034, high + 0.1, 0.16, black, IRON)):
        xs = np.linspace(X0 + 0.02, X1 - 0.02, 10)
        line = np.array([(x, y, side * (float(half(x, y)) - off)) for x in xs])
        put(tube(line, r, 12).paint(colour, mat))
        for i in range(1, 9, 2):
            d = line[i + 1] - line[i - 1]
            put(tube(np.array([line[i] - d * 0.035 / np.linalg.norm(d), line[i] + d * 0.035 / np.linalg.norm(d)]), r * 1.55, 12, 0.5).paint(colour, mat))


# --- what is in each ---------------------------------------------------------------------------------

bottle, mug, bucket, pan = 'bottle', 'mug', 'bucket', 'pan'
jar = lambda r: more.jar(r, r.uniform(0.045, 0.065), r.uniform(0.13, 0.2))
books = lambda n: (lambda r: more.books(r, n))


def pumps():
    for b in SUB['boxes']:
        x, z = (b['x0'] + b['x1']) / 2, (b['z0'] + b['z1']) / 2
        if b['kind'] != 'pump' or not (X0 < x < X1 and abs(b['y0'] - LOW) < 0.1):
            continue
        put(more.pump(rng, b['y1'] - b['y0']).move(x, b['y0'], z))
        if LOW < -1:
            put(pipe(rng, [(x, LOW + 0.5, z), (x + 0.1, LOW + 0.5, z - 0.42), (x + 0.1, MID - THICK, z - 0.42)], 0.05, '#7a5f42', COPPER, joints=[((x + 0.1, LOW + 1.4, z - 0.42), 'y')]))
        else:
            put(pipe(rng, [(x, 0.5, z), (x - 0.42, 0.5, z), (x - 0.42, 0, z)], 0.05, '#7a5f42', COPPER, joints=[((x - 0.42, 0.12, z), 'y')]))


def hold():
    pumps()
    plumbing(HIGH - 0.3)
    # Nets and canvas slung under the beams, full of what the sea gave up.
    put(more.net(np.random.default_rng(3), 2.6, 0.42, 1.2, 5).move(0.8, HIGH - 0.12, -2.55), more.net(np.random.default_rng(5), 1.9, 0.36, 1.0, 4).turn('y', 0.2).move(0.75, HIGH - 0.12, 2.6))
    put(seeded('swag', 31, 1.5, 0.3, 0.8).turn('y', PI / 2).move(-1.55, HIGH - 0.14, -1.9), seeded('swag', 33, 1.4, 0.24, 0.6).turn('y', PI / 2 + 0.1).move(3.3, HIGH - 0.14, -2.6))
    put(more.tackle(rng, 0.62).move(3.0, HIGH - 0.02, -1.45), more.tackle(rng, 0.7).turn('y', 1).move(2.75, HIGH - 0.02, 2.25))
    # A rail for the tackle to run along.
    put(beam_between(rng, (2.75, HIGH - 0.03, -2.4), (2.75, HIGH - 0.03, 2.9), 0.09, 0.1, '#3a3840'))
    ledge(-1.55, 1.62, -1, 0.75, ((bottle, -0.25), (jar, -0.08), ('candle', 0.1), (mug, 0.27)), 210)
    ledge(3.3, 1.62, -1, 0.7, ((jar, -0.24), (bottle, -0.06), (jar, 0.1), (jar, 0.25)), 220)
    put(on_wall(more.tools(rng, 0.95, 0.6), X0, 1, 2.68, 1.42))
    put(on_wall(more.poster(rng, 0.44, 0.58, 1), X1, -1, -2.95, 1.42))
    put(beside(hung_coil(rng, 0.55, 0.3, 0.02), 2.02, 1.9, 1, 0.02), beside(hung_coil(rng, 0.5, 0.26, 0.017), 1.75, 1.95, -1, 0.02))
    for x, side, tall in ((-1.7, -1, 0.55), (-1.35, -1, 0.42), (3.55, -1, 0.5), (-1.75, 1, 0.5)):
        put(more.sack(rng, tall).move(x, 0, side * (float(half(x, 0.2)) - 0.3)))
    for x, side in ((2.75, -1), (0.6, 1), (-0.5, -1)):
        put(seeded('rope_coil', 40 + int(x * 10)).move(x, 0, side * (float(half(x, 0.1)) - 0.34)))
    put(seeded('crate', 61, 0.55, 0.5, 0.5).turn('y', 0.15).move(-1.55, 0, 3.35), seeded('crate', 62, 0.4, 0.34, 0.36).turn('y', -0.3).move(-1.5, 0.52, 3.38))
    candle(-1.42, 0.88, 3.36, 12)
    put(pole(rng, (3.72, 0, -3.35), (3.84, 2.05, -3.2)), pole(rng, (3.7, 0, -3.5), (3.84, 1.9, -3.42)))
    for x, y, side, a in ((-0.2, 1.88, 1, 0.3), (1.2, 1.9, -1, -0.2)):
        put(flat_on(patch(rng, 0.8, 0.18, a), x, y, side, 0.02))
    put(more.puddle(rng, 0.3, '#16181a').move(0.2, 0.003, 1.6))


def engine_room():
    pumps()
    b = {k: next(q for q in SUB['boxes'] if q['kind'] == k) for k in ('engine', 'boiler', 'firebox')}
    size = lambda q: (q['x1'] - q['x0'], q['y1'] - q['y0'], q['z1'] - q['z0'], (q['x0'] + q['x1']) / 2, (q['z0'] + q['z1']) / 2)
    w, h, d, x, z = size(b['boiler'])
    put(more.boiler(rng, w, h).turn('y', PI / 2).move(x, LOW, z))
    top = b['boiler']['y1']
    # Up through the deck, with a collar of rust.
    put(lathe([(0.24, 0), (0.24, 0.04), (0.17, 0.09), (0.165, 0.9), (0.2, 0.91), (0.2, 0.99), (0.165, 1.0), (0.165, HIGH - top - 0.12), (0.26, HIGH - top - 0.1), (0.26, HIGH - top)], 22).paint('#3a3337', IRON).move(x, top - 0.02, z))
    w, h, d, x, z = size(b['engine'])
    put(more.engine(rng, w, d, h).move(x, LOW, z))
    w, h, d, fx, fz = size(b['firebox'])
    put(more.firebox(rng, d, h, w).turn('y', PI / 2).move(fx, LOW, fz))
    flue = [(fx - 0.2, LOW + 0.84, fz), (-6.4, LOW + 0.86, fz - 0.02), (-7.5, LOW + 0.9, fz + 0.1), (-7.95, LOW + 0.92, fz + 0.55)]
    put(tube(smooth_path(flue, 0.2), 0.115, 16, 0.15).paint('#3f3a40', IRON))
    for q in (-5.2, -6.0, -6.8):
        put(tube([(q - 0.04, LOW + 0.85, fz - 0.01), (q + 0.04, LOW + 0.85, fz - 0.01)], 0.15, 16, 0.6).paint('#2b2a30', IRON))
        put(tube([(q, LOW, fz), (q, LOW + 0.78, fz)], 0.022, 7, 0.4).paint('#2b2a30', IRON))
    put(more.coal(rng, 1.15, 0.6, 0.36, 110).move(-3.62, LOW, -1.72))
    shovel = [tube([(0, 0, 0), (0.05, 0.95, -0.12)], 0.017, 8, 0.4).paint('#96784f', WOOD), tube([(-0.02, 0.95, -0.12), (0.12, 0.95, -0.12)], 0.017, 8, 0.6).paint('#96784f', WOOD)]
    put(join(shovel).move(-3.2, LOW + 0.05, -1.55))
    fires.append(((b['firebox']['x1'] + 0.12, LOW + 0.62, fz), 9.0))
    fires.append(((b['boiler']['x1'] + 0.12, LOW + 0.52, 0), 3.2))
    # The steam main: out of the boiler's shoulder, along the hull and forward under the gallery.
    lag, copper, red = '#9a8c74', '#96502c', '#8c3324'
    put(pipe(rng, [(-8.1, 0.2, 0.3), (-8.1, 0.95, 0.75), (-8.0, 1.0, 2.6), (-4.6, 1.75, 3.3), (-2.45, 1.8, 3.45)], 0.1, lag, CLOTH))
    for q, y, v in ((-7.2, 1.18, 2.78), (-6.3, 1.37, 2.96), (-5.4, 1.57, 3.13), (-3.6, 1.77, 3.36)):
        put(tube([(q - 0.03, y, v), (q + 0.03, y + 0.01, v + 0.01)], 0.112, 14, 0.5).paint('#a8742f', BRASS))
    # A bank of pipes up the starboard side aft, every one with a wheel on it.
    for i, (y, r, colour, mat) in enumerate(((-1.35, 0.05, copper, COPPER), (-1.08, 0.036, '#4c5f55', more.ENAMEL), (-0.84, 0.06, '#7a5f42', COPPER), (-0.56, 0.03, red, more.ENAMEL), (-0.34, 0.045, '#33323a', IRON))):
        line = [(q, y, float(half(q, y)) - 0.17) for q in np.linspace(-9.2, -5.6, 8)]
        if i % 2 == 0:
            line += [(-5.3, y + 0.25, float(half(-5.3, y + 0.25)) - 0.17), (-5.3, 0.55 + i * 0.1, float(half(-5.3, 0.55)) - 0.17)]
        put(tube(smooth_path(line, 0.16), r, 12).paint(colour, mat))
        q = -8.6 + i * 0.62
        put(flat_on(more.valve_wheel(0.085 if i % 2 else 0.11, [red, '#b98532', '#3f6f66'][i % 3]), q, y, 1, 0.17 + r))
        q = -6.35 - (i % 2) * 0.4
        put(flat_on(gauge(0.085, 0.25 + i * 0.13), q, y + 0.13, 1, 0.27))
    # Port: copper risers past the turning gears, which the game draws.
    for q, r, colour, mat in ((-8.7, 0.07, copper, COPPER), (-8.45, 0.045, '#7a5f42', COPPER), (-5.7, 0.05, '#33323a', IRON), (-5.52, 0.035, copper, COPPER)):
        put(tube(np.array([(q, y, -(float(half(q, y)) - 0.15)) for y in np.linspace(LOW + 0.3, 2.2, 13)]), r, 12).paint(colour, mat))
        for y in (-1.6, -0.2, 1.2):
            put(tube(np.array([(q, y - 0.03, -(float(half(q, y)) - 0.15)), (q, y + 0.03, -(float(half(q, y + 0.06)) - 0.15))]), r * 1.6, 12, 0.6).paint(colour, mat))
    # Aft wall: the great dials nobody can read, tools, and an oil shelf.
    for v, y, r, a in ((-0.95, 0.55, 0.26, 0.62), (-1.55, 0.2, 0.17, 0.3), (0.95, 0.62, 0.2, 0.8), (1.42, 0.15, 0.14, 0.45)):
        put(on_wall(gauge(r, a), X0, 1, v, y).move(0.06, 0, 0))
        put(tube(smooth_path([(X0 + 0.05, y - r, v), (X0 + 0.07, y - r - 0.4, v * 0.9), (X0 + 0.06, LOW + 0.7, v * 0.75)], 0.1), 0.018, 7).paint('#96502c', COPPER))
    put(on_wall(more.tools(rng, 1.1, 0.62), X0, 1, 1.15, -0.8))
    put(on_wall(shelf(rng, 0.9), X0, 1, -1.2, -0.95))
    for i, v in enumerate((-1.52, -1.3, -1.08, -0.9)):
        put((seeded('bottle', 81 + i) if i % 2 else more.jar(rng)).move(X0 + 0.1, -0.95, v))
    # Overhead: a chain hoist, and a duct that has never been cleaned.
    put(more.tackle(rng, 1.5).move(-6.6, HIGH - 0.02, 0.35), more.chain((-5.0, HIGH, -1.1), (-5.0, HIGH - 0.8, -1.1), 0.035), more.chain((-7.1, HIGH, 1.6), (-7.05, HIGH - 1.1, 1.62), 0.03))
    duct = np.array([(q, 1.95, -1.95) for q in np.linspace(-9.2, -2.5, 9)])
    put(tube(duct, 0.17, 18, 0.05).paint('#4c4248', IRON))
    for p in duct[1:-1]:
        put(tube([p - (0.03, 0, 0), p + (0.03, 0, 0)], 0.185, 18, 0.7).paint('#2f2c33', IRON), tube([p + (0, 0.17, 0), (p[0], HIGH, p[2])], 0.014, 6).paint('#2b2a30', IRON))
    # The gallery: buckets of sand, a bench of oily things against the hull, and orders nobody reads.
    put(on_wall(more.poster(rng, 0.4, 0.52, 0), X1, -1, -1.55, 1.3), on_wall(hung_coil(rng, 0.6, 0.3, 0.02), X1, -1, 2.35, 1.6))
    for v in (-2.6, -2.95):
        put(seeded('bucket', 90 + int(v * 10)).move(X1 - 0.3, MID, v))
    put(seeded('swag', 95, 1.5, 0.3, 0.7).move(-3.4, HIGH - 0.14, -2.2))
    put(more.sack(rng, 0.5, '#5c5046').move(-8.7, LOW, -1.15), more.sack(rng, 0.42, '#6b5a48').move(-8.95, LOW, 1.05))
    put(more.puddle(rng, 0.5, '#0d0b10').move(-5.4, LOW + 0.003, 1.15), more.puddle(rng, 0.32, '#0d0b10').move(-3.4, LOW + 0.003, 0.6))
    put(seeded('hammer', 99).move(-4.4, LOW, 1.45), seeded('bucket', 100).move(-6.6, LOW, 1.35))
    put(flat_on(patch(rng, 1.0, 0.22, 0.3), -6.9, 0.7, 1, 0.02), flat_on(patch(rng, 0.9, 0.2, -0.35, 2), -7.1, 1.35, -1, 0.02))


def lock():
    r = next(b for b in SUB['boxes'] if b['kind'] == 'rack')
    x0, x1, top = r['x0'], r['x1'], r['y1']
    # Where the suits hang: a backboard, posts, and a shelf of helmets that did not bring anyone home.
    put(across(planking(rng, r['z0'] + 0.06, r['z1'] - 0.06, LOW + 0.34, top - 0.1, colour='#6f5b48'), x0 + 0.09, 1))
    for z in (r['z0'] + 0.06, 0, r['z1'] - 0.06):
        put(beam_between(rng, (x0 + 0.12, LOW, z), (x0 + 0.12, top + 0.04, z), 0.12, 0.12))
    put(board(r['z1'] - r['z0'] + 0.1, 0.05, 0.3, rng, chips=0.8).turn('y', PI / 2).paint('#8a7050', WOOD, 0.1, rng).move((x0 + x1) / 2, top, 0))
    put(board(r['z1'] - r['z0'], 0.06, 0.26, rng, chips=0.8).turn('y', PI / 2).paint('#6b5a48', WOOD, 0.1, rng).move((x0 + x1) / 2, LOW + 0.26, 0))
    put(more.helmet(rng).turn('y', PI / 2 + 0.3).move((x0 + x1) / 2, top + 0.025, 0.02), more.jar(rng).move(-1.95, top + 0.025, 0.45), seeded('mug', 3).move(-1.93, top + 0.025, -0.42))
    # The hold's pump draws through here.
    put(pipe(rng, [(-1.62, LOW, 1.95), (-1.62, MID, 1.95)], 0.06, '#7a5f42', COPPER, joints=[((-1.62, LOW + 0.14, 1.95), 'y'), ((-1.62, -0.7, 1.95), 'y')]))
    plumbing(HIGH - 0.3)
    # Hoses, air flasks and floats.
    for i, (x, tone) in enumerate(((1.75, '#8c3324'), (1.98, '#4c5f55'), (2.22, '#a8742f'))):
        y, z = LOW, -(float(half(x, LOW)) - 0.16)
        flask = lathe([(0.075, 0), (0.09, 0.02), (0.09, 0.62), (0.075, 0.7), (0.035, 0.75), (0.03, 0.8), (0.045, 0.805), (0.045, 0.83), (1e-4, 0.84)], 16).paint(tone, more.ENAMEL)
        put(join(flask, more.hoop(lambda v: np.full(np.shape(v), 0.09), 0.15, 0.2, 0.008, 16), more.hoop(lambda v: np.full(np.shape(v), 0.09), 0.5, 0.55, 0.008, 16)).move(x, y, z))
    for x, y, side in ((-1.55, -1.05, -1), (0.4, -1.0, 1), (2.1, -1.25, 1)):
        t = np.linspace(0, 5.5 * 2 * PI, 80)
        coil = tube(np.column_stack([np.cos(t) * (0.2 + 0.02 * np.sin(t * 0.7)), np.sin(t) * 0.24 - 0.2, 0.05 + t * 0.0045]), 0.021, 8, 0.1).paint(['#2c2a30', '#7a3f2a', '#2f4d47'][side + 1 if x < 2 else 1], (0, 0.45, 1))
        put(flat_on(coil, x, y, side, 0.03))
    put(more.net(np.random.default_rng(8), 2.0, 0.3, 0.9, 5).move(0.5, HIGH - 0.13, 2.4), more.net(np.random.default_rng(9), 1.7, 0.3, 0.8, 3).move(1.1, HIGH - 0.13, -2.5))
    put(more.chain((0.35, HIGH, -0.8), (0.35, HIGH - 0.5, -0.8), 0.03), more.tackle(rng, 0.55).move(1.9, HIGH - 0.02, 0.9))
    ledge(-0.35, -0.85, -1, 0.9, ((jar, -0.33), (bottle, -0.12), (more.helmet, 0.2)), 260)
    ledge(1.3, -0.8, 1, 0.7, ((mug, -0.25), ('candle', -0.02), (jar, 0.2)), 270)
    # Barnacles have come in with the water, and weed.
    for x, y, side, w in ((-1.2, -2.42, -1, 0.7), (0.9, -2.45, -1, 0.9), (-0.3, -2.42, 1, 0.9), (1.9, -2.2, 1, 0.6), (2.2, -1.75, -1, 0.5), (-1.7, -1.9, 1, 0.45)):
        put(flat_on(more.barnacles(rng, w, 0.3, 34), x, y, side, 0.012))
    # The sea shines up through the pot's hatch.
    glows.append(((0.05, LOW + 0.3, 0.1), '#35d8c8', 0.7))
    glows.append(((-0.75, LOW + 0.25, -0.85), '#35d8c8', 0.6))
    # A ring of iron let into the deck round the pot, and what drips off everyone who comes back.
    put(lathe([(0.6, 0.0), (0.6, 0.012), (0.74, 0.012), (0.75, 0.0)], 40).paint('#34333b', IRON).move(-0.75, LOW, 0))
    for i in range(16):
        a = i / 16 * 2 * PI
        put(bolt(0.018).move(-0.75 + math.cos(a) * 0.68, LOW + 0.012, math.sin(a) * 0.68))
    for x, z, r_ in ((0.25, 0.55, 0.5), (1.5, -0.4, 0.4), (-1.2, -1.2, 0.35), (0.6, -1.1, 0.3)):
        put(more.puddle(rng, r_, '#15262b').move(x, LOW + 0.004, z))
    put(seeded('rope_coil', 45).move(1.0, LOW, -1.72), seeded('bucket', 46).move(1.35, LOW, 1.72))
    put(on_wall(more.poster(rng, 0.36, 0.46, 1), X1, -1, 2.3, -0.95))
    put(flat_on(patch(rng, 0.9, 0.2, 0.3), 0.9, -1.2, -1, 0.02))


def stores():
    plumbing(HIGH - 0.24)
    # Shelves up both sides, where no leak springs.
    ledge(3.75, -0.95, -1, 1.1, ((jar, -0.42), (jar, -0.28), (bottle, -0.12), (jar, 0.04), (jar, 0.2), (jar, 0.38)), 300)
    ledge(5.2, -1.0, -1, 1.2, ((bottle, -0.45), (jar, -0.28), (mug, -0.1), (mug, 0.06), (jar, 0.24), (bottle, 0.42)), 310)
    ledge(6.8, -1.05, -1, 0.9, ((jar, -0.3), ('candle', -0.08), (jar, 0.14), (jar, 0.3)), 320)
    ledge(3.75, -1.0, 1, 1.1, ((jar, -0.4), (books(5), -0.12), (jar, 0.18), (jar, 0.36)), 330)
    ledge(5.2, -0.95, 1, 1.2, ((jar, -0.45), (jar, -0.3), (bottle, -0.14), ('candle', 0.06), (jar, 0.24), (jar, 0.4)), 340)
    ledge(6.8, -1.1, 1, 0.9, ((bottle, -0.3), (jar, -0.1), (jar, 0.08), (bottle, 0.26)), 350)
    ledge(3.75, -1.5, 1, 1.0, ((jar, -0.35), (bottle, -0.15), (jar, 0.05), (pan, 0.3)), 360)
    # Everything that can hang, hangs.
    for z, a, b in ((-1.95, 3.2, 8.0), (1.25, 3.2, 8.2)):
        put(tube([(a, HIGH - 0.16, z), (b, HIGH - 0.16, z)], 0.014, 7, 0.4).paint('#2b2a30', IRON))
        for x in np.arange(a + 0.3, b, 1.1):
            put(tube([(x, HIGH, z), (x, HIGH - 0.16, z)], 0.01, 6).paint('#2b2a30', IRON))
    for x, z, what in ((3.5, 1.25, 'ham'), (3.85, 1.25, 'onions'), (4.25, 1.25, 'fish'), (5.15, 1.25, 'ham'), (5.5, 1.25, 'ham'), (6.0, 1.25, 'onions'), (6.5, 1.25, 'fish'), (7.2, 1.25, 'ham'),
                       (3.6, -1.95, 'fish'), (4.1, -1.95, 'onions'), (4.6, -1.95, 'ham'), (6.6, -1.95, 'onions'), (7.0, -1.95, 'fish'), (7.4, -1.95, 'ham')):
        put((more.ham(rng, rng.uniform(0.34, 0.46)) if what == 'ham' else more.strung(rng, what, 8, rng.uniform(0.5, 0.68))).move(x, HIGH - 0.16, z))
    # Casks in their rack across the bow end, and sacks heaped where the floor runs out.
    casks = lambda r: kit.barrel(r, 0.44, 0.6, 'banded')
    put(more.cask_rack(rng, casks).turn('y', -PI / 2).move(8.05, LOW + 0.28, 0), more.cask_rack(rng, casks).turn('y', -PI / 2).move(8.12, LOW + 0.86, 0))
    put(kit.barrel(rng, 0.5, 0.62, 'roped').turn('x', PI / 2).turn('y', -PI / 2).move(8.4, LOW + 1.72, 0.0))
    for x, side, tall in ((6.0, 1, 0.52), (6.35, 1, 0.44), (6.3, -1, 0.55), (6.65, -1, 0.42), (4.95, -1, 0.42), (3.2, -1, 0.46)):
        z = side * max(0.35, float(half(x, LOW + 0.1)) - 0.24)
        put(more.sack(rng, tall, ['#9a8461', '#8d7350', '#a5916c'][int(tall * 100) % 3]).move(x, LOW, z))
    put(seeded('barrel', 72, 0.42, 0.55, 'mended').move(5.9, LOW, 1.55))
    put(seeded('rope_coil', 73).move(3.25, LOW, 1.55))
    # To port of the door. The game hangs the rack of parts on the other side.
    put(on_wall(more.poster(rng, 0.4, 0.5, 0), X0, 1, -1.95, -1.2), on_wall(hung_coil(rng, 0.5, 0.26, 0.018), X0, 1, -0.98, -0.62))
    put(seeded('swag', 75, 1.3, 0.24, 0.7).move(7.3, HIGH - 0.13, 0))
    put(flat_on(patch(rng, 0.8, 0.2, -0.3), 6.0, -0.6, -1, 0.02))


def sonar():
    c = next(b for b in SUB['boxes'] if b['kind'] == 'console')
    x0, x1, z0, z1, top = c['x0'], c['x1'], c['z0'], c['z1'], c['y1']
    # The cabinet: panelled front, brass corners, drawers, and a sloping desk.
    put(board(z1 - z0 + 0.12, 0.06, x1 - x0 + 0.04, rng, chips=0.7).turn('y', PI / 2).paint('#7d5636', WOOD, 0.05, rng).move((x0 + x1) / 2, top - 0.03, 0))
    put(across(planking(rng, z0, z1, LOW + 0.06, top - 0.05, colour='#5b4334'), x1 - 0.05, 1))
    for z in (z0, z1):
        put(board(top - LOW - 0.05, 0.05, x1 - x0 - 0.08, rng).turn('z', PI / 2).turn('y', PI / 2).paint('#5b4334', WOOD, 0.1, rng).move((x0 + x1) / 2 - 0.02, (LOW + top) / 2, z))
        put(beam_between(rng, (x1 - 0.03, LOW, z), (x1 - 0.03, top - 0.05, z), 0.08, 0.08))
    for z, y in ((-0.58, 0.24), (0.58, 0.24), (-0.58, 0.56), (0.58, 0.56)):
        put(on_wall(upright(board(0.4, 0.035, 0.24, rng, chips=0.4)).paint('#75523a', WOOD, 0.1, rng), x1 - 0.03, 1, z, LOW + y))
        put(on_wall(more.ringed(0.035, 0.008, '#a8742f', BRASS), x1, 1, z, LOW + y - 0.02))
    # The case for the glass, which the game draws at x0 + 0.41.
    y, r = top + 0.42, 0.34
    put(lathe([(r + 0.13, -0.2), (r + 0.13, 0.02), (r + 0.1, 0.06), (r + 0.09, 0.16), (r + 0.075, 0.19), (r + 0.03, 0.2), (r + 0.005, 0.18), (r + 0.002, 0.14)], 40).paint('#a8742f', BRASS).turn('z', -PI / 2).move(x0 + 0.22, y, 0))
    for i in range(12):
        a = (i + 0.5) / 12 * 2 * PI
        put(bolt(0.017).turn('z', -PI / 2).move(x0 + 0.27, y + math.cos(a) * (r + 0.105), math.sin(a) * (r + 0.105)))
    # A carved board behind the dials, arching over them.
    for i, z in enumerate(np.linspace(-1.05, 1.05, 8)):
        tall = 0.98 - 0.32 * abs(z) ** 1.6
        put(board(tall, 0.05, 0.285, rng, chips=0.7).turn('z', PI / 2).paint('#5b4334', WOOD, 0.22, rng).move(x0 - 0.02, top + tall / 2 - 0.02, z))
    # Tubes of cold light either side, wired to the glass.
    for s in (-1, 1):
        for k, tall in enumerate((0.3, 0.22, 0.15)):
            x, z = x0 + 0.36, s * (0.46 + k * 0.085)
            put(lathe([(0.036, 0), (0.036, 0.03), (0.028, 0.04), (1e-4, 0.042)], 12).paint('#a8742f', BRASS).move(x, top, z))
            put(lathe([(0.03, tall + 0.03), (0.032, tall + 0.05), (0.012, tall + 0.075), (1e-4, tall + 0.078)], 12).paint('#a8742f', BRASS).move(x, top, z))
            shine(lathe([(1e-4, 0.04), (0.024, 0.042), (0.026, tall * 0.5), (0.024, tall + 0.03), (1e-4, tall + 0.032)], 10, wear=np.zeros(5)).paint((0.08, 0.85, 0.62), CLAY).move(x, top, z), (x + 0.07, top + 0.14, z), '#3fffc8', 0.45)
        put(more.horn(rng, 0.44, 0.19).turn('x', -0.12).turn('y', PI / 2 - s * 0.45).move(x0 + 0.02, top + 1.12, s * 0.62))
        # Cables sagging away to the hull.
        for k in range(3):
            put(tube(smooth_path([(x0 - 0.02, top + 0.2 + k * 0.2, s * 0.9), (x0 - 0.1, top + 0.1 + k * 0.16, s * (1.35 + k * 0.1)), (x0 - 0.25, top + 0.55 + k * 0.2, s * 2.1), (X0 + 0.15, top + 0.9 + k * 0.2, s * 1.2)], 0.12), 0.014 + 0.004 * k, 6).paint(['#26242b', '#5a2f28', '#2f4d47'][k], CLOTH))
    # The glass itself lights the operator's face.
    glows.append(((x0 + 0.62, y, 0), '#3df5c0', 2.6))
    # Behind the seat: rug, charts, books, and the world.
    put(more.rug(rng, 1.9, 1.35, ['#6d2a24', '#6d2a24', '#b08a4a', '#2f4d50', '#2f4d50', '#b08a4a']).turn('y', PI / 2 + 0.06).move(-4.75, LOW, 0.05))
    ledge(-6.6, 3.45, -1, 0.95, ((books(6), -0.2), (jar, 0.12), ('candle', 0.32)), 400)
    ledge(-6.6, 3.45, 1, 0.95, ((books(7), 0.15), (jar, -0.2), (bottle, -0.36)), 410)
    put(more.trunk(rng, 0.66, 0.34, 0.4).move(-3.0, LOW, -2.75), more.globe(rng).move(-3.02, LOW + 0.5, -2.74))
    put(more.trunk(rng, 0.7, 0.36, 0.42).turn('y', PI).move(-5.9, LOW, 2.8), more.books(rng, 4).turn('z', PI / 2).move(-5.8, LOW + 0.55, 2.8))
    candle(-6.1, LOW + 0.5, 2.78, 13)
    put(on_wall(more.poster(rng, 0.62, 0.8, 2), X1, -1, 1.35, 3.75), on_wall(more.poster(rng, 0.42, 0.54, 1), X1, -1, 2.05, 3.5), on_wall(more.poster(rng, 0.4, 0.5, 2), X1, -1, -1.35, 3.7))
    # Rolled charts in a bucket.
    put(seeded('bucket', 47).move(-6.95, LOW, 1.55))
    for i in range(6):
        a = i / 6 * 2 * PI
        put(tube([(-6.95 + math.cos(a) * 0.05, LOW + 0.05, 1.55 + math.sin(a) * 0.05), (-6.95 + math.cos(a) * 0.12, LOW + 0.55 + 0.1 * math.sin(i * 5), 1.55 + math.sin(a) * 0.12)], 0.024, 8, 0.4).paint(['#cdb88a', '#b9a67c', '#d8c9a0'][i % 3], CLOTH))
    # Overhead, a string of glass floats and a curtain against the light from the loft.
    put(more.net(np.random.default_rng(12), 2.0, 0.34, 0.8, 6).turn('y', 0.1).move(-4.3, 4.72, -1.05))
    for z, w in ((-0.98, 0.5), (0.98, 0.5)):
        put(on_wall(more.cloth(rng, w, 1.9, '#5a2438', ['#5a2438', '#4a1c30'], 2.0, torn=0.08), X1 - 0.07, -1, z, LOW + 2.05))
    put(tube([(X1 - 0.08, LOW + 2.06, -1.35), (X1 - 0.08, LOW + 2.06, 1.35)], 0.016, 8, 0.4).paint('#a8742f', BRASS))
    put(flat_on(patch(rng, 0.9, 0.2, 0.2), -4.2, 4.2, 1, 0.02))
    pipes_over(4.35)


def pipes_over(y):
    for side, r, colour, mat in ((-1, 0.045, '#7a5f42', COPPER), (1, 0.03, '#33323a', IRON)):
        line = np.array([(x, y, side * (float(half(x, y)) - 0.16)) for x in np.linspace(X0 + 0.02, X1 - 0.02, 12)])
        put(tube(line, r, 11).paint(colour, mat))
        for p, q in zip(line[1::3], line[2::3]):
            d = (q - p) / np.linalg.norm(q - p) * 0.03
            put(tube(np.array([p - d, p + d]), r * 1.6, 11, 0.6).paint(colour, mat))


def loft():
    beds = [b for b in SUB['boxes'] if b['kind'] == 'bunk']
    for i, b in enumerate(beds):
        x, z = (b['x0'] + b['x1']) / 2, (b['z0'] + b['z1']) / 2
        cover = (['#7c3f34', '#b08a4a', '#7c3f34', '#8a5a3c'], ['#40605c', '#2f4a50', '#8a9a7c', '#2f4a50'])[i]
        put(more.bunk(rng, b['x1'] - b['x0'], b['z1'] - b['z0'], 0.36, cover, -1 if i else 1).turn('y', PI).move(x, LOW, z))
        # Something to pull across, and a shelf for treasures.
        ledge(x + 0.1, 3.72, 1, 0.9, (('candle', -0.3), (books(4), -0.05), (jar, 0.18), (mug, 0.34)), 500 + i * 10)
    # Lamps along a wire from end to end, and washing that never dries.
    wire, glass, spots = more.bulbs([(-2.0, 4.55, -1.3), (-0.2, 4.3, -1.5), (1.6, 4.62, -1.15), (3.6, 4.25, -1.35), (5.4, 4.5, -1.1), (7.3, 4.1, -1.0)], ['#ff9a3c', '#ffc65a', '#ff6a3c', '#7fd0a0'])
    put(wire)
    glowing.append(glass)
    for p in spots[::3]:
        glows.append((tuple(p - (0, 0.12, 0)), '#ff9a4a', 1.1))
    line = smooth_path([(-1.9, 4.45, 1.15), (0.9, 4.2, 1.35), (3.9, 4.5, 1.1)], 0.1)
    put(tube(line, 0.007, 5).paint('#ab9064', ROPE))
    tones = [('#8c8a7a', ['#8c8a7a', '#6d2f26']), ('#6d3a30', None), ('#5a6d78', None), ('#a8946c', ['#a8946c', '#40605c']), ('#7a6a86', None), ('#8a7d58', None)]
    for i, k in enumerate(np.linspace(6, len(line) - 7, 9).astype(int)):
        colour, stripes = tones[i % 6]
        put(more.garment(rng, colour, stripes).turn('y', rng.uniform(-0.12, 0.12)).move(*line[k]))
    # A hammock for whoever drew the short straw.
    hammock = seeded('swag', 55, 1.5, 0.36, 0.9).move(5.9, 4.0, -2.0)
    put(hammock)
    for x in (5.15, 6.65):
        put(tube([(x, 4.02, -2.0), (x + (0.12 if x > 5 else -0.1), 4.3, -2.2)], 0.012, 6).paint('#ab9064', ROPE))
    put(more.rug(rng, 2.0, 1.4, ['#7c3f34', '#b08a4a', '#7c3f34', '#40605c', '#40605c', '#b08a4a']).turn('y', 0.08).move(3.0, LOW, 0.35), more.rug(rng, 1.1, 0.8, ['#40605c', '#8a9a7c', '#40605c']).turn('y', PI / 2 - 0.2).move(5.7, LOW, 0.55))
    put(more.trunk(rng, 0.8, 0.38, 0.46).move(5.3, LOW, -2.75), seeded('mug', 56).move(5.1, LOW + 0.53, -2.75), seeded('plate', 57).move(5.45, LOW + 0.52, -2.74))
    candle(5.28, LOW + 0.53, -2.68, 14)
    put(more.trunk(rng, 0.7, 0.34, 0.42).turn('y', PI).move(1.2, LOW, 3.0), more.sack(rng, 0.42, '#6d5a70').move(1.85, LOW, 3.05), more.sack(rng, 0.36, '#7a5a48').move(-1.7, LOW, -2.85))
    ledge(1.0, 3.85, -1, 1.1, ((bottle, -0.42), (books(5), -0.18), ('candle', 0.12), (jar, 0.28), (jar, 0.42)), 520)
    ledge(6.2, 3.55, -1, 0.8, ((jar, -0.25), (mug, -0.05), (bottle, 0.15)), 530)
    # Walls at both ends, papered with bad ideas.
    for z, y, w, h, k in ((1.2, 3.95, 0.42, 0.56, 0), (1.72, 3.55, 0.36, 0.46, 1), (2.2, 3.7, 0.3, 0.4, 2)):
        put(on_wall(more.poster(rng, w, h, k), X0, 1, z, y))
    for z, y, w, h, k in ((-0.75, 3.7, 0.5, 0.66, 0), (0.0, 3.85, 0.4, 0.5, 2), (0.7, 3.6, 0.44, 0.56, 1)):
        put(on_wall(more.poster(rng, w, h, k), X1, -1, z, y))
    put(on_wall(shelf(rng, 1.3), X1, -1, 0, 3.1))
    for i, z in enumerate((-0.5, -0.28, -0.05, 0.4)):
        put((more.jar(rng) if i % 2 else seeded('bottle', 58 + i)).move(X1 - 0.1, 3.1, z))
    candle(X1 - 0.1, 3.1, 0.18, 15)
    put(beside(hung_coil(rng, 0.5, 0.26, 0.017), 2.95, 3.95, -1, 0.05))
    put(flat_on(patch(rng, 0.9, 0.2, 0.25), 2.2, 4.35, 1, 0.02), flat_on(patch(rng, 0.8, 0.2, -0.3), 3.3, 4.3, -1, 0.02))
    pipes_over(4.2)


# --- what the game draws itself, so that it still shades the room --------------------------------------

def stand_ins():
    for l in LAMPS:
        if l['live'] and not OPEN:  # What leaks out of the lantern's own cap, so that its shadow overhead is not a hole.
            glows.append(((l['x'], HIGH - 0.3, l['z']), '#ff9a4a', 0.22))
    can = lambda x, y, z, r, h: ghosts.append(lathe([(1e-4, 0.01), (r, 0.01), (r, h), (1e-4, h)], 20, wear=np.zeros(4)).move(x, y, z))
    slab = lambda x0, x1, y0, y1, z0, z1: ghosts.append(kit.stick(x1 - x0, y1 - y0, z1 - z0, np.random.default_rng(1), 0).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    for l in SUB['ladders']:
        if X0 < l['x'] < X1 and l['y0'] < HIGH and l['y1'] > LOW - 0.1:
            a, b = max(l['y0'], LOW), min(l['y1'] + 0.78, HIGH)
            for z in (-0.27, 0.27):
                slab(l['x'] - 0.43, l['x'] - 0.37, a, b, l['z'] + z - 0.03, l['z'] + z + 0.03)
            for y in np.arange(a + 0.29, min(b, l['y1']), 0.29):
                slab(l['x'] - 0.41, l['x'] - 0.37, y - 0.02, y + 0.02, l['z'] - 0.25, l['z'] + 0.25)
    if NAME == 'lock':
        can(-0.75, LOW, 0, 0.53, 1.9)
    if NAME == 'loft':
        s = SUB['spares']
        can(s['x'], LOW, s['z'], 0.33, 0.93)
    if NAME == 'hold':
        p = SUB['pen']
        for y in (0.12, 0.36, 0.6):
            for z in (p['z0'], p['z1']):
                slab(p['x0'], p['x1'], y - 0.07, y + 0.07, z - 0.02, z + 0.02)
            slab(p['x0'] - 0.02, p['x0'] + 0.02, y - 0.07, y + 0.07, p['z0'], p['z1'])
        w = SUB['winch']
        slab(w['x'] - 0.24, w['x'] + 0.24, 0.02, 0.7, w['z'] - 0.26, w['z'] + 0.26)


def weather(s):
    """Soot over the lamps, rust under the windows, damp along the foot of the walls, and weed in the lock."""
    def stains(p):
        k = np.ones((len(p), 3))
        away = radius(p[:, 0]) - np.hypot(p[:, 1] - HULL['axis'], p[:, 2])
        for hole in PORTS:
            along = np.where(p[:, 2] * hole['z'] > 0, p[:, 0] - hole['x'], 9)
            below = hole['y'] - hole['radius'] - p[:, 1]
            streak = np.clip(1 - np.abs(along) / hole['radius'], 0, 1) * np.clip(1 - below / 1.0, 0, 1) * (below > -0.1) * (away < 0.06)
            k -= (0.5 * streak * (0.7 + 0.3 * noise(along * 14, 8)))[:, None] * (0.7, 1.0, 1.1)
        for lamp in LAMPS:
            d = np.hypot(p[:, 0] - lamp['x'], p[:, 2] - lamp['z'])
            k -= (0.45 * np.clip(1 - d / 0.7, 0, 1) * (p[:, 1] > lamp['y'] - 0.25))[:, None]
        edge = (away < 0.12) | (p[:, 0] < X0 + 0.1) | (p[:, 0] > X1 - 0.1)
        k -= (0.2 * np.clip(1 - np.abs(p[:, 1] - LOW - 0.1) / 0.5, 0, 1) * edge)[:, None]
        if NAME in ('lock', 'stores'):
            line = LOW + (0.55 if NAME == 'lock' else 0.25) + 0.16 * noise(p[:, 0] * 3 + p[:, 2] * 2, 5)
            weed = np.clip((line - p[:, 1]) / 0.35, 0, 1) * edge
            k = k * (1 + weed[:, None] * (np.array([0.62, 1.12, 0.7]) - 1))
        if NAME == 'engine':  # Coal dust near the fire, soot overhead.
            black = 0.4 * np.clip(1 - np.hypot(p[:, 0] + 3.7, p[:, 2] + 1.6) / 1.5, 0, 1) * (p[:, 1] < LOW + 0.05) + 0.3 * np.clip((p[:, 1] - 1.6) / 0.7, 0, 1)
            k -= black[:, None]
        return np.clip(k, 0.15, 1.3)
    return s.shade(stains)


FURNISH = {'hold': hold, 'engine': engine_room, 'lock': lock, 'stores': stores, 'sonar': sonar, 'loft': loft}
for build in (hull, bulkheads, decks, FURNISH[NAME], stand_ins):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
room = weather(join(parts))
SIZE = {'hold': 3072, 'engine': 3072, 'loft': 3072}.get(NAME, 2560) // (2 if bake.FAST else 1)
uv = bake.unwrap(room, SIZE)
fit = {'lanterns': LAMPS, 'portholes': PORTS}
seen = bake.bake(room, uv, SIZE, fit, f'public/textures/{NAME}-light.webp', glows, join(ghosts) if ghosts else None, fires, AIR, 112)
seen |= room.mat[:, 1] > 0.99
print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
room.keep(seen)
uv = uv[seen]
shapes = {'room': room}
if glowing:
    shapes['glow'] = join(glowing)
path = f'public/models/{NAME}.glb'
glb.write_glb(path + '.tmp', shapes, {'room': np.stack([uv[..., 0], 1 - uv[..., 1]], -1)})
os.replace(path + '.tmp', path)
print(f'{path} written')
