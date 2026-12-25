"""One of the rooms below the sailing ship's decks, and everything fixed in it, with its light baked. Name the room."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, glb, props_kit as kit
from grot.hull import BEAM, beam_between, flat_boards, hung_coil, knee, patch, pipe, planking, pole, rail, shelf, upright
from grot.keel import GUN, LOW as KEELSON, NEST, PORT, SHIP, THICK, TOP, WHEEL, Side, across, black, fit, flipped, half, without
from grot.shape import BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, board, join, lathe, noise, rope, sheet, smooth_path, strap, tube

PI = math.pi
NAME = sys.argv[-1]
INDEX = next(i for i, r in enumerate(SHIP['rooms']) if r['name'] == NAME)
ROOM = SHIP['rooms'][INDEX]
X0, X1, LOW, HIGH = ROOM['x0'], ROOM['x1'], ROOM['floor'], ROOM['ceiling']
LAMPS = [{**l, 'power': 12 if NAME == 'bottom' else 9.5 if NAME == 'guns' else 8.5} for l in SHIP['fittings']['lanterns'] if X0 < l['x'] < X1 and LOW < l['y'] - l['rope'] < HIGH]
rng = np.random.default_rng(800 + INDEX * 37)
BOX = lambda kind: next(b for b in SHIP['boxes'] if b['kind'] == kind)
MAST = SHIP['mast']

# Colours of her side between one frame and the next, then floor and ceiling. Never a frame or a post where a leak may spring.
WALLS, FLOOR, CEILING = {
    'bottom': (('#4a4340', '#5a5048', '#3f4442', '#524640'), '#665a4a', '#453c3a'),
    'guns': (('#6b5342', '#7f6248', '#5d4a42', '#4f5a55'), '#947c5e', '#54463e'),
    'powder': (('#7a3428', '#6d2f26', '#823c2c', '#64302a'), '#84684c', '#4e3530'),
    'cabin': (('#4c5a4c', '#5b6650', '#455450', '#57604a'), '#8f6c48', '#5f4a3a'),
}[NAME]
RIBS = {'bottom': [-5.62, -3.9, -2.6, 4.1, 5.3, 6.7], 'guns': [-4.72, -2.86, -0.94, 3.32, 5.26, 7.1, 8.5], 'powder': [-9.6, -8.4, -7.3, -5.64], 'cabin': [-9.95, -7.85, -5.65]}[NAME]
BEAMS = sorted(RIBS + {'bottom': [-1.35, 0.5, 1.7, 2.9], 'guns': [0.6, 1.75, 2.75], 'powder': [], 'cabin': [-8.9, -6.75]}[NAME])
AIR = {'bottom': (0.05, 0.062, 0.062), 'guns': (0.075, 0.055, 0.062), 'powder': (0.058, 0.032, 0.034), 'cabin': (0.05, 0.036, 0.04)}[NAME]
WINDOWS = [(-8.9, 0.36), (-6.75, 0.4)] if NAME == 'cabin' else []
PANES = (TOP + 0.78, TOP + 1.42)
parts, glowing, panes, glows, days, ghosts = [], [], [], [], [], []
SIDES = {s: Side(s, round_=True) for s in (-1, 1)}
FLAT = {s: Side(s) for s in (-1, 1)}


def put(*shapes):
    parts.extend(shapes)


def seeded(name, seed, *args, **more_):
    return getattr(kit, name)(np.random.default_rng(seed), *args, **more_)


def candle(x, y, z, seed=9):
    put(seeded('candle', seed).move(x, y, z))
    glowing.append(more.flame().move(x + 0.005, y + 0.093, z + 0.002))
    glows.append(((x, y + 0.16, z), '#ff9a4a', 0.75))


def on_wall(s, x, facing, z, y):
    """Hang something, made facing +Z, on a wall across her."""
    return s.turn('y', facing * PI / 2).move(x, y, z)


def on_side(s, x, y, side, out=0.0, upright=True):
    return SIDES[side].stand(s, x, y, out, upright)


def ledge(x, y, side, length, things, seed):
    """A shelf on her side with things along it. `things` are (maker, how far along)."""
    kept = [shelf(rng, length, 0.2)]
    for i, (make, off) in enumerate(things):
        if make == 'candle':
            at, n = FLAT[side].spot(np.array([FLAT[side].u(x) + off]), np.array([y]))
            p = at[0] - n[0] * (0.14 + max(0, float(half(x, y) - half(x, y - 0.2))))
            candle(float(p[0]), y + 0.002, float(p[2]), seed + i)
        else:
            made = make(np.random.default_rng(seed + i)) if callable(make) else seeded(make, seed + i)
            kept.append(made.move(off, 0.002, 0.1))
    # Where her side closes in below, the shelf stands off it.
    put(on_side(join(kept), x, y, side, float(half(x, y) - half(x, y - 0.2)) + 0.02))


# --- the room itself --------------------------------------------------------------------------------

def holes(side):
    """What is cut through one side, as (x0, x1, y0, y1)."""
    if NAME == 'guns':
        return [(c['x'] - PORT['half'], c['x'] + PORT['half'], PORT['sill'], PORT['top']) for c in SHIP['cannons'] if c['z'] * side > 0]
    return [(x - w, x + w, *PANES) for x, w in WINDOWS]


def sides():
    for side, wall in SIDES.items():
        v0, v1 = wall.v(LOW) - 0.06, wall.v(HIGH) + 0.06
        cut = [(*wall.span(a, b), wall.v(c), wall.v(d)) for a, b, c, d in holes(side)]
        stops = sorted(wall.u(x) for x in [X0 - 0.05, *[r for r in RIBS if X0 + 0.5 < r < X1 - 0.5], X1 + 0.05])
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            for piece in without(cut, a, b, v0, v1):
                put(wall.bend(planking(rng, *piece, colour=WALLS[(i * 3 + (2 if side > 0 else 0)) % 4])))
        for piece in without(cut, stops[0] - 0.1, stops[-1] + 0.1, v0 - 0.1, v1 + 0.1):
            put(wall.bend(black(*piece)))
        for v, tall in ((v0 + 0.14, 0.18), (v1 - 0.12, 0.16)):
            put(wall.bend(rail(rng, stops[0], stops[-1], v, tall, 0.045)))
        for x in RIBS:
            u, long = wall.u(x), v1 - v0
            rib = board(long, 0.16, 0.24, rng, step=0.2, rough=0.009, bow=0.0, chips=0.6, wear_width=0.03, radius=0.02)
            rib.turn('z', PI / 2).turn('y', -PI / 2).move(u, (v0 + v1) / 2, 0.04).paint(BEAM, WOOD, 0.12, rng)
            bits = [rib.keep(rib.flat_normals[:, 2] > -0.3)]
            bits += [upright(strap(0.27, 0.075, 0.012, rng, 2)).move(u, v, 0.121) for v in np.arange(v0 + 0.5, v1 - 0.3, 0.95)]
            put(wall.bend(join(bits)))
        for x in BEAMS:
            put(FLAT[side].bend(knee(rng, 0.5, 0.5, 0.14, top=HIGH - 0.13, out=0.07).move(FLAT[side].u(x), 0, 0)))
    over = [o for o in SHIP['openings'] if o['rooms'][0] == INDEX]
    for x in BEAMS:
        reach = float(half(x, HIGH - 0.1)) + 0.05
        spans = [(-reach, reach)]
        for o in over:
            if o['x0'] - 0.12 < x < o['x1'] + 0.12:
                spans = [(-reach, o['z0'] - 0.1), (o['z1'] + 0.1, reach)]
        for a, b in spans:
            put(beam_between(rng, (x, HIGH - 0.065, a), (x, HIGH - 0.065, b), 0.15, 0.2))
    for lamp in LAMPS:
        put(strap(0.2, 0.08, 0.012, rng, 2).turn('x', PI).turn('y', 0.4).move(lamp['x'], lamp['y'] - 0.001, lamp['z']))


def bulkheads():
    for x, out, tone in ((X0, 1, WALLS[0]), (X1, -1, WALLS[-1])):
        doors = [(h['z0'], h['z1'], h['y0'], h['y1']) for h in SHIP['hatches'] if INDEX in h['rooms'] and min(abs(h['x0'] - x), abs(h['x1'] - x)) < 0.01]
        # Across her, a wall facing the bow has its u along -z.
        cut = [(-b, -a, c, d) for a, b, c, d in doors] if out > 0 else doors
        wide = float(half(x, HIGH)) + 0.06
        for piece in without(cut, -wide, wide, LOW, HIGH):
            put(fit(across(planking(rng, *piece, colour=tone), x, out), 0.03))
        for piece in without(cut, -wide - 0.1, wide + 0.1, LOW - 0.05, HIGH + 0.05):
            put(fit(across(black(*piece), x, out), 0.12))
        for y in (LOW + 0.08, HIGH - 0.09):
            reach = float(half(x, y))
            spans = ((-reach, -0.72), (0.72, reach)) if doors and y < doors[0][3] + 0.1 else ((-reach, reach),)
            for a, b in spans:
                put(fit(across(rail(rng, a, b, y), x, out)))


def deck(y, holes_, colour, down=False):
    """Boards with their top, or their underside, at y."""
    wide = float(half(max(0, X0), y)) + 0.02
    for a, b, z0, z1 in without([(o['x0'], o['x1'], o['z0'], o['z1']) for o in holes_], X0, X1, -wide, wide):
        s = flat_boards(rng, a, b, z0, z1, y, colour, 0.24, 0.4, (1.4, 3.2), 0.05, down=True, nails=False) if down else flat_boards(rng, a, b, z0, z1, y, colour)
        put(fit(s, 0.02))
        us, vs = np.linspace(a - 0.05, b + 0.05, max(2, int((b - a) / 0.3))), np.array([z0, z1])
        A, B = np.meshgrid(us, vs, indexing='ij')
        s = sheet(np.stack([A, np.full(A.shape, y + (0.055 if down else -0.055)), B], -1), np.stack([A, B], -1), flip=True).paint('#0a0709', (0, 1, 0))
        put(fit(flipped(s) if down else s, 0.05))


def decks():
    deck(LOW, [o for o in SHIP['openings'] if o['rooms'][1] == INDEX], FLOOR)
    deck(HIGH, [o for o in SHIP['openings'] if o['rooms'][0] == INDEX], CEILING, down=True)


def mast(lash):
    thick = lambda y: 0.19 - 0.06 * (np.asarray(y, float) - KEELSON) / (NEST + 2.4 - KEELSON)
    ys = np.linspace(LOW, HIGH + 0.02, 7)
    wood = lathe(np.column_stack([thick(ys), ys]), 18, wear=np.full(7, 0.1)).paint('#7d5a3a', WOOD)
    wood.uv = wood.uv[..., ::-1]
    bits = [wood, lathe([(0.34, LOW), (0.33, LOW + 0.05), (0.21, LOW + 0.07)], 8).paint('#5f4836', WOOD), lathe([(0.21, HIGH - 0.07), (0.32, HIGH - 0.05), (0.33, HIGH)], 8).paint('#5f4836', WOOD)]
    for y in (LOW + 0.3, HIGH - 0.25):
        bits.append(more.hoop(thick, y, y + 0.07, 0.011, 20))
    if lash:
        t = np.linspace(0, 8 * 2 * PI, 8 * 14)
        r = thick(lash) + 0.014
        bits.append(rope(np.column_stack([np.cos(t) * r, lash + t / (2 * PI) * 0.033, np.sin(t) * r]), 0.016, step=1.6))
    put(join(bits).move(MAST['x'], 0, MAST['z']))


# --- what is in each ---------------------------------------------------------------------------------

jar = lambda r: more.jar(r, r.uniform(0.045, 0.065), r.uniform(0.13, 0.2))
books = lambda n: (lambda r: more.books(r, n))
bottle, mug, plate = 'bottle', 'mug', 'plate'
SHOT = 0.105


def shot(x, y, z, r=SHOT):
    return more.ball(r, '#3a3942', IRON, 14).turn('x', rng.uniform(0, 3)).turn('y', rng.uniform(0, 6)).move(x, y + r, z)


def bottom():
    mast(LOW + 0.95)
    # She was built round this: the keelson, and the step the mast stands in.
    for a, b in ((-5.95, -3.55), (-2.95, -1.1), (6.12, 7.55)):
        put(beam_between(rng, (a, LOW + 0.02, 0), (b, LOW + 0.02, 0), 0.1, 0.34, '#4a3d34'))
    put(board(1.0, 0.16, 0.6, rng, chips=0.8, radius=0.02).paint('#54453a', WOOD, 0.1, rng).move(MAST['x'], LOW + 0.05, 0))
    # The pump, and the pipe that carries it all up and out.
    p = BOX('pump')
    x = (p['x0'] + p['x1']) / 2
    put(more.pump(rng, p['y1'] - p['y0']).move(x, LOW, 0))
    put(pipe(rng, [(x, LOW + 0.6, 0.1), (x, LOW + 0.6, 0.5), (x, HIGH - 0.24, 0.5), (x, HIGH - 0.24, float(half(x, HIGH - 0.24)) - 0.02)], 0.055, '#7a5f42', COPPER, joints=[((x, LOW + 1.15, 0.5), 'y'), ((x, HIGH - 0.24, 1.4), 'z')]))
    put(lathe([(0.12, 0), (0.14, 0.02), (0.14, 0.26), (0.12, 0.28)], 14).paint('#4a4850', IRON).move(x + 0.02, LOW - 0.01, -0.42))
    # The shot, in a tray that has nearly held it.
    q = BOX('shot')
    for z in (q['z0'], q['z1']):
        put(beam_between(rng, (q['x0'], LOW + 0.1, z), (q['x1'], LOW + 0.1, z), 0.2, 0.08, '#7a5c42', 0.8))
    for x in (q['x0'], (q['x0'] + q['x1']) / 2, q['x1']):
        put(beam_between(rng, (x, LOW + 0.1, q['z0']), (x, LOW + 0.1, q['z1']), 0.2, 0.08, '#6b5038', 0.8))
    for layer, (n, m) in enumerate(((6, 5), (5, 4), (4, 2))):
        for i in range(n):
            for j in range(m):
                if layer < 2 or rng.random() > 0.2:
                    put(shot((q['x0'] + q['x1']) / 2 + (i - (n - 1) / 2) * 0.218, LOW + 0.02 + layer * 0.155, (j - (m - 1) / 2) * 0.205))
    for x, z in ((4.35, 0.62), (4.5, -0.8), (6.3, 0.95), (3.5, 0.5)):
        put(shot(x, LOW, z))
    # Ballast: beach stones, and what else was heavy and nobody wanted.
    for i in range(46):
        x, s = rng.uniform(6.15, 7.45), rng.choice([-1, 1])
        z = s * rng.uniform(0.3, 1) * (float(half(x, LOW + 0.1)) - 0.12)
        r = rng.uniform(0.09, 0.21)
        stone = more.ball(r, ['#5b5a60', '#6d675f', '#4c5156', '#77706a'][i % 4], (0, 0.75, 1), 9)
        stone.warp(lambda v: v * (0.8 + 0.3 * noise(v[:, :1] * 9 + v[:, 1:2] * 7 + i, i)) * (1, 0.72, 1))
        put(stone.turn('y', rng.uniform(0, 6)).move(x, LOW + r * 0.55 + 0.16 * max(0, abs(z) - 0.75), z))
    # Aft: casks on chocks, sacks, and things that were going to be sorted.
    casks = lambda r: kit.barrel(r, 0.44, 0.6, 'banded')
    put(more.cask_rack(rng, casks).turn('y', PI / 2).move(-5.55, LOW, 0.85), more.cask_rack(rng, casks).turn('y', PI / 2).move(-5.55, LOW, -0.85), more.cask_rack(rng, casks).turn('y', PI / 2).move(-5.6, LOW + 0.55, 0.0))
    for x, side, tall in ((-3.35, 1, 0.5), (-2.95, 1, 0.4), (-2.3, -1, 0.5), (4.35, -1, 0.46), (3.85, 1, 0.5)):
        put(more.sack(rng, tall, ['#8a7858', '#7d6c50', '#6d6a58'][int(tall * 100) % 3]).move(x, LOW, side * (float(half(x, LOW + 0.1)) - 0.27)))
    for x, side in ((-2.15, 1), (3.8, -1)):
        put(seeded('rope_coil', 40 + int(x * 10)).move(x, LOW, side * (float(half(x, LOW)) - 0.36)))
    # An anchor cable, flaked down where it drips on everything.
    for i in range(7):
        r = 0.46 - (i % 3) * 0.035
        a = np.linspace(0, 2 * PI, 22)[:-1]
        put(rope(np.column_stack([-1.75 + np.cos(a) * r, np.full(21, LOW + 0.05 + i * 0.07) + 0.012 * np.sin(a * 3 + i), -1.05 + np.sin(a) * r * 0.86]), 0.043, '#8f7a52', closed=True, step=1.7))
    put(rope([(-1.4, LOW + 0.52, -1.0), (-1.3, LOW + 1.1, -1.3), (-1.36, HIGH, -1.5)], 0.043, '#8f7a52', step=1.7))
    put(more.net(np.random.default_rng(3), 2.4, 0.3, 1.1, 5).move(1.1, HIGH - 0.13, -2.0), more.net(np.random.default_rng(6), 1.8, 0.26, 0.8, 3).move(-2.2, HIGH - 0.13, 2.2))
    put(seeded('swag', 33, 1.3, 0.24, 0.6).move(5.4, HIGH - 0.15, 1.6))
    ledge(-3.2, -0.95, -1, 0.9, ((jar, -0.3), (bottle, -0.1), ('candle', 0.1), (mug, 0.3)), 610)
    ledge(4.75, -0.95, 1, 0.8, ((bottle, -0.26), (jar, -0.06), ('candle', 0.18)), 620)
    put(on_wall(hung_coil(rng, 0.5, 0.28, 0.02), X0 + 0.02, 1, -1.5, LOW + 1.75), on_wall(more.tools(rng, 0.9, 0.5), X0 + 0.02, 1, 1.0, LOW + 1.5))
    for x, y, side, w in ((-4.6, LOW + 0.16, -1, 0.7), (0.4, LOW + 0.14, 1, 0.9), (1.9, LOW + 0.14, -1, 0.9), (4.9, LOW + 0.2, -1, 0.7), (-3.2, LOW + 0.18, 1, 0.6)):
        put(on_side(more.barnacles(rng, w, 0.24, 30), x, y, side, 0.012, False))
    for x, y, side, a in ((0.2, -1.02, 1, 0.2), (2.6, -0.95, -1, -0.15), (5.95, -1.1, 1, 0.3)):
        put(on_side(patch(rng, 0.9, 0.18, a, 2), x, y, side, 0.02, False))
    for x, z, r in ((-1.9, 0.5, 0.5), (0.4, -0.3, 0.55), (3.3, 0.2, 0.45), (-4.6, 0.3, 0.4)):
        put(more.puddle(rng, r, '#101a1c').move(x, LOW + 0.004, z))
    for o in SHIP['openings'][:1]:
        days.append((((o['x0'] + o['x1']) / 2, HIGH + 0.05, 0), 26, 0.85, ((o['x0'] + o['x1']) / 2, LOW, 0.01)))


def guns():
    mast(GUN + 0.75)
    for c in SHIP['cannons']:
        side = 1 if c['z'] > 0 else -1
        # Lining for the port, through to where her outer boards begin.
        w, a, b = PORT['half'], PORT['sill'], PORT['top']
        z = float(half(c['x'], a))
        for x in (c['x'] - w, c['x'] + w):
            put(beam_between(rng, (x, a - 0.12, side * (z - 0.0)), (x, b + 0.12, side * (z - 0.0)), 0.16, 0.13, '#8a6844'))
        for y in (a, b):
            put(beam_between(rng, (c['x'] - w - 0.1, y, side * (z - 0.0)), (c['x'] + w + 0.1, y, side * (z - 0.0)), 0.12, 0.2, '#8a6844'))
        # Ring bolts, the great rope that stops her gun, and its tackle hung out of the way.
        for s in (-1, 1):
            x = c['x'] + s * (w + 0.17)
            put(on_side(join(more.ringed(0.055, 0.013, '#4a4850').move(0, -0.05, 0.05), upright(lathe([(0.04, 0), (0.035, 0.02), (0.018, 0.03), (0.018, 0.06)], 10)).paint('#4a4850', IRON)), x, 0.62, side))
            inside = side * (z - 0.07)
            put(rope([(x, 0.56, inside), (x - s * 0.03, 0.2, inside - side * 0.12), (x - s * 0.16, 0.05, inside - side * 0.45), (x - s * 0.28, 0.06, inside - side * 0.8)], 0.028, '#a58a5c', step=1.8))
        # Four balls to hand, in a plank with holes for them.
        x = c['x'] - 1.02 if c['x'] < 0 else c['x'] + 1.02
        n = float(half(x, 0.1)) - 0.17
        put(board(0.78, 0.07, 0.2, rng, chips=0.7).paint('#6b5038', WOOD, 0.1, rng).move(x, 0.035, side * n))
        for i in range(3):
            put(shot(x + (i - 1) * 0.23, 0.045, side * n))
        days.append(((c['x'], (a + b) / 2, side * (z - 0.13)), 34, 0.8, (c['x'], 0.55, 0)))
    for o in SHIP['openings'][1:3]:
        x, z = (o['x0'] + o['x1']) / 2, (o['z0'] + o['z1']) / 2
        days.append(((x, HIGH + 0.1, z), 85, 0.85, (x, LOW, z + 0.01)))
    # Rammers and sponges along the beams.
    for i, (x0, x1, z) in enumerate(((-2.9, -0.95, 1.05), (3.3, 5.2, -2.0), (0.6, 2.7, 1.9))):
        for k in range(2):
            y, w = HIGH - 0.19 - k * 0.004, z + k * 0.13
            put(tube([(x0, y, w), (x1, y, w)], 0.02, 8, 0.3).paint('#a08c62', WOOD), tube([(x1 - 0.2, y, w), (x1 - 0.02, y, w)], 0.062, 12, 0.3).paint(['#c9bda0', '#6b5038'][k], CLOTH if k == 0 else WOOD))
        for x in (x0 + 0.05, x1 - 0.35):
            put(rope([(x, HIGH - 0.12, z - 0.09), (x, HIGH - 0.23, z + 0.0), (x, HIGH - 0.23, z + 0.13), (x, HIGH - 0.12, z + 0.22)], 0.012, step=2.2))
    # Hammocks forward, for between watches, and somebody's washing.
    put(seeded('swag', 55, 1.35, 0.34, 0.8).move(7.8, HIGH - 0.16, -1.15), seeded('swag', 57, 1.35, 0.3, 0.7).move(7.8, HIGH - 0.16, 1.55))
    line = smooth_path([(1.75, HIGH - 0.12, -2.2), (2.2, HIGH - 0.24, -2.15), (2.75, HIGH - 0.12, -2.1)], 0.08)
    put(tube(line, 0.007, 5).paint('#ab9064', ROPE))
    for i, k in enumerate((3, 8)):
        put(more.garment(rng, ['#8c8a7a', '#6d3a30'][i], [['#8c8a7a', '#40605c'], None][i]).scale(0.8).move(*line[k]))
    # The fore bulkhead: harpoons (the game draws the ones that can be taken), a dartboard of the gnomes' admiral, and stores.
    for y in (0.72, 1.32):
        put(on_wall(upright(board(0.95, 0.05, 0.1, rng, chips=0.6)).paint('#6b5038', WOOD, 0.1, rng), X1 - 0.03, -1, -1.0, y))
    for i in range(3):
        z = -0.72 - i * 0.26
        put(tube([(X1 - 0.1, 0.12, z), (X1 - 0.09, 1.42, z)], 0.021, 8, 0.4).paint('#96784f', WOOD))
        put(lathe([(0.02, 0), (0.05, 0.02), (0.03, 0.12), (1e-4, 0.26)], 8).paint('#8d8c96', IRON).move(X1 - 0.09, 1.4, z))
    put(on_wall(more.poster(rng, 0.4, 0.52, 0), X1 - 0.01, -1, 0.05, 1.12), on_wall(more.poster(rng, 0.34, 0.44, 1), X0 + 0.02, 1, 1.15, 1.2))
    for x, side, tall in ((8.95, -1, 0.5), (8.75, 1, 0.52), (9.05, 1, 0.4)):
        put(more.sack(rng, tall).move(x, 0, side * (float(half(x, 0.1)) - 0.27)))
    put(seeded('crate', 61, 0.5, 0.42, 0.46).turn('y', 0.2).move(9.1, 0, 1.1))
    candle(9.1, 0.44, 1.05, 12)
    ledge(-4.1, 1.5, 1, 0.85, ((bottle, -0.3), (mug, -0.12), (mug, 0.03), (jar, 0.2)), 640)
    ledge(7.8, 1.0, -1, 0.95, ((plate, -0.3), (mug, -0.08), ('candle', 0.12), (jar, 0.32)), 650)
    ledge(7.8, 1.05, 1, 0.95, ((books(4), -0.22), (jar, 0.05), (bottle, 0.24)), 660)
    put(on_side(hung_coil(rng, 0.5, 0.28, 0.018), -0.9, 1.62, -1, 0.14), on_side(hung_coil(rng, 0.45, 0.26, 0.017), 3.34, 1.62, 1, 0.14))
    put(on_wall(hung_coil(rng, 0.5, 0.28, 0.018), X0 + 0.02, 1, -1.35, 1.6))
    put(seeded('rope_coil', 45).move(0.55, 0, 2.95), seeded('rope_coil', 46).move(6.0, 0, 2.2))
    for x, y, side, a, k in ((1.2, 1.55, 1, 0.12, 1), (6.2, 0.2, 1, -0.1, 1), (0.6, 0.2, -1, 0.1, 1), (7.75, 0.5, -1, 0.3, 2)):
        put(on_side(patch(rng, 0.85, 0.17, a, k), x, y, side, 0.02))
    # Tallies of hits, claimed and imagined.
    for i in range(14):
        put(on_wall(board(0.012, 0.012, 0.13, rng, step=0.1).turn('x', PI / 2).paint('#cbbf9f', CLAY), X0 + 0.022, 1, 1.75 + i * 0.035 + 0.02 * (i // 5), 0.75).move(0, rng.uniform(-0.01, 0.01), 0))


def powder():
    q = BOX('powder')
    # Kegs lying in chocks, and in front of them a tub of made-up charges.
    for x in (q['x0'] + 0.12, q['x0'] + 0.62, q['x0'] + 1.12, q['x0'] + 1.62):
        put(beam_between(rng, (x + 0.12, GUN + 0.05, q['z0']), (x + 0.12, GUN + 0.05, q['z1']), 0.1, 0.1, '#5a4434'))
    keg = lambda s: kit.barrel(np.random.default_rng(s), 0.47, 0.92, ['banded', 'mended'][s % 2]).move(0, -0.46, 0).turn('x', PI / 2)
    for i in range(4):
        put(keg(70 + i).turn('z', i).move(q['x0'] + 0.25 + i * 0.49, GUN + 0.27, 0.3))
    for i in range(2):
        put(keg(80 + i).turn('z', i * 2).move(q['x0'] + 0.5 + i * 0.49, GUN + 0.69, 0.3))
    s = next(s for s in SHIP['stores'] if s['of'] == 'charge')
    put(kit.barrel(np.random.default_rng(91), 0.56, 0.36, 'roped').move(s['x'], GUN + 0.5, s['z']))
    charge = lambda r: join(lathe([(1e-4, 0), (0.055, 0.002), (0.07, 0.03), (0.07, 0.15), (0.05, 0.185), (0.02, 0.2), (0.035, 0.225), (1e-4, 0.215)], 12).paint('#b5a27c', CLOTH, 0.15, r), kit.ring(0.026, 0.007, 5, 10).paint('#7a3428', ROPE).move(0, 0.198, 0))
    for i in range(8):
        a = i * 2 * PI / 7
        put(charge(rng).turn('z', rng.uniform(-0.3, 0.3)).move(s['x'] + (0.15 * math.cos(a) if i < 7 else 0), GUN + 0.7, s['z'] + (0.15 * math.sin(a) if i < 7 else 0)))
    # Racks to either side aft of where she leaks: kegs below, charges above.
    for side in (-1, 1):
        for y in (GUN + 0.08, GUN + 0.62, GUN + 1.14):
            for x0, x1 in ((-10.4, -9.0), (-8.9, -7.35)):
                bits = [board(x1 - x0, 0.05, 0.36, rng, chips=0.7).paint('#7a5a40', WOOD, 0.15, rng).move(0, 0, 0.2), upright(board(x1 - x0, 0.03, 0.09, rng)).paint('#8a6844', WOOD, 0.1, rng).move(0, 0.05, 0.38)]
                x = (x0 + x1) / 2
                for i in range(4 if y < 1 else 7):
                    if y < 1:
                        bits.append(kit.barrel(np.random.default_rng(100 + i + int(y * 10) + side), 0.31, 0.41, ['banded', 'mended'][(i + (side > 0)) % 2]).turn('y', i).move((i - 1.5) * 0.345, 0.025, 0.2))
                    elif rng.random() > 0.12:
                        bits.append(charge(rng).turn('z', rng.uniform(-0.12, 0.12)).move((i - 3) * 0.19, 0.025, 0.17 + rng.uniform(-0.02, 0.06)))
                put(on_side(join(bits), x, y, side, 0.02))
        for x in (-10.42, -8.95, -7.33):
            z = float(half(x, 0.6)) - 0.4
            put(beam_between(rng, (x, GUN, side * z), (x, HIGH, side * z), 0.07, 0.07, '#5a4434'))
    # Sand, in case. A curtain that ought to be wet. And a notice, with a goblin on fire.
    for z in (-1.35, -1.62):
        put(seeded('bucket', 90 + int(z * -10)).move(-5.62, GUN, z))
    put(tube([(X1 - 0.1, HIGH - 0.13, -1.0), (X1 - 0.1, HIGH - 0.13, 1.0)], 0.016, 8, 0.4).paint('#a8742f', BRASS))
    put(on_wall(more.cloth(rng, 0.4, 1.6, '#5a4a44', None, 2.0, torn=0.08), X1 - 0.1, -1, 0.82, HIGH - 0.14))
    put(on_wall(more.poster(rng, 0.46, 0.6, 0), X0 + 0.02, 1, 0.9, 1.15), on_wall(more.tools(rng, 0.8, 0.42), X0 + 0.02, 1, -0.6, 1.2))
    put(on_wall(shelf(rng, 1.0), X1, -1, 1.7, 1.1))
    for i, z in enumerate((1.35, 1.55, 1.8, 2.0)):
        put((more.jar(rng) if i % 2 else charge(rng)).move(X1 - 0.1, 1.102, z))
    put(kit.barrel(np.random.default_rng(93), 0.4, 0.5, 'banded').move(-5.75, GUN, 2.35), seeded('rope_coil', 47).move(-5.85, GUN, -2.4))
    # A trail of black powder that leads just where it should not.
    for i in range(12):
        put(more.puddle(rng, rng.uniform(0.05, 0.14), '#141216').move(-7.2 + i * 0.13 + rng.uniform(-0.05, 0.05), GUN + 0.003, 0.62 + 0.25 * math.sin(i * 0.8)))
    days.append(((X1 + 0.1, GUN + 1.0, 0), 26, 1.1, (-8, GUN + 0.4, 0)))


def cabin():
    b = BOX('tabletop')
    x, z = (b['x0'] + b['x1']) / 2, (b['z0'] + b['z1']) / 2
    wide, tall = b['x1'] - b['x0'], b['y1'] - b['y0']
    put(board(b['z1'] - b['z0'], 0.06, wide, rng, chips=0.7, radius=0.015).turn('y', PI / 2).paint('#8a5a38', WOOD, 0.05, rng).move(x, b['y1'] - 0.03, z))
    for s in (-1, 1):
        put(upright(board(wide - 0.12, 0.05, 0.62, rng, chips=0.5)).paint('#6b4630', WOOD, 0.1, rng).move(x, TOP + 0.38, z + s * 0.62))
        put(beam_between(rng, (b['x1'] - 0.1, TOP, z + s * 0.68), (b['x1'] - 0.1, b['y1'] - 0.06, z + s * 0.68), 0.09, 0.09, '#5b4334'))
    put(across(upright(board(1.2, 0.05, 0.2, rng)).paint('#75523a', WOOD, 0.1, rng), b['x1'] - 0.09, 1).move(0, b['y1'] - 0.17, 0))
    for s in (-0.3, 0.3):
        put(on_wall(more.ringed(0.035, 0.008, '#a8742f', BRASS), b['x1'] - 0.05, 1, s, b['y1'] - 0.18))
    # An easel holds the chart up, which the game draws.
    for s in (-0.42, 0.42):
        put(beam_between(rng, (-9.86, b['y1'], s), (-9.98, b['y1'] + 0.86, s), 0.05, 0.05, '#7a5a40'))
    put(seeded('chart', 4).turn('y', 1.3).move(-9.32, b['y1'], 0.5), seeded('mug', 5).move(-9.4, b['y1'], -0.32), more.books(rng, 4).turn('z', PI / 2).turn('y', 0.5).move(-9.5, b['y1'] + 0.02, -0.66))
    candle(-9.26, b['y1'], 0.05, 13)
    candle(-9.95, b['y1'], 0.68, 14)
    # Her windows, leaded and cracked, with a sill for the cat that is not aboard.
    for side in (-1, 1):
        for x, w in WINDOWS:
            y0, y1 = PANES
            tall_ = y1 - y0
            bits = [upright(board(2 * w + 0.2, 0.11, 0.1, rng)).move(0, s * tall_ / 2, 0.02) for s in (-1, 1)]
            bits += [upright(board(tall_ + 0.1, 0.11, 0.1, rng).turn('y', PI / 2)).move(s * w, 0, 0.02) for s in (-1, 1)]
            bits = [q.paint('#8a5a38', WOOD, 0.1, rng) for q in bits]
            for i in range(-4, 5):
                for way in (1, -1):
                    # Diamonds of lead, cut to the frame.
                    a = np.array([(t, way * (t - i * 0.2)) for t in np.linspace(-w, w, 60)])
                    a = a[np.abs(a[:, 1]) < tall_ / 2]
                    if len(a) > 3:
                        bits.append(tube(np.column_stack([a[[0, -1]], [-0.05, -0.05]]), 0.008, 5, 0.2).paint('#3a3840', IRON))
            put(on_side(join(bits), x, (y0 + y1) / 2, side))
            put(on_side(board(2 * w + 0.3, 0.05, 0.2, rng, chips=0.6).paint('#8a6844', WOOD, 0.1, rng), x, y0 - 0.06, side, 0.07))
            us, vs = np.linspace(-w, w, 9), np.linspace(-tall_ / 2, tall_ / 2, 8)
            A, B = np.meshgrid(us, vs, indexing='ij')
            glass = sheet(np.stack([A, B, np.full(A.shape, -0.06)], -1), np.stack([A, B], -1))
            glass.tint[:] = (0.75 + 0.3 * noise(np.arange(len(glass)) * 0.9, 3 + side))[:, None, None] * np.array([1.25, 1.05, 0.8])
            glass.mat[:] = CLAY
            panes.append(on_side(glass, x, (y0 + y1) / 2, side))
            days.append(((x, (y0 + y1) / 2, side * (float(half(x, y1)) - 0.12)), 42, 0.7, (x + 0.3, TOP + 0.4, 0)))
            # Curtains, one of them a flag from somewhere.
            for s in (-1, 1):
                put(on_side(more.cloth(rng, 0.2, tall_ + 0.16, '#6d2a34', ['#6d2a34', '#7c3440'], 2.0, torn=0.1).move(s * (w + 0.09), tall_ / 2 + 0.12, 0.09), x, (y0 + y1) / 2, side))
            put(on_side(tube([(-w - 0.2, tall_ / 2 + 0.12, 0.1), (w + 0.2, tall_ / 2 + 0.12, 0.1)], 0.012, 7, 0.4).paint('#a8742f', BRASS), x, (y0 + y1) / 2, side))
    days.append(((X1 + 0.1, TOP + 1.0, 0), 60, 1.1, (-8, TOP + 0.4, 0)))
    # The captain's bunk. Whoever gets there first is captain.
    k = BOX('bunk')
    x, z = (k['x0'] + k['x1']) / 2, (k['z0'] + k['z1']) / 2
    put(more.bunk(rng, k['x1'] - k['x0'], k['z1'] - k['z0'], 0.4, ['#40605c', '#b08a4a', '#40605c', '#6d2f26'], -1).turn('y', PI).move(x, TOP, z))
    put(more.rug(rng, 2.0, 1.35, ['#6d2a24', '#6d2a24', '#b08a4a', '#2f4d50', '#2f4d50', '#b08a4a']).turn('y', 0.1).move(-7.4, TOP, 0.1))
    # To port, a chest of what the crew is not told about, the world, and a shelf over it.
    z = lambda x, off=0.32: -(float(half(x, TOP + 0.2)) - off)
    put(more.trunk(rng, 0.78, 0.38, 0.46).turn('y', 0.12).move(-7.5, TOP, z(-7.5)), more.trunk(rng, 0.6, 0.3, 0.38).turn('y', 0.05).move(-7.5, TOP + 0.52, z(-7.5)))
    put(more.globe(rng, 0.17).move(-8.6, TOP, z(-8.6, 0.3)).scale(1), seeded('bucket', 48).move(-5.65, TOP, -2.55))
    for i in range(5):
        a = i / 5 * 2 * PI
        put(tube([(-5.65 + math.cos(a) * 0.05, TOP + 0.05, -2.55 + math.sin(a) * 0.05), (-5.65 + math.cos(a) * 0.12, TOP + 0.55 + 0.08 * math.sin(i * 5), -2.55 + math.sin(a) * 0.12)], 0.024, 8, 0.4).paint(['#cdb88a', '#b9a67c', '#d8c9a0'][i % 3], CLOTH))
    ledge(-7.85, TOP + 1.28, -1, 1.0, ((books(6), -0.22), (jar, 0.08), ('candle', 0.24), (bottle, 0.4)), 700)
    ledge(-7.85, TOP + 1.32, 1, 1.0, ((books(5), 0.2), (jar, -0.08), (more.helmet, -0.32)), 710)
    # Walls: whose portrait it was is no longer clear.
    gold = lambda w, h: join(*[upright(board(w + 0.12, 0.05, 0.07, rng)).move(0, s * h / 2, 0) for s in (-1, 1)], *[upright(board(h + 0.1, 0.05, 0.07, rng).turn('y', PI / 2)).move(s * w / 2, 0, 0) for s in (-1, 1)]).paint('#a8742f', BRASS)
    for (x, f, v, y, w, h, kind) in ((X1, -1, 1.35, TOP + 1.2, 0.46, 0.6, 0), (X1, -1, -1.3, TOP + 1.25, 0.4, 0.5, 2), (X1, -1, 2.1, TOP + 1.3, 0.34, 0.42, 1), (X0, 1, -0.95, TOP + 1.25, 0.34, 0.46, 1), (X0, 1, 0.95, TOP + 1.25, 0.34, 0.46, 2)):
        put(on_wall(join(more.poster(rng, w, h, kind), gold(w, h).move(0, 0, 0.03)), x + f * 0.01, f, v, y))
    # Overhead, a stuffed fish with opinions, and glass floats.
    fish = lathe([(1e-4, -0.42), (0.05, -0.36), (0.12, -0.2), (0.15, 0.0), (0.12, 0.2), (0.05, 0.32), (0.035, 0.36)], 16, wear=np.zeros(7)).paint('#5f7a5a', (0.1, 0.4, 1)).turn('z', PI / 2).scale(1, 1.15, 0.7)
    fish.shade(lambda p: np.where(p[:, 1] < -0.04, 1.9, 0.9) + 0.25 * noise(p[:, 0] * 22, 4))
    fins = [tube([(-0.36, 0, 0), (-0.52, 0.16, 0)], [0.03, 0.012], 5), tube([(-0.36, 0, 0), (-0.54, -0.14, 0)], [0.03, 0.012], 5), tube([(0.05, 0.15, 0), (-0.1, 0.29, 0)], [0.035, 0.01], 5)]
    eyes = [more.ball(0.028, '#e8dca8', CLAY, 8).move(0.3, 0.05, s * 0.06) for s in (-1, 1)] + [more.ball(0.013, '#141216', CLAY, 6).move(0.312, 0.053, s * 0.084) for s in (-1, 1)]
    put(join(fish, *[f.paint('#8c4a3a', (0, 0.5, 1)) for f in fins], *eyes).turn('y', 0.5).move(-6.4, HIGH - 0.34, -0.95))
    for s in (-0.2, 0.2):
        put(tube([(-6.4 + s, HIGH - 0.2, -0.95 - s * 0.5), (-6.4 + s, HIGH, -0.95 - s * 0.5)], 0.005, 4).paint('#ab9064', ROPE))
    put(more.net(np.random.default_rng(12), 1.6, 0.24, 0.7, 5).turn('y', 0.1).move(-8.6, HIGH - 0.13, -1.5))
    wire, glass, spots = more.bulbs([(-5.7, HIGH - 0.12, 1.2), (-6.7, HIGH - 0.3, 1.9), (-7.9, HIGH - 0.14, 1.7), (-9.2, HIGH - 0.3, 1.2)], ['#ff9a3c', '#ffc65a', '#ff6a3c', '#7fd0a0'])
    put(wire)
    glowing.append(glass)
    glows.extend((tuple(p - (0, 0.1, 0)), '#ff9a4a', 0.6) for p in spots[1::3])
    # Pegs for the diving suits, on a board that has been painted round them.
    for p in SHIP['pegs']:
        put(across(upright(board(0.72, 0.04, 0.24, rng, chips=0.7)).paint('#6f5b48', WOOD, 0.1, rng), X0 + 0.03, 1).move(0, p['y'] + 0.02, p['z']))


# --- what the game draws itself, so that it still shades the room --------------------------------------

def stand_ins():
    slab = lambda x0, x1, y0, y1, z0, z1: ghosts.append(kit.stick(x1 - x0, y1 - y0, z1 - z0, np.random.default_rng(1), 0).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    for l in SHIP['ladders'][:3]:
        if X0 < l['x'] < X1 and l['y0'] < HIGH and l['y1'] > LOW - 0.1:
            a, b = max(l['y0'], LOW), min(l['y1'] + 0.78, HIGH)
            for z in (-0.27, 0.27):
                slab(l['x'] - 0.43, l['x'] - 0.37, a, b, l['z'] + z - 0.03, l['z'] + z + 0.03)
            for y in np.arange(a + 0.29, min(b, l['y1']), 0.29):
                slab(l['x'] - 0.41, l['x'] - 0.37, y - 0.02, y + 0.02, l['z'] - 0.25, l['z'] + 0.25)
    if NAME == 'guns':
        s = SHIP['spares']
        ghosts.append(lathe([(1e-4, 0.01), (0.33, 0.01), (0.33, 0.93), (1e-4, 0.93)], 20, wear=np.zeros(4)).move(s['x'], LOW, s['z']))
        for c in SHIP['cannons']:
            slab(c['x'] - 0.3, c['x'] + 0.3, 0.14, 0.7, c['z'] - 0.5, c['z'] + 0.5)


def weather(s):
    """Soot over the lamps, and damp along the foot of everything, which in the bottom of her is slime."""
    high = {'bottom': 0.75, 'guns': 0.3, 'powder': 0.2, 'cabin': 0.15}[NAME]

    def stains(p):
        k = np.ones((len(p), 3))
        edge = (half(p[:, 0], p[:, 1]) - np.abs(p[:, 2]) < 0.12) | (p[:, 0] < X0 + 0.1) | (p[:, 0] > X1 - 0.1)
        for lamp in LAMPS:
            d = np.hypot(p[:, 0] - lamp['x'], p[:, 2] - lamp['z'])
            k -= (0.4 * np.clip(1 - d / 0.6, 0, 1) * (p[:, 1] > lamp['y'] - 0.2))[:, None]
        line = LOW + high + 0.16 * noise(p[:, 0] * 3 + p[:, 2] * 2, 5)
        damp = np.clip((line - p[:, 1]) / 0.35, 0, 1) * edge
        k *= 1 + damp[:, None] * (np.array([0.5, 0.86, 0.6] if NAME == 'bottom' else [0.66, 0.72, 0.7]) - 1)
        if NAME == 'guns':  # Burnt powder, up and in from every port.
            for c in SHIP['cannons']:
                d = np.sqrt(((p[:, 0] - c['x']) / 0.9) ** 2 + ((p[:, 1] - PORT['top']) / 0.6) ** 2)
                k *= 1 - (0.55 * np.clip(1.25 - d, 0, 1) * (p[:, 2] * c['z'] > 0) * (np.abs(p[:, 2]) > 1.9))[:, None]
        return np.clip(k, 0.15, 1.3)
    return s.shade(stains)


FURNISH = {'bottom': bottom, 'guns': guns, 'powder': powder, 'cabin': cabin}
for build in (sides, bulkheads, decks, FURNISH[NAME], stand_ins):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
room = weather(join(parts))
SIZE = {'guns': 3072, 'bottom': 3072}.get(NAME, 2560) // (2 if bake.FAST else 1)
uv = bake.unwrap(room, SIZE)
seen = bake.bake(room, uv, SIZE, {'lanterns': LAMPS, 'portholes': []}, f'public/textures/{NAME}-light.webp', glows, join(ghosts) if ghosts else None, days, AIR, 112)
seen |= room.mat[:, 1] > 0.99
print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
room.keep(seen)
uv = uv[seen]
shapes = {'room': room}
if glowing:
    shapes['glow'] = join(glowing)
if panes:
    shapes['pane'] = join(panes)
path = f'public/models/{NAME}.glb'
glb.write_glb(path + '.tmp', shapes, {'room': np.stack([uv[..., 0], 1 - uv[..., 1]], -1)})
os.replace(path + '.tmp', path)
print(f'{path} written')
