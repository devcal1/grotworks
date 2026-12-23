"""
Things that stand, hang or lie about in the sub. Each function returns a Shape with its origin at
the middle of its base unless it says otherwise, and its front towards +Z.
"""
import math
import numpy as np
from .shape import (
    BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, Shape, board, bolt, join, lathe, noise, prism, rgb,
    rivet, rope, sheet, smooth_path, strap, tube,
)

TAU = 2 * math.pi
BLACK_IRON = '#2b2a30'
OLD_BRASS = '#a8742f'
OLD_COPPER = '#96502c'
HEMP = '#ab9064'
LIMEWASH = '#d5ccb8'


# --- helpers -----------------------------------------------------------------------------------

def stick(length, thick, wide, rng, rough=0.003, bevel=0.007, rows=4):
    """A lighter `board` for small pieces: along X, thickness in Y, width in Z."""
    seed = int(rng.integers(1, 9999))
    y, z = thick / 2, wide / 2
    b = min(bevel, y * 0.5, z * 0.5)
    i = min(b * 2.6, z * 0.6)
    # Anticlockwise seen from +X, starting at the lower front.
    loop = np.array([(-y, i - z), (-y, b - z), (b - y, -z), (y - b, -z), (y, b - z), (y, i - z),
                     (y, z - i), (y, z - b), (y - b, z), (b - y, z), (-y, z - b), (-y, z - i)])
    worn = np.array([0, 1, 0.9, 0.9, 1, 0, 0, 1, 0.9, 0.9, 1, 0])
    loop, worn = np.concatenate([loop, loop[:1]]), np.concatenate([worn, worn[:1]])
    h = length / 2
    xs = np.concatenate([[-h, -h, b - h], np.linspace(3 * b - h, h - 3 * b, rows), [h - b, h, h]])
    size = np.concatenate([[1e-3, 0, 1], np.ones(rows), [1, 0, 1e-3]])
    P = np.zeros((len(xs), len(loop), 3))
    for k, (x, s) in enumerate(zip(xs, size)):
        ring = loop * s if s == 1e-3 else loop - np.sign(loop) * (b if s == 0 else 0)
        P[k, :, 0], P[k, :, 1:] = x, ring
    wear = np.stack([worn * (s != 1e-3) if s else np.full(len(loop), 0.8) for s in size])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))])
    shift = rng.uniform(0, 50, 2)
    U, V = np.meshgrid(xs + np.sign(xs) * (size == 1e-3) * -min(y, z), along, indexing='ij')
    s = sheet(P, np.stack([U + shift[0], V + shift[1]], -1), wear, flip=True)

    def crook(p):
        x, q, r = p.T
        end = np.clip(np.abs(x) / h - 0.7, 0, 1)
        return np.column_stack([
            x + end * rough * 6 * noise(r / z * 1.3 + np.sign(x) * 4, seed),
            q + rough * noise(x * 3 + 9, seed + 1),
            r * (1 + rough / z * noise(x * 4 + np.sign(r) * 3, seed + 2)) + rough * noise(x * 2.4, seed + 3)])
    return s.warp(crook)


def nail(r=0.008, colour='#29272c'):
    """A hand-made nail head on y = 0, facing +Y."""
    return lathe([(r, 0), (r * 0.85, r * 0.45), (1e-4, r * 0.6)], 6, wear=[0, 0.8, 0.9]).paint(colour, IRON)


def ring(radius, r, sides=6, segments=20):
    """A round-section hoop lying flat about the origin."""
    a = np.linspace(0, TAU, sides + 1)
    return lathe(np.column_stack([radius + np.cos(a) * r, np.sin(a) * r]), segments, wear=np.full(sides + 1, 0.25))


def outward(shape):
    """From facing +Y to facing +Z."""
    return shape.turn('x', math.pi / 2)


def wrap(shape, radius):
    """
    Bend something flat (x across, y up, z out) round an upright cask. radius(y) is the surface.
    x = 0 lands on +Z.
    """
    def bend(p):
        middle = radius(np.array([p[:, 1].mean()]))[0]
        r = radius(p[:, 1]) + p[:, 2]
        return np.column_stack([r * np.sin(p[:, 0] / middle), p[:, 1], r * np.cos(p[:, 0] / middle)])
    return shape.warp(bend)


def wobble(shape, amount, seed, scale=6.0):
    """Dents and unevenness in something thin and hand-beaten."""
    def dent(p):
        x, y, z = p.T
        return np.column_stack([
            x + amount * noise(z * scale + y * scale * 0.7, seed), y + amount * 0.6 * noise(x * scale + z * 3, seed + 1),
            z + amount * noise(x * scale + y * scale * 0.7 + 4, seed + 2)])
    return shape.warp(dent)


def hoop(radius, y0, y1, thick=0.007, segments=28, colour=BLACK_IRON):
    """An iron band round a cask, following its curve."""
    r0, r1 = radius(np.array([y0, y1]))
    b = min(0.004, (y1 - y0) / 4)
    middle = (y0 + y1) / 2
    top = lambda y: radius(np.array([y]))[0] + thick
    rows = [(r0 - 0.012, y0), (top(y0) - b, y0), (top(y0), y0 + b), (top(y0 + 3 * b), y0 + 3 * b), (top(middle), middle),
            (top(y1 - 3 * b), y1 - 3 * b), (top(y1), y1 - b), (top(y1) - b, y1), (r1 - 0.012, y1)]
    return lathe(rows, segments, wear=[0, 0.7, 1, 0, 0, 0, 1, 0.7, 0]).paint(colour, IRON)


def _clip(polygon, lo, hi):
    """The part of a convex (x, y) polygon between x = lo and x = hi."""
    for limit, sign in ((lo, 1), (hi, -1)):
        out = []
        for a, b in zip(polygon, polygon[1:] + polygon[:1]):
            da, db = sign * (a[0] - limit), sign * (b[0] - limit)
            if da >= 0:
                out.append(a)
            if (da >= 0) != (db >= 0):
                k = da / (da - db)
                out.append((limit, a[1] + (b[1] - a[1]) * k))
        polygon = out
    return np.array(polygon, float).reshape(-1, 2)


def flat_paint(loops, place, split=None, tall=0.02):
    """
    A flat picture made of (x, y) outlines, cut into slices so it can follow a curved surface.
    Outlines inside outlines are holes. `place` turns (N, 2) points and a column number into 3D.
    """
    edges = []
    for loop in loops:
        q = np.asarray(loop, float)
        edges += list(zip(q, np.roll(q, -1, 0)))
    levels = np.unique(np.round(np.concatenate([np.asarray(l, float)[:, 1] for l in loops]), 5))
    ys = np.unique(np.concatenate([np.linspace(a, b, max(1, math.ceil((b - a) / tall)) + 1) for a, b in zip(levels, levels[1:])]))
    quads, uvs = [], []
    for y0, y1 in zip(ys, ys[1:]):
        if y1 - y0 < 1e-4:
            continue
        mid, hits = (y0 + y1) / 2, []
        for a, b in edges:
            if (a[1] <= mid) != (b[1] <= mid):
                at = lambda y: a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])
                hits.append((at(mid), at(y0), at(y1)))
        hits.sort()
        for left, right in zip(hits[::2], hits[1::2]):
            for column, (lo, hi) in enumerate(split if split is not None else [(-9, 9)]):
                flat = _clip([(left[1], y0), (right[1], y0), (right[2], y1), (left[2], y1)], lo, hi)
                if len(flat) < 3 or np.ptp(flat[:, 0]) < 1e-3:
                    continue
                # Up to six corners: one quad, and perhaps a second beside it.
                for pick in ((0, 1, 2, 3), (0, 3, 4, 5))[:1 + (len(flat) > 4)]:
                    corners = flat[np.minimum(pick, len(flat) - 1)]
                    quads.append(place(corners, column))
                    uvs.append(corners)
    return Shape(np.array(quads), np.array(uvs))


# --- casks -------------------------------------------------------------------------------------

