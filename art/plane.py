"""
The *Flying Fortnight* from outside, in her own coordinates, and what of her moves: public/models/plane.glb. `hull` is all
that is fixed; `engine`, `prop` and `wheel` are about their own middles, and `door0` and `door1` about their hinges.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, props_kit as kit
from grot.airframe import BAY, CHORD, CRAWL, DOME, GIRTH, GLASS, SIZES, SPAN, Barrel, black, hoop_path, middle, on_wing, side_at, thick, wing_skin, without
from grot.glb import write_glb
from grot.hull import hung_coil, porthole, upright
from grot.outdoor import board, rough_planks, sweep, timber
from grot.shape import BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, join, lathe, noise, rgb, rivet, rope, sheet, smooth_path, strap, tube

PI = math.pi
WIDE = 40 * PI / 180  # As in airshape.ts.
rng = np.random.default_rng(1914)
OUT = Barrel(outside=True)
FRAME, IRONS, BRASSY = '#8a6c4a', '#3a3840', '#a8742f'
OLIVES = ['#6f6a4a', '#7a6b48', '#5f6547', '#80714f', '#6a5b40']
parts, glowing = [], []


def put(*shapes):
    parts.extend(shapes)


def stud(size, colour):
    """A rivet as it looks from a few yards off, facing +Z."""
    return upright(lathe([(size, 0), (size * 0.75, size * 0.6), (1e-4, size * 0.8)], 5, wear=[0, 0.8, 0.9]).paint(colour, IRON))


# --- what she is patched with. All made flat, facing +Z -----------------------------------------------

def grid(u0, u1, v0, v1, step=0.16, lift=0.012, crumple=0.0, waves=0.0):
    """A thin sheet of something, its edges turned down, its corners worn."""
    us = np.concatenate([[u0], np.linspace(u0 + 0.008, u1 - 0.008, max(2, int((u1 - u0) / step) + 1)), [u1]])
    vs = np.concatenate([[v0], np.linspace(v0 + 0.008, v1 - 0.008, max(2, int((v1 - v0) / (step if not waves else waves / 5)) + 1)), [v1]])
    U, V = np.meshgrid(us, vs, indexing='ij')
    Z = np.full(U.shape, lift)
    if crumple:
        Z += crumple * noise((U * 5.1 + V * 3.3).ravel(), int(rng.integers(999))).reshape(U.shape)
    if waves:
        Z += 0.018 * np.sin(V * 2 * PI / waves)
    W = np.zeros(U.shape)
    W[:2], W[-2:], W[:, :2], W[:, -2:] = 0.8, 0.8, 0.8, 0.8
    Z[[0, -1]], Z[:, [0, -1]] = -0.02, -0.02
    return sheet(np.stack([U, V, Z], -1), np.stack([U, V], -1) + rng.uniform(0, 40, 2), W)


def edge_dots(u0, u1, v0, v1, gap, inset=0.045):
    a, b, c, d = u0 + inset, u1 - inset, v0 + inset, v1 - inset
    us, vs = np.linspace(a, b, max(2, round((b - a) / gap) + 1)), np.linspace(c, d, max(2, round((d - c) / gap) + 1))
    return [(u, v) for u in us for v in (c, d)] + [(u, v) for u in (a, b) for v in vs[1:-1]]


def plate(u0, u1, v0, v1, colour, gap=0.15, lift=0.012, mat=IRON):
    """Iron plate off a submarine, or a copper one off a roof, with its rivets."""
    s = grid(u0, u1, v0, v1, lift=lift, crumple=0.004).paint(colour, mat, 0.14, rng)
    heads = [stud(0.013, colour).move(u, v, lift) for u, v in edge_dots(u0, u1, v0, v1, gap)]
    return join(s, heads)


def plates(u0, u1, v0, v1, colours, long=1.05, tall=0.95):
    cols, out = max(1, round((u1 - u0) / long)), []
    for i in range(cols):
        a, b = u0 + (u1 - u0) * i / cols, u0 + (u1 - u0) * (i + 1) / cols
        rows_ = max(1, round((v1 - v0) / tall))
        # In courses, like bricks.
        vs = [v0, *[v0 + (v1 - v0) * (k + 0.5 * (i % 2)) / rows_ for k in range(1 - i % 2, rows_)], v1]
        out += [plate(a - 0.02, b + 0.02, c - 0.02, d + 0.02, colours[int(rng.integers(len(colours)))], lift=0.012 + 0.008 * ((i + k) % 2)) for k, (c, d) in enumerate(zip(vs, vs[1:]))]
    return join(out)


def tin(u0, u1, v0, v1, colour='#7d7f80'):
    s = grid(u0, u1, v0, v1, 0.3, 0.03, waves=0.13).paint(colour, IRON, 0.1, rng)
    rust = lambda p: 1 - np.clip(noise(p[:, 0] * 3 + p[:, 1] * 1.3, 8) * 1.6, 0, 1)[:, None] * np.array([0.15, 0.5, 0.75])
    return join(s.shade(rust), [stud(0.016, '#4a4038').move(u, v, 0.045) for u, v in edge_dots(u0, u1, v0, v1, 0.4, 0.06)])


def quilt(u0, u1, v0, v1, colours, cell=0.24, turn=0.0):
    """Somebody's bedding, sewn on."""
    m, n = max(2, round((u1 - u0) / cell)), max(2, round((v1 - v0) / cell))
    cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
    us, vs = np.linspace(u0, u1, m * 3 + 1), np.linspace(v0, v1, n * 3 + 1)
    U, V = np.meshgrid(us, vs, indexing='ij')
    puff = np.abs(np.sin((U - u0) / (u1 - u0) * m * PI) * np.sin((V - v0) / (v1 - v0) * n * PI)) ** 0.5
    edge = (U > u0 + 1e-6) & (U < u1 - 1e-6) & (V > v0 + 1e-6) & (V < v1 - 1e-6)
    s = sheet(np.stack([U, V, np.where(edge, 0.022 + 0.024 * puff, -0.01)], -1), np.stack([U, V], -1), 0.25 * (1 - edge)).paint('#ffffff', CLOTH)
    c = s.centres
    i, j = np.floor((c[:, 0] - u0) / (u1 - u0) * m).astype(int), np.floor((c[:, 1] - v0) / (v1 - v0) * n).astype(int)
    s.tint[:] = (np.array([rgb(q) for q in colours])[(i * 7 + j * 3 + i * j) % len(colours)] * rng.uniform(0.85, 1.12, len(c))[:, None])[:, None]
    stitches = []
    for u, v in edge_dots(u0, u1, v0, v1, 0.13, 0.0):
        along = abs(v - v0) < 1e-6 or abs(v - v1) < 1e-6
        stitches.append(tube([(u, v - 0.035, 0.018), (u, v, 0.032), (u, v + 0.035, 0.018)] if along else [(u - 0.035, v, 0.018), (u, v, 0.032), (u + 0.035, v, 0.018)], 0.006, 4, 0, caps=False).paint('#d8cba8', ROPE))
    s = join(s, stitches)
    return s.move(-cu, -cv, 0).turn('z', turn).move(cu, cv, 0)


