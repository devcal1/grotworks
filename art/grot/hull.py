"""The sub's fixed timber and iron: walls, floor, ceiling, frames, deck, bilge, portholes, pipes."""
import math
import numpy as np
from .shape import (BRASS, COPPER, IRON, WOOD, Shape, board, bolt, join, lathe, noise, prism, rgb, rivet, rope,
                    sheet, smooth_path, strap, tube)

WALL, FLOOR, BEAM = '#5b4f55', '#9c8c74', '#4b3e3a'
RAW = '#a08a6c'
PI = math.pi


def aged(s, rng, vary=0.3):
    """Give one board its own age: lighter or darker, and drifting toward grey, red or olive."""
    c = s.tint[0, 0] * (1 + rng.uniform(-vary, vary))
    grey = c.mean() * np.array([1.0, 0.94, 0.98])
    c = c + (grey - c) * rng.uniform(0, 0.6)
    c = c * np.array([(1.14, 0.95, 0.86), (0.94, 1.05, 0.88), (0.96, 0.95, 1.16), (1, 1, 1), (1.06, 1.02, 0.86)][rng.integers(5)])
    luck = rng.random()
    if luck < 0.09:  # Bleached.
        c = c * 1.35 + 0.05
    elif luck > 0.86:  # Soaked black long ago.
        c = c * 0.42
    s.tint[:] = c
    return s


def nail(size=0.011):
    r = size
    return lathe([(r, 0), (r * 0.7, r * 0.5), (1e-4, r * 0.55)], 5, wear=[0, 0.7, 0.5]).paint('#29262b', IRON)


def fillers(rng, cuts, chance=0.3):
    """Now and then let a short offcut into a row, where someone ran out of long boards."""
    out = [cuts[0]]
    for a, b in zip(cuts, cuts[1:]):
        if b - a > 1.2 and rng.random() < chance:
            short = rng.uniform(0.22, 0.45)
            out.append(a + short if rng.random() < 0.5 else b - short)
        out.append(b)
    return out


def splits(rng, a, b, lo, hi, avoid=()):
    """Cut a..b into lengths of about lo..hi, keeping joints away from the ones in `avoid`."""
    cuts = [a]
    while b - cuts[-1] > hi:
        for _ in range(12):
            c = cuts[-1] + rng.uniform(lo, hi)
            if b - c > lo * 0.7 and all(abs(c - o) > 0.22 for o in avoid):
                break
        if b - c < lo * 0.5:
            break
        cuts.append(c)
    return cuts + [b]


def rows(rng, a, b, lo, hi):
    """Cut a..b into strips, all between about lo and hi wide."""
    count = max(1, round((b - a) / ((lo + hi) / 2)))
    w = rng.uniform(lo, hi, count)
    return a + np.concatenate([[0], np.cumsum(w)]) / w.sum() * (b - a)


def refine(s, near):
    """Split the quads where `near` is true into four."""
    if not near.any():
        return s
    cut, rest = s.copy().keep(near), s.keep(~near)
    out = [rest]
    for corner in range(4):
        q = Shape()
        for f in Shape.FIELDS:
            a = getattr(cut, f)
            if a.ndim < 2 or f == 'mat':
                setattr(q, f, a.copy())
                continue
            mid = a.mean(1)
            here, after, before = a[:, corner], (a[:, corner] + a[:, (corner + 1) % 4]) / 2, (a[:, corner] + a[:, corner - 1]) / 2
            setattr(q, f, np.stack([here, after, mid, before], 1))
        out.append(q)
    return join(out)


def pierce(s, holes):
    """Cut round holes (u, y, radius) through wall boards; the ring frame hides the ragged edge."""
    for u, y, r in holes:
        for size in (0.16, 0.08):
            d = np.hypot(s.centres[:, 0] - u, s.centres[:, 1] - y)
            s = refine(s, np.abs(d - r - 0.04) < size)
        s = s.keep(np.hypot(s.centres[:, 0] - u, s.centres[:, 1] - y) > r + 0.04)
    return s


# --- walls ---------------------------------------------------------------------------------------
# Built in a wall's own frame: u along it (x), y up, and z out into the room with the surface at 0.