def _grin():
    """The crew's own mark: a wide-eared goblin head, grinning, over a crossed spanner and bone."""
    head = [(-0.055, 0.075), (-0.03, 0.092), (0.012, 0.09), (0.05, 0.078), (0.066, 0.055), (0.098, 0.062), (0.15, 0.096),
            (0.142, 0.052), (0.112, 0.018), (0.072, 0.012), (0.058, -0.028), (0.026, -0.058), (-0.012, -0.066),
            (-0.045, -0.05), (-0.068, -0.012), (-0.078, 0.014), (-0.118, 0.026), (-0.158, 0.07), (-0.152, 0.108),
            (-0.1, 0.075), (-0.07, 0.058)]
    eye = [(-0.056, 0.05), (-0.014, 0.034), (-0.018, 0.018), (-0.034, 0.014), (-0.05, 0.026)]
    other = [(0.012, 0.034), (0.052, 0.052), (0.049, 0.027), (0.034, 0.014), (0.017, 0.018)]
    grin = [(-0.05, -0.012), (-0.028, -0.018), (-0.02, -0.006), (-0.008, -0.022), (0.01, -0.02), (0.018, -0.007),
            (0.026, -0.018), (0.05, -0.004), (0.03, -0.036), (-0.004, -0.046), (-0.034, -0.035)]
    bar = [(-0.105, -0.075), (-0.085, -0.066), (-0.07, -0.078), (0.07, -0.108), (0.088, -0.1), (0.102, -0.114),
           (0.092, -0.13), (0.07, -0.127), (-0.07, -0.098), (-0.09, -0.103), (-0.108, -0.092)]
    return [head, eye, other, grin, bar]