def canvas(u0, u1, v0, v1, colour, turn=0.0):
    return quilt(u0, u1, v0, v1, [colour, colour, '#b5a581'], 0.5, turn)


def shingles(u0, u1, v0, v1, way, colours):
    """Off a church. Each course laps the one below it: `way` is 1 where down is towards lower v."""
    out, tall = [], 0.24
    n = max(1, round((v1 - v0) / tall))
    for k in range(n):
        u, low = u0 - rng.uniform(0, 0.15), v0 + (v1 - v0) * k / n
        while u < u1:
            wide = rng.uniform(0.15, 0.27)
            a, b = max(u, u0) + 0.005, min(u + wide, u1) - 0.005
            u += wide
            if b - a < 0.05 or rng.random() < 0.02:
                continue
            drop, h = rng.uniform(-0.02, 0.03), tall * 1.25
            s = board(b - a, 0.022, h, rng, step=0.4, rough=0.002, chips=0.4, wear_width=0.014, radius=0.006, crooked=False)
            s = upright(s).turn('x', -0.09 if way > 0 else 0.09).turn('z', rng.uniform(-0.03, 0.03))
            s.keep(s.flat_normals[:, 2] > -0.3)
            out.append(s.paint(colours[int(rng.integers(len(colours)))], CLAY, 0.22, rng).move((a + b) / 2, low + h / 2 - (0.05 if way > 0 else 0) - drop * way, 0.024))
    return join(out)


# --- her body ------------------------------------------------------------------------------------------

