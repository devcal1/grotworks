"""One of the rooms inside the *Flying Fortnight*, and everything fixed in it, with its light baked. Name the room: flight, bay, wings, works or tail."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, glb, props_kit as kit
from grot.airframe import BAY, CRAWL, DOME, FLOORS, GIRTH, GLASS, PLANE, SIZES, SKIN, TUNNEL, WALLS, Barrel, angle, black, disc, fit, middle, side_at, thick, without
from grot.hull import beam_between, flat_boards, gauge, hung_coil, patch, pipe, planking, shelf, upright
from grot.shape import BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, board, join, lathe, noise, prism, rivet, rope, sheet, smooth_path, strap, tube

PI = math.pi
NAME = sys.argv[-1]
FORE, WORKS, TAIL = WALLS['fore'], WALLS['works'], WALLS['tail']
X0, X1, LOW = {'flight': (FORE[1], GLASS, FLOORS['flight']), 'bay': (WORKS[1], FORE[0], FLOORS['bay']), 'wings': (WORKS[1], 4.23, FLOORS['wing']),
               'works': (TAIL[1], WORKS[0], FLOORS['works']), 'tail': (-13.92, TAIL[0], FLOORS['tail'])}[NAME]
rng = np.random.default_rng(2600 + len(NAME) * 41 + ord(NAME[0]))
IN = Barrel()
parts, glowing, panes, glows, days, ghosts = [], [], [], [], [], []
LAMPS = [{**l, 'power': 8} for l in PLANE['fittings']['lanterns'] if X0 < l['x'] < X1 and NAME != 'wings']
WALL, FLOOR, TRIM = {
    'flight': (('#66705a', '#77785c', '#5d6a60', '#6f6a50'), '#8f7454', '#54443c'),
    'bay': (('#7a4136', '#6e4a3e', '#80503c', '#5f4a48'), '#96784f', '#4a3c38'),
    'wings': (('#5f5a4c', '#6b5f4c', '#575a50', '#665240'), '#7d654a', '#4a3b34'),
    'works': (('#55646a', '#5f6a66', '#6a6252', '#4f5c66'), '#87694c', '#4d3e38'),
    'tail': (('#8a7348', '#7c6a4a', '#8c6a42', '#6f6a50'), '#86694a', '#54433a'),
}[NAME]
# Never one where a hole may be torn.
RIBS = {'flight': [5.46, 7.95], 'bay': [-1.72, 0.27, 2.62, 4.62], 'wings': [], 'works': [-7.5, -5.62, -2.53], 'tail': [-8.1, -10.12, -11.45, -12.55, -13.5]}[NAME]
AIR = {'flight': (0.07, 0.066, 0.08), 'bay': (0.058, 0.044, 0.056), 'wings': (0.05, 0.036, 0.04), 'works': (0.06, 0.052, 0.066), 'tail': (0.066, 0.054, 0.056)}[NAME]
IRONS, BRASSY = '#3a3840', '#a8742f'


def put(*shapes):
    parts.extend(shapes)


def seeded(name, seed, *args, **more_):
    return getattr(kit, name)(np.random.default_rng(seed), *args, **more_)


def on_wall(s, x, facing, z, y):
    """Hang something, made facing +Z, on a wall across her."""
    return s.turn('y', facing * PI / 2).move(x, y, z)


def on_side(s, x, y, side, out=0.0, upright=True):
    a = angle(x, y)
    return IN.stand(s, x, a if side > 0 else PI - a, out, upright)


def roof(x, z=0.0):
    """Just under her roof."""
    return float(middle(x) + np.sqrt(max(0.0, (thick(x) * SKIN) ** 2 - z * z))) - 0.03


def ledge(x, y, side, length, things, seed, deep=0.2):
    kept = [shelf(rng, length, deep)]
    for i, (make, off) in enumerate(things):
        made = make(np.random.default_rng(seed + i)) if callable(make) else seeded(make, seed + i)
        kept.append(made.move(off, 0.002, deep / 2))
    put(on_side(join(kept), x, y, side, 0.03))


# --- the room itself --------------------------------------------------------------------------------

def shell(spans, cut=(), stops=None):
    """Planks round her between angles, in stretches from rib to rib. `cut` is (x0, x1, a0, a1)."""
    holes = [(*IN.span(a, b), c * GIRTH, d * GIRTH) for a, b, c, d in cut]
    xs = stops or sorted({X0 - 0.03, *(r for r in RIBS if X0 + 0.4 < r < X1 - 0.4), X1 + 0.03})
    for a0, a1 in spans:
        v0, v1 = a0 * GIRTH - 0.05, a1 * GIRTH + 0.05
        many = max(1, round((v1 - v0) / 3))
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            # Each stretch in two or three colours, as the tins ran out.
            for k in range(many):
                lo, hi = v0 + (v1 - v0) * k / many, v0 + (v1 - v0) * (k + 1) / many
                for piece in without(holes, *IN.span(a, b), lo, hi):
                    put(IN.bend(planking(rng, *piece, colour=WALL[(i * 3 + k * 2) % 4])))
        for piece in without(holes, *IN.span(xs[0] - 0.05, xs[-1] + 0.05), v0 - 0.08, v1 + 0.08):
            put(IN.bend(black(*piece)))


def rib(x, a0, a1, deep=0.15, wide=0.2):
    v0, v1 = a0 * GIRTH, a1 * GIRTH
    s = board(v1 - v0, deep, wide, rng, step=0.16, rough=0.008, bow=0.0, chips=0.5, wear_width=0.03, radius=0.02)
    s.turn('z', PI / 2).turn('y', -PI / 2).move(IN.u(x), (v0 + v1) / 2, 0.04).paint(TRIM, WOOD, 0.1, rng)
    bits = [s.keep(s.flat_normals[:, 2] > -0.3)]
    bits += [upright(strap(wide + 0.03, 0.07, 0.012, rng, 2)).move(IN.u(x), v, 0.042 + deep / 2) for v in np.arange(v0 + 0.55, v1 - 0.3, 1.25)]
    put(IN.bend(join(bits)))


def bulkhead(x, facing, y0, y1, ways, colour):
    """A wall across her. `ways` are the doorways through it: (z0, z1, y0, y1)."""
    r = float(thick(x)) * SKIN + 0.04
    lay = lambda s: s.turn('y', facing * PI / 2).move(x, 0, 0)
    # A wall facing the bow has its u along -z.
    cut = [(-b, -a, c, d) for a, b, c, d in ways] if facing > 0 else list(ways)
    top = min(y1, float(middle(x)) + r)
    for piece in without(cut, -r, r, y0, top):
        put(lay(disc(planking(rng, *piece, colour=colour), x, 0.02)))
    for piece in without(cut, -r - 0.06, r + 0.06, y0 - 0.05, top + 0.05):
        put(lay(disc(black(*piece), x, 0.1)))


def post(x, y0, y1, z, wide=0.1, deep=0.1, colour=None, chips=0.6):
    """An upright: `wide` across her and `deep` along her."""
    s = board(y1 - y0, deep, wide, rng, step=0.25, rough=0.006, chips=chips, wear_width=0.024, radius=0.014).turn('z', PI / 2)
    return s.move(x, (y0 + y1) / 2, z).paint(colour or TRIM, WOOD, 0.12, rng)


def frame(x0, x1, half, low, high, colour='#7d6246'):
    """The timbers round a doorway, standing proud of the wall on both sides."""
    x = (x0 + x1) / 2
    for s in (-1, 1):
        put(post(x, low, high + 0.1, s * (half + 0.045), 0.1, x1 - x0 + 0.1, colour))
    put(beam_between(rng, (x, high + 0.055, -half - 0.12), (x, high + 0.055, half + 0.12), 0.11, x1 - x0 + 0.13, colour))


def under(x0, x1, z0, z1, y, up=True):
    """Darkness behind the boards of a floor, or of a ceiling."""
    A, B = np.meshgrid(np.linspace(x0, x1, max(2, int((x1 - x0) / 0.25) + 1)), np.linspace(z0, z1, max(2, int((z1 - z0) / 0.6) + 1)), indexing='ij')
    return sheet(np.stack([A, np.full(A.shape, y), B], -1), np.stack([A, B], -1), flip=up).paint('#0a0709', (0, 1, 0))


def deck(x0, x1, y, colour=None, down=False):
    """Boards from side to side of her, with their top, or their underside, at y."""
    wide = float(max(side_at(x0, y), side_at(x1, y))) + 0.02
    lo, hi = (0.22, 0.36) if down else (0.15, 0.32)
    put(fit(flat_boards(rng, x0, x1, -wide, wide, y, colour or FLOOR, lo, hi, (1.0, 2.6), 0.05, down=down, nails=not down), 0.02))
    put(fit(under(x0 - 0.03, x1 + 0.03, -wide - 0.02, wide + 0.02, y + (0.055 if down else -0.055), not down), 0.05))


def riser(x, facing, y0, y1, half, colour='#6b5642'):
    put(planking(rng, -half, half, y0, y1, colour=colour).turn('y', facing * PI / 2).move(x, 0, 0), black(-half, half, y0, y1).turn('y', facing * PI / 2).move(x, 0, 0))


def nosing(x, y, half, colour='#a08a6c'):
    put(beam_between(rng, (x, y - 0.012, -half), (x, y - 0.012, half), 0.05, 0.07, colour, 0.8))


def lamps():
    for lamp in LAMPS:
        put(strap(0.2, 0.08, 0.012, rng, 2).turn('x', PI).turn('y', 0.4).move(lamp['x'], lamp['y'] - 0.001, lamp['z']))


# --- what is in more than one ------------------------------------------------------------------------

jar = lambda r: more.jar(r, r.uniform(0.045, 0.062), r.uniform(0.12, 0.18))
books = lambda n: (lambda r: more.books(r, n))
# Where bombs come through from the works, on their rail.
SLOTS = [(s * 1.12 - 0.4, s * 1.12 + 0.4, 0.14, 0.78) for s in (-1, 1)]


def slot_frames(x):
    for s in (-1, 1):
        for y in (0.1, 0.82):
            put(beam_between(rng, (x, y, s * 1.12 - 0.44), (x, y, s * 1.12 + 0.44), 0.07, 0.1, '#7d6246'))
        put(post(x, 0.1, 0.82, s * 0.69, 0.07, 0.1, '#7d6246'))


def speaking_tube(points):
    put(pipe(rng, points, 0.028, BRASSY, BRASS, clips=[(p, 'x') for p in points[1:-1]]))


def irons(x, way):
    """What spare boards lie on, for the stores nearest a wall."""
    s = min((q for q in PLANE['stores'] if q['of'] == 'plank'), key=lambda q: abs(q['x'] - x))
    for z in (s['z'] - 0.33, s['z'] + 0.33):
        put(tube([(x, s['y'] - 0.37, z), (x + way * 0.24, s['y'] - 0.37, z), (x + way * 0.26, s['y'] - 0.31, z)], 0.017, 7, 0.4).paint(IRONS, IRON), strap(0.16, 0.05, 0.01, rng, 2).turn('z', -way * PI / 2).move(x + way * 0.005, s['y'] - 0.37, z))


def lights(points, strong):
    """Bulbs along a wire, one in three of which gives any light."""
    wire, bulbs, spots = more.bulbs(points, ['#ff9a3c', '#ffc65a', '#7fd0a0', '#ff6a3c'])
    put(wire)
    glowing.append(bulbs)
    glows.extend((tuple(p - (0, 0.1, 0)), '#ff9a4a', strong) for p in spots[1::3])


def bulb(x, y, z, strong):
    glowing.append(lathe([(1e-4, -0.05), (0.03, -0.045), (0.042, -0.01), (0.03, 0.03), (0.015, 0.045)], 12, wear=np.zeros(5)).paint((1.0, 0.6, 0.22), CLAY).move(x, y, z))
    put(tube([(x, y + 0.04, z), (x, roof(x, z) + 0.03, z)], 0.012, 6, 0.3).paint(IRONS, IRON))
    glows.append(((x, y - 0.08, z), '#ffa050', strong))


def grips(x, y, foot):
    """What a gunner takes hold of: two handles on a stalk, with more brass about them than they need."""
    tall = y - foot
    put(lathe([(0.11, 0), (0.115, 0.02), (0.06, 0.05), (0.045, 0.08), (0.032, tall - 0.12), (0.05, tall - 0.09), (0.05, tall - 0.04), (0.03, tall - 0.02)], 14).paint('#4a4a52', IRON).move(x, foot, 0))
    put(tube([(x, y - 0.06, -0.19), (x, y - 0.06, 0.19)], 0.024, 9, 0.4).paint('#4a4a52', IRON))
    for s in (-1, 1):
        put(lathe([(1e-4, -0.09), (0.03, -0.085), (0.034, -0.07), (0.026, -0.05), (0.031, 0), (0.026, 0.05), (0.034, 0.07), (0.03, 0.085), (1e-4, 0.09)], 12).paint('#8f5a30', WOOD).move(x, y, s * 0.17))
        put(more.ball(0.02, '#b8432c', CLAY, 8).move(x, y + 0.095, s * 0.17))
    put(more.cog(0.075, 12, 0.02, BRASSY, BRASS).turn('y', PI / 2).move(x + 0.04, foot + tall * 0.45, 0))


# --- each room -----------------------------------------------------------------------------------------

def flight():
    low = angle(6.5, LOW - 0.05)
    shell([(low, PI - low)])
    for x in RIBS:
        rib(x, angle(x, LOW), PI - angle(x, LOW))
    rib(GLASS - 0.1, angle(GLASS, LOW), PI - angle(GLASS, LOW), 0.17, 0.16)
    bulkhead(X0, 1, LOW - 0.02, 3, [(-0.6, 0.6, LOW - 0.1, 0.9)], WALL[1])
    frame(*FORE, 0.6, LOW, 0.9)
    deck(X0, 8.62, LOW)
    # Down into the nose.
    nose = FLOORS['nose']
    for i, x in enumerate((9.26, 9.04, 8.82)):
        y0, y1 = nose + 0.225 * i, nose + 0.225 * (i + 1)
        half = float(side_at(x, y1)) - 0.01
        riser(x, 1, y0 - 0.02, y1, half)
        deck(x - 0.24, x, y1, '#96784f')
        nosing(x, y1, half)
    half = float(side_at(8.6, LOW)) - 0.01
    riser(8.6, 1, nose + 0.66, LOW, half)
    nosing(8.6, LOW, half)
    for a, b in ((9.24, 10.0), (10.0, 10.6), (10.6, 11.12)):
        deck(a, b, nose)
    # The wheel's post, footed with whatever was heavy, and the cables she is steered by.
    w = SIZES['wheel']['x']
    put(post(w + 0.02, LOW, 0.2, 0, 0.15, 0.13, '#7d5a3a'))
    put(lathe([(0.24, 0), (0.24, 0.05), (0.2, 0.09), (0.12, 0.11)], 18).paint(IRONS, IRON).move(w + 0.02, LOW, 0))
    put(upright(lathe([(0.09, -0.02), (0.1, 0.0), (0.1, 0.05), (0.06, 0.07)], 16)).paint(BRASSY, BRASS).turn('y', -PI / 2).move(w - 0.04, 0.16, 0))
    for s in (-1, 1):
        put(rope([(w + 0.05, 0.1, s * 0.09), (w + 0.09, -0.1, s * 0.13), (w + 0.1, LOW, s * 0.16)], 0.012, step=2))
    # Levers for the four engines, each with a knob off a different bed.
    x, z = 7.55, -float(side_at(7.55, -0.2)) + 0.17
    put(board(0.62, 0.34, 0.2, rng, chips=0.6).paint('#6d5138', WOOD, 0.1, rng).move(x, LOW + 0.17, z), board(0.66, 0.04, 0.25, rng).paint('#8a6844', WOOD, 0.1, rng).move(x, LOW + 0.36, z))
    for i, tone in enumerate(('#b8432c', '#d6b24a', '#3f7f78', '#d8cba8')):
        at = np.array([x - 0.21 + i * 0.14, LOW + 0.38, z])
        tip = at + (0.05 * math.sin(i * 2.4), 0.24, 0.04)
        put(tube([at, tip], 0.012, 7, 0.5).paint('#8d929c', IRON), more.ball(0.034, tone, CLAY, 10).move(*tip), strap(0.09, 0.05, 0.006, rng, 0, BRASSY).move(*at))
    # On the walls, above where she tears.
    ledge(6.95, 1.12, 1, 0.95, ((books(5), -0.24), ('mug', 0.05), (jar, 0.2), ('bottle', 0.35)), 510)
    ledge(6.45, 1.12, -1, 0.85, ((lambda r: more.globe(r, 0.09), -0.26), ('mug', -0.04), (books(4), 0.2)), 530)
    for x, y, s, kind in ((8.28, 0.62, 1, 0), (8.3, 0.7, -1, 1)):
        put(on_side(more.poster(rng, 0.34, 0.44, kind).turn('z', 0.08 * s), x, y, s, 0.02, False))
    put(on_side(hung_coil(rng, 0.46, 0.26, 0.016), 8.32, 0.1, 1, 0.02), on_side(patch(rng, 0.8, 0.17, 0.15, 2), 6.6, -0.2, 1, 0.02, False), on_side(patch(rng, 0.7, 0.16, -0.2, 1), 6.2, 1.45, -1, 0.02, False))
    # The bulkhead behind: the bell on its bracket, and a record of raids.
    irons(X0, 1)
    b = PLANE['bell']
    at = (b['x'] + 0.03, b['y'], b['z'])
    put(lathe([(0.125, -0.1), (0.128, -0.09), (0.092, -0.05), (0.076, 0.03), (0.052, 0.09), (0.02, 0.115), (1e-4, 0.12)], 22).paint(BRASSY, BRASS).move(*at), more.ball(0.026, IRONS, IRON, 8).move(0, -0.11, 0).move(*at))
    put(rope([(0, -0.1, 0), (0.005, -0.22, 0), (0, -0.34, 0)], 0.012, '#cbb98a', step=1.6).move(*at), more.ball(0.028, '#a8322a', CLOTH, 8).move(0, -0.36, 0).move(*at))
    put(tube(smooth_path([(X0, b['y'] + 0.2, b['z']), (X0 + 0.1, b['y'] + 0.22, b['z']), (at[0], b['y'] + 0.12, b['z'])], 0.03), 0.016, 7, 0.4).paint(IRONS, IRON))
    put(on_wall(more.poster(rng, 0.36, 0.42, 0), X0 + 0.02, 1, 0.0, 1.32))
    for i in range(9):
        put(on_wall(board(0.012, 0.012, 0.12, rng, step=0.1).turn('x', PI / 2).paint('#cbbf9f', CLAY), X0 + 0.022, 1, -0.75 - i * 0.034 - 0.02 * (i // 5), 1.1).move(0, rng.uniform(-0.01, 0.01), 0))
    # Overhead: the tube she is shouted down, supper, and lights.
    speaking_tube([(8.45, 0.98, 1.05), (8.45, 1.3, 1.0), (7.6, 1.42, 0.96), (6.4, 1.44, 0.96), (5.22, 1.44, 0.96)])
    put(more.horn(rng, 0.2, 0.1).turn('y', PI).move(8.45, 0.98, 1.05))
    put(more.net(np.random.default_rng(5), 1.3, 0.2, 0.7, 3).move(7.15, roof(7.15) - 0.08, -0.45), more.strung(rng, 'onions', 6, 0.42).move(5.75, roof(5.75, 0.75), 0.75), more.ham(rng, 0.3).move(5.8, roof(5.8, 0.7), -0.7))
    lights([(5.3, 1.62, 0.72), (6.3, 1.5, 0.95), (7.3, 1.62, 0.78), (8.4, 1.52, 0.7)], 0.45)
    put(more.rug(rng, 1.5, 1.0, ['#6d2a24', '#b08a4a', '#2f4d50', '#2f4d50', '#b08a4a']).turn('y', 0.06).move(6.55, LOW + 0.004, 0.0))
    # The bomb sight: a brass telescope let into a chest, with a cushion for whoever has to kneel at it.
    c = SIZES['sight']['x']
    put(board(0.44, 0.6, 0.54, rng, chips=0.5, radius=0.02).paint('#7a4a30', WOOD, 0.08, rng).move(c + 0.02, nose + 0.3, 0), board(0.5, 0.05, 0.6, rng, chips=0.6).paint('#96663c', WOOD, 0.08, rng).move(c + 0.02, nose + 0.62, 0))
    for z in (-0.2, 0.2):
        put(upright(strap(0.5, 0.05, 0.01, rng, 4, BRASSY)).turn('z', PI / 2).turn('y', -PI / 2).move(c - 0.205, nose + 0.31, z))
    scope = lathe([(0.052, 0), (0.06, 0.01), (0.06, 0.05), (0.045, 0.06), (0.045, 0.2), (0.058, 0.21), (0.058, 0.25), (0.066, 0.26), (0.066, 0.46), (0.08, 0.47), (0.08, 0.52), (0.066, 0.53), (0.066, 0.62)], 22).paint('#b07c34', BRASS)
    put(scope.turn('z', PI + 0.42).move(c - 0.15, nose + 1.06, 0))
    put(lathe([(0.05, 0), (1e-4, 0.003)], 16, wear=[0, 0]).paint('#141a20', (0, 0.05, 1)).turn('z', 0.42).move(c - 0.152, nose + 1.063, 0))
    for s in (-1, 1):
        put(more.cog(0.085, 14, 0.02, BRASSY, BRASS).move(c - 0.02, nose + 0.76, s * 0.1), tube([(c - 0.12, nose + 0.77, s * 0.1), (c - 0.12, nose + 0.77, s * 0.22)], 0.02, 9, 0.4).paint('#8f5a30', WOOD))
    put(on_wall(gauge(0.07, 0.6), c - 0.2, -1, 0.0, nose + 0.42))
    cushion = lathe([(1e-4, 0), (0.2, 0.0), (0.25, 0.04), (0.2, 0.085), (1e-4, 0.07)], 20, wear=np.zeros(5)).paint('#6d2f3a', CLOTH).shade(lambda p: 0.85 + 0.25 * noise(p[:, 0] * 9 + p[:, 2] * 7, 3))
    put(cushion.scale(1, 1, 1.25).move(9.72, nose, 0))
    put(seeded('chart', 6).turn('y', 0.7).move(10.35, nose + 0.002, 0.62), seeded('mug', 7).move(10.75, nose, -0.38))
    # All that glass.
    days.append(((10.9, 0.3, 0), 190, 2.3, (6.5, -0.2, 0)))
    days.append(((9.9, 1.55, 0), 90, 1.6, (9.7, -1.3, 0)))


def bay():
    r = float(thick(1)) * SKIN
    edge, high = -50 * PI / 180, math.asin(0.86 / r)
    # Lower where the crawlway passes over, or it would come up through the floor of that.
    over, way = math.asin(0.62 / r), (CRAWL['x0'] - 0.06, CRAWL['x1'] + 0.06)
    shell([(edge, high), (PI - high, PI - edge)], [(*way, over, high + 0.2), (*way, PI - high - 0.2, PI - over)])
    shell([(high, PI - high)], stops=[4.2, X1 + 0.03])
    for x in RIBS:
        for a0, a1 in ((edge, high), (PI - high, PI - edge)) if x < 4.2 else ((edge, PI - edge),):
            rib(x, a0, a1)
    # Aft is the works, and forward, up the ladder, the flight deck.
    bulkhead(X0, 1, LOW - 0.16, 0.88, [(-0.6, 0.6, LOW - 0.2, 0.0), *SLOTS], WALL[3])
    bulkhead(X1, -1, LOW - 0.16, 3, [(-0.6, 0.6, FLOORS['flight'], 0.9)], WALL[3])
    frame(*WORKS, 0.6, LOW, 0.0)
    slot_frames(X0 + 0.03)
    for s in (-1, 1):  # Sacking, to keep the draught in the bay.
        put(on_wall(more.cloth(rng, 0.76, 0.6, '#3d342e', None, 3.0, torn=0.12), X0 - 0.1, 1, s * 1.12, 0.78))
    # Over it all, the crawl tunnel, and the great beam that her wings hang on.
    a, b, spar = CRAWL['x0'] - 0.1, CRAWL['x1'] + 0.1, 0.5
    deck(X0, a, 0.85, '#5a4640', down=True)
    deck(b, 4.24, 0.85, '#5a4640', down=True)
    deck(a, b, spar, '#6b4a34', down=True)
    wide = float(side_at(a, 0.7))
    for x, facing in ((a, -1), (b, 1)):
        riser(x, facing, spar, 0.88, wide, '#6b4a34')
        for z in (-1.35, -0.7, 0.0, 0.7, 1.35):
            put(upright(strap(0.3, 0.1, 0.014, rng, 3)).turn('z', PI / 2).turn('y', facing * PI / 2).move(x + facing * 0.016, 0.68, z))
    # The end of the tunnel, over the ladder.
    bulkhead(4.23, 1, 0.8, 3, [(-TUNNEL, TUNNEL, FLOORS['tunnel'], 1.8)], WALL[1])
    nosing(4.25, 0.94, 0.58)
    for s in (-1, 1):
        put(post(4.25, 0.9, 1.78, s * 0.54, 0.09, 0.08, '#7d6246'))
    # The catwalk, on bearers, and what the doors hang from.
    put(flat_boards(rng, X0, X1, -0.34, 0.34, LOW, FLOOR, 0.16, 0.24, (0.9, 2.2), 0.05, lift=0.004))
    for s in (-1, 1):
        put(beam_between(rng, (X0, LOW - 0.08, s * 0.31), (X1, LOW - 0.08, s * 0.31), 0.13, 0.07, '#6b5038'))
        put(beam_between(rng, (X0, -1.5, s * BAY['half']), (X1, -1.5, s * BAY['half']), 0.16, 0.14, TRIM))
        for x in np.arange(X0 + 0.5, X1, 0.86):
            put(upright(strap(0.16, 0.05, 0.012, rng, 2)).turn('y', 0 if s < 0 else PI).move(x, -1.47, s * (BAY['half'] - 0.075)))
    for x in (X0 + 0.04, X1 - 0.04):
        put(beam_between(rng, (x, -1.5, -BAY['half']), (x, -1.5, BAY['half']), 0.16, 0.1, TRIM))
    # Racks: timbers with iron cradles, a chain on a pulley to each, and the rail that feeds them.
    for q in SIZES['racks']:
        x, s = q['x'], q['side']
        for dx in (-0.63, 0.63):
            put(post(x + dx, -1.02, 0.49, s * 0.77, 0.075, 0.075, '#7d6246'))
            put(beam_between(rng, (x + dx, -0.99, s * 0.77), (x + dx, -0.99, s * 1.42), 0.08, 0.07, '#7d6246'))
        for y in (-0.62, 0.17):
            for z in (0.77, 1.45):
                put(beam_between(rng, (x - 0.68, y, s * z), (x + 0.68, y, s * z), 0.075, 0.06, '#8a6844'))
            for dx in (-0.36, 0.36):
                put(tube(smooth_path([(x + dx, y, s * 0.79), (x + dx * 0.9, y - 0.03, s * 0.9), (x + dx * 0.72, y - 0.01, s * 1.12), (x + dx * 0.9, y - 0.03, s * 1.34), (x + dx, y, s * 1.43)], 0.05), 0.014, 6, 0.5).paint(IRONS, IRON))
        put(more.chain((x, 0.84 if not a < x < b else spar, s * 0.74), (x, -0.25, s * 0.74), 0.026))
    for s in (-1, 1):
        for x0, x1 in ((X0, a), (b, 4.6)):
            put(board(x1 - x0, 0.07, 0.07, rng, chips=0.1, rough=0.002).paint('#4a4a52', IRON).move((x0 + x1) / 2, 0.815, s * 1.12))
            for x in np.arange(x0 + 0.3, x1 - 0.1, 0.7):
                put(strap(0.2, 0.05, 0.01, rng, 2).turn('x', PI).turn('y', PI / 2).move(x, 0.775, s * 1.12))
        # Pegs up the posts of the doorway, to climb by.
        for y in np.arange(FLOORS['flight'] + 0.25, 0.9, 0.29):
            put(tube([(X1 + 0.02, y, s * 0.66), (X1 - 0.12, y, s * 0.66)], 0.02, 8, 0.6).paint('#96784f', WOOD))
    # Encouragement for the bombs, and tools for when that fails.
    for x, s, k in ((0.59, 1, 0), (2.94, -1, 1)):
        put(on_side(more.poster(rng, 0.34, 0.4, k), x, 0.58, s, 0.02, False))
    put(on_wall(more.poster(rng, 0.3, 0.38, 0), X1 - 0.02, -1, 0.98, 0.45), on_wall(more.tools(rng, 0.62, 0.42), X1 - 0.02, -1, -1.08, 0.35))
    put(on_wall(hung_coil(rng, 0.5, 0.28, 0.018), X1 - 0.02, -1, 1.15, -0.1), on_side(patch(rng, 0.9, 0.18, 0.2, 2), 2.5, -0.75, 1, 0.02, False), on_side(patch(rng, 0.8, 0.17, -0.14, 2), -1.5, -0.5, -1, 0.02, False))
    # What comes up through the doors when they are open.
    days.extend(((x, -1.95, 0), 95, 2.0, (x, 1.0, 0.01)) for x in (-0.95, 1.45, 3.85))


def wings():
    """The tunnel over the bombs, the crossing, and the crawlway through each wing."""
    lo, top, out, x0, x1, t = FLOORS['wing'], CRAWL['top'], CRAWL['out'], CRAWL['x0'], CRAWL['x1'], FLOORS['tunnel']
    r = float(thick(1)) * SKIN
    slope = math.acos(0.5 / r)
    side = lambda s, z, facing: s.turn('y', 0 if facing > 0 else PI).move(0, 0, z)
    # Lined with boards, quilts and old mattresses, for the sake of everybody's knees.
    for a, b in ((X0, x0), (x1, X1)):
        put(flat_boards(rng, a, b, -0.52, 0.52, t, '#75644f', 0.18, 0.3, (0.8, 2.0), 0.05, lift=0.004), under(a, b, -0.56, 0.56, t - 0.055))
        shell([(slope - 0.03, PI - slope + 0.03)], stops=[a - 0.02, b + 0.02])
        for s in (-1, 1):
            u = (a, b) if s < 0 else (-b, -a)
            put(side(planking(rng, *u, t - 0.02, 1.82, colour=WALL[s > 0]), s * TUNNEL, -s), side(black(*u, t - 0.02, 1.84), s * TUNNEL, -s))
            for x in np.arange(a + 0.82, b - 0.3, 0.95):
                tones = [['#6d2f3a', '#c2a468', '#3f6a68'], ['#40605c', '#b08a4a', '#7a3a34'], ['#7a6a90', '#c9bfa4', '#4f6a3c']][int(rng.integers(3))]
                put(side(more.cloth(rng, 0.8, 0.52, tones[0], tones, 1.6, torn=0.04).move(-x if s > 0 else x, 1.6, 0.03), s * TUNNEL, -s))
        for x in np.arange(a + 0.35, b - 0.1, 0.95):
            put(beam_between(rng, (x, 1.79, -0.5), (x, 1.79, 0.5), 0.07, 0.1, TRIM), *[post(x, t, 1.8, s * 0.475, 0.05, 0.1) for s in (-1, 1)])
        for i, x in enumerate(np.arange(a + 0.5, b - 0.3, 0.92)):
            put(more.rug(rng, 0.84, 0.72, [['#8a7a5c', '#8a7a5c', '#6a4a44'], ['#6f7a70', '#a89a74', '#6f7a70'], ['#7a5a4a', '#a8875a', '#50605c']][i % 3]).turn('y', rng.uniform(-0.05, 0.05)).move(x, t + 0.006, 0))
        # A rope along the roof to pull oneself along by.
        put(rope([(a + 0.1, 1.71, 0.34), ((a + b) / 2, 1.64, 0.36), (b - 0.1, 1.71, 0.34)], 0.016, step=1.8))
    # The crossing, which her body goes over, and out through her sides.
    shell([(math.acos(1.02 / r), PI - math.acos(1.02 / r))], stops=[x0 - 0.03, x1 + 0.03])
    for facing, x in ((1, x0), (-1, x1)):
        fires = [(e['z'] - 0.29, e['z'] + 0.29, lo + 0.1, lo + 0.6) for e in SIZES['engines']] if x == x1 else []
        # Those in the forward wall face aft, so their u is along z, and so is the tunnel's either way.
        cut = [(-TUNNEL, TUNNEL, t, 2), *fires]
        lay = lambda s: s.turn('y', facing * PI / 2).move(x, 0, 0)
        zs = [-out, -6.9, -2.9, -1.0, 1.0, 2.9, 6.9, out]
        for i, (p, q) in enumerate(zip(zs, zs[1:])):
            for piece in without(cut, p, q, lo - 0.02, top + 0.02):
                put(lay(planking(rng, *piece, colour=WALL[(i + (x == x1)) % 4])))
        for piece in without(cut, -out - 0.05, out + 0.05, lo - 0.05, top + 0.05):
            put(lay(black(*piece)))
        for piece in without([(-TUNNEL, TUNNEL, 1.0, 2)], -1.05, 1.05, top, 1.88):
            put(lay(disc(planking(rng, *piece, colour=WALL[2]), x, 0.03)), lay(disc(black(*piece), x, 0.1)))
        nosing(x - facing * 0.01, t - 0.01, 0.55)
        for s in (-1, 1):
            put(post(x, t - 0.05, 1.8, s * 0.54, 0.09, 0.09, '#7d6246'))
    # Boards that run out along her wings: made along x, then stood across.
    turned = lambda s: s.turn('y', PI / 2)
    put(turned(flat_boards(rng, -out, out, x0, x1, lo, FLOOR, 0.16, 0.26, (1.0, 2.8), 0.05, lift=0.004)), under(x0 - 0.05, x1 + 0.05, -out - 0.05, out + 0.05, lo - 0.055))
    for s in (-1, 1):
        near, far = sorted((-s * 0.98, -s * out))
        put(turned(flat_boards(rng, near, far, x0, x1, top, '#574a40', 0.2, 0.34, (1.2, 2.8), 0.05, down=True, nails=False)))
        near, far = sorted((s * 0.96, s * (out + 0.02)))
        put(under(x0 - 0.05, x1 + 0.05, near, far, top + 0.055, up=False))
        put(beam_between(rng, (x0, top - 0.05, s * 1.0), (x1, top - 0.05, s * 1.0), 0.12, 0.12, '#7d6246'))
        # The far end.
        end = lambda q: q.turn('y', PI if s > 0 else 0).move(0, 0, s * out)
        u = (-x1, -x0) if s > 0 else (x0, x1)
        put(end(planking(rng, *u, lo, top, colour=WALL[3])), end(black(*u, lo, top)), end(more.poster(rng, 0.42, 0.5, 1 if s > 0 else 0).move(sum(u) / 2, 1.18, 0.02)))
        for z in (1.9, 3.15, 6.0, 7.35):
            for x in (x0 + 0.035, x1 - 0.035):
                put(post(x, lo, top, s * z, 0.11, 0.07))
            put(beam_between(rng, (x0, top - 0.04, s * z), (x1, top - 0.04, s * z), 0.09, 0.11, TRIM))
        # Pipes along the back wall: fuel, steam, and one that nobody has traced.
        for k, (y, rad, tone, mat) in enumerate(((1.5, 0.035, '#9a5a34', COPPER), (1.41, 0.024, '#6f7a60', IRON), (1.34, 0.018, BRASSY, BRASS))):
            x, sag = x0 + 0.11, 0.05 * (k == 2)
            put(pipe(rng, [(x, y, s * 1.15), (x, y, s * 3.0), (x, y - sag - 0.001, s * 3.4), (x, y - sag, s * 9.32)], rad, tone, mat, joints=[((x, y, s * z), 'z') for z in (4.4 + k * 0.3, 7.9 - k * 0.3)] if k < 2 else [], clips=[((x, y, s * 2.2), 'z')]))
        # The cables that work her flaps, over pulleys.
        for x in (1.52, 1.66):
            put(tube([(x, 1.53, s * 1.05), (x, 1.5, s * 5.2), (x, 1.53, s * out)], 0.007, 5, 0.2).paint('#8d929c', IRON))
        for z in (3.15, 7.35):
            put(more.ringed(0.045, 0.014, BRASSY, BRASS).turn('y', PI / 2).move(1.59, 1.47, s * z))
        # A light in a jar here and there, and socks where it is warm.
        for z in (2.6, 6.75):
            glowing.append(lathe([(0.034, 0), (0.045, 0.02), (0.045, 0.09), (0.03, 0.11)], 12, wear=np.zeros(4)).paint((1.0, 0.55, 0.2), CLAY).move(x0 + 0.2, 1.14, s * z))
            put(more.ringed(0.05, 0.007, IRONS).turn('x', PI / 2).move(x0 + 0.2, 1.25, s * z), tube([(x0 + 0.02, 1.3, s * z), (x0 + 0.2, 1.31, s * z), (x0 + 0.2, 1.25, s * z)], 0.007, 5, 0.3).paint(IRONS, IRON))
            glows.append(((x0 + 0.29, 1.2, s * z), '#ff9a4a', 1.5))
        for i in range(4):
            put(more.cloth(rng, 0.09, 0.17 + 0.05 * (i % 2), ['#a8322a', '#c9bfa4', '#3f7f78', '#d6b24a'][i], ['#c9bfa4', ['#a8322a', '#6b4a7e', '#3f7f78', '#b8432c'][i]], 0.6).turn('y', PI / 2).move(x0 + 0.15, 1.27, s * (5.35 + i * 0.16)))
        put(on_wall(patch(rng, 0.7, 0.16, 0.15 * s, 2), x0, 1, s * 8.2, 1.05), on_wall(patch(rng, 0.6, 0.15, -0.2, 1), x1, -1, s * 6.9, 1.12))
    # Each engine's firebox: an iron stove front with a barred brass door, and a dial that has given up.
    for i, e in enumerate(SIZES['engines']):
        z, face, mid = e['z'], x1 - 0.035, lo + 0.34
        plate = lambda y0, y1, z0, z1: board(y1 - y0, 0.05, z1 - z0, rng, chips=0.05, rough=0.001).turn('z', PI / 2).move(face + 0.02, (y0 + y1) / 2, z + (z0 + z1) / 2).paint('#35333a', IRON)
        put(plate(lo + 0.05, lo + 0.19, -0.33, 0.33), plate(lo + 0.49, lo + 0.68, -0.33, 0.33), plate(lo + 0.17, lo + 0.51, -0.33, -0.19), plate(lo + 0.17, lo + 0.51, 0.19, 0.33))
        # Behind the bars it is black, until the game lights it.
        put(board(0.36, 0.02, 0.42, rng, chips=0, rough=0).turn('z', PI / 2).move(x1, mid, z).paint('#0c090a', (0, 1, 0)))
        a = np.linspace(0, 2 * PI, 33)
        put(tube(np.column_stack([np.full(33, face - 0.045), mid + np.sin(a) * 0.185, z + np.cos(a) * 0.215]), 0.02, 8, 0.6).paint(BRASSY, BRASS))
        for k in range(-2, 3):
            put(tube([(face - 0.055, lo + 0.18, z + k * 0.075), (face - 0.055, lo + 0.5, z + k * 0.075)], 0.008, 6, 0.4).paint('#4a4850', IRON))
        for y in (lo + 0.09, lo + 0.62):
            put(*[rivet(0.016).turn('z', PI / 2).move(face - 0.005, y, z + w) for w in (-0.27, -0.09, 0.09, 0.27)])
        put(tube([(face - 0.05, lo + 0.3, z - 0.27), (face - 0.09, mid, z - 0.27), (face - 0.05, lo + 0.4, z - 0.27)], 0.012, 6, 0.6).paint('#8d929c', IRON))
        put(on_wall(gauge(0.055, 0.35 + 0.15 * i), x1 - 0.04, -1, z + 0.47, lo + 0.5))
        for k in range(i + 1):
            put(on_wall(board(0.014, 0.01, 0.1, rng, step=0.1).turn('x', PI / 2).paint('#d8cba8', CLAY), x1 - 0.014, -1, z - 0.42 - k * 0.035, lo + 0.62))
        put(pipe(rng, [(x1 - 0.05, lo + 0.66, z + 0.22), (x1 - 0.05, top - 0.06, z + 0.22), (x0 + 0.11, top - 0.06, z + 0.22)], 0.026, '#9a5a34', COPPER, clips=[((x1 - 0.05, lo + 0.75, z + 0.22), 'y')]))
        put(more.puddle(rng, 0.2, '#17141a').move(x1 - 0.25, lo + 0.004, z), more.coal(rng, 0.3, 0.12, 0.07, 16).turn('y', -PI / 2).move(x1 - 0.09, lo, z + 0.42))
        days.append(((face - 0.2, mid, z), 1.5))
    for x in (-0.65, 3.25):
        bulb(x, 1.68, 0, 1.9)
    bulb(1.6, 1.7, 0, 0.9)


def works():
    low = angle(-5, LOW - 0.05)
    lid = math.asin(DOME['radius'] / (float(thick(DOME['x'])) * SKIN)) + 0.02
    shell([(low, PI - low)], [(DOME['x'] - 0.62, DOME['x'] + 0.62, PI / 2 - lid, PI / 2 + lid)])
    for x in RIBS:
        rib(x, angle(x, LOW), PI - angle(x, LOW))
    bulkhead(X1, -1, LOW - 0.02, 3, [(-0.6, 0.6, LOW - 0.1, 0.0), (-TUNNEL, TUNNEL, FLOORS['tunnel'], 1.8), *SLOTS], WALL[2])
    bulkhead(X0, 1, LOW - 0.02, 3, [(-0.6, 0.6, FLOORS['tail'], 0.8)], WALL[1])
    frame(*WORKS, 0.6, LOW, 0.0)
    frame(*TAIL, 0.6, FLOORS['tail'], 0.8)
    slot_frames(X1 - 0.02)
    for s in (-1, 1):
        put(post(X1 - 0.02, FLOORS['tunnel'] - 0.05, 1.8, s * 0.54, 0.09, 0.09, '#7d6246'))
    nosing(X1 - 0.02, FLOORS['tunnel'] - 0.01, 0.6)
    deck(X0, X1, LOW)
    # Steps up to the tail.
    rise = (FLOORS['tail'] - LOW) / 4
    for i in range(3):
        x, y0, y1 = -7.0 - i * 0.7 / 3, LOW + rise * i, LOW + rise * (i + 1)
        put(board(1.2, 0.05, 0.26, rng, chips=0.9).turn('y', PI / 2).paint('#96784f', WOOD, 0.1, rng).move(x - 0.12, y1 - 0.025, 0))
        riser(x, 1, y0, y1 - 0.04, 0.58)
    for s in (-1, 1):
        put(prism([(-7.7, LOW), (-7.0, LOW), (-7.0, LOW + 0.16), (-7.25, LOW + 0.38), (-7.49, LOW + 0.58), (-7.7, LOW + 0.6)], 0.05, 0.006).paint('#6b5038', WOOD).scale(1, 1, s).move(0, 0, s * 0.58))
    # A turned collar for the way up into the bubble.
    r = DOME['radius']
    y = roof(DOME['x'], r) + 0.03
    put(lathe([(r + 0.09, y - 0.07), (r + 0.08, y - 0.1), (r + 0.01, y - 0.1), (r - 0.005, y - 0.07), (r, y + 0.35)][::-1], 40).paint(BRASSY, BRASS).move(DOME['x'], 0, 0))
    # The belly turret: a brass ring in the floor with glass in it, and whoever works it kneels.
    c = -6.25
    put(lathe([(0.52, -0.005), (0.52, 0.025), (0.5, 0.035), (0.44, 0.035), (0.42, 0.02), (0.42, -0.04)], 40).paint(BRASSY, BRASS).move(c, LOW, 0), *[rivet(0.018, BRASSY).move(c + math.cos(a) * 0.48, LOW + 0.035, math.sin(a) * 0.48) for a in np.arange(12) * PI / 6])
    for a in (0, PI / 2):
        dx, dz = math.cos(a) * 0.42, math.sin(a) * 0.42
        put(tube([(c - dx, LOW + 0.012, -dz), (c + dx, LOW + 0.012, dz)], 0.012, 6, 0.4).paint(IRONS, IRON))
    glass = lathe([(0.43, 0.004), (0.2, 0.0041), (1e-4, 0.0042)], 32, wear=np.zeros(3))
    glass.tint[:] = np.array([0.62, 0.86, 0.95])
    panes.append(glass.move(c, LOW, 0))
    grips(-6.15, LOW + 0.67, LOW)
    # Fuel, in a bin; and bombs, on chocks, with nothing to stop them rolling but goodwill and a rope.
    f = next(q for q in PLANE['stores'] if q['of'] == 'brick')
    ends, faces = (f['x'] - 0.47, f['x'] + 0.47), (f['z'] - 0.29, f['z'] + 0.27)
    for k in range(3):
        y = LOW + 0.1 + k * 0.17
        put(*[beam_between(rng, (x, y, faces[0]), (x, y, faces[1]), 0.15, 0.04, '#8a6844', 0.9) for x in ends], *[beam_between(rng, (ends[0], y, z), (ends[1], y, z), 0.15, 0.04, '#7d6246', 0.9) for z in faces if k < 2])
    put(*[post(x, LOW, LOW + (0.56 if z == faces[0] else 0.4), z, 0.07, 0.07, '#5f4a38') for x in ends for z in faces])
    for x in (-5.98, -5.4, -6.75):
        put(beam_between(rng, (x, LOW + 0.03, 0.72), (x, LOW + 0.03, 1.28), 0.07, 0.09, '#6b5038'))
    put(rope([(-5.05, LOW + 0.04, 1.0), (-5.02, LOW + 0.5, 0.78), (-5.02, 0.1, 0.9), (-5.05, 0.3, 1.5)], 0.018, step=1.7))
    irons(X1, -1)
    # Tools over the fuel, shelves, and everything that would not go anywhere else.
    put(on_side(more.tools(rng, 0.8, 0.5), -5.08, 0.55, -1, 0.05), on_side(hung_coil(rng, 0.5, 0.28, 0.018), -5.15, 0.5, 1, 0.03))
    ledge(-6.55, 0.98, 1, 0.95, ((jar, -0.34), ('bottle', -0.16), ('mug', 0.02), (books(4), 0.26)), 610)
    ledge(-6.65, 0.98, -1, 0.9, (('mug', -0.3), (jar, -0.12), (more.helmet, 0.2)), 630, 0.24)
    ledge(-3.45, 1.02, -1, 0.9, (('plate', -0.28), ('mug', 0.0), ('bottle', 0.2), (jar, 0.34)), 650)
    ledge(-3.4, 1.02, 1, 0.8, ((books(3), -0.24), (jar, 0.0), ('mug', 0.2)), 670)
    put(on_wall(more.poster(rng, 0.4, 0.5, 0), X0 + 0.02, 1, -1.05, 0.35), on_wall(more.poster(rng, 0.36, 0.46, 2), X0 + 0.02, 1, 1.05, 0.42), on_wall(gauge(0.1, 0.8), X0 + 0.02, 1, 0.0, 1.22), on_wall(hung_coil(rng, 0.46, 0.26, 0.017), X0 + 0.02, 1, 1.05, -0.25))
    put(more.sack(rng, 0.46).move(-7.35, LOW, -1.1), more.sack(rng, 0.38, '#7d6c50').move(-7.3, LOW, 1.05), seeded('rope_coil', 47).scale(0.85).move(-2.75, LOW, 1.05))
    put(seeded('swag', 55, 1.35, 0.26, 0.62).move(-6.55, roof(-6.55, 0.9) - 0.02, -0.75), more.net(np.random.default_rng(9), 1.3, 0.22, 0.6, 3).move(-6.6, roof(-6.6, 0.9) - 0.02, 0.75))
    put(seeded('hanging_pots', 56).scale(0.8).turn('y', 0.15).move(-3.35, roof(-3.35, 0.75) - 0.02, 0.6), more.ham(rng, 0.36).move(-3.6, roof(-3.6, 0.7), -0.65), more.strung(rng, 'onions', 7, 0.5).move(-3.0, roof(-3.0, 0.75), -0.7))
    speaking_tube([(X1 - 0.02, 1.3, 0.92), (-3.2, 1.36, 0.94), (-5.6, 1.36, 0.94), (-7.68, 1.28, 0.92)])
    put(on_side(patch(rng, 0.85, 0.17, 0.12, 2), -5.15, 1.4, -1, 0.02, False), on_side(patch(rng, 0.8, 0.17, -0.2, 1), -3.4, -0.85, 1, 0.02, False))
    lights([(-7.6, 1.45, -0.4), (-6.3, 1.62, 0.3), (-5.7, 1.62, 0.5), (-2.4, 1.55, 0.62)], 0.4)
    bulb(-3.1, 1.6, 0, 1.6)
    days.append(((DOME['x'], 2.35, 0), 70, 0.9, (DOME['x'], LOW, 0.01)))
    days.append(((c, LOW + 0.05, 0), 26, 0.62, (c, 1.0, 0.01)))


def tail():
    low = -0.95
    treads = [(t['x'], t['y']) for t in SIZES['treads']]
    ends = [*(x for x, _ in treads[1:]), X0]
    shell([(low, PI - low)])
    for x in RIBS:
        a = angle(x, next(y for (_, y), end in zip(treads, ends) if x >= end))
        rib(x, a, PI - a, 0.11, 0.14)
    bulkhead(X1, -1, LOW - 0.02, 3, [(-0.6, 0.6, LOW - 0.1, 0.8)], WALL[2])
    for i, ((x, y), end) in enumerate(zip(treads, ends)):
        x = x if i else X1
        # In short lengths, as she narrows.
        xs = np.linspace(end, x, max(2, int((x - end) / 0.6) + 1))
        for a, b in zip(xs, xs[1:]):
            deck(a, b, y)
        if i:
            half = float(side_at(x, y)) - 0.01
            riser(x, 1, treads[i - 1][1] - 0.02, y, half)
            nosing(x, y, half)
    # The rear gunner's place, and the pulleys for hauling in whoever has fallen out.
    grips(-13.2, 0.95, treads[-1][1])
    s = PLANE['stern']
    for side in (-1, 1):
        put(upright(lathe([(0.1, 0), (0.11, 0.012), (0.08, 0.03), (0.11, 0.05), (0.1, 0.06)], 20)).paint(BRASSY, BRASS).move(s['x'] + 0.25, s['y'] + 0.42, side * 0.2 - 0.03))
    put(tube([(s['x'] + 0.25, s['y'] + 0.42, -0.5), (s['x'] + 0.25, s['y'] + 0.42, 0.5)], 0.022, 8, 0.4).paint(IRONS, IRON))
    # The last ring of her, where the glass begins.
    r, a = float(thick(-13.86)) * SKIN - 0.01, np.linspace(0, 2 * PI, 41)
    put(tube(np.column_stack([np.full(41, -13.86), float(middle(-13.86)) + np.sin(a) * r, np.cos(a) * r]), 0.045, 9, 0.5).paint(BRASSY, BRASS))
    # Bunks were promised. There is a hammock.
    put(on_wall(more.poster(rng, 0.34, 0.44, 1), X1 - 0.02, -1, -0.95, 0.72), on_wall(hung_coil(rng, 0.46, 0.26, 0.017), X1 - 0.02, -1, 0.98, 0.7))
    put(more.net(np.random.default_rng(12), 1.4, 0.2, 0.6, 4).move(-9.15, roof(-9.15, 0.7), 0.62), seeded('swag', 58, 1.4, 0.22, 0.5).move(-9.15, roof(-9.15, 0.7), -0.62))
    put(more.strung(rng, 'fish', 7, 0.45).move(-10.55, roof(-10.55, 0.5), 0.5), more.strung(rng, 'onions', 6, 0.4).move(-10.75, roof(-10.75, 0.5), -0.52), more.ham(rng, 0.3).move(-11.9, roof(-11.9, 0.45), 0.42))
    line = smooth_path([(-8.2, 1.42, -0.95), (-9.0, 1.32, -0.98), (-9.95, 1.42, -0.92)], 0.08)
    put(tube(line, 0.007, 5).paint('#ab9064', ROPE))
    for i, k in enumerate((4, 10, 16)):
        put(more.garment(rng, ['#8c8a7a', '#6d3a30', '#50605c'][i], [['#8c8a7a', '#40605c'], None, ['#50605c', '#c9bfa4']][i]).scale(0.62).move(*line[min(k, len(line) - 1)]))
    ledge(-9.05, 1.22, 1, 0.9, ((jar, -0.3), ('mug', -0.1), ('bottle', 0.1), (books(3), 0.3)), 710, 0.16)
    put(on_side(patch(rng, 0.7, 0.15, 0.2, 2), -9.0, -0.15, 1, 0.02, False), on_side(patch(rng, 0.6, 0.14, -0.15, 1), -11.9, 0.7, -1, 0.02, False))
    lights([(-9.9, 1.75, 0.2), (-10.8, 1.74, -0.12), (-11.8, 1.72, 0.12), (-12.9, 1.68, -0.1)], 0.55)
    speaking_tube([(-7.92, 1.28, 0.92), (-9.4, 1.42, 0.86), (-11.2, 1.45, 0.6), (-12.6, 1.42, 0.5)])
    days.append(((-13.95, 0.95, 0), 75, 1.15, (-9, 0.5, 0)))


# --- what the game draws itself, so that it still shades the room --------------------------------------

def stand_ins():
    if NAME != 'works':
        return
    slab = lambda x0, x1, y0, y1, z0, z1: ghosts.append(kit.stick(x1 - x0, y1 - y0, z1 - z0, np.random.default_rng(1), 0).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    s = PLANE['spares']
    ghosts.append(lathe([(1e-4, 0.01), (0.33, 0.01), (0.33, 0.93), (1e-4, 0.93)], 20, wear=np.zeros(4)).move(s['x'], LOW, s['z']))
    slab(-7.0, -5.1, LOW, LOW + 0.6, 0.76, 1.3)
    slab(-5.8, -5.0, LOW, LOW + 0.45, -1.2, -0.75)
    for z in (-0.27, 0.27):
        slab(DOME['x'] + 0.37, DOME['x'] + 0.43, LOW, 1.9, z - 0.03, z + 0.03)


def weather(s):
    """Soot over the lamps and the fireboxes, and grime along the foot of everything."""
    def stains(p):
        k = np.ones((len(p), 3))
        for lamp in LAMPS:
            d = np.hypot(p[:, 0] - lamp['x'], p[:, 2] - lamp['z'])
            k -= (0.4 * np.clip(1 - d / 0.6, 0, 1) * (p[:, 1] > lamp['y'] - 0.2))[:, None]
        if NAME == 'wings':
            for e in SIZES['engines']:
                d = np.sqrt(((p[:, 0] - CRAWL['x1']) / 0.9) ** 2 + ((p[:, 1] - CRAWL['top']) / 0.7) ** 2 + ((p[:, 2] - e['z']) / 0.75) ** 2)
                k *= 1 - (0.6 * np.clip(1.15 - d, 0, 1))[:, None]
        else:
            edge = side_at(p[:, 0], p[:, 1]) - np.abs(p[:, 2]) < 0.12
            line = LOW + 0.22 + 0.1 * noise(p[:, 0] * 3 + p[:, 2] * 2, 5)
            k *= 1 - (0.35 * np.clip((line - p[:, 1]) / 0.3, 0, 1) * edge)[:, None]
        return np.clip(k, 0.15, 1.3)
    return s.shade(stains)


for build in (lamps, {'flight': flight, 'bay': bay, 'wings': wings, 'works': works, 'tail': tail}[NAME], stand_ins):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
room = weather(join(parts))
SIZE = {'wings': 3072, 'works': 3072}.get(NAME, 2560) // (2 if bake.FAST else 1)
uv = bake.unwrap(room, SIZE)
seen = bake.bake(room, uv, SIZE, {'lanterns': LAMPS, 'portholes': []}, f'public/textures/air-{NAME}-light.webp', glows, join(ghosts) if ghosts else None, days, AIR, 112, 0.45 if NAME == 'wings' else 2.2)
seen |= room.mat[:, 1] > 0.99
print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
room.keep(seen)
uv = uv[seen]
shapes = {'room': room}
if glowing:
    shapes['glow'] = join(glowing)
if panes:
    shapes['pane'] = join(panes)
path = f'public/models/air-{NAME}.glb'
glb.write_glb(path + '.tmp', shapes, {'room': np.stack([uv[..., 0], 1 - uv[..., 1]], -1)})
os.replace(path + '.tmp', path)
print(f'{path} written')