def facing(s, side, half):
    """Stand a wall-frame shape against one side of the room: '-z', '+z', '-x' or '+x'."""
    angle = {'-z': 0, '+z': PI, '-x': PI / 2, '+x': -PI / 2}[side]
    s.turn('y', angle)
    return s.move(**{side[1]: half * (1 if side[0] == '+' else -1)})


def upright(s):
    """From a board lying flat (facing +Y) to one facing +Z out of a wall."""
    return s.turn('x', PI / 2)


def planking(rng, u0, u1, y0, y1, holes=(), colour=WALL):
    out = []
    edges = rows(rng, y0, y1, 0.18, 0.39)
    last = ()

    def plank(a, b, lo, hi):
        gap = rng.uniform(0.008, 0.024)
        wide, thick, short = hi - lo - gap, rng.uniform(0.06, 0.085), b - a < 0.6
        s = upright(board(b - a - rng.uniform(0.008, 0.026), thick, wide, rng, step=0.46, rough=0.011, bow=0.008, chips=0.6, wear_width=0.024, radius=0.014))
        # Each course leans out at its foot, over the one below, so lantern light catches its edge.
        crooked = 3 if rng.random() < 0.15 else 1
        s.turn('z', rng.uniform(-1, 1) * crooked * (0.04 if short else min(0.012, 0.016 / (b - a)))).turn('x', -rng.uniform(0.0, 0.085))
        s.move((a + b) / 2, (lo + hi) / 2, -thick / 2 + rng.uniform(-0.014, 0.016) + 0.012 * short)
        s.keep((s.flat_normals[:, 2] > -0.3) & (s.centres[:, 2] > -0.034))
        aged(s.paint(colour, WOOD), rng, 0.34)
        near = [h for h in holes if a - 0.3 < h[0] + h[2] + 0.1 and b + 0.3 > h[0] - h[2] - 0.1 and lo < h[1] + h[2] + 0.1 and hi > h[1] - h[2] - 0.1]
        out.append(pierce(s, near))
        for end in (a + 0.06, b - 0.06):
            for y in ((lo + hi) / 2,) if wide < 0.15 else (lo + wide * 0.27, lo + wide * 0.75):
                if all(math.hypot(end - h[0], y - h[1]) > h[2] + 0.12 for h in holes):
                    out.append(upright(nail(rng.uniform(0.01, 0.016))).move(end + rng.uniform(-0.02, 0.02), y + rng.uniform(-0.025, 0.025), 0.006 + 0.012 * short))

    for lo, hi in zip(edges, edges[1:]):
        cuts = splits(rng, u0, u1, 1.1, 2.9, last)
        last = cuts[1:-1]
        cuts = fillers(rng, cuts)
        for a, b in zip(cuts, cuts[1:]):
            if b - a < 0.6 and hi - lo > 0.26 and rng.random() < 0.6:
                middle = lo + (hi - lo) * rng.uniform(0.35, 0.65)
                plank(a, b, lo, middle)
                plank(a, b, middle, hi)
            else:
                plank(a, b, lo, hi)
    return join(out)


def bays(rng, spans, y0, y1, holes=()):
    """A wall built in stretches between frames, each by a different hand: (u0, u1, colour, upright?)."""
    out = []
    for u0, u1, colour, standing in spans:
        if standing:
            out.append(planking(rng, y0, y1, -u1, -u0, colour=colour).turn('z', PI / 2))
        else:
            out.append(planking(rng, u0, u1, y0, y1, [h for h in holes if u0 < h[0] < u1], colour))
    return join(out)


def backing(u0, u1, y0, y1, holes=()):
    """Near-black just behind the boards, with square openings where the portholes are."""
    us = sorted({u0, u1, *(h[0] + s * (h[2] + 0.06) for h in holes for s in (-1, 1))})
    ys = sorted({y0, y1, *(h[1] + s * (h[2] + 0.06) for h in holes for s in (-1, 1))})
    A, B = np.meshgrid(us, ys, indexing='ij')
    s = sheet(np.stack([A, B, np.full(A.shape, -0.085)], -1), np.stack([A, B], -1))
    c = s.centres
    for h in holes:
        c = s.centres
        s.keep(~((np.abs(c[:, 0] - h[0]) < h[2]) & (np.abs(c[:, 1] - h[1]) < h[2])))
    return s.paint('#0a0709', (0, 1, 0))