def body():
    r = SPAN['thick']
    low, high = math.asin(0.72 / r) * GIRTH, math.asin(CRAWL['top'] / r) * GIRTH
    lid = (math.asin(DOME['radius'] / float(thick(DOME['x']))) + 0.03) * GIRTH
    foot, top = -PI / 2 * GIRTH, 1.5 * PI * GIRTH
    ways = [(BAY['x0'], BAY['x1'], foot - 1, foot + WIDE * GIRTH), (BAY['x0'], BAY['x1'], top - WIDE * GIRTH, top + 1),
            (CRAWL['x0'], CRAWL['x1'], low, high), (CRAWL['x0'], CRAWL['x1'], PI * GIRTH - high, PI * GIRTH - low),
            (DOME['x'] - 0.62, DOME['x'] + 0.62, PI / 2 * GIRTH - lid, PI / 2 * GIRTH + lid)]
    door = (-7.42, -6.5, 150 * PI / 180 * GIRTH, 206 * PI / 180 * GIRTH)
    roof = (-10.0, -5.36, 38 * PI / 180 * GIRTH, 142 * PI / 180 * GIRTH)
    bows = (5.28, GLASS, foot, top)
    for a, b, tones, thin in ((-2.1, 5.3, OLIVES, 0.38), (-5.3, -2.1, ['#7a4438', '#6d4a3a', '#84503c'], 0.34), (-9.9, -5.3, ['#6a6248', '#7d6a48', '#5f5a4a'], 0.34), (-13.98, -9.9, ['#8a7448', '#7d6a42', '#94794c'], 0.26)):
        n = 7
        for k in range(n):
            v0, v1 = foot + (top - foot) * k / n, foot + (top - foot) * (k + 1) / n
            for piece in without([*ways, door, roof], a, b, v0, v1):
                put(OUT.bend(rough_planks(rng, *piece, tones[int(rng.integers(len(tones)))], 0.22, thin + 0.05, (1.5, 3.6), vary=0.3)))
    for piece in without(ways, SPAN['aft'] + 0.02, GLASS, foot, top):
        # And a lining that faces in, so that no chink in a room shows the sky.
        put(OUT.bend(black(*piece)), OUT.bend(black(*piece, z=0.045).scale(1, 1, -1)))
    # Her bows are off a submarine, and still have its windows.
    put(OUT.bend(plates(*bows, ['#59655f', '#66706a', '#4f5a5a', '#6a6a58', '#74614a'])))
    for x, a in ((6.1, 8), (7.0, 8), (7.9, 8), (6.1, 172), (7.0, 172), (7.9, 172)):
        s = porthole(rng, 0.17)
        s.keep(s.mat[:, 1] < 0.99)
        put(OUT.stand(s, x, a * PI / 180, 0.03), OUT.stand(upright(lathe([(0.172, 0), (1e-4, 0.004)], 20, wear=[0, 0])).paint('#1c2a30', (0, 0.12, 1)), x, a * PI / 180, 0.05))
    for x in (5.3, GLASS - 0.04):
        put(tube(hoop_path(x, float(thick(x)) + 0.02), 0.055, 7, 0.5, caps=False).paint('#4f5a5a', IRON))
    # Her back, abaft the bubble, was the roof of a church.
    x0, x1, v0, v1 = roof
    mid = PI / 2 * GIRTH
    slates = ['#5a6068', '#4e555f', '#666a6c', '#5d5a66', '#6a7a6a']
    put(OUT.bend(shingles(x0, x1, v0, mid, 1, slates)), OUT.bend(shingles(x0, x1, mid, v1, -1, slates)))
    ridge = smooth_path([(x, float(middle(x) + thick(x)) + 0.035, 0) for x in np.linspace(x0, x1, 12)], 0.2)
    put(tube(ridge, 0.06, 8, 0.4).paint('#5f8f7a', COPPER))
    for x in np.arange(x0 + 0.4, x1, 0.55):
        put(more.ball(0.05, '#5f8f7a', COPPER, 8).move(x, float(middle(x) + thick(x)) + 0.12, 0))
    front_door(door)
    # Patches, as she has been holed before.
    for x0, x1, a0, a1, what in ((-1.4, -0.3, 195, 222, 0), (3.1, 4.4, -28, -2, 1), (-4.0, -2.8, -20, 14, 2), (-11.6, -10.5, 5, 50, 3), (-12.6, -11.2, 140, 185, 0), (-3.9, -2.7, 163, 190, 1), (-8.9, -8.0, -35, 5, 4), (0.2, 1.2, -42, -18, 4), (-9.6, -8.4, 190, 225, 2), (3.0, 4.2, 192, 220, 3), (-5.1, -4.2, 215, 250, 2)):
        box = (x0, x1, a0 * PI / 180 * GIRTH, a1 * PI / 180 * GIRTH)
        turn = rng.uniform(-0.12, 0.12)
        s = [lambda: quilt(*box, ['#8a3a34', '#c2a468', '#3f6a68', '#c9bfa4', '#6b4a7e'], turn=turn), lambda: canvas(*box, '#a8976e', turn), lambda: tin(*box), lambda: quilt(*box, ['#40605c', '#b08a4a', '#7a3a34'], turn=turn), lambda: plate(*box, '#7a4a30', 0.13, 0.03, COPPER)][what]()
        put(OUT.bend(s.move(0, 0, 0.02)))
    # Iron straps, to hold it all on.
    for x in (-2.16, -5.32, -9.95, -11.9, -13.3):
        r = float(thick(x)) + 0.02
        for a in np.arange(-PI / 2, 1.5 * PI - 0.01, PI / 12):
            line = hoop_path(x, r + 0.012, a - 0.01, a + PI / 12 + 0.01, 4)
            P = np.stack([line + (-0.045, 0, 0), line + (0.045, 0, 0)], 1)
            put(sheet(P, np.stack([np.repeat(np.arange(4) * r * PI / 36, 2).reshape(4, 2), np.tile([-0.045, 0.045], (4, 1))], -1), 0.5, flip=False).paint(IRONS, IRON), OUT.stand(stud(0.018, IRONS), x, a, 0.03))
    # Ropes and rings along her side, for whoever is left hanging on.
    for side in (-1, 1):
        a = 0.02 if side > 0 else PI - 0.02
        hang = lambda x, k: OUT.spot(np.array([x]), np.array([a * GIRTH]))[0][0] + (0, k, side * 0.07)
        xs = [-13.0, -11.6, -10.2, -8.6] if side < 0 else [-13.0, -11.6, -10.2, -8.6, -7.0, -5.6]
        for x in xs:
            put(OUT.stand(more.ringed(0.055, 0.012, IRONS), x, a, 0.05))
        for p, q in zip(xs, xs[1:]):
            put(rope([hang(p, -0.05), hang((p + q) / 2, -0.3), hang(q, -0.05)], 0.02, step=2.4))
    # The mark of whoever built her, on both bows.
    for side in (-1, 1):
        a = (0.42 if side > 0 else PI - 0.42)
        loops = [np.asarray(l) * 4.6 for l in kit._grin()]
        split = [(-0.8 + k * 0.1, -0.7 + k * 0.1) for k in range(16)]
        place = lambda p, k: np.column_stack([p, np.full(len(p), 0.0)])
        face = kit.flat_paint(loops, place, split, 0.05).paint('#e0d2ac', CLAY).move(7.45, 0, 0.05)
        if side < 0:
            # From the other side of her, up is the other way round.
            face = face.scale(1, -1, 1)
        put(OUT.bend(face.move(0, a * GIRTH, 0)))
    # Under the glass, where there is a floor: tin.
    xs, k = np.linspace(GLASS - 0.02, 11.3, 14), np.linspace(-1, 1, 13)
    wide = np.arccos(np.clip(1.44 / (thick(xs) * 0.985), 0, 0.999))
    A = -PI / 2 + wide[:, None] * k[None]
    R = (thick(xs) * 0.99)[:, None]
    P = np.stack([np.tile(xs[:, None], (1, 13)), middle(xs)[:, None] + np.sin(A) * R, np.cos(A) * R], -1)
    put(sheet(P, np.stack([P[..., 0], P[..., 2]], -1), 0.1, flip=False).paint('#74706a', IRON, 0.1, rng))


def front_door(box):
    """Number 14's. They have not noticed yet."""
    x0, x1, v0, v1 = box
    # Its top is towards lower v, on this side of her, so it is made the other way up and turned over.
    tall, wide = v1 - v0, x1 - x0
    slab = lambda w, h, d, c, mat=WOOD: grid(-w / 2, w / 2, -h / 2, h / 2, 0.12, d / 2).paint(c, mat, 0.05, rng)
    bits = [slab(wide, tall, 0.06, '#2f5f58')]
    for x in (-wide / 2 - 0.02, wide / 2 + 0.02):
        bits.append(slab(0.1, tall + 0.1, 0.1, '#c9bfa4').move(x, 0, 0.01))
    for y in (-tall / 2 - 0.02, tall / 2 + 0.03):
        bits.append(slab(wide + 0.2, 0.1, 0.12, '#c9bfa4').move(0, y, 0.012))
    for x in (-0.21, 0.21):
        for y, h in ((-0.56, 0.52), (0.12, 0.62)):
            for dx, dy, w, t in ((0, h / 2, 0.3, 0.03), (0, -h / 2, 0.3, 0.03), (0.15, 0, 0.03, h), (-0.15, 0, 0.03, h)):
                bits.append(slab(w, t, 0.03, '#3a7068').move(x + dx, y + dy, 0.04))
    for x in (-0.2, 0, 0.2):
        bits.append(slab(0.17, 0.2, 0.012, '#e0b45a', CLAY).move(x, 0.72, 0.034))
    # A letterbox, a knocker, a knob, a number and the milk.
    bits += [slab(0.26, 0.07, 0.02, BRASSY, BRASS).move(0, -0.22, 0.045), more.ringed(0.06, 0.013, BRASSY, BRASS).move(0, 0.46, 0.075), more.ball(0.028, BRASSY, BRASS, 8).move(0, 0.52, 0.06), more.ball(0.045, BRASSY, BRASS, 10).move(wide / 2 - 0.08, -0.12, 0.085)]
    one = [[(-0.012, -0.05), (0.012, -0.05), (0.012, 0.05), (-0.012, 0.05), (-0.03, 0.03), (-0.012, 0.03)], [(0.085, -0.05), (0.107, -0.05), (0.107, -0.022), (0.125, -0.022), (0.125, -0.004), (0.107, -0.004), (0.107, 0.05), (0.085, 0.05), (0.035, -0.004), (0.035, -0.022), (0.085, -0.022)]]
    bits.append(kit.flat_paint([np.array(q) * 1.5 for q in one], lambda p, k: np.column_stack([p[:, 0] - 0.08, p[:, 1] + 0.33, np.full(len(p), 0.045)])).paint('#ecdcae', CLAY))
    put(OUT.bend(join(bits).turn('z', PI).move((x0 + x1) / 2, (v0 + v1) / 2, 0.02)))
    x, y = (x0 + x1) / 2, -1.1
    z = -math.sqrt(4 - 1.1 ** 2) - 0.16
    put(timber(rng, (x - 0.55, y, z), (x + 0.55, y, z), 0.07, 0.36, '#8a7a5c'))
    for dx in (-0.4, 0.4):
        put(timber(rng, (x + dx, y - 0.03, z - 0.1), (x + dx, y - 0.4, z + 0.3), 0.05, 0.05, '#5b4636'))
    put(kit.bottle(np.random.default_rng(3)).move(x + 0.38, y + 0.035, z), kit.bottle(np.random.default_rng(4)).move(x + 0.27, y + 0.035, z - 0.05))