def barrel(rng, width=0.62, height=0.85, style='banded'):
    """A cask of crooked staves. Styles: 'roped' (painted, belted and roped), 'banded', 'mended'."""
    R = width / 2 - 0.012
    seed = int(rng.integers(1, 9999))
    swell = lambda y: R * (0.80 + 0.185 * np.sin(np.clip(np.asarray(y, float) / height, 0, 1) * math.pi) ** 0.85)
    colours = {'roped': ('#a07c48', '#8a673c'), 'banded': ('#7d5636', '#6b4630'), 'mended': ('#87633f', '#76563a')}[style]

    count = int(round(TAU * R / 0.125))
    cuts = np.cumsum(rng.uniform(0.75, 1.3, count))
    cuts = np.concatenate([[0], cuts]) / cuts[-1] * TAU - math.pi
    parts, spans, lifts = [], [], []
    for i in range(count):
        gap = rng.uniform(0.0025, 0.005) / R
        a0, a1 = cuts[i] + gap, cuts[i + 1] - gap
        half, middle = (a1 - a0) / 2, (a0 + a1) / 2
        lift, short = rng.uniform(-0.004, 0.003), rng.uniform(0, 0.022)
        b, t = 0.007 / R, 0.028
        across = np.array([-half, -half, b - half, 3 * b - half, 0, half - 3 * b, half - b, half, half, -half])
        deep = np.array([-t, -0.007, 0, 0, 0.0015, 0, 0, -0.007, -t, -t])
        worn = np.array([0, 0.7, 0.9, 0, 0, 0, 0.9, 0.7, 0, 0])
        top = height - short
        ys = np.concatenate([[0], np.linspace(0.012, top - 0.012, 8), [top - 0.004, top, top]])
        P = np.zeros((len(ys), len(across), 3))
        for k, y in enumerate(ys):
            r = swell(y) + lift + deep
            if k >= len(ys) - 2:
                r = np.where(deep > -t, r - 0.006, r + 0.003)
            if k == len(ys) - 1:
                r = np.full(len(across), swell(y) + lift - t / 2)
            a = middle + across * (1 + 0.02 * noise(y * 7, seed + i))
            slope = across / half * 0.004 * (k > 7) * (1 if i % 2 else -1)
            P[k] = np.column_stack([r * np.sin(a), np.full(len(a), y) + slope, r * np.cos(a)])
        wear = np.tile(worn, (len(ys), 1))
        wear[-3:-1], wear[-1], wear[0] = 0.9, 0.4, 0.5
        U, V = np.meshgrid(ys + rng.uniform(0, 40), np.arange(len(across)) * 0.02 + rng.uniform(0, 40), indexing='ij')
        s = sheet(P, np.stack([U, V], -1), wear, flip=True).paint(colours[i % 3 == 0], WOOD, 0.24, rng)
        c = s.centres
        # Inner faces only matter where they show above the lid.
        parts.append(s.keep(((s.flat_normals * c * (1, 0, 1)).sum(1) > -0.05) | (c[:, 1] > height - 0.12)))
        spans.append((a0, a1))
        lifts.append(lift)
    # Grime gathers at the foot and under the shoulders.
    parts = [join(parts).shade(lambda p: 0.72 + 0.28 * np.clip(p[:, 1] / 0.16, 0, 1) + 0.05 * noise(p[:, 1] * 9, seed))]

    # Darkness between the staves, and the lid set down inside the rim.
    lid = height - 0.052
    core = lathe([(1e-4, 0.006), (swell(0) - 0.012, 0.006), *[(swell(y) - 0.02, y) for y in np.linspace(0.05, lid - 0.03, 5)]], 18)
    parts.append(core.paint('#120c0a', WOOD))
    r = float(swell(lid)) - 0.024
    edges = np.linspace(-r, r, 5) + np.concatenate([[0], rng.uniform(-0.012, 0.012, 3), [0]])
    for z0, z1 in zip(edges, edges[1:]):
        zs = np.array([z0 + 0.001, z0 + 0.002, z0 + 0.008, (z0 + z1) / 2, z1 - 0.008, z1 - 0.002, z1 - 0.001])
        drop = np.array([-0.03, -0.005, 0, 0.001, 0, -0.005, -0.03]) + lid + rng.uniform(-0.004, 0.003)
        reach = np.sqrt(np.maximum(r * r - zs * zs, 1e-6))
        T = np.linspace(-1, 1, 5)
        P = np.stack([np.outer(T, reach), np.tile(drop, (5, 1)), np.tile(zs, (5, 1))], -1)
        uv = P[..., [0, 2]] + rng.uniform(0, 40, 2)
        parts.append(sheet(P, uv, np.array([0, 0.9, 0.8, 0, 0.8, 0.9, 0]), flip=True).paint(colours[1], WOOD, 0.2, rng))
    parts.append(tube([(r * 0.4, lid - 0.01, r * 0.35), (r * 0.4, lid + 0.022, r * 0.36)], 0.022, 7, 0.4).paint('#5a3b26', WOOD))

    def band(y0, y1, **k):
        s = hoop(swell, y0, y1, **k)
        parts.append(wobble(s, 0.0022, int(rng.integers(999)), 9))

    def on(shape, angle):
        parts.append(shape.turn('y', angle))

    if style == 'roped':
        band(height - 0.135, height - 0.052, thick=0.009)
        band(0.05, 0.125, thick=0.009)
        belt = height - 0.094
        plate = prism([(-0.062, -0.047), (0.058, -0.05), (0.064, 0.044), (-0.058, 0.05)], 0.009, 0.004).move(0, belt, 0.009)
        on(wrap(plate, swell).paint('#77757a', IRON), 0.35)
        for dx in (-0.036, 0.036):
            on(wrap(outward(rivet(0.011, '#3a383f')).move(dx, belt, 0.018), swell), 0.35)
        y = height - 0.158
        a = np.linspace(0, TAU, 22, endpoint=False)
        rr = float(swell(y)) + 0.011
        parts.append(rope(np.column_stack([rr * np.sin(a), y + 0.007 * noise(a * 1.5, seed), rr * np.cos(a)]), 0.0165, HEMP, closed=True, step=1.4, twist=0.19))
        parts.append(knot(rng, 0.02).turn('y', -0.75).move(-math.sin(0.75) * (rr + 0.012), y, math.cos(0.75) * (rr + 0.012)))
        scale = 1.42 * min(1.15, height / 0.86) * R / 0.3
        centre = height * 0.47
        loops = [np.asarray(l) * scale + (0, centre) for l in _grin()]
        middle = float(swell(centre))
        # Four strips to a stave, so the paint hugs its curve.
        columns = [tuple(np.interp((q, q + 1), (0, 4), (a0 * middle + 0.001, a1 * middle - 0.001))) for a0, a1 in spans for q in range(4)]

        def place(p, k):
            r = swell(p[:, 1]) + lifts[k // 4] + 0.0034
            return np.column_stack([r * np.sin(p[:, 0] / middle), p[:, 1], r * np.cos(p[:, 0] / middle)])
        mark = flat_paint(loops, place, columns)
        parts.append(mark.paint(LIMEWASH, CLAY).shade(lambda p: 0.86 + 0.14 * noise(p[:, 1] * 30 + p[:, 0] * 12, seed)))
    elif style == 'banded':
        for y in (0.075, 0.27, 0.73, 0.925):
            c = y * height + rng.uniform(-0.008, 0.008)
            w = 0.027 if 0.2 < y < 0.8 else 0.033
            band(c - w, c + w, thick=0.008)
            turn = rng.uniform(-1.2, 1.2)
            for dx in (-0.022, 0.022):
                on(wrap(outward(rivet(0.0095)).move(dx, c, 0.008), swell), turn)
    else:
        band(0.05, 0.11, thick=0.008)
        band(height - 0.12, height - 0.055, thick=0.008)
        # Someone has nailed old slats round a split.
        for k, y in enumerate((0.33, 0.43, 0.54)):
            turn = rng.uniform(-0.5, 0.3)
            long = rng.uniform(0.75, 1.05) * R * 3.2
            slat = stick(long, 0.018, 0.058, rng, rough=0.006, rows=14).turn('x', math.pi / 2).turn('z', rng.uniform(-0.035, 0.035))
            on(wrap(slat.move(0, y * height, 0.012 + 0.004 * (k % 2)), swell).paint('#6e4334', WOOD, 0.2, rng), turn)
        for x in (-0.24, 0.03, 0.27):
            flat = stick(height * 0.36, 0.018, 0.04, rng, rough=0.005, rows=5).turn('x', math.pi / 2).turn('z', math.pi / 2 + rng.uniform(-0.1, 0.1))
            parts.append(wrap(flat.move(x, height * 0.43, 0.031), swell).paint('#5f3a2c', WOOD, 0.2, rng))
            for y in (0.33, 0.54):
                parts.append(wrap(outward(nail(0.009)).move(x, y * height, 0.04), swell))
    return wobble(join(parts), 0.004, seed, 2.2)


def knot(rng, size=0.02):
    """A fat overhand knot with two frayed tails, facing +Z about the origin."""
    t = np.linspace(0, TAU, 14, endpoint=False)
    loop = np.column_stack([np.sin(t) + 1.1 * np.sin(2 * t), np.cos(t) - 1.1 * np.cos(2 * t), -1.1 * np.sin(3 * t)]) * size * 0.75
    tails = [rope([(0, 0, 0), (s * size * 1.2, -size * 1.6, size * 0.7), (s * size * 1.7, -size * (3.6 + rng.uniform(0, 1.6)), size * 0.2)], size * 0.62, HEMP, step=1.8)
             for s in (-1, 1)]
    return join(rope(loop, size * 0.72, HEMP, closed=True, step=1.8), tails)


# --- furniture ---------------------------------------------------------------------------------

def crate(rng, w=0.6, h=0.55, d=0.6):
    """A nailed box. One board has sprung loose."""
    wood, dark = '#8d6a42', '#6f5034'
    t = 0.032
    parts = [stick(w - 0.09, h - 0.05, d - 0.09, rng, 0).paint('#140d0a').move(0, h / 2, 0)]

    # Backs of boards face the dark inside, where nobody looks.
    seen = lambda s: s.keep(s.flat_normals[:, 2] > -0.6)

    def panel(wide, tall, count, loose=None):
        """Boards side by side, facing +Z at z = 0."""
        out = []
        for i in range(count):
            each = tall / count
            s = stick(wide, 0.024, each - 0.007, rng, 0.003, rows=3).turn('x', math.pi / 2)
            s.paint(wood if rng.random() > 0.3 else dark, WOOD, 0.22, rng).move(0, -tall / 2 + (i + 0.5) * each, -0.012 + rng.uniform(-0.003, 0.003))
            if i == loose:
                s.turn('z', 0.05, (-wide / 2, 0, 0)).turn('y', -0.05, (-wide / 2, 0, 0)).move(0, 0, 0.008)
            out.append(s)
        return seen(join(out))

    rows = max(3, int(round(h / 0.17)))
    for k, (wide, deep) in enumerate(((w, d), (d, w), (w, d), (d, w))):
        side = [panel(wide - 0.05, h - 0.06, rows, loose=rows - 2 if k == 0 else None).move(0, 0, -t + 0.004)]
        for s in (-1, 1):
            side.append(stick(h - 0.004, t, 0.078, rng, 0.0035).turn('x', math.pi / 2).turn('z', math.pi / 2)
                        .paint(wood, WOOD, 0.2, rng).move(s * (wide / 2 - 0.041), 0, -t / 2))
            side.append(stick(wide - 0.165, t * 0.9, 0.078, rng, 0.0035).turn('x', math.pi / 2)
                        .paint(wood, WOOD, 0.2, rng).move(0, s * (h / 2 - 0.043), -t / 2 - 0.002))
            for v in (-1, 1):
                side.append(outward(nail(0.0085)).move(s * (wide / 2 - 0.14), v * (h / 2 - 0.045), -0.003))
        if k % 2 == 0:
            span = math.hypot(wide - 0.2, h - 0.2)
            side.append(stick(span, t * 0.75, 0.066, rng, 0.004).turn('x', math.pi / 2).turn('z', math.atan2(h - 0.2, wide - 0.2) * (1 if k else -1))
                        .paint(dark, WOOD, 0.2, rng).move(0, 0, -t / 2 + 0.002))
        # Folded iron over each corner.
        for s in (-1, 1):
            for v in (-1, 1):
                shape = [(0, 0), (0.098, 0.004), (0.085, 0.034), (0.036, 0.04), (0.032, 0.09), (0.002, 0.1)]
                shape = np.array(shape) * (-s, -v)
                if s * v < 0:
                    shape = shape[::-1]
                plate = prism(shape, 0.005, 0.002).paint(BLACK_IRON, IRON).move(s * (wide / 2 + 0.003), v * (h / 2 + 0.003), 0.001)
                side.append(plate)
                for at in ((0.066, 0.018), (0.017, 0.066)):
                    side.append(outward(nail(0.0075, '#4a474d')).move(s * (wide / 2 - at[0]), v * (h / 2 - at[1]), 0.005))
        parts.append(seen(join(side)).move(0, h / 2, deep / 2).turn('y', k * math.pi / 2))
    # The lid: boards, with battens round the edge a little above them.
    lid = panel(w - 0.02, d - 0.02, max(3, int(round(d / 0.17)))).turn('x', -math.pi / 2).move(0, h - 0.008, 0)
    parts.append(lid)
    for s in (-1, 1):
        parts.append(stick(d - 0.01, 0.026, 0.075, rng, 0.004).turn('y', math.pi / 2).paint(wood, WOOD, 0.2, rng).move(s * (w / 2 - 0.09), h + 0.001, 0))
        for v in (-1, 0, 1):
            parts.append(nail(0.0085).move(s * (w / 2 - 0.09), h + 0.0135, v * (d / 2 - 0.07)))
    return join(parts)


def table(rng, w=2.1, h=0.94, d=1.1, legs=None):
    """A mess table. `legs` lists the (x, z) middle of each leg; its top surface is at h."""
    legs = legs or [(-0.95, -0.45), (0.95, -0.45), (-0.95, 0.45), (0.95, 0.45)]
    wood, dark = '#855b38', '#573b28'
    parts, count = [], 4
    cuts = np.linspace(-d / 2, d / 2, count + 1) + np.concatenate([[0], rng.uniform(-0.03, 0.03, count - 1), [0]])
    for z0, z1 in zip(cuts, cuts[1:]):
        s = board(w + rng.uniform(-0.03, 0.012), 0.066, z1 - z0 - 0.007, rng, radius=0.014, rough=0.007, chips=0.6, bow=0.002)
        parts.append(s.paint(wood, WOOD, 0.2, rng).move(rng.uniform(-0.005, 0.005), h - 0.034 + rng.uniform(-0.004, 0.003), (z0 + z1) / 2))
    under = h - 0.066
    xs = sorted({x for x, _ in legs})
    for x in xs:
        parts.append(board(d - 0.06, 0.075, 0.12, rng, rough=0.005).turn('y', math.pi / 2).paint(dark, WOOD, 0.15, rng).move(x, under - 0.036, 0))
        ends = [z for lx, z in legs if lx == x]
        parts.append(stick(max(ends) - min(ends) + 0.03, 0.07, 0.085, rng).turn('y', math.pi / 2).paint(dark, WOOD, 0.2, rng).move(x, 0.2, 0))
        # Straps bent over the ends of the top.
        side = 1 if x > 0 else -1
        for z in (-d * 0.27, d * 0.27):
            parts.append(strap(0.26, 0.05, 0.006, rng, 3).move(side * (w / 2 - 0.115), h - 0.001, z))
            parts.append(strap(0.075, 0.05, 0.006, rng, 1).turn('z', -side * math.pi / 2).move(side * (w / 2 + 0.01), h - 0.032, z))
    for x, z in legs:
        leg = board(h - 0.07, 0.13, 0.13, rng, radius=0.016, step=0.3, rough=0.006, chips=0.7).turn('z', math.pi / 2)
        leg.warp(lambda p: p * np.column_stack([1.06 - 0.16 * np.abs(p[:, 1:2]) * 1.0] * 2 + [np.ones(len(p))])[:, [0, 2, 1]])
        parts.append(leg.paint(dark, WOOD, 0.2, rng).move(x, (h - 0.07) / 2, z))
        parts.append(hoop_square(0.146, 0.05, rng).move(x, 0.06, z))
    parts.append(stick(xs[-1] - xs[0] + 0.24, 0.085, 0.06, rng, rows=8).paint(wood, WOOD, 0.2, rng).move(0, 0.27, 0))
    for x in xs:
        side = 1 if x > 0 else -1
        parts.append(stick(0.15, 0.026, 0.034, rng, 0.001).turn('z', math.pi / 2 + 0.1).paint('#99754a', WOOD).move(x + side * 0.065, 0.27, 0))
    return join(parts)


def hoop_square(wide, tall, rng, thick=0.006):
    """An iron band round a square post, centred on the origin."""
    out = []
    for k in range(4):
        out.append(strap(wide + thick, tall, thick, rng, 1).turn('x', math.pi / 2).move(0, 0, wide / 2 - 0.004).turn('y', k * math.pi / 2))
    return join(out)


# --- clutter -----------------------------------------------------------------------------------

def _bar(points, r, colour, mat=IRON, sides=9, wear=0.25, step=0.03):
    return tube(smooth_path(points, step), r, sides, wear).paint(colour, mat)


def pan(rng):
    """A deep copper pan, black inside, with an iron handle along +X."""
    r = 0.15
    pot = lathe([(1e-4, 0), (r * 0.86, 0), (r * 0.93, 0.008), (r, 0.075), (r * 1.05, 0.08), (r * 1.05, 0.087), (r * 0.97, 0.088),
                 (r * 0.88, 0.016), (1e-4, 0.013)], 22, wear=[0, 0.6, 0.6, 0.1, 1, 1, 0.8, 0.1, 0]).paint(OLD_COPPER, COPPER)
    pot.shade(lambda p: np.where((np.hypot(p[:, 0], p[:, 2]) < r * 0.98) & (p[:, 1] > 0.01), 0.3, 1.0))
    grip = _bar([(r * 0.95, 0.06, 0), (r + 0.09, 0.085, 0.003), (r + 0.23, 0.1, -0.004)], 0.0115, BLACK_IRON, sides=9).scale(1, 1, 1.5)
    eye = ring(0.017, 0.006, 5, 10).paint(BLACK_IRON, IRON).move(r + 0.245, 0.101, 0)
    lugs = [outward(rivet(0.01)).turn('y', math.pi / 2 + a).move(math.cos(a) * r * 0.985, 0.05, -math.sin(a) * r * 0.985) for a in (-0.13, 0.13)]
    return wobble(join(pot, grip, eye, lugs), 0.003, int(rng.integers(999)), 8)


def mug(rng):
    """A stave tankard with iron hoops and a wooden handle on +X."""
    out, count = [], 9
    for i in range(count):
        a0, a1 = i / count * TAU + 0.03, (i + 1) / count * TAU - 0.03
        s = lathe([(0.056, 0), (0.058, 0.004), (0.048, 0.115), (0.045, 0.121 + rng.uniform(-0.003, 0.003)), (0.039, 0.118), (0.044, 0.04)], 2,
                  wear=[0.6, 0.6, 0.4, 1, 0.7, 0], arc=(a0, a1))
        s.uv = s.uv[..., ::-1] + rng.uniform(0, 30)
        out.append(s.paint('#80573a', WOOD, 0.25, rng))
    out.append(lathe([(0.047, 0.002), (0.041, 0.1)], 12).paint('#17100c'))
    out.append(lathe([(0.0405, 0.096), (1e-4, 0.097)], 12).paint('#2e190c', (0, 0.12, 1)))
    for y in (0.022, 0.092):
        out.append(hoop(lambda v: 0.0585 - 0.087 * np.asarray(v), y - 0.008, y + 0.008, 0.003, 16))
    out.append(_bar([(0.05, 0.098, 0), (0.085, 0.1, 0), (0.096, 0.065, 0), (0.08, 0.03, 0), (0.054, 0.026, 0)], 0.0095, '#6a4730', WOOD, 9, 0.5, 0.025))
    return join(out)


def bottle(rng):
    """A squat, blown bottle with a cork and a rag label."""
    glass = (0.0, 0.18, 1.0)
    body = lathe([(1e-4, 0.006), (0.05, 0), (0.066, 0.008), (0.074, 0.05), (0.068, 0.092), (0.04, 0.122), (0.022, 0.145), (0.018, 0.2),
                  (0.025, 0.203), (0.026, 0.214), (0.019, 0.218)], 16, wear=[0, 0.2, 0.3, 0, 0, 0, 0, 0, 0.8, 0.8, 0.5]).paint('#26402c', glass)
    cork = lathe([(0.0165, 0.21), (0.0185, 0.24), (0.015, 0.243), (1e-4, 0.243)], 8, wear=[0, 0.7, 0.5, 0]).paint('#a37c50', CLAY)
    lx, ly = np.meshgrid(np.linspace(-0.044, 0.044, 8), np.linspace(0.024, 0.08, 5), indexing='ij')
    paper = np.stack([lx, ly + 0.003 * noise(lx * 40, 3), 0.0018 + 0 * lx], -1)
    label = wrap(sheet(paper, paper[..., :2], (np.abs(lx) > 0.04) * 0.6),
                 lambda y: np.interp(y, [0, 0.008, 0.05, 0.092, 0.122], [0.05, 0.066, 0.074, 0.068, 0.04])).paint('#b8a47c', CLOTH)
    return wobble(join(body, cork, label), 0.0025, int(rng.integers(999)), 9).turn('y', rng.uniform(-0.6, 0.6))


def plate(rng):
    """A pewter plate with the remains of a fish."""
    r = 0.115
    dish = lathe([(1e-4, 0), (r * 0.62, 0), (r, 0.017), (r * 1.01, 0.021), (r * 0.98, 0.023), (r * 0.66, 0.009), (1e-4, 0.007)], 20,
                 wear=[0, 0.3, 0.8, 1, 0.8, 0.5, 0]).paint('#6f6c6d', (0.7, 0.45, 1))
    bone = '#cfc3a4'
    spine = _bar([(-0.062, 0.017, 0.006), (0, 0.021, -0.004), (0.06, 0.018, 0.004)], 0.0036, bone, CLAY, 5)
    ribs = [tube([(x + 0.01, 0.014, -w), (x, 0.021, 0), (x + 0.01, 0.014, w)], 0.0023, 4).paint(bone, CLAY)
            for x, w in ((-0.032, 0.026), (-0.012, 0.031), (0.008, 0.028), (0.026, 0.02))]
    tail = prism([(0, -0.005), (0.026, -0.024), (0.019, 0), (0.027, 0.022), (0, 0.005)], 0.004, 0.001).turn('x', -math.pi / 2).move(0.057, 0.015, 0.003)
    head = prism([(-0.036, 0), (-0.006, -0.021), (0.004, 0), (-0.006, 0.021)], 0.012, 0.004).turn('x', -math.pi / 2).move(-0.058, 0.011, 0.006)
    eye = lathe([(0.005, 0), (1e-4, 0.001)], 6).paint('#1a1412', CLAY).move(-0.072, 0.0235, 0.005)
    return join(wobble(dish, 0.002, int(rng.integers(999)), 10), spine, ribs, tail.paint(bone, CLAY), head.paint(bone, CLAY), eye).turn('y', rng.uniform(0, TAU))


def rope_coil(rng):
    """A few turns of heavy rope dropped on the floor, about 0.5 m across."""
    turns = 3.6
    t = np.linspace(0, turns * TAU, int(turns * 11))
    k = t / t[-1]
    r = 0.2 - 0.02 * np.sin(t * 0.9) - 0.03 * k + 0.012 * noise(t * 0.8, int(rng.integers(999)))
    y = 0.021 + k * turns * 0.031 + 0.006 * noise(t * 0.7, 5)
    path = np.column_stack([np.cos(t) * r * 1.08, y, np.sin(t) * r])
    tail = [(0.27, 0.021, -0.1), (0.29, 0.021, -0.22), (0.21, 0.021, -0.31)]
    return rope(np.concatenate([np.array(tail)[::-1], path]), 0.021, HEMP, step=1.6, twist=0.27).turn('y', rng.uniform(0, TAU))


def bucket(rng):
    """A slopping-out bucket with an iron handle fallen to one side."""
    side = lambda y: 0.105 + np.asarray(y, float) * 0.17
    out, count = [], 11
    for i in range(count):
        a0, a1 = i / count * TAU + 0.02, (i + 1) / count * TAU - 0.02
        top = 0.235 + rng.uniform(-0.01, 0.006)
        s = lathe([(side(0), 0), (side(0.005) + 0.001, 0.005), (side(top) - 0.001, top - 0.005), (side(top) - 0.006, top), (side(top) - 0.017, top - 0.002), (side(0.03) - 0.018, 0.03)],
                  2, wear=[0.7, 0.7, 0.8, 1, 0.8, 0], arc=(a0, a1))
        s.uv = s.uv[..., ::-1] + rng.uniform(0, 30)
        out.append(s.paint('#77593c', WOOD, 0.25, rng))
    out.append(lathe([(side(0) - 0.01, 0.006), (side(0.2) - 0.009, 0.2)], 14).paint('#120d0b'))
    out.append(lathe([(side(0.03) - 0.015, 0.03), (1e-4, 0.031)], 14).paint('#3a2a1e'))
    for y in (0.045, 0.185):
        out.append(hoop(side, y - 0.013, y + 0.013, 0.004, 20))
    a = np.linspace(0, math.pi, 13)
    r = 0.15
    out.append(tube(np.column_stack([np.cos(a) * r, 0.212 - 0.045 * np.sin(a), np.sin(a) * r * 1.12]), 0.0058, 9, 0.4).paint(BLACK_IRON, IRON))
    for s in (-1, 1):
        out.append(prism([(-0.016, -0.03), (0.016, -0.03), (0.018, 0.02), (0, 0.032), (-0.018, 0.02)], 0.007, 0.002).paint(BLACK_IRON, IRON)
                   .turn('y', s * math.pi / 2).move(s * 0.139, 0.205, 0))
    return wobble(join(out), 0.003, int(rng.integers(999)), 6)


def hammer(rng):
    """A heavy hammer lying on its side, handle along X."""
    shaft = lathe([(1e-4, 0), (0.014, 0), (0.018, 0.012), (0.0165, 0.1), (0.012, 0.2), (0.0125, 0.31), (0.01, 0.335), (1e-4, 0.336)], 8,
                  wear=[0, 0.8, 0.7, 0.2, 0.1, 0.2, 0.8, 0]).paint('#94714a', WOOD)
    shaft.uv = shaft.uv[..., ::-1]
    grip = lathe([(0.017 + 0.003 * (i % 2), 0.02 + i * 0.009) for i in range(10)], 8, wear=[0.6 * (i % 2) for i in range(10)]).paint('#4a3026', CLOTH)
    head = lathe([(1e-4, -0.075), (0.028, -0.075), (0.033, -0.069), (0.033, -0.045), (0.023, -0.034), (0.024, 0.03), (0.016, 0.058), (0.006, 0.082), (1e-4, 0.083)], 8,
                 wear=[0, 1, 1, 0.6, 0.3, 0.3, 0.2, 0.9, 0.5]).paint('#4c4a50', IRON)
    s = join(shaft, grip).turn('z', -math.pi / 2).move(-0.17, 0, 0)
    return join(s, head.turn('x', math.pi / 2).move(0.14, 0, 0)).move(0, 0.033, 0).turn('y', rng.uniform(-0.4, 0.4))


def hanging_pots(rng):
    """Pots, a ladle and a pan on an iron rail along X. Origin on the ceiling; hangs about 0.55 m."""
    out = [_bar([(-0.43, -0.16, 0), (0, -0.168, 0), (0.43, -0.16, 0)], 0.011, BLACK_IRON, sides=6, step=0.15)]
    for x in (-0.33, 0.33):
        out.append(_bar([(x, 0, 0), (x, -0.13, 0.002), (x, -0.176, 0.012), (x, -0.182, -0.008), (x, -0.158, -0.014)], 0.0075, BLACK_IRON, sides=5, step=0.04))
        out.append(lathe([(0.03, -0.006), (0.03, -0.001), (1e-4, 0)], 8).paint(BLACK_IRON, IRON).scale(1, -1, 1).move(x, -0.006, 0))

    def hook(x, length):
        return _bar([(x, -0.186, 0.004), (x, -0.148, 0.004), (x, -0.146, -0.014), (x, -0.2, -0.012), (x, -0.16 - length, 0)], 0.005, BLACK_IRON, sides=5, step=0.03)

    def pot(r, tall, colour, mat):
        p = lathe([(1e-4, 0), (r * 0.7, 0.004), (r, tall * 0.4), (r * 0.95, tall * 0.9), (r * 1.06, tall * 0.94), (r * 1.06, tall), (r * 0.92, tall), (r * 0.9, tall * 0.4), (1e-4, tall * 0.1)],
                  14, wear=[0, 0.4, 0.2, 0.1, 1, 1, 0.7, 0, 0]).paint(colour, mat)
        inner = np.hypot(p.centres[:, 0], p.centres[:, 2]) < r * 0.93
        p.tint[inner & (p.flat_normals[:, 1] > -0.3)] *= 0.3
        a = np.linspace(0, math.pi, 9)
        bail = tube(np.column_stack([np.cos(a) * r * 1.03, tall * 0.92 + np.sin(a) * r * 1.05, 0 * a]), 0.0045, 5, 0.3).paint(BLACK_IRON, IRON)
        return join(p, bail), tall * 0.92 + r * 1.05
    for x, r, tall, colour, mat in ((-0.2, 0.088, 0.13, OLD_COPPER, COPPER), (0.02, 0.066, 0.1, '#37353b', IRON)):
        s, top = pot(r, tall, colour, mat)
        drop = 0.05 + rng.uniform(0, 0.05)
        out += [hook(x, drop), s.move(0, -top, 0).turn('z', rng.uniform(-0.12, 0.12)).turn('y', rng.uniform(-0.6, 0.6)).move(x, -0.158 - drop, 0)]
    ladle = join(_bar([(0, 0, 0), (0.004, -0.13, 0), (0, -0.2, 0.006)], 0.006, OLD_BRASS, BRASS, 5, 0.3, 0.05),
                 lathe([(1e-4, -0.032), (0.026, -0.022), (0.038, 0.002), (0.034, 0.003), (0.022, -0.016), (1e-4, -0.024)], 10, wear=[0, 0.2, 1, 0.8, 0, 0]).paint(OLD_BRASS, BRASS).move(0, -0.2, 0.036))
    out += [hook(0.2, 0.05), ladle.turn('z', 0.06).move(0.2, -0.2, 0)]
    return join(out)


def candle(rng):
    """A melted stub on a brass dish. The wick's tip is at about y = 0.1."""
    dish = lathe([(1e-4, 0), (0.05, 0), (0.066, 0.014), (0.068, 0.018), (0.063, 0.019), (0.046, 0.006), (1e-4, 0.005)], 16,
                 wear=[0, 0.4, 0.9, 1, 0.8, 0.2, 0]).paint(OLD_BRASS, BRASS)
    seed = int(rng.integers(999))
    wax = lathe([(0.041, 0.005), (0.036, 0.011), (0.025, 0.016), (0.022, 0.07), (0.021, 0.082), (0.016, 0.083), (0.011, 0.074), (1e-4, 0.073)], 14,
                wear=[0.2, 0.3, 0, 0, 0.7, 0.7, 0.2, 0]).paint('#d9c497', CLAY)

    def melt(p):
        a = np.arctan2(p[:, 2], p[:, 0])
        k = 1 + 0.22 * np.sin(a * 3 + seed) * np.clip(1.1 - p[:, 1] / 0.075, 0, 1) + 0.08 * np.sin(a * 5)
        return np.column_stack([p[:, 0] * k, p[:, 1] - 0.012 * np.clip((p[:, 1] - 0.06) / 0.02, 0, 1) * (1 + np.sin(a + seed)) / 2, p[:, 2] * k])
    wax.warp(melt)
    wick = _bar([(0, 0.07, 0), (0.001, 0.085, 0), (0.005, 0.097, 0.002)], 0.0022, '#17110e', CLAY, 4, 0, 0.012)
    loop = ring(0.018, 0.005, 5, 10).turn('x', math.pi / 2).paint(OLD_BRASS, BRASS).move(0.082, 0.02, 0)
    return join(dish, wax, wick, loop)


def chart(rng):
    """A sea chart, half unrolled, about 0.5 m across. Lies on y = 0, long way along X."""
    seed = int(rng.integers(999))
    w, d = 0.3, 0.34
    curl = np.linspace(0, 1.55 * TAU, 16)
    spiral = lambda a: 0.03 - 0.0016 * a
    # Flat sheet, then a scroll at each end.
    left = np.column_stack([-w / 2 - np.sin(curl) * spiral(curl), 0.031 - np.cos(curl) * spiral(curl)])[::-1]
    right = left[::-1] * (-1, 1)
    middle = np.column_stack([np.linspace(-w / 2, w / 2, 7)[1:-1], np.full(5, 0.002)])
    line = np.concatenate([left, middle, right])
    zs = np.linspace(-d / 2, d / 2, 7)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    P = np.stack([np.tile(line[:, None, 0], (1, 7)), np.tile(line[:, None, 1], (1, 7)), np.tile(zs, (len(line), 1))], -1)
    P[..., 2] += 0.006 * noise(run * 9, seed)[:, None] * np.abs(zs / zs[-1])
    P[..., 1] += 0.003 * (1 + noise(P[..., 0] * 9 + zs * 6, seed))
    uv = np.stack(np.meshgrid(run, zs, indexing='ij'), -1)
    wear = np.array([1, 0.1, 0, 0, 0, 0.1, 1])
    face = sheet(P, uv, wear, flip=True)
    back = sheet(P - (0, 0.0012, 0), uv, wear)
    out = [face.paint('#bda679', CLOTH), back.paint('#8d7850', CLOTH)]
    # Inked soundings: a coast, and a cross where someone was sure of themselves.
    y = 0.0095
    def ink(points, r=0.0018, colour='#3b2a22'):
        p = np.array([(a, y, b) for a, b in points])
        side = np.gradient(p, axis=0)[:, [2, 1, 0]] * (1, 0, -1)
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        out.append(sheet(np.stack([p + side * r, p - side * r], 1), np.stack([p + side * r, p - side * r], 1)[..., [0, 2]]).paint(colour, CLOTH))
        if out[-1].flat_normals[:, 1].mean() < 0:
            for f in ('co', 'uv', 'tint', 'wear'):
                setattr(out[-1], f, getattr(out[-1], f)[:, ::-1])
    t = np.linspace(-0.14, 0.14, 12)
    ink(np.column_stack([-0.05 + 0.03 * noise(t * 22, seed), t]), 0.0026)
    ink(np.column_stack([-0.012 + 0.03 * noise(t * 22, seed), t]), 0.0012)
    ink([(0.05, 0.03), (0.09, 0.075)], 0.0045, '#8e2f22')
    ink([(0.09, 0.03), (0.05, 0.075)], 0.0045, '#8e2f22')
    return join(out)


def swag(rng, length=1.6, drop=0.35, wide=0.7):
    """Patched canvas slung between two points on X. Origin midway along the line it hangs from."""
    seed = int(rng.integers(999))
    n, m = 18, 9
    x, z = np.linspace(-1, 1, n), np.linspace(-1, 1, m)
    X, Z = np.meshgrid(x, z, indexing='ij')
    gather = 0.12 + 0.88 * np.clip(1 - np.abs(X) ** 5, 0, 1)
    sag = -drop * (1 - X ** 2) * (1 - 0.35 * Z ** 2)
    P = np.stack([X * length / 2 * 0.93, sag - 0.02 * noise(Z * 4 + X * 1.4, seed) * (1.3 - gather), Z * wide / 2 * gather * (1 + 0.06 * noise(X * 5, seed + 2) * np.abs(Z))], -1)
    P[..., 1] += 0.018 * np.sin(Z * 7 + X * 3) * np.abs(X) ** 1.5
    uv = np.stack([X * length / 2, Z * wide / 2], -1)
    wear = np.where(np.abs(Z) > 0.99, 0.9, 0.0)
    colour = '#8b7d64'
    stain = lambda p: 0.8 + 0.2 * noise(p[:, 0] * 5 + p[:, 2] * 4, seed)
    out = [sheet(P, uv, wear, flip=True).paint(colour, CLOTH).shade(stain), sheet(P - (0, 0.005, 0), uv, wear).paint(colour, CLOTH).shade(stain)]
    patch = P[5:9, 1:5] + (0, 0.004, 0)
    out.append(sheet(patch, uv[5:9, 1:5], 0.3, flip=True).paint('#7c4a3a', CLOTH))
    out.append(sheet(patch - (0, 0.013, 0), uv[5:9, 1:5], 0.3).paint('#7c4a3a', CLOTH))
    for s in (-1, 1):
        k = 0 if s < 0 else -1
        for j in (0, 2, 4, 6, 8):
            out.append(tube([P[k, j] + (s * -0.02, 0, 0), (s * length / 2 * 0.985, -0.006, 0)], 0.005, 4).paint(HEMP, ROPE))
        out.append(rope([(s * length / 2 * 0.955, -0.02, 0), (s * length / 2, 0, 0), (s * (length / 2 + 0.05), 0.035, 0)], 0.014, HEMP, step=1.3))
    return join(out)


def valve(rng):
    """An iron handwheel on a stem. Origin on the pipe; the wheel lies flat about 0.1 above it."""
    out = [lathe([(0.036, 0), (0.036, 0.018), (0.03, 0.023), (0.02, 0.026), (0.018, 0.06), (0.012, 0.064), (0.0115, 0.112), (0.02, 0.113), (0.02, 0.124), (1e-4, 0.128)], 8,
                 wear=[0, 0.7, 0.8, 0.2, 0.5, 0.2, 0, 0.8, 0.9, 0.3]).paint(OLD_BRASS, BRASS)]
    out.append(ring(0.088, 0.0125, 9, 20).paint('#7a2c22', (0.3, 0.55, 1)).move(0, 0.1, 0))
    for k in range(5):
        a = k / 5 * TAU
        out.append(tube([(math.cos(a) * 0.014, 0.106, math.sin(a) * 0.014), (math.cos(a) * 0.05, 0.111, math.sin(a) * 0.05), (math.cos(a) * 0.084, 0.1, math.sin(a) * 0.084)],
                        [0.011, 0.008, 0.009], 6, 0.3).paint('#7a2c22', (0.3, 0.55, 1)))
    return wobble(join(out), 0.003, int(rng.integers(999)), 9).turn('y', rng.uniform(0, 1))


# --- lantern -----------------------------------------------------------------------------------

LANTERN_RING = 0.236


def lantern(rng):
    """
    A crooked storm lantern. Origin at the flame; the hanging ring's middle is LANTERN_RING above.
    Its sides are open and its base narrow, so the live light inside throws only thin shadows.
    """
    base = lathe([(1e-4, -0.145), (0.05, -0.145), (0.078, -0.138), (0.082, -0.13), (0.08, -0.12), (0.07, -0.114), (0.066, -0.106), (0.04, -0.1), (1e-4, -0.098)], 8,
                 wear=[0, 0.7, 0.9, 1, 0.9, 0.3, 0.9, 0.3, 0]).paint(BLACK_IRON, IRON)
    burner = lathe([(0.036, -0.101), (0.034, -0.085), (0.024, -0.078), (0.022, -0.058), (0.026, -0.054), (0.022, -0.05), (1e-4, -0.049)], 12,
                   wear=[0, 0.8, 0.2, 0.1, 0.9, 0.8, 0]).paint(OLD_BRASS, BRASS)
    wick = tube([(0, -0.05, 0), (0, -0.034, 0)], [0.009, 0.006], 6).paint('#1a120e', CLAY)
    roof = lathe([(0.088, 0.093), (0.112, 0.09), (0.115, 0.095), (0.108, 0.102), (0.078, 0.128), (0.056, 0.155), (0.05, 0.158), (0.05, 0.172), (0.056, 0.176), (0.054, 0.182), (0.022, 0.196), (1e-4, 0.198)], 8,
                 wear=[0, 0.8, 1, 0.8, 0.3, 0.6, 0.3, 0.2, 1, 0.9, 0.3, 0]).paint(BLACK_IRON, IRON)
    under = lathe([(1e-4, 0.12), (0.06, 0.115), (0.09, 0.093)], 8).paint('#7a5a30', BRASS)
    for f in ('co', 'uv', 'tint', 'wear'):
        setattr(under, f, getattr(under, f)[:, ::-1])
    # Holes that let the heat out show as a brass collar.
    collar = lathe([(0.0515, 0.161), (0.0525, 0.165), (0.0515, 0.169)], 8).paint(OLD_BRASS, BRASS)
    out = [base, burner, wick, roof, under, collar]
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        c, s = math.cos(a), math.sin(a)
        out.append(tube([(c * 0.07, -0.12, s * 0.07), (c * 0.09, -0.02, s * 0.09), (c * 0.092, 0.05, s * 0.092), (c * 0.088, 0.1, s * 0.088)], [0.0075, 0.006, 0.006, 0.0075], 6, 0.5).paint(OLD_BRASS, BRASS))
        out.append(rivet(0.009, '#4a474d', 6).move(0, 0, 0).turn('z', -math.pi / 2).move(0.079, -0.129, 0).turn('y', -a))
    out.append(ring(0.0935, 0.0035, 5, 16).paint(BLACK_IRON, IRON).move(0, 0.052, 0))
    out.append(lathe([(0.013, 0.196), (0.01, 0.206), (0.013, 0.212), (0.008, 0.219), (1e-4, 0.22)], 8, wear=[0, 0.2, 0.9, 0.7, 0.3]).paint(OLD_BRASS, BRASS))
    out.append(ring(0.021, 0.0052, 6, 12).turn('x', math.pi / 2).paint(BLACK_IRON, IRON).move(0, LANTERN_RING, 0))
    s = wobble(join(out), 0.004, int(rng.integers(999)), 7)
    return s.warp(lambda p: p + np.column_stack([0.05 * np.clip(p[:, 1] + 0.1, 0, 1) * (LANTERN_RING - p[:, 1]), 0 * p[:, 0], 0 * p[:, 0]]))


def lantern_hang(rng, length=0.48):
    """What a lantern hangs by: links, then rope, then an iron hook. y = 0 is the ring, y = length the ceiling."""
    out, y = [], 0.013
    links = 3
    for k in range(links):
        a = np.linspace(0, TAU, 11)
        link = tube(np.column_stack([np.sin(a) * 0.0125, np.cos(a) * 0.0235, 0 * a]), 0.0048, 5, 0.4, caps=False).paint(BLACK_IRON, IRON)
        out.append(link.turn('y', math.pi / 2 * (k + 1) + rng.uniform(-0.2, 0.2)).move(0, y, 0))
        y += 0.036
    eye = y - 0.004
    top = length - 0.052
    # Rope spliced through the last link, back on itself, and bound.
    out.append(rope([(0, top + 0.012, 0), (0.002, (top + eye) / 2 + 0.03, 0.002), (0, eye + 0.06, 0), (0.012, eye + 0.025, 0), (0, eye, 0), (-0.012, eye + 0.025, 0), (-0.004, eye + 0.065, 0.007), (-0.012, eye + 0.1, 0.012)], 0.0085, HEMP, step=1.6))
    out.append(lathe([(0.013 + 0.0035 * (i % 2), eye + 0.05 + i * 0.0055) for i in range(9)], 8, wear=[0.6 * (i % 2) for i in range(9)]).paint('#6d5638', ROPE))
    out.append(ring(0.017, 0.0085, 6, 10).turn('x', math.pi / 2).paint(HEMP, ROPE).move(0, top + 0.012, 0))
    out.append(_bar([(0, length + 0.01, 0), (0, length - 0.018, 0), (0.019, length - 0.04, 0), (0.004, length - 0.064, 0), (-0.014, length - 0.052, 0)], 0.0065, BLACK_IRON, sides=6, step=0.014))
    out.append(lathe([(1e-4, length - 0.013), (0.026, length - 0.012), (0.034, length - 0.006), (0.034, length)], 8, wear=[0, 0.4, 1, 0.3]).paint(BLACK_IRON, IRON))
    return join(out)


# --- the ship's wheel --------------------------------------------------------------------------

def wheel(rng, radius=0.42):
    """Spins about X. Origin at the hub's middle; `radius` is the rim's outside, and handles go beyond."""
    R = radius
    inner, half = R - 0.082, 0.034
    b = 0.007
    out = []
    # Built lying flat about Y, then stood up.
    edge = [(inner, -half + b), (inner + b, -half), (inner + 3 * b, -half), (R - 3 * b, -half), (R - b, -half), (R, -half + b), (R + 0.002, 0), (R, half - b),
            (R - b, half), (R - 3 * b, half), (inner + 3 * b, half), (inner + b, half), (inner, half - b), (inner - 0.002, 0), (inner, -half + b)]
    worn = [0.9, 0.9, 0, 0, 1, 1, 0.3, 1, 1, 0, 0, 0.9, 0.9, 0.2, 0.9]
    for k in range(8):
        a0 = (k + 0.5) / 8 * TAU
        s = lathe(edge, 5, wear=worn, arc=(a0 + 0.006, a0 + TAU / 8 - 0.006))
        lift = rng.uniform(-0.002, 0.002)
        out.append(s.paint('#84552f', WOOD, 0.2, rng).move(0, lift, 0))
    for side in (1, -1):
        y = half + 0.0015
        band = lathe([(inner + 0.022, y - 0.01), (inner + 0.022, y + 0.003), (inner + 0.025, y + 0.006), (inner + 0.03, y + 0.006), (R - 0.022, y + 0.006), (R - 0.017, y + 0.006), (R - 0.014, y + 0.003), (R - 0.014, y - 0.01)][::-1], 40,
                     wear=[0, 0.8, 0.9, 0, 0, 0.9, 0.8, 0]).paint(BLACK_IRON, IRON)
        for k in range(16):
            a = (k + 0.5) / 16 * TAU
            head = rivet(0.0095, '#56535a', 6).move((inner + R) / 2 + 0.004, y + 0.005, 0).turn('y', a)
            band = join(band, head)
        out.append(band.turn('x', 0 if side > 0 else math.pi))
    # Turned spokes, running straight through the rim into handles.
    for k in range(8):
        king = k == 2
        long = rng.uniform(-0.004, 0.004)
        spoke = [(0.021, 0.06), (0.0245, 0.085), (0.024, 0.1), (0.016, 0.108), (0.021, 0.118), (0.0165, 0.128), (0.0155, 0.15), (0.0225, 0.2), (0.0235, 0.225), (0.0165, 0.262),
                 (0.0205, 0.272), (0.0165, 0.282), (0.023, 0.292), (0.024, inner + 0.01)]
        grip = [(0.024, R - 0.01), (0.0245, R + 0.008), (0.017, R + 0.016), (0.0155, R + 0.024), (0.0215, R + 0.06), (0.023, R + 0.095), (0.0195, R + 0.128), (0.021, R + 0.136), (0.0205, R + 0.146), (0.012, R + 0.156 + long), (1e-4, R + 0.158 + long)]
        colour = '#6e2e22' if king else '#8f6034'
        piece = []
        for profile in (spoke, grip):
            s = lathe(profile, 10, wear=[0.75 if r > 0.0195 else 0.1 for r, _ in profile])
            s.uv = s.uv[..., ::-1] + rng.uniform(0, 30)
            piece.append(s.paint(colour, WOOD, 0.16, rng))
        if king:
            piece.append(lathe([(0.0245 + 0.005 * (i % 2), R + 0.034 + i * 0.006) for i in range(15)], 9, wear=[0.7 * (i % 2) for i in range(15)])
                         .shade(lambda p: np.where(np.hypot(p[:, 0], p[:, 2]) > 0.027, 2.0, 0.9)).paint(HEMP, ROPE))
        out.append(join(piece).turn('x', math.pi / 2).turn('y', k / 8 * TAU))
    hub = [(1e-4, -0.062), (0.03, -0.062), (0.036, -0.056), (0.04, -0.046), (0.07, -0.043), (0.076, -0.038), (0.078, -0.03), (0.082, -0.026), (0.082, 0.026), (0.078, 0.03), (0.076, 0.038), (0.07, 0.043), (0.04, 0.046), (0.036, 0.056), (0.03, 0.062), (1e-4, 0.062)]
    out.append(lathe(hub, 20, wear=[0, 0.7, 0.9, 0.2, 0.8, 0.9, 0.2, 0.7, 0.7, 0.2, 0.9, 0.8, 0.2, 0.9, 0.7, 0]).paint(OLD_BRASS, BRASS))
    for side in (0, math.pi):
        out.append(bolt(0.02, OLD_BRASS).move(0, 0.061, 0).turn('x', side))
        for k in range(6):
            out.append(rivet(0.0065, BLACK_IRON, 6).move(0.056, 0.0435, 0).turn('y', (k + 0.5) / 6 * TAU).turn('x', side))
    s = join(out).turn('z', -math.pi / 2).turn('x', math.pi)
    return s


def wheel_stand(rng):
    """
    What the wheel turns on. Origin on the floor under the hub, which is 0.76 up. It stands behind
    the wheel, between x = 0.04 and x = 0.32, and is 0.7 wide.
    """
    wood, dark = '#7c5532', '#553826'
    top = 0.76
    out = [board(0.7, 0.075, 0.27, rng, radius=0.014, chips=0.7).turn('y', math.pi / 2).paint(wood, WOOD, 0.1, rng).move(0.18, 0.0375, 0)]
    out.append(board(0.2, 0.74, 0.17, rng, radius=0.014, step=0.3).turn('y', math.pi / 2).paint(dark, WOOD).move(0.19, 0.42, 0))
    # Sawn cheeks spreading to the feet.
    outline = np.array([(0.08, 0.075), (0.325, 0.075), (0.33, 0.15), (0.265, 0.2), (0.215, 0.31), (0.185, 0.46), (0.17, 0.62), (0.08, 0.68)])
    for side in (-1, 1):
        shape = outline if side > 0 else (outline * (-1, 1))[::-1]
        cheek = _slab(shape, 0.12, rng).paint(wood, WOOD, 0.15, rng)
        out.append(cheek.turn('y', math.pi / 2).move(0.19, 0, 0))
        edge = np.array([(0.33, 0.15), (0.265, 0.2), (0.215, 0.31), (0.185, 0.46), (0.17, 0.6)])
        line = smooth_path(np.column_stack([np.full(5, 0.0), edge[:, 1], edge[:, 0] * 1.0 + 0.002]), 0.045)
        n = np.gradient(line, axis=0)
        n = np.column_stack([0 * n[:, 0], -n[:, 2], n[:, 1]])
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        rows = [line + (-0.026, 0, 0), line + n * 0.007 + (-0.025, 0, 0), line + n * 0.009 + (-0.019, 0, 0), line + n * 0.009 + (0.019, 0, 0), line + n * 0.007 + (0.025, 0, 0), line + (0.026, 0, 0)]
        P = np.stack(rows, 1) + (0.19, 0, 0)
        run = np.linspace(0, 0.5, len(line))
        iron = sheet(P, np.stack(np.meshgrid(run, np.linspace(0, 0.07, 6), indexing='ij'), -1), np.array([0, 1, 0.8, 0.8, 1, 0])).paint(BLACK_IRON, IRON)
        if side < 0:
            iron.scale(1, 1, -1)
        out.append(iron)
        for i in (2, len(line) // 2, len(line) - 3):
            tilt = math.atan2(n[i][2], n[i][1])
            out.append(rivet(0.012, '#4a474d').turn('x', tilt * side).move(0.19, line[i][1] + n[i][1] * 0.008, side * (line[i][2] + n[i][2] * 0.008)))
        foot = strap(0.27, 0.095, 0.01, rng, 0).move(0.18, 0.074, side * 0.292)
        out.append(foot)
        for x in (0.075, 0.285):
            out.append(bolt(0.015, '#4a474d').turn('y', rng.uniform(0, 1)).move(x, 0.083, side * 0.298))
    # The head, with its brass bearing and an iron strap over the top.
    head = board(0.25, 0.23, 0.21, rng, radius=0.02, step=0.3, chips=0.7).turn('y', math.pi / 2).paint(wood, WOOD).move(0.19, top - 0.005, 0)
    out.append(head)
    for x in (0.135, 0.245):
        s = strap(0.27, 0.036, 0.007, rng, 2).turn('y', math.pi / 2).move(x, top + 0.111, 0)
        out.append(s)
        for side in (-1, 1):
            out.append(strap(0.2, 0.036, 0.007, rng, 2).turn('y', math.pi / 2).turn('x', side * math.pi / 2)
                       .move(x, top + 0.02, side * 0.126))
    collar = [(0.078, 0), (0.078, 0.01), (0.072, 0.015), (0.05, 0.017), (0.046, 0.03), (0.03, 0.032)]
    worn = [0, 0.9, 0.9, 0.2, 0.9, 0.5]
    front = lathe(collar, 18, wear=worn).paint(OLD_BRASS, BRASS)
    back = lathe(collar, 18, wear=worn).paint(OLD_BRASS, BRASS)
    out.append(front.turn('z', math.pi / 2).move(0.086, top, 0))
    out.append(back.turn('z', -math.pi / 2).move(0.294, top, 0))
    out.append(tube([(0.0, top, 0), (0.345, top, 0)], 0.027, 12, 0.2).paint(OLD_BRASS, BRASS))
    out.append(bolt(0.036, OLD_BRASS).turn('z', -math.pi / 2).move(0.34, top, 0))
    # A few turns of rope round the axle, running down through the base to the rudder.
    out.append(lathe([(0.027 + 0.012 * abs(math.sin(i * math.pi / 2)), 0.048 + i * 0.0065) for i in range(7)], 12, wear=[0.5 * (i % 2) for i in range(7)]).paint(HEMP, ROPE).turn('z', -math.pi / 2)
               .move(0, top, 0))
    return join(out)


def _slab(outline, thick, rng):
    """A sawn timber cut to an (x, y) outline, both faces finished, centred on z = 0. Grain runs up."""
    front = prism(outline, thick / 2, 0.008, 0.9)
    back = prism((np.asarray(outline) * (-1, 1))[::-1], thick / 2, 0.008, 0.9).turn('y', math.pi)
    s = join(front, back).weld()
    s.uv = s.uv[..., ::-1] + rng.uniform(0, 30)
    return wobble(s, 0.003, int(rng.integers(999)), 7)