def knee(rng, reach=0.78, drop=0.78, wide=0.17, top=2.44, out=0.06):
    """A grown-oak bracket curving from wall to ceiling, in the wall's frame, with iron on it."""
    length = (reach + drop) / 2 * PI / 2
    s = board(length, 0.15, wide, rng, step=0.1, rough=0.007, bow=0, chips=0.5, wear_width=0.025)
    sweep = lambda x: PI - (np.clip(x / length, -0.52, 0.52) + 0.5) * PI / 2

    def bend(p):
        a = sweep(p[:, 0])
        # Fat toward the corner, thin at the tips.
        swell = 1 + 1.1 * np.sin(np.clip(p[:, 0] / length + 0.5, 0, 1) * PI) * (p[:, 1] > 0)
        r = p[:, 1] * swell
        return np.column_stack([-p[:, 2], top - drop + (drop + r) * np.sin(a), out + reach + (reach + r) * np.cos(a)])
    parts = [s.warp(bend).paint(BEAM, WOOD, 0.12, rng)]
    iron = strap(length * 0.86, 0.06, 0.012, rng, 0).move(0, 0, 0)
    iron.turn('x', PI).move(0, -0.073, 0)
    parts.append(iron.warp(bend))
    for t in (-0.36, -0.16, 0.16, 0.36):
        parts.append(rivet(0.018).turn('x', PI).move(t * length, -0.083, 0).warp(bend))
    return join(parts)


def frame_rib(rng, room, bottoms, wide=0.25):
    """One full frame across the room at x = 0: uprights, overhead beam and knees."""
    H, Z = room['height'], room['halfZ']
    out = []
    beam = board(Z * 2, 0.2, wide, rng, step=0.32, rough=0.009, bow=0.008, chips=0.5, wear_width=0.03, radius=0.02)
    beam.turn('y', PI / 2).move(0, H - 0.1, 0).paint(BEAM, WOOD, 0.12, rng)
    out.append(beam.keep(beam.flat_normals[:, 1] < 0.6))
    for side, bottom in zip(('-z', '+z'), bottoms):
        tall = H - bottom
        post = board(tall, 0.13, wide * 0.95, rng, step=0.32, rough=0.009, bow=0.003, chips=0.5, wear_width=0.03, radius=0.02)
        post.turn('z', PI / 2).turn('y', -PI / 2)
        post.move(0, bottom + tall / 2, 0.02).paint(BEAM, WOOD, 0.12, rng)
        # `turn` leaves its thickness along z, so the flat face looks into the room.
        post.keep(post.flat_normals[:, 2] > -0.3)
        bits = [post, knee(rng)]
        for y in (bottom + 0.22, 1.42):
            bits.append(join(upright(strap(wide * 1.12, 0.075, 0.012, rng, 2))).move(0, y, 0.084))
        out.append(facing(join(bits), side, Z))
    return join(out)


def wall_post(rng, room, bottom, wide=0.2):
    """A lone upright with a knee, for the end walls."""
    tall = room['height'] - bottom
    post = board(tall, 0.12, wide, rng, step=0.32, rough=0.009, bow=0.003, chips=0.5, wear_width=0.03, radius=0.02)
    post.turn('z', PI / 2).turn('y', -PI / 2).move(0, bottom + tall / 2, 0.015).paint(BEAM, WOOD, 0.12, rng)
    post.keep(post.flat_normals[:, 2] > -0.3)
    return join(post, knee(rng, 0.62, 0.7, 0.15), upright(strap(wide * 1.12, 0.07, 0.012, rng, 2)).move(0, bottom + 0.3, 0.075))


def rail(rng, u0, u1, y, tall=0.17, out=0.035, colour=BEAM):
    """A long heavy timber along a wall: skirting or stringer."""
    parts = []
    cuts = splits(rng, u0, u1, 1.8, 3.4)
    for a, b in zip(cuts, cuts[1:]):
        s = upright(board(b - a - 0.008, 0.1, tall, rng, step=0.25, rough=0.008, chips=0.5, wear_width=0.025, radius=0.018))
        parts.append(s.move((a + b) / 2, y, out - 0.05).paint(colour, WOOD, 0.15, rng).keep(s.flat_normals[:, 2] > -0.3))
        for e in (a + 0.12, b - 0.12):
            parts.append(upright(bolt(0.02)).move(e, y, out - 0.002))
    return join(parts)