# --- her wings and tail ----------------------------------------------------------------------------------

def wings():
    zs = [1.0, 2.9, 4.7, 6.4, 8.2, 10.0, 11.6, 13.2]
    # Out from her body: what each stretch of each wing is made of.
    kinds = {1: 'wpwtwpq', -1: 'wwpqwtw'}
    tones = ['#6f6a4a', '#7d6a45', '#5f6547', '#84683f', '#6a5b40', '#75564a']
    for side in (-1, 1):
        for i, (a, b) in enumerate(zip(zs, zs[1:])):
            u0, u1 = sorted((side * a, side * b))
            for over in (1, -1):
                kind = kinds[side][i] if over > 0 else 'w'
                # Wood to front and back, where she is roundest, whatever is between.
                cut = [0, 1.45, 3.9, CHORD]
                for k, (c, d) in enumerate(zip(cut, cut[1:])):
                    if k == 1 and kind == 'p':
                        put(wing_skin(plates(u0, u1, c, d, ['#66706a', '#59655f', '#6f6a58'], 0.9, 0.85), over))
                    elif k == 1 and kind == 't':
                        put(wing_skin(tin(u0, u1, c, d).move(0, 0, 0.01), over))
                    else:
                        put(wing_skin(rough_planks(rng, u0, u1, c, d, tones[int(rng.integers(6))], 0.2, 0.36, (0.9, 1.9), over > 0, 0.26, 0.05), over))
                        if k == 1 and kind == 'q':
                            put(wing_skin(quilt(u0 + 0.12, u1 - 0.1, c + 0.3, d - 0.2, ['#8a3a34', '#c2a468', '#3f6a68', '#c9bfa4', '#6b4a7e'], 0.28, 0.07 * side).move(0, 0, 0.02), over))
                put(wing_skin(black(u0, u1, 0.12, CHORD - 0.12, z=-0.06), over), wing_skin(black(u0, u1, 0.12, CHORD - 0.12, z=0.07).scale(1, 1, -1), over))
        for z, c, over in ((3.6, 0.55, 1), (9.3, 1.0, 1), (11.0, 2.6, 1), (5.4, 3.0, -1), (10.6, 1.6, -1)):
            z += 0.3 * (side < 0)
            u = side * z
            put(wing_skin(canvas(u - 0.45, u + 0.45, c, c + 0.8, ['#a8976e', '#8a7a58', '#b5a581'][int(z) % 3], 0.12 * side).move(0, 0, 0.025), over))
        # Its leading edge is copper, dented by whatever it has met; its tip is a rounded end of planks.
        z = np.linspace(1.4, 13.2, 24)
        lead = on_wing(side * z, np.full(24, 0.985), 0.0) + np.column_stack([0.02 * noise(z * 3, 5), 0.02 * noise(z * 2, 9), np.zeros(24)])
        put(tube(lead, 0.19, 10, 0.35).paint('#96603a', COPPER, 0.08, rng))
        for q in np.arange(1.7, 13, 0.6):
            at = on_wing(np.array([side * q]), np.array([0.985]), 0.0)[0]
            put(more.ringed(0.197, 0.014, IRONS).move(*at))
        put(tube(on_wing(side * z, np.full(24, 0.004), 0.0), 0.05, 6, 0.6).paint('#5b4636', WOOD))
        al = np.linspace(0, 1, 13)
        over, under = on_wing(np.full(13, side * 13.2), al, 1), on_wing(np.full(13, side * 13.2), al, -1)
        bow = lambda k: (over * (1 - k) + under * k) + np.column_stack([np.zeros(13), np.zeros(13), side * 0.34 * np.sin(PI * k) * np.sin(PI * al) ** 0.5])
        P = np.stack([bow(k) for k in np.linspace(0, 1, 7)], 1)
        put(sheet(P, np.stack([P[..., 0], P[..., 1]], -1), 0.2, flip=side > 0).paint('#8a6a42', WOOD, 0.1, rng))
        glowing.append(more.ball(0.075, '#ff3a1c' if side < 0 else '#3cff7a', CLAY, 12).move(2.6, 1.42, side * 13.4))
        put(join(more.ringed(0.085, 0.012, IRONS).turn('x', PI / 2), tube([(0, -0.18, 0), (0, -0.06, 0)], 0.04, 8, 0.4).paint(BRASSY, BRASS)).move(2.6, 1.42, side * 13.4))
        # Flaps, on door hinges, worked by rope.
        for a, b in ((3.0, 7.0), (7.6, 12.6)):
            mark = np.linspace(a, b, 9)
            put(tube(on_wing(side * mark, np.full(9, 0.24), 1, 0.012), 0.016, 4, 0, caps=False).paint('#0c090b', (0, 1, 0)))
            for z in np.linspace(a + 0.4, b - 0.4, 4):
                u = side * z
                put(wing_skin(join(plate(u - 0.06, u + 0.06, 1.05, 1.3, IRONS, 0.1, 0.045), plate(u - 0.06, u + 0.06, 1.34, 1.62, IRONS, 0.1, 0.045)), 1))
            z = (a + b) / 2
            foot, head = on_wing(np.array([side * z]), np.array([0.12]), 1)[0], on_wing(np.array([side * z]), np.array([0.44]), 1)[0]
            put(tube([foot, foot + (0, 0.3, 0)], 0.025, 7, 0.5).paint(IRONS, IRON), rope([foot + (0, 0.28, 0), (foot + head) / 2 + (0, 0.2, 0), head], 0.016, step=2.4))
        # And braced to her back, in case.
        for q in (4.6, 9.8):
            a, b = on_wing(np.array([side * q]), np.array([0.55]), 1, 0.02)[0], np.array([1.75, 1.97, side * 0.12])
            put(tube([a, b], 0.014, 5, 0.3).paint('#8d929c', IRON), more.ringed(0.05, 0.014, IRONS).move(*a))


def slats(corners, colours, thickness, clear):
    """A fin of boards laid across it. `corners` are where its front and back edges are at its foot and its tip: (foot, tip) pairs of (x, far). None of it is where `clear`, by its place along her, says that she is wider."""
    (f0, f1), (b0, b1) = corners
    lo, hi = min(f0[1], b0[1]), f1[1]
    n = round((hi - lo) / 0.33)
    out = []
    for i in range(n):
        a, b = lo + (hi - lo) * i / n, lo + (hi - lo) * (i + 1) / n
        mid = (a + b) / 2
        k = lambda e, q: e[0][0] + (e[1][0] - e[0][0]) * np.clip((q - e[0][1]) / (e[1][1] - e[0][1]), 0, 1)
        front, back = k((f0, f1), mid), k((b0, b1), mid)
        xs = np.linspace(back, front, 60)
        free = xs[clear(xs) < a]
        if not len(free):
            continue
        front = min(front, free.max())
        thick_ = thickness * (1 - 0.45 * i / n)
        s = upright(board(front - back + rng.uniform(-0.03, 0.14), thick_, b - a - 0.012, rng, step=0.4, chips=0.7)).move((front + back) / 2 - 0.05, mid, rng.uniform(-0.01, 0.01))
        out.append(s.paint(colours[int(rng.integers(len(colours)))], WOOD, 0.2, rng))
    start = next(q for q in np.linspace(0, 1, 60) if clear(f0[0] + (f1[0] - f0[0]) * q) < f0[1] + (f1[1] - f0[1]) * q)
    out.append(timber(rng, (f0[0] + (f1[0] - f0[0]) * start, f0[1] + (f1[1] - f0[1]) * start, 0), (f1[0], f1[1] + 0.06, 0), 0.13, thickness + 0.06, '#5b4636'))
    for q in (0.3, 0.72):
        y = lo + (hi - lo) * q
        x = f0[0] + (f1[0] - f0[0]) * q
        for s in (-1, 1):
            out.append(upright(strap(1.9, 0.1, 0.014, rng, 5)).turn('y', 0 if s > 0 else PI).move(x - 1.0, y, s * (thickness / 2 + 0.004)))
    return join(out)


def tail():
    fin = slats((((-9.8, 1.9), (-12.1, 6)), ((-14.1, 1.7), (-13.7, 6))), ['#8a5f3f', '#7a4a34', '#94683f'], 0.19, lambda x: middle(x) + thick(x) * 0.96)
    put(fin)
    for s in (-1, 1):
        put(quilt(-13.1, -11.9, 3.5, 4.6, ['#c9bfa4', '#3f6a68', '#8a3a34', '#d6b24a'], 0.2, 0.1).turn('y', 0 if s > 0 else PI).move(0 if s > 0 else -25.0, 0, s * 0.09))
        flat = slats((((-9.95, 1.2), (-11.2, 5.3)), ((-13.9, 0.78), (-13.3, 5.3))), ['#6a5b40', '#75564a', '#5f6547'], 0.17, lambda x: side_at(x, 1.05, 0.97))
        # Laid over on her side: up becomes out.
        flat = flat.turn('x', PI / 2 * s)
        put(flat.move(0, 1.05, 0))
        put(tube([(-11.9, 3.6, s * 0.08), (-12.1, 1.16, s * 3.6)], 0.014, 5, 0.3).paint('#8d929c', IRON), timber(rng, (-12.3, 0.35, s * 0.55), (-12.3, 1.0, s * 2.6), 0.07, 0.07, '#5b4636'))
    # The weathercock that came with the roof, still pointing at the wind.
    y = 6.15
    put(tube([(-13.0, 5.9, 0), (-13.0, y + 0.45, 0)], 0.022, 7, 0.4).paint(IRONS, IRON), more.ball(0.07, '#5f8f7a', COPPER, 10).move(-13.0, y + 0.12, 0))
    cock = [[(-0.42, 0.36), (-0.34, 0.12), (-0.12, 0.0), (0.12, 0.0), (0.26, 0.14), (0.3, 0.34), (0.42, 0.33), (0.31, 0.41), (0.3, 0.52), (0.24, 0.46), (0.2, 0.54), (0.16, 0.45), (0.13, 0.32), (0.0, 0.2), (-0.16, 0.24), (-0.22, 0.5), (-0.36, 0.56), (-0.3, 0.44)]]
    for f in (1, -1):
        face = kit.flat_paint(cock, lambda p, k: np.column_stack([p, np.full(len(p), 0.012)]), None, 0.06).paint('#5f8f7a', COPPER)
        if f < 0:
            face = face.scale(1, 1, -1)
        put(face.move(-13.0, y + 0.42, 0))
    glowing.append(more.ball(0.06, '#ffd9a0', CLAY, 10).move(-13.85, 5.6, 0))
    r = float(thick(-13.9))
    put(tube(hoop_path(-13.95, r + 0.01), 0.05, 8, 0.6, caps=False).paint(BRASSY, BRASS))


# --- what she stands on, and her frames of brass -----------------------------------------------------------