def patch(rng, length, wide, angle, count=1):
    """A crooked repair: raw planks hammered over broken boards. In the wall's frame, centred at 0."""
    out = []
    for i in range(count):
        s = upright(board(length * rng.uniform(0.85, 1.1), 0.045, wide * rng.uniform(0.9, 1.1), rng, step=0.12, rough=0.012, bow=0.01, chips=0.7, wear_width=0.03))
        s.paint(RAW, WOOD, 0.12, rng).move(0, 0, 0.034 + i * 0.03)
        bits = [s]
        for e in (-1, 1):
            for v in (-0.25, 0.28):
                bits.append(upright(nail(0.017)).move(e * length * 0.4 + rng.uniform(-0.03, 0.03), v * wide, 0.056 + i * 0.03))
        out.append(join(bits).turn('z', angle + i * rng.uniform(0.5, 0.8) * (-1 if angle > 0 else 1)))
    # Splinters of the board that broke.
    for i in range(6):
        long = rng.uniform(0.16, 0.34)
        tip = np.array([(-long / 2, -0.018), (long * 0.2, -0.028), (long / 2, rng.uniform(-0.02, 0.02)), (long * 0.15, 0.02), (-long / 2, 0.016)])
        shard = prism(tip, 0.012, 0.003).paint('#77625a', WOOD, 0.2, rng)
        out.append(shard.turn('y', rng.uniform(-0.35, 0.1)).turn('z', angle * 0.5 + rng.uniform(-0.5, 0.5)).move(rng.uniform(-0.2, 0.2) * length, rng.choice([-1, 1]) * wide * rng.uniform(0.5, 0.75), 0.012))
    return join(out)


def porthole(rng, radius):
    """Frame, bolts and reveal, in the wall's frame, centred on the window. No glass."""
    R = radius
    turned = lambda s: upright(s)
    iron = turned(lathe([(R + 0.105, 0.0), (R + 0.105, 0.03), (R + 0.095, 0.04), (R + 0.055, 0.04), (R + 0.045, 0.038), (R + 0.01, 0.038)], 48)).paint('#2d2a30', IRON)
    brass = turned(lathe([(R + 0.045, 0.034), (R + 0.045, 0.058), (R + 0.036, 0.068), (R + 0.012, 0.068), (R, 0.058), (R - 0.006, 0.03), (R - 0.01, -0.02), (R - 0.01, -0.16)], 48)).paint('#9a6a2c', BRASS)
    brass.shade(lambda p: np.where(p[:, 2] < 0, 0.45, 1.0))
    inner = turned(lathe([(R - 0.01, -0.095), (R - 0.03, -0.1), (R - 0.032, -0.112), (R - 0.03, -0.16)], 48)).paint('#6b4720', BRASS)
    # Darkness behind the boards, filling the corners of the square opening in the backing.
    behind = turned(lathe([(R * 1.6 + 0.1, -0.086), (R - 0.01, -0.086)], 32, wear=[0, 0])).paint('#0a0709', (0, 1, 0))
    parts = [iron, brass, inner, behind]
    count = 12 if R > 0.4 else 8
    for i in range(count):
        a = (i + 0.5) / count * 2 * PI
        parts.append(turned(bolt(0.019).turn('y', rng.uniform(0, 1))).move(math.cos(a) * (R + 0.076), math.sin(a) * (R + 0.076), 0.038))
    # Hinge on one side and a dog-latch on the other.
    parts.append(turned(tube([(R + 0.06, 0.07, -0.09), (R + 0.06, 0.07, 0.09)], 0.02, 10, 0.4).paint('#8a5d28', BRASS)))
    latch = turned(prism([(-0.02, -0.03), (0.09, -0.02), (0.1, 0.0), (0.09, 0.02), (-0.02, 0.03)], 0.022).turn('x', -PI / 2)).paint('#8a5d28', BRASS)
    parts.append(latch.move(-R - 0.09, 0, 0.062))
    # A stain where it has always leaked is painted by room.py.
    return join(parts)