def cartwheel(r):
    """Facing along Z."""
    a = np.linspace(0, 2 * PI, 33)
    turned = lambda s: s.turn('x', PI / 2)
    bits = [turned(lathe([(r - 0.03, -0.075), (r, -0.07), (r, 0.07), (r - 0.03, 0.075)], 32)).paint(IRONS, IRON), turned(lathe([(r - 0.13, -0.05), (r - 0.12, -0.06), (r - 0.02, -0.06), (r - 0.02, 0.06), (r - 0.12, 0.06), (r - 0.13, 0.05), (r - 0.13, -0.05)], 32)).paint('#7a4a34', WOOD, 0.1, rng)]
    for k in range(10):
        t = k * PI / 5
        bits.append(tube([(math.cos(t) * 0.08, math.sin(t) * 0.08, 0), (math.cos(t) * (r - 0.11), math.sin(t) * (r - 0.11), 0)], np.array([0.035, 0.024]), 7, 0.4).paint('#94683f', WOOD, 0.2, rng))
    bits.append(turned(lathe([(1e-4, -0.17), (0.05, -0.17), (0.06, -0.15), (0.075, -0.1), (0.11, -0.07), (0.11, 0.07), (0.075, 0.1), (0.06, 0.15), (0.05, 0.17), (1e-4, 0.17)], 14)).paint(BRASSY, BRASS))
    return join(bits)


def undercarriage():
    for x, z, r in ((6.9, 0, 0.5), (0.6, -3.2, 0.62), (0.6, 3.2, 0.62)):
        top = 0.55 if z else -1.75
        put(cartwheel(r).move(x, -3.2, z))
        for s in (-1, 1):
            put(timber(rng, (x, -3.2, z + s * 0.25), (x + s * 0.3, top, z + s * 0.2), 0.13, 0.09, '#5b4636'), timber(rng, (x + 1.1, top, z + s * 0.2), (x + 0.03, -2.6, z + s * 0.24), 0.08, 0.06, '#6b5038') if z else tube([(x + 0.9, -1.75, s * 0.2), (x + 0.02, -2.8, s * 0.24)], 0.03, 7, 0.4).paint(IRONS, IRON))
            # Bedsprings, for landing on.
            a = np.linspace(0, 2 * PI * 7, 70)
            put(tube(np.column_stack([x + 0.18 * s + np.cos(a) * 0.075, np.linspace(-2.95, -2.35, 70), z + s * 0.36 + np.sin(a) * 0.075]), 0.012, 5, 0.4).paint('#8d929c', IRON))
        put(tube([(x, -3.2, z - 0.4), (x, -3.2, z + 0.4)], 0.035, 8, 0.5).paint(IRONS, IRON), rope([(x + 0.06, -2.5, z - 0.3), (x + 0.1, -2.58, z), (x + 0.06, -2.5, z + 0.3)], 0.025, step=2.4))
        if z:
            s = 1 if z > 0 else -1
            put(timber(rng, (x + 0.1, -2.7, z - s * 0.3), (x + 0.15, -1.6, s * 1.15), 0.09, 0.09, '#5b4636'))


def frames():
    """What holds the glass of her nose."""
    for x in (GLASS, 9.6, 10.5, 11.3):
        put(tube(hoop_path(x, float(thick(x)) * 0.985), 0.05 if x > GLASS else 0.075, 8, 0.45, caps=False).paint(FRAME, BRASS))
    xs = np.array([GLASS, 9.0, 9.5, 10.0, 10.5, 11.0, 11.4, 11.7, 11.9, 11.99])
    for k in range(8):
        a = k * PI / 4 + 0.2
        put(tube(np.column_stack([xs, middle(xs) + math.sin(a) * thick(xs) * 0.985, math.cos(a) * thick(xs) * 0.985]), 0.034, 7, 0.45).paint(FRAME, BRASS))
        for x in (GLASS, 9.6, 10.5):
            put(more.ball(0.065, FRAME, BRASS, 8).move(x, float(middle(x)) + math.sin(a) * float(thick(x)) * 0.985, math.cos(a) * float(thick(x)) * 0.985))
    put(lathe([(0.13, 0), (0.15, 0.03), (0.09, 0.1), (0.05, 0.13), (0.06, 0.2), (1e-4, 0.26)], 14).paint(BRASSY, BRASS).turn('z', -PI / 2).move(11.93, float(middle(11.9)), 0))


def cage(x, y, r, lo, hi):
    """The frame of a glass turret between two heights, as parts of its radius."""
    a, bits = np.linspace(math.asin(lo), math.asin(hi), 18), []
    for k in range(8):
        t = k * PI / 4
        bits.append(tube(np.column_stack([np.cos(a) * r * math.cos(t), np.sin(a) * r, np.cos(a) * r * math.sin(t)]), 0.021, 6, 0.5).paint(FRAME, BRASS))
    for h in (0.5, -0.5):
        if lo < h < hi:
            q = np.linspace(0, 2 * PI, 33)
            bits.append(tube(np.column_stack([np.cos(q) * r * math.sqrt(1 - h * h), np.full(33, h * r), np.sin(q) * r * math.sqrt(1 - h * h)]), 0.018, 6, 0.5, caps=False).paint(FRAME, BRASS))
    ring = lathe([(r - 0.05, -0.04), (r + 0.05, -0.04), (r + 0.06, -0.02), (r + 0.06, 0.02), (r + 0.05, 0.04), (r - 0.05, 0.04), (r - 0.05, -0.04)], 36).paint('#4a4a52', IRON)
    bits += [ring, *[rivet(0.018, BRASSY, 6).move(math.cos(q) * r, 0.04, math.sin(q) * r) for q in np.arange(16) * PI / 8]]
    for s in (1, -1):
        if lo < s < hi or s in (lo, hi):
            bits.append(more.ball(0.06, BRASSY, BRASS, 10).move(0, s * r, 0))
    return join(bits).move(x, y, 0)


# --- what moves ----------------------------------------------------------------------------------------------