# --- floors --------------------------------------------------------------------------------------

def flat_boards(rng, x0, x1, z0, z1, y, colour, lo=0.15, hi=0.36, long=(0.8, 2.3), thick=0.06, down=False, nails=True, vary=0.26, lift=0.006):
    """Boards along X with their top (or underside, if `down`) at y."""
    out = []
    edges = rows(rng, z0, z1, lo, hi)
    last = ()
    for a, b in zip(edges, edges[1:]):
        cuts = splits(rng, x0, x1, *long, last)
        last = cuts[1:-1]
        cuts = fillers(rng, cuts, 0.4)
        for c, d in zip(cuts, cuts[1:]):
            s = board(d - c - rng.uniform(0.006, 0.02), thick, b - a - rng.uniform(0.006, 0.019), rng, step=0.7 if down else 0.46, rough=0.01, bow=0.003, chips=0.6, wear_width=0.022)
            if down:
                s.turn('x', PI)
            s.turn('y', rng.uniform(-1, 1) * min(0.02, 0.008 / (d - c)))
            s.move((c + d) / 2, y + (thick / 2 if down else -thick / 2) + rng.uniform(-lift, lift), (a + b) / 2).paint(colour, WOOD)
            aged(s, rng, vary)
            n, dy = s.flat_normals[:, 1], s.centres[:, 1] - y
            s.keep((n < 0.3) & (dy < 0.024) if down else (n > -0.3) & (dy > -0.024))
            out.append(s)
            if nails:
                for e in (c + 0.05, d - 0.05):
                    for z in (a + (b - a) * 0.27, a + (b - a) * 0.73):
                        k = nail(rng.uniform(0.008, 0.012))
                        if down:
                            k.turn('x', PI)
                        out.append(k.move(e + rng.uniform(-0.01, 0.01), y, z))
    return join(out)


def beam_between(rng, a, b, tall, wide, colour=BEAM, chips=0.5):
    """A squared timber from point a to b, `tall` upward and `wide` sideways."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    s = board(np.linalg.norm(d), tall, wide, rng, step=0.22, rough=0.007, chips=chips, wear_width=0.026, radius=0.018)
    flat = math.hypot(d[0], d[2])
    s.turn('z', math.atan2(d[1], flat)).turn('y', math.atan2(-d[2], d[0]))
    return s.move(*((a + b) / 2)).paint(colour, WOOD, 0.13, rng)


def pillar(rng, x, z, size, height):
    """One of the solid posts, with an iron shoe, rope lashing and diagonal struts at the top."""
    s = board(height, size, size, rng, step=0.16, rough=0.01, bow=0.002, chips=0.7, wear_width=0.035, radius=0.028).turn('z', PI / 2)
    parts = [s.move(0, height / 2, 0).paint('#5f5046', WOOD, 0.08, rng)]
    h = size / 2
    for side in range(4):
        for y, w in ((0.09, 0.13), (2.1, 0.07)):
            band = upright(strap(size + 0.03, w, 0.011, rng, 2)).move(0, y, h + 0.002).turn('y', side * PI / 2)
            parts.append(band)
    # The lashing: a dozen turns, slightly uneven, following the squared section.
    turns, each = 7, 0.036
    a = np.linspace(0, turns * 2 * PI, turns * 16)
    sq = (np.abs(np.cos(a)) ** 5 + np.abs(np.sin(a)) ** 5) ** (-1 / 5)
    r = np.minimum(h * sq, h * 1.3) + 0.015
    path = np.column_stack([np.cos(a) * r, 1.22 + a / (2 * PI) * each + 0.004 * noise(a, 3), np.sin(a) * r])
    parts.append(rope(path, 0.018))
    tail = [path[-1], path[-1] + (0.02, -0.09, 0.012), path[-1] + (0.035, -0.25, 0.02), path[-1] + (0.02, -0.4, 0.012)]
    parts.append(rope(tail, 0.015))
    for angle in (0, PI):
        strut = knee(rng, 0.42, 0.42, 0.13, top=2.44, out=h - 0.05).turn('y', angle)
        parts.append(strut)
    return join(parts).move(x, 0, z)


# --- pipes ---------------------------------------------------------------------------------------

def bend_path(points, radius=0.14, steps=6):
    """Straight runs between points, with rounded corners."""
    p = np.asarray(points, float)
    out = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)
        s, e = b + u * radius, b + v * radius
        for t in np.linspace(0, 1, steps + 1):
            out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e)
    return np.array(out + [p[-1]])


def flange(radius, colour, mat, bolts=6):
    """Two bolted rings around a pipe that runs along Y, centred at 0."""
    r = radius
    s = lathe([(r, -0.03), (r * 1.55, -0.03), (r * 1.6, -0.026), (r * 1.6, -0.005), (r * 1.5, -0.002), (r * 1.5, 0.002), (r * 1.6, 0.005), (r * 1.6, 0.026), (r * 1.55, 0.03), (r, 0.03)], 18).paint(colour, mat)
    parts = [s]
    for i in range(bolts):
        a = i / bolts * 2 * PI
        parts.append(bolt(r * 0.17).move(math.cos(a) * r * 1.3, 0.03, -math.sin(a) * r * 1.3))
    return join(parts)


def pipe(rng, points, radius, colour, mat, joints=(), clips=()):
    """`joints` and `clips` are (point, axis) pairs, axis being 'x', 'y' or 'z'."""
    path = bend_path(points, radius * 2.6)
    dense = [path[0]]
    for a, b in zip(path, path[1:]):
        k = max(1, int(np.linalg.norm(b - a) / 0.3))
        dense += [a + (b - a) * i / k for i in range(1, k + 1)]
    dense = np.array(dense)
    dense[1:-1] += np.random.default_rng(int(rng.integers(99))).normal(0, 0.0015, (len(dense) - 2, 3))
    parts = [tube(dense, radius, 14).paint(colour, mat)]
    seed = int(rng.integers(999))
    # Verdigris and soot, drifting along the pipe.
    run = lambda p: noise((p[:, 0] + p[:, 1] - p[:, 2]) * 3, seed)
    parts[0].shade(lambda p: 1 + run(p)[:, None] * np.array([-0.35, 0.1, 0.12]))
    lay = {'x': ('z', -PI / 2), 'y': ('y', 0), 'z': ('x', PI / 2)}
    for at, axis in joints:
        parts.append(flange(radius, colour, mat).turn(*lay[axis]).move(*at))
    for at, axis in clips:
        parts.append(lathe([(radius, -0.022), (radius + 0.012, -0.022), (radius + 0.012, 0.022), (radius, 0.022)], 14, wear=[0.4, 0.9, 0.9, 0.4]).paint('#2b2a30', IRON).turn(*lay[axis]).move(*at))
    return join(parts)


def gauge(radius=0.11, reading=0.35, low=False):
    """
    A brass dial facing +Z, with a painted face, ticks and a needle. The red end is the high one,
    or with `low` the low one. With no reading the needle is left off; see `needle`.
    """
    r = radius
    case = upright(lathe([(r * 0.55, -0.05), (r, -0.04), (r * 1.08, 0.0), (r * 1.08, 0.022), (r * 1.0, 0.03), (r * 0.9, 0.028), (r * 0.88, 0.012)], 28)).paint('#a4742f', BRASS)
    face = upright(lathe([(r * 0.89, 0.012), (r * 0.5, 0.0125), (1e-4, 0.013)], 28, wear=[0, 0, 0])).paint('#cfc09a', (0, 0.6, 1))
    parts = [case, face]
    for i in range(11):
        a = PI * 1.25 - i / 10 * PI * 1.5
        big = i % 5 == 0
        tick = sheet([[(-0.003, 0, 0), (-0.003, 0.022 if big else 0.012, 0)], [(0.003, 0, 0), (0.003, 0.022 if big else 0.012, 0)]], np.zeros((2, 2, 2))).paint('#8c2016' if (i < 3 if low else i > 7) else '#1c1712', (0, 0.7, 1))
        parts.append(tick.move(0, r * 0.63, 0.0155).turn('z', a - PI / 2))
    if reading is not None:
        parts.append(needle(r).move(0, 0, 0.018).turn('z', PI * 1.25 - reading * PI * 1.5 - PI / 2))
    parts.append(upright(rivet(0.012, '#a4742f')).move(0, 0, 0.02))
    return join(parts)


def needle(r):
    """A gauge's needle, pointing up from its pivot."""
    return prism([(-0.006, -r * 0.18), (0.006, -r * 0.18), (0.002, r * 0.68), (-0.002, r * 0.68)], 0.004, 0.001).paint('#1a1210', IRON)