def engine():
    """A bath with a fire in it."""
    bits = [lathe([(0.68, 0.16), (0.72, 0.2), (0.74, 0.3), (0.72, 0.8), (0.66, 1.3), (0.6, 1.44), (0.4, 1.5), (0.2, 1.5)], 28).turn('z', -PI / 2).paint('#4c4740', IRON, 0.05, rng)]
    # The bath, right way up, with its rolled rim and its feet.
    a, xs = np.linspace(PI, 2 * PI, 19), np.array([0.17, 0.2, 0.28, 0.5, 0.9, 1.25, 1.42, 1.5, 1.52])
    rs = np.array([0.6, 0.7, 0.78, 0.81, 0.8, 0.76, 0.68, 0.5, 0.3])
    P = np.stack([np.tile(xs[:, None], (1, 19)), np.sin(a)[None] * rs[:, None], np.cos(a)[None] * rs[:, None]], -1)
    tub = sheet(P, np.stack([P[..., 0], np.tile(a * 0.8, (9, 1))], -1), np.tile(np.array([0.7, 0.5, 0.1, 0, 0, 0.1, 0.3, 0.5, 0.6])[:, None], (1, 19)), flip=True).paint('#d9d2bd', (0.1, 0.3, 0.8))
    bits.append(tub.shade(lambda p: 1 - np.clip(noise(p[:, 0] * 3 + p[:, 2] * 4, 6) * 1.4 - 0.3, 0, 1)[:, None] * np.array([0.35, 0.6, 0.75])))
    for s in (-1, 1):
        bits.append(tube(np.column_stack([xs, np.full(9, 0.0), s * (rs + 0.01)]), 0.045, 8, 0.6).paint('#e2dac4', (0.1, 0.3, 0.8)))
        for x in (0.42, 1.12):
            bits.append(join(tube(smooth_path([(x, -0.68, s * 0.36), (x, -0.82, s * 0.46), (x, -0.9, s * 0.42), (x, -0.98, s * 0.5)], 0.04), 0.04, 7, 0.6), more.ball(0.07, BRASSY, BRASS, 8).move(x, -1.0, s * 0.5)).paint(BRASSY, BRASS))
    # Its cylinders are pots and kettles, each with a lid that rattles.
    for k in range(5):
        t = PI * (0.12 + 0.19 * k)
        copper = k % 2 == 0
        tone, mat = ('#a0562e', COPPER) if copper else ('#5a5a60', IRON)
        pot = [lathe([(0.12, 0), (0.17, 0.04), (0.175, 0.2), (0.16, 0.26), (0.175, 0.275), (0.16, 0.285), (0.09, 0.32), (0.03, 0.33), (0.03, 0.35), (0.04, 0.37), (1e-4, 0.385)], 14).paint(tone, mat, 0.08, rng)]
        pot.append(tube(smooth_path([(-0.15, 0.08, 0), (-0.26, 0.12, 0), (-0.3, 0.24, 0), (-0.38, 0.26, 0)] if copper else [(-0.15, 0.2, 0), (-0.42, 0.2, 0)], 0.04), 0.024, 7, 0.4).paint(tone, mat))
        bits.append(join(pot).move(0.82, 0.62, 0).turn('x', PI / 2 - t))
        bits.append(tube(smooth_path([(1.1, math.sin(t) * 0.66, math.cos(t) * 0.66), (1.16, math.sin(t) * 0.86, math.cos(t) * 0.86), (0.98, math.sin(t) * 0.9, math.cos(t) * 0.9)], 0.05), 0.022, 6, 0.4).paint(BRASSY, BRASS))
    a = np.linspace(PI * 0.08, PI * 0.92, 20)
    bits.append(tube(np.column_stack([np.full(20, 0.44), np.sin(a) * 0.86, np.cos(a) * 0.86]), 0.045, 8, 0.4).paint('#7a4a30', COPPER))
    # Where the smoke goes: the kitchen stove's own pipe, with a hat on.
    bits.append(tube(smooth_path([(0.3, 0.72, 0), (-0.1, 0.9, 0), (-0.55, 0.92, 0), (-0.78, 1.1, 0), (-0.82, 1.4, 0)], 0.08), 0.125, 12, 0.3).paint('#3a383e', IRON))
    for x, y in ((-0.3, 0.92), (0.05, 0.86)):
        bits.append(more.ringed(0.13, 0.018, '#56535a').turn('y', PI / 2).move(x, y, 0))
    bits += [lathe([(0.2, 0.0), (0.21, 0.015), (0.05, 0.13), (1e-4, 0.15)], 14).paint('#3a383e', IRON).move(-0.82, 1.5, 0), *[tube([(-0.82 + math.cos(t) * 0.11, 1.36, math.sin(t) * 0.11), (-0.82 + math.cos(t) * 0.13, 1.52, math.sin(t) * 0.13)], 0.01, 5, 0.3).paint(IRONS, IRON) for t in (0, 2.1, 4.2)]]
    bits.append(lathe([(0.3, 0), (0.33, 0.02), (0.33, 0.06), (0.24, 0.09), (0.14, 0.09), (0.12, 0.14), (1e-4, 0.14)], 22).turn('z', -PI / 2).paint(BRASSY, BRASS).move(1.49, 0, 0))
    for x in (0.4, 1.2):
        bits += [upright(strap(0.24, 0.08, 0.014, rng, 2)).turn('x', -PI / 2 * 0).move(x, 0.05, 0.74 if x < 1 else 0.7)]
    return join(bits)


def prop():
    """Blades from three different things, bolted to a kettle's lid."""
    bits = [lathe([(0.2, -0.1), (0.21, -0.06), (0.2, 0.0), (0.17, 0.1), (0.1, 0.2), (0.045, 0.24), (0.035, 0.27), (0.055, 0.3), (0.04, 0.34), (1e-4, 0.36)], 20).turn('z', -PI / 2).paint(BRASSY, BRASS)]
    for k, (tone, tip) in enumerate((('#8a6844', '#b8432c'), ('#75564a', '#d6b24a'), ('#96784f', '#c9bfa4'))):
        # Made standing up: broad at two thirds of its length, and twisted.
        s = board(1.62, 0.055, 0.27, rng, step=0.11, chips=0.7, radius=0.02).turn('z', PI / 2).move(0, 0.86, 0)

        def shape(p):
            q = np.clip(p[:, 1] / 1.67, 0, 1)
            w = 0.38 + 0.75 * np.sin(np.clip(q * 1.25, 0, 1) * PI / 2) ** 1.4 - 0.5 * np.clip((q - 0.86) / 0.14, 0, 1) ** 2
            z, x, t = p[:, 2] * w, p[:, 0] * (1.3 - 0.7 * q), 0.95 - 0.7 * q
            return np.column_stack([x * np.cos(t) + z * np.sin(t), p[:, 1], z * np.cos(t) - x * np.sin(t)])
        s = s.warp(shape).paint(tone, WOOD, 0.08, rng)
        ends = s.centres[:, 1] > 1.42
        s.tint[ends] = rgb(tip)
        bits += [s.turn('x', k * 2 * PI / 3), more.ringed(0.09, 0.018, IRONS).turn('x', PI / 2).move(0, 0.24, 0).turn('x', k * 2 * PI / 3)]
    return join(bits)