# --- things fixed to walls, in the wall's frame, centred on where they hang ------------------------

def peg(rng, out=0.13):
    s = lathe([(0.02, 0), (0.017, out * 0.7), (0.024, out * 0.85), (0.02, out), (1e-4, out + 0.004)], 8).paint('#6a5038', WOOD)
    return join(upright(s).turn('x', -0.15), upright(lathe([(0.04, 0), (0.038, 0.012), (0.02, 0.014)], 10)).paint('#4a3a30', WOOD))


def hung_coil(rng, drop=0.5, wide=0.28, radius=0.017, loops=5):
    """Rope looped over a peg, tied round the middle."""
    parts = [peg(rng)]
    for i in range(loops):
        w, h, z = wide / 2 * rng.uniform(0.75, 1.1), drop * rng.uniform(0.9, 1.06), 0.03 + i * radius * 1.3
        pts = [(math.sin(a) * w * (0.45 + 0.55 * math.sin(max(a % (2 * PI), 0) / 2)), 0.018 - h * (1 - math.cos(a)) / 2, z + rng.uniform(-0.006, 0.006))
               for a in np.linspace(0, 2 * PI, 11)[:-1]]
        parts.append(rope(pts, radius, '#a3906c', closed=True, step=2.2))
    a = np.linspace(0, 6 * PI, 28)
    parts.append(rope(np.column_stack([np.cos(a) * wide * 0.3, -drop * 0.36 + a * 0.0045, 0.065 + np.sin(a) * 0.066]), radius * 0.8, '#b3a07c', step=2.4))
    return join(parts)


def shelf(rng, length=0.9, deep=0.2):
    """A plank on two iron brackets with a lip of rope to stop things sliding. Its top is y = 0."""
    parts = [aged(board(length, 0.04, deep, rng, step=0.25, rough=0.007, chips=0.7).paint('#85715a'), rng, 0.1).move(0, -0.02, deep / 2)]
    for x in (-length * 0.36, length * 0.36):
        parts.append(tube([(x, -0.2, 0.012), (x, -0.12, 0.03), (x, -0.045, deep * 0.8)], 0.011, 6, 0.3).paint('#2b2a30', IRON))
        parts.append(upright(strap(0.035, 0.22, 0.008, rng)).move(x, -0.13, 0.004))
        parts.append(tube([(x, 0, deep - 0.015), (x, 0.065, deep - 0.015)], 0.007, 6).paint('#2b2a30', IRON))
    parts.append(rope([(-length / 2, 0.02, 0.01), (-length * 0.36, 0.055, deep - 0.015), (0, 0.035, deep - 0.01), (length * 0.36, 0.055, deep - 0.015), (length / 2, 0.02, 0.01)], 0.008, step=2.4))
    return join(parts)


def pole(rng, foot, head, hook=True):
    """A boathook or spare spar leaning somewhere."""
    foot, head = np.array(foot, float), np.array(head, float)
    d = (head - foot) / np.linalg.norm(head - foot)
    parts = [tube(smooth_path([foot, (foot + head) / 2 + 0.01, head], 0.2), 0.02, 8, 0.25).paint('#8b7556', WOOD)]
    if hook:
        side = np.cross(d, (0, 0, 1))
        parts.append(tube([head - d * 0.12, head, head + d * 0.12], [0.026, 0.024, 0.006], 8, 0.6).paint('#3a3940', IRON))
        parts.append(tube(smooth_path([head, head + side * 0.05 + d * 0.02, head + side * 0.075 - d * 0.03, head + side * 0.06 - d * 0.08], 0.02), 0.009, 6, 0.6).paint('#3a3940', IRON))
    return join(parts)