def bay_door(side):
    """One of the pair along the bottom of her, about its hinge."""
    x0, x1 = BAY['x0'] + 0.02, BAY['x1'] - 0.02
    v0, v1 = sorted(((-PI / 2 + side * 0.004) * GIRTH, (-PI / 2 + side * (WIDE - 0.006)) * GIRTH))
    bits = [OUT.bend(rough_planks(rng, a, b, v0, v1, c, 0.2, 0.32, vary=0.26)) for a, b, c in ((x0, 0.3, '#75564a'), (0.3, 2.7, '#6a5b40'), (2.7, x1, '#6f6a4a'))]
    bits.append(OUT.bend(black(x0 + 0.05, x1 - 0.05, v0 + 0.05, v1 - 0.05, z=-0.06)))
    for x in (x0 + 0.45, 1.45, x1 - 0.45):
        bits.append(OUT.bend(plate(x - 0.07, x + 0.07, v0 + 0.03, v1 - 0.02, IRONS, 0.2, 0.03)))
    # Boards inside, to stand on while it is shut.
    a, b = sorted((side * 0.005, side * (BAY['half'] - 0.02)))
    x = x0
    while x < x1 - 0.05:
        wide = min(rng.uniform(0.2, 0.36), x1 - x)
        if x1 - x - wide < 0.12:
            wide = x1 - x
        bits.append(board(b - a, 0.04, wide - 0.012, rng, chips=0.8).turn('y', PI / 2).paint('#7d664c', WOOD, 0.2, rng).move(x + wide / 2, -1.54, (a + b) / 2))
        x += wide
    under_ = sheet(np.array([[(x0, -1.562, a), (x0, -1.562, b)], [(x1, -1.562, a), (x1, -1.562, b)]], float), np.zeros((2, 2, 2)), flip=True)
    bits.append(under_.paint('#0a0709', (0, 1, 0)))
    for x in (x0 + 0.5, 1.45, x1 - 0.5):
        bits.append(timber(rng, (x, -1.53, a + 0.04), (x, -1.53, b - 0.04), 0.05, 0.11, '#4a4a52', IRON, 0))
    return join(bits).move(0, -BAY['y'], -side * BAY['half'])


# --- all together ------------------------------------------------------------------------------------------------

for build in (body, wings, tail, undercarriage, frames):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
hull = join(parts)
# Soot behind each engine, and mud from where she last came down.


def grime(p):
    k = np.ones(len(p))
    for e in SIZES['engines']:
        d = np.hypot((p[:, 2] - e['z']) / 0.75, np.clip(p[:, 0] - 1.6, 0, 9))
        k -= 0.5 * np.clip(1 - d, 0, 1) * (p[:, 1] > 1.2) * (0.8 + 0.4 * noise(p[:, 0] * 2 + p[:, 2] * 3, 2))
    k -= 0.3 * np.clip((-1.0 - p[:, 1]) / 0.9, 0, 1) * np.clip(0.7 + noise(p[:, 0] * 2.1 + p[:, 2], 4), 0, 1)
    return np.clip(k, 0.3, 1)


hull.shade(grime)
cages = [cage(DOME['x'], 1.95, 0.7, 0, 1), cage(-6.2, -1.93, 0.62, -1, 0), cage(-14, 0.95, 0.74, -1, 1)]
moving = {'engine': engine(), 'prop': prop(), 'door0': bay_door(-1), 'door1': bay_door(1), 'wheel': kit.wheel(rng).scale(0.77)}


def shaded(s, among=(), reach=1.6, drop=False):
    sky = bake.open_sky(join(s, *among), reach, 32)[:len(s)]
    s.tint *= (0.3 + 0.7 * sky ** 0.8)[..., None]
    if not drop:
        return s
    longest = np.linalg.norm(s.co - np.roll(s.co, 1, axis=1), axis=2).max(1)
    seen = (sky.max(1) > 0.02) | (s.mat[:, 1] > 0.99) | (longest > 0.3)
    print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
    return s.keep(seen)


shaded(hull, drop=True)
for name, s in moving.items():
    # A door's two faces are in shade when it is shut, and it is not always shut.
    shaded(s, reach=0.5)
shapes = {'hull': hull, **{f'cage{i}': c for i, c in enumerate(cages)}, **moving, 'glow': join(glowing)}
for name, s in shapes.items():
    print(f'{name}: {len(s) * 2:,} triangles')
write_glb('public/models/plane.glb', shapes)
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    fleet = [hull, *cages, shapes['glow']]
    for i, e in enumerate(SIZES['engines']):
        fleet += [moving['engine'].copy().move(e['x'], e['y'], e['z']), moving['prop'].copy().turn('x', i).move(e['x'] + 1.66, e['y'], e['z'])]
    for i, side in enumerate((-1, 1)):
        fleet.append(moving[f'door{i}'].copy().move(0, BAY['y'], side * BAY['half']))
    lamps = [('AREA', (14, 26, 22), (1, 0.85, 0.65), 9000, 9, (0, 0, 0)), ('AREA', (-10, 14, -28), (0.6, 0.7, 1), 6000, 20, (0, 0, 0))]
    wanted = os.environ.get('GROTWORKS_VIEWS', 'port,door').split(',')
    for name, eye, target in (v for v in (('port', (6, 4, -19), (0, 0.5, 0)), ('bow', (19, 3, 10), (4, 0.3, 0)), ('stern', (-22, 6, 11), (-6, 1, 0)), ('under', (12, -9, -14), (1, 0, 0)), ('engine', (7.5, 2.6, -8.5), (3, 1.2, -5.5)), ('door', (-6.6, 0.8, -7), (-6.6, 0.4, -1.5))) if v[0] in wanted):
        stage.picture(f"{os.environ['GROTWORKS_LOOK']}/plane-{name}.png", fleet, eye, target, 40 if name in ('port', 'bow', 'stern', 'under') else 45, (900, 570), 8, lamps)
