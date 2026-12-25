"""
A sailing ship from outside, with her open decks and all that is fixed to them: public/models/ship-ours.glb
and ship-theirs.glb. Name whose. Ours was an old wreck and is mended with whatever came to hand; theirs is smug.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.hull import aged, fillers, hung_coil, patch, rows, splits, upright
from grot.keel import (BULWARK, FLOAT, KEEL, LOW, NEST, PORT, RAIL, SHIP, SIZES, SKIN, STEM, STERN, THICK, TOP, WHEEL, Side, across, beam, black, fit,
                       flipped, half, without)
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, bolt, join, lathe, noise, prism, rgb, rope, sheet, smooth_path, strap, tube

PI = math.pi
WHOSE = sys.argv[-1]
OURS = WHOSE == 'ours'
rng = np.random.default_rng(910 if OURS else 977)
POOP = WHEEL + BULWARK
RISE = RAIL - TOP
BREAK = -5.0  # Where the high stern ends and the main deck begins.
FRONT = 11.2
LOOK = {
    'side': '#96602f', 'stripe': '#6b4868', 'low': '#453630', 'high': '#8a5a34', 'inside': '#87603c', 'deck': '#b0854f', 'trim': '#a8662c', 'dark': '#6b452a', 'rope': '#b8965c', 'band': '#33323a',
} if OURS else {
    'side': '#dcdfd2', 'stripe': '#a8322a', 'low': '#2f6a4c', 'high': '#dcdfd2', 'inside': '#c8cbb8', 'deck': '#cdb182', 'trim': '#d0a23c', 'dark': '#a8322a', 'rope': '#cbb98a', 'band': '#d0a23c',
}
GILT = (0.7, 0.35, 1.0)
TRIM = WOOD if OURS else GILT
BONE = '#d8cba8'
parts, glowing, shut = [], [], []
OUT = {s: Side(s, outside=True, round_=True) for s in (-1, 1)}
PLUMB = {s: Side(s, outside=True) for s in (-1, 1)}
IN = {s: Side(s) for s in (-1, 1)}


def put(*shapes):
    parts.extend(shapes)


# --- boards ----------------------------------------------------------------------------------------
# Out of doors nothing is seen from as near as in a room, and there is far more of it, so these are cut from fewer pieces.

def _ring(tall, wide, r, worn):
    """Round a squared timber, corners taken off: (y, z, wear) at each line along it."""
    h, w = tall / 2, wide / 2
    out = []
    for (y, z), (dy, dz), long in (((h, -w), (0, 1), wide), ((h, w), (-1, 0), tall), ((-h, w), (0, -1), wide), ((-h, -w), (1, 0), tall)):
        steps = [(r, 0.75), (r + worn, 0.05), (long - r - worn, 0.05), (long - r, 0.75)] if long > 0.09 else [(r, 0.55), (long - r, 0.55)]
        out += [(y + dy * k, z + dz * k, wear) for k, wear in steps]
    return np.array(out + out[:1])


def board(length, thick, wide, rng, radius=0.012, step=0.22, rough=0.004, bow=0.004, chips=0.35, wear_width=0.018):
    """`shape.board` for out of doors: the same timber, from a quarter as much."""
    if not OURS:
        rough = bow = chips = 0
    radius = min(radius, min(thick, wide) * 0.3)
    ring = _ring(thick, wide, radius, wear_width)
    n = max(2, int(length / max(step * 1.5, 0.12 if step < 0.15 else 0.3)) + 1)
    xs = np.linspace(-length / 2, length / 2, n)
    X, K = np.meshgrid(xs, np.arange(len(ring)), indexing='ij')
    Y, Z, W = ring[K, 0].copy(), ring[K, 1].copy(), ring[K, 2].copy()
    W[[0, -1]] = np.maximum(W[[0, -1]], 0.5)
    seed = int(rng.integers(1, 9999))
    if rough or chips:
        sy, sz = np.sign(Y), np.sign(Z)
        Z += rough * noise(X * 2.3 + sz * 4, seed)
        Y += rough * 0.7 * noise(X * 1.9 + sy * 3, seed + 7) + bow * (1 - (X / length * 2) ** 2)
        bite = np.clip(noise(X * 3.7 + sy * 7 + sz * 13, seed + 20) - (1 - chips), 0, 1)
        Y -= sy * bite * min(0.03, thick * 0.3) * (sy > 0)
        Z -= sz * bite * 0.02
    round_ = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(ring[:, :2], axis=0).T))])
    shift = rng.uniform(0, 50, 2)
    P = np.stack([X, Y, Z], -1)
    bits = [sheet(P, np.stack([X + shift[0], round_[K] + shift[1]], -1), W, flip=True)]
    # Sawn ends, as a fan of strips from top to bottom.
    for i, way in ((0, True), (-1, False)):
        loop = P[i, :-1]
        m = len(loop)
        half_ = m // 2
        a, b = loop[:half_], loop[::-1][:m - half_][:half_]
        bits.append(sheet(np.stack([a, b]), np.stack([a, b])[..., [1, 2]] + shift, np.full((2, half_), 0.35), flip=way))
    return join(bits)


def rough_planks(u0, u1, v0, v1, colour, lo=0.2, hi=0.38, long=(1.2, 3.0), nails=True, vary=0.34, lean=0.085):
    """A wall, facing +Z, of whatever boards there were."""
    out, last = [], ()
    edges = rows(rng, v0, v1, lo, hi)
    for a, b in zip(edges, edges[1:]):
        cuts = splits(rng, u0, u1, *long, last)
        last = cuts[1:-1]
        cuts = fillers(rng, cuts)
        for c, d in zip(cuts, cuts[1:]):
            wide, l = b - a - rng.uniform(0.008, 0.022), d - c - rng.uniform(0.006, 0.022)
            r, w = 0.012, 0.024
            ys = np.array([-wide / 2, -wide / 2, -wide / 2 + r, -wide / 2 + r + w, wide / 2 - r - w, wide / 2 - r, wide / 2, wide / 2])
            zs = np.array([-0.045, -r, 0, 0, 0, 0, -r, -0.045])
            ws = np.array([0, 0.6, 0.8, 0, 0, 0.8, 0.6, 0])
            xs = np.concatenate([[-l / 2, -l / 2, -l / 2 + r], np.linspace(-l / 2 + r + w, l / 2 - r - w, max(2, int(l / 0.42) + 1)), [l / 2 - r, l / 2, l / 2]])
            X, Y = np.meshgrid(xs, ys, indexing='ij')
            end = np.zeros(X.shape)
            end[[0, -1]], end[[1, -2]] = -0.045, -r
            Z = np.minimum(np.tile(zs, (len(xs), 1)), end)
            W = np.tile(ws, (len(xs), 1))
            W[[1, 2, -3, -2]] = np.maximum(W[[1, 2, -3, -2]], 0.6)
            seed = int(rng.integers(1, 9999))
            side = np.sign(Y)
            bite = np.clip(noise(X * 3.7 + side * 9, seed + 20) - 0.4, 0, 1) * (np.abs(Y) > wide / 2 - r - w - 0.001)
            Yd = Y + 0.011 * noise(X * 2.3 + side * 4, seed) - side * bite * 0.02 + 0.006 * noise(X * 0.8, seed + 5)
            Z = Z - bite * 0.018 + 0.006 * noise(X * 1.9 + side, seed + 7) - rng.uniform(0, lean) * (Y - 0) * 0.5
            Xd = X + np.clip(np.abs(X) / (l / 2) - 0.8, 0, 1) * 5 * 0.013 * noise(Y / wide * 2.8 + np.sign(X) * 4, seed + 11)
            shift = rng.uniform(0, 50, 2)
            s = sheet(np.stack([Xd, Yd, Z], -1), np.stack([X, Y], -1) + shift, W)
            s.turn('z', rng.uniform(-1, 1) * min(0.012, 0.012 / l)).move((c + d) / 2, (a + b) / 2, rng.uniform(-0.014, 0.012))
            out.append(aged(s.paint(colour, WOOD), rng, vary))
            if nails:
                for e in (c + 0.06, d - 0.06):
                    for y in (a + (b - a) * 0.27, a + (b - a) * 0.75):
                        q = rng.uniform(0.01, 0.015)
                        out.append(upright(lathe([(q, 0), (1e-4, q * 0.6)], 6, wear=[0, 0.5]).paint('#29262b', IRON)).move(e + rng.uniform(-0.02, 0.02), y + rng.uniform(-0.02, 0.02), 0.004))
    return join(out)


def laths(u0, u1, v0, v1, colour, lo=0.2, hi=0.26, long=(2.2, 4.0)):
    """A wall in its own frame built by people who own a plane: straight, close, and all of one colour."""
    out, last = [], ()
    edges = rows(rng, v0, v1, lo, hi)
    for a, b in zip(edges, edges[1:]):
        cuts = splits(rng, u0, u1, *long, last)
        last = cuts[1:-1]
        for c, d in zip(cuts, cuts[1:]):
            us = np.linspace(c + 0.002, d - 0.002, max(2, int((d - c) / 0.45) + 1))
            vs = np.array([a, a + 0.004, a + 0.014, b - 0.014, b - 0.004, b])
            A, B = np.meshgrid(us, vs, indexing='ij')
            Z = np.tile(np.array([-0.03, -0.006, 0, 0, -0.006, -0.03]), (len(us), 1))
            s = sheet(np.stack([A, B, Z], -1), np.stack([A + rng.uniform(0, 30), B + rng.uniform(0, 30)], -1), np.array([0, 0.08, 0, 0, 0.08, 0]))
            out.append(s.paint(colour, (0, 0.55, 0.2), 0.035, rng))
    return join(out)


def wall(u0, u1, v0, v1, colour, nails=True):
    return rough_planks(u0, u1, v0, v1, colour, nails=nails) if OURS else laths(u0, u1, v0, v1, colour)


def flat_boards(rng, x0, x1, z0, z1, y, colour, lo=0.2, hi=0.32, long=(1.4, 3.4), thick=0.05, down=False):
    s = rough_planks(x0, x1, -z1, -z0, colour, lo, hi, long, vary=0.26, lean=0.0) if OURS else laths(x0, x1, -z1, -z0, colour, 0.15, 0.18)
    return s.turn('x', PI / 2 if down else -PI / 2).move(0, y, z0 + z1 if down else 0)


def floor(x0, x1, y, holes, colour):
    wide = float(half(max(x0, 0) if x1 > 0 else x1, y)) + 0.02
    for a, b, z0, z1 in without(holes, x0, x1, -wide, wide):
        put(fit(flat_boards(rng, a, b, z0, z1, y, colour), 0.05))
        A, B = np.meshgrid(np.linspace(a - 0.02, b + 0.02, max(2, int((b - a) / 0.3))), np.array([z0, z1]), indexing='ij')
        put(fit(sheet(np.stack([A, np.full(A.shape, y - 0.055), B], -1), np.stack([A, B], -1), flip=True).paint('#0a0709', (0, 1, 0)), 0.05))


def timber(a, b, tall, wide, colour=None, mat=None):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    s = board(np.linalg.norm(d), tall, wide, rng, step=0.35, rough=0.007, chips=0.5, wear_width=0.026, radius=0.018)
    s.turn('z', math.atan2(d[1], math.hypot(d[0], d[2]))).turn('y', math.atan2(-d[2], d[0])).move(*((a + b) / 2)).paint(colour or LOOK['trim'], WOOD, 0.13 if OURS else 0.02, rng)
    if mat or not OURS:
        s.mat[:] = mat or ((0, 0.55, 0.2) if colour else GILT)
    return s


def sweep(path, tall, wide, colour, step=0.16, mat=None):
    """A timber sawn to a curve in her middle plane, or any other: `path` is its middle line, `wide` across the curve's plane."""
    line = smooth_path(path, 0.04)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    s = board(run[-1], tall, wide, rng, step=step, rough=0.006, bow=0, chips=0.5, wear_width=0.03, radius=0.02)
    t = np.gradient(line, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    ends_ = line[-1] - line[0]
    middle = line[len(line) // 2] - (line[0] + line[-1]) / 2
    flat = np.cross(ends_, middle if np.linalg.norm(middle) > 0.02 else (0, 0, 1))
    flat = flat / np.linalg.norm(flat) if np.linalg.norm(flat) > 1e-6 else np.array((0, 0, 1.0))
    n = np.cross(flat, t)

    def bend(p):
        k = p[:, 0] + run[-1] / 2
        at, up, way = (np.column_stack([np.interp(k, run, f[:, i]) for i in range(3)]) for f in (line, n, t))
        over = np.where(k < 0, k, np.maximum(k - run[-1], 0))[:, None]
        return at + way * over + up * p[:, 1:2] + flat * p[:, 2:3]
    return s.warp(bend).paint(colour, mat or TRIM, 0.08, rng)


def winding(points, r, colour=None, sides=5):
    """Thin cord wound round something, too small for its strands to show."""
    return tube(np.asarray(points, float), r, sides, 0.25, caps=False).paint(colour or LOOK['rope'], ROPE)


def bent(side, x0, x1, y, tall, wide, colour, out=0.0, outside=True, mat=None, long=(1.6, 3.2)):
    """A timber lying along her side: `tall` up, `wide` across, its middle `out` beyond her boards."""
    s = (PLUMB if outside else IN)[side]
    a, b = s.span(x0, x1)
    cuts = splits(rng, a, b, *long)
    for c, d in zip(cuts, cuts[1:]):
        lift = rng.uniform(-0.012, 0.012) if OURS else 0
        t = board(d - c - 0.006, tall, wide, rng, step=0.3, rough=0.009, chips=0.6, bow=0.004, radius=0.016, wear_width=0.025)
        put(s.bend(t.move((c + d) / 2, y + lift, out).paint(colour, mat or TRIM, 0.18 if OURS else 0.02, rng)))


def recolour(s, base, pick):
    """Give every board of a wall the colour that suits where it lies, keeping its own age."""
    wood = s.mat[:, 0] < 0.5
    names, index = np.unique(s.part, return_inverse=True)
    middle = np.zeros((len(names), 3))
    np.add.at(middle, index, s.centres)
    middle /= np.bincount(index)[:, None]
    ratio = np.array([rgb(pick(m)) / rgb(base) for m in middle])
    s.tint[wood] *= ratio[index][wood][:, None]
    return s


def leftover(m):
    """What paint our crew had, and how far it went."""
    x, y, z = m
    luck = rng.random()
    if y < FLOAT:
        return ['#3b3431', '#453a35', '#332f30', '#4b3a34'][int(luck * 4)]
    if TOP - 0.36 < y < TOP + 0.24:
        return ['#6b4868', '#5e4060', '#785374'][int(luck * 30) % 3] if luck < 0.84 else ['#a8823f', '#96602f'][int(luck * 90) % 2]
    stretch = math.sin(x * 0.8 + 1.1) + math.sin(x * 0.33 + y * 1.3 + z) + math.sin(y * 1.9)
    if stretch > 1.25 and luck < 0.7:
        return ['#3f6a68', '#a8823f', '#4a7a70', '#7a3a2c'][int(abs(x * 0.3 + (z > 0) * 2)) % 4]
    return ['#96602f', '#87532b', '#a86c34', '#b07a3e', '#7a5033'][int(luck * 5)]


# --- her sides -------------------------------------------------------------------------------------

def ports(side):
    return [(c['x'] - PORT['half'], c['x'] + PORT['half'], PORT['sill'], PORT['top']) for c in SHIP['cannons'] if c['z'] * side > 0]


def sides():
    for side, s in OUT.items():
        cut = [(*s.span(a, b), s.v(c), s.v(d)) for a, b, c, d in ports(side)]
        for x0, x1, levels in ((STERN - SKIN, BREAK, [KEEL + 0.03, FLOAT, PORT['sill'], PORT['top'], TOP - 0.36, TOP + 0.24, POOP]), (BREAK, STEM, [KEEL + 0.03, FLOAT, PORT['sill'], PORT['top'], TOP - 0.36, TOP + BULWARK])):
            a, b = (s.u(x0), s.u(x1)) if x0 > STERN else (s.sign * (float(s.u(STERN)) * s.sign - SKIN), s.u(x1))
            a, b = sorted((a, b))
            for lo, hi in zip(levels, levels[1:]):
                colour = LOOK['side'] if OURS else LOOK['low'] if hi <= FLOAT else LOOK['stripe'] if lo == TOP - 0.36 else LOOK['side']
                for piece in without(cut, a, b, s.v(lo), s.v(hi)):
                    w = wall(*piece, colour, nails=lo >= FLOAT)
                    w = s.bend(w)
                    put(recolour(w, colour, leftover) if OURS else w)
            for piece in without(cut, a, b, s.v(levels[0]), s.v(levels[-1])):
                put(s.bend(black(*piece)))
        # Round the ports, out as far as her boards go.
        for x0, x1, y0, y1 in ports(side):
            at = lambda x, y, out: tuple(PLUMB[side].spot(np.array([PLUMB[side].u(x)]), np.array([y]))[0][0] + (0, 0, side * out))
            for x in (x0, x1):
                put(timber(at(x, y0 - 0.14, 0.11), at(x, y1 + 0.14, 0.11), 0.2, 0.13, '#8a6844' if OURS else LOOK['stripe']))
            for y in (y0, y1):
                put(timber(at(x0 - 0.12, y, 0.11), at(x1 + 0.12, y, 0.11), 0.12, 0.22, '#8a6844' if OURS else LOOK['stripe']))
        # Within her low sides, on both decks.
        i = IN[side]
        for x0, x1, y in ((BREAK, STEM - 0.05, TOP), (STERN + 0.4, BREAK, WHEEL)):
            a, b = i.span(x0, x1)
            put(i.bend(wall(a, b, y - 0.06, y + BULWARK, LOOK['inside'])), i.bend(black(a, b, y - 0.1, y + BULWARK)))
            bent(side, x0, x1, y + 0.03, 0.09, 0.14, LOOK['dark'], 0.05, outside=False)
        # A cap along her solid side, posts, and a rail.
        for x0, x1, y in ((BREAK - 0.1, STEM - 0.02, TOP), (STERN - 0.1, BREAK + 0.1, WHEEL)):
            bent(side, x0, x1, y + BULWARK + 0.03, 0.065, 0.32, LOOK['trim'], -SKIN / 2)
            railing(side, x0 + 0.12, x1 - (0.25 if y == TOP else 0.1), y + BULWARK, y + RISE)
        # Rubbing strakes, thick and tarred.
        bent(side, STERN - 0.12, STEM - 0.02, TOP - 0.38, 0.15, 0.13, LOOK['dark'], 0.05, long=(2.4, 4.2))
        bent(side, STERN - 0.12, STEM - 0.02, 0.38, 0.17, 0.14, LOOK['dark'], 0.05, long=(2.4, 4.2))
        bent(side, STERN - 0.12, BREAK, TOP + 0.3, 0.12, 0.12, LOOK['dark'] if OURS else LOOK['trim'], 0.05)
        # Where the high stern comes down to the deck, a curl.
        z = lambda x, y: side * (float(half(x, y)) + SKIN / 2)
        put(sweep([(BREAK - 0.02, POOP + 0.02, z(-5, POOP)), (BREAK + 0.3, POOP - 0.35, z(-4.7, POOP)), (BREAK + 0.45, POOP - 1.1, z(-4.5, TOP + 1)), (BREAK + 0.9, TOP + RISE + 0.02, z(-4.1, TOP + 1))], 0.11, 0.24, LOOK['trim']))


def railing(side, x0, x1, low, high):
    s = PLUMB[side]
    spot = lambda x, y: s.spot(np.array([s.u(x)]), np.array([y]))[0][0] + (0, 0, side * SKIN / 2)
    xs = np.arange(x0, x1, 1.55 if OURS else 0.42)
    for i, x in enumerate(xs):
        if OURS:
            # Every one leans its own way, and some were never meant to be posts.
            a, b = spot(x, low), spot(np.clip(x + rng.uniform(-0.1, 0.1), STERN, STEM - 0.05), high - 0.02 + rng.uniform(-0.01, 0.02))
            if i % 5 == 3:
                put(tube(np.linspace(a, b, 5), np.array([0.05, 0.036, 0.032, 0.036, 0.05]), 9, 0.3).paint(BONE, CLAY))
            else:
                put(timber(a, b, 0.1, 0.1, ['#8a6844', '#6b5038', '#a39678', '#7a5a40'][i % 4]))
        else:
            turned = lathe([(0.045, 0), (0.045, 0.04), (0.022, 0.08), (0.04, 0.18), (0.044, 0.26), (0.02, 0.38), (0.036, 0.44), (0.036, high - low)], 8, wear=np.zeros(8)).paint('#e6e7da', (0, 0.5, 0.2))
            put(turned.move(*spot(x, low)))
    a, b = s.span(x0 - 0.1, min(x1 + 0.1, STEM - 0.03))
    cuts = splits(rng, a, b, 1.3, 2.6) if OURS else [a, (a + b) / 2, b]
    tones = ['#8a6844', '#6b5a48', '#9a7a4e', '#5f4a3a', '#7d5a3a']
    for i, (c, d) in enumerate(zip(cuts, cuts[1:])):
        lift = [0.03, -0.012, 0.012][i % 3] if OURS else 0
        t = board(d - c + (0.1 if OURS else 0), 0.075, 0.14, rng, step=0.25, rough=0.011 if OURS else 0, bow=0.012 if OURS else 0, chips=0.7 if OURS else 0, radius=0.02, wear_width=0.03)
        put(s.bend(t.move((c + d) / 2, high + lift, -SKIN / 2).paint(tones[(i * 3 + side) % 5] if OURS else LOOK['trim'], TRIM, 0.1, rng)))
        if OURS and i:
            # Where two lengths meet, somebody has wound rope round them.
            t = np.linspace(0, 6 * 2 * PI, 6 * 13)
            q = np.column_stack([c + (t / t[-1] - 0.5) * 0.24, high + 0.01 + np.sin(t) * 0.062, -SKIN / 2 + np.cos(t) * 0.09])
            put(s.bend(winding(q, 0.02, sides=7)))


def ends():
    # Her flat stern, the timbers down its edges, and the rudder.
    x = STERN - SKIN
    holes = [(z - 0.33, z + 0.33, TOP + 0.62, TOP + 1.4) for z in (-1.4, -0.47, 0.47, 1.4)]
    wide = float(half(STERN, POOP)) + SKIN + 0.05
    base = LOOK['side']
    for lo, hi in ((KEEL + 0.03, FLOAT), (FLOAT, TOP - 0.2), (TOP - 0.2, TOP + 0.42), (TOP + 0.42, POOP + 0.35)):
        for piece in without(holes, -wide, wide, lo, hi):
            tone = base if OURS else LOOK['low'] if hi == FLOAT else LOOK['stripe'] if lo == TOP - 0.2 else base
            w = fit(across(wall(*piece, tone, nails=lo >= FLOAT), x, -1), SKIN + 0.02)
            put(recolour(w, tone, leftover) if OURS else w)
    put(fit(across(black(-wide, wide, KEEL + 0.03, POOP + 0.3, z=-0.1), x, -1), SKIN))
    put(across(wall(-wide + 0.3, wide - 0.3, WHEEL - 0.05, POOP + 0.3, LOOK['inside']), STERN + 0.12, 1))
    for s in (-1, 1):
        ys = np.array([KEEL + 0.05, -2.4, -1.6, -0.4, 1, TOP + 0.4, POOP + 0.42])
        put(sweep([(x - 0.02, y, s * (float(half(STERN, y)) + SKIN)) for y in ys], 0.18, 0.2, LOOK['dark']))
    top = POOP + 0.36
    line = [(x + 0.05, top + 0.26 * (1 - abs(k)) ** 0.7, k * (wide + 0.02)) for k in np.linspace(-1, 1, 9)]
    put(sweep(line, 0.13, 0.3, LOOK['trim']))
    A = np.linspace(-1, 1, 25)
    fan = np.stack([np.column_stack([np.full(25, x + 0.02), np.full(25, top - 0.12), A * wide]), np.column_stack([np.full(25, x + 0.02), top + 0.26 * (1 - abs(A)) ** 0.7, A * wide])])
    for d, f in ((-0.03, False), (0.12, True)):
        put(sheet(fan + (d, 0, 0), fan[..., [2, 1]], flip=f).paint(LOOK['stripe'], WOOD))
    for y, t, out in ((TOP + 0.44, 0.16, 0.34), (TOP + 1.56, 0.14, 0.3), (TOP - 0.24, 0.13, 0.2)):
        reach = float(half(STERN, y)) + SKIN + 0.08
        put(timber((x - out / 2 + 0.05, y, -reach), (x - out / 2 + 0.05, y, reach), t, out, LOOK['trim'] if OURS else None))
    for z in np.linspace(-2.1, 2.1, 7):  # Brackets under the sill.
        put(across(prism([(-0.02, -0.4), (0.03, -0.38), (0.26, -0.06), (0.26, 0), (-0.02, 0)], 0.1).paint(LOOK['dark'], WOOD if OURS else GILT, 0.1, rng), x, 1).turn('y', PI / 2, (x, 0, 0)).move(0, TOP + 0.37, z))
    for z0, z1, y0, y1 in holes:
        window(lambda s, z=(z0 + z1) / 2, y=(y0 + y1) / 2: across(s, x, -1).move(0, y, z), z1 - z0, y1 - y0)
    z = np.array([-1.85, -0.94, 0, 0.94, 1.85])
    for k in z:
        put(timber((x - 0.07, TOP + 0.48, k), (x - 0.07, TOP + 1.52, k), 0.13, 0.13, LOOK['trim'] if OURS else None))
    # Whose she is, over the windows.
    crest(lambda s: across(s, x - 0.06, -1).move(0, WHEEL + 0.14, 0))
    r = [(x - 0.02, KEEL - 0.12), (x - 0.78, KEEL - 0.1), (x - 0.86, -1.5), (x - 0.62, 0.2), (x - 0.4, 1.1), (x - 0.02, 1.25)]
    blade = np.array([(-(a - x), b) for a, b in r])
    for s in (-1, 1):
        edge = blade if s > 0 else (blade * (-1, 1))[::-1]
        put(prism(edge[::1], 0.075, 0.012).paint(LOOK['low'], WOOD, 0.1, rng).turn('y', 0 if s < 0 else PI).move(x, 0, 0))
    for y in (-2.4, -1.0, 0.3):
        put(timber((x + 0.05, y, 0), (x - 0.7, y - 0.03, 0), 0.09, 0.19, LOOK['band'], IRON))
    # Her keel, and a stem that sweeps up from it to carry what goes before her.
    put(timber((STERN - 0.1, KEEL - 0.13, 0), (STEM + 0.05, KEEL - 0.13, 0), 0.3, 0.3, LOOK['dark'] if OURS else LOOK['low'], WOOD))
    stem = [(STEM + 0.02, KEEL - 0.2, 0), (STEM + 0.24, -2.0, 0), (STEM + 0.3, -0.6, 0), (STEM + 0.42, 0.7, 0), (STEM + 0.85, 1.75, 0), (STEM + 1.65, 2.5, 0)]
    put(sweep(stem, 0.36, 0.24, LOOK['dark']))
    put(sweep([(STEM + 0.05, 0.1, 0), (STEM + 0.12, 1.2, 0), (STEM + 0.45, 2.0, 0), (STEM + 1.2, 2.62, 0)], 0.42, 0.16, LOOK['trim'] if OURS else LOOK['stripe'], mat=WOOD))
    for s in (-1, 1):
        for y0, y1, x1 in ((TOP + 0.1, 2.35, STEM + 1.5), (TOP - 0.6, 1.72, STEM + 0.95)):
            a = 10.4
            put(sweep([(a, y0, s * (float(half(a, y0)) + SKIN + 0.03)), (STEM - 0.1, y0 + 0.02 - (0.1 if y0 > TOP else 0), s * 0.72), (STEM + 0.6, y1 - 0.2, s * 0.22), (x1, y1 + 0.1, s * 0.1)], 0.13, 0.11, LOOK['trim']))
    # The bowsprit, lashed down.
    a, b = np.array((10.3, RAIL + 0.02, 0)), np.array((14.4, RAIL + 1.7, 0))
    t = np.linspace(0, 1, 9)
    spar = tube(a + (b - a) * t[:, None], 0.15 - 0.07 * t, 14, 0.1).paint(LOOK['trim'] if OURS else '#c9a469', WOOD)
    put(spar, timber((10.35, TOP, 0), (10.35, RAIL + 0.12, 0), 0.24, 0.24, LOOK['dark']))
    for k in (0.12, 0.34, 0.62, 0.95):
        p = a + (b - a) * k
        q = np.linspace(0, 5 * 2 * PI, 50)
        r = 0.16 - 0.07 * k
        put(winding(p + np.outer(np.cos(q), (0, 0, 1)) * r + np.outer(np.sin(q), (-0.38, 0.92, 0)) * r + np.outer((q / q[-1] - 0.5) * 0.17, (0.92, 0.38, 0)), 0.019))
    put(rope([tuple(a + (b - a) * 0.9), (STEM + 0.3, 0.75, 0)], 0.03, LOOK['rope'], step=2.4))
    figurehead(STEM + 1.72, 2.3)


def window(stand, w, h):
    """A little window lit from within. `stand` puts what faces +Z where it goes."""
    bits = [upright(board(w + 0.14, 0.1, 0.09, rng)).move(0, s * h / 2, 0.02) for s in (-1, 1)] + [upright(board(h + 0.1, 0.1, 0.09, rng).turn('y', PI / 2)).move(s * w / 2, 0, 0.02) for s in (-1, 1)]
    bits = [b.paint('#8a6844' if OURS else LOOK['trim'], TRIM, 0.1, rng) for b in bits]
    for k in (-1 / 6, 1 / 6):
        bits.append(tube([(k * w, q * h, 0.0) for q in np.linspace(-0.5, 0.5, 7)], 0.014, 6, 0.3).paint(LOOK['band'], IRON))
    for k in (-0.25, 0, 0.25):
        bits.append(tube([(q * w, k * h, 0.0) for q in np.linspace(-0.5, 0.5, 7)], 0.014, 6, 0.3).paint(LOOK['band'], IRON))
    put(stand(join(bits)))
    us, vs = np.linspace(-w / 2, w / 2, 4), np.linspace(-h / 2, h / 2, 5)
    A, B = np.meshgrid(us, vs, indexing='ij')
    glass = sheet(np.stack([A, B, np.full(A.shape, -0.03)], -1), np.stack([A, B], -1))
    warm = np.array((0.2, 0.075, 0.013)) if OURS else np.array((0.17, 0.125, 0.06))
    glass.tint[:] = warm * rng.uniform(0.35, 1.0, len(glass))[:, None, None]
    glowing.append(stand(glass))
    if not OURS:  # A box of flowers. Of course.
        bits = [upright(board(w + 0.1, 0.13, 0.15, rng, rough=0, chips=0)).move(0, -h / 2 - 0.12, 0.12).paint(LOOK['stripe'], WOOD)]
        for i in range(16):
            x, r = rng.uniform(-w / 2, w / 2), rng.uniform(0.03, 0.055)
            bits.append(more.ball(r, ['#3f7a52', '#e8c23c', '#c2452c', '#4f8a52', '#efe6ee'][i % 5], CLAY, 6).move(x, -h / 2 - 0.02 + rng.uniform(0, 0.07), 0.12 + rng.uniform(-0.04, 0.06)))
        put(stand(join(bits)))


def crest(stand):
    if OURS:
        face = [kit.flat_paint([np.asarray(l) * 2.7 for l in kit._grin()], lambda p, k, z=z: np.column_stack([p, np.full(len(p), z)])).paint(c, CLAY) for z, c in ((0.045, '#2a1a18'), (0.055, BONE))]
        plate = upright(board(1.5, 0.05, 0.62, rng, chips=0.8)).paint('#7a3a2c', WOOD).move(0, 0.02, 0)
        put(stand(join(plate, face[0].scale(1.06), face[1])))
    else:
        # A hat, and a wreath about it.
        hat = [prism([(-0.26, -0.18), (0.26, -0.18), (0.12, 0.1), (0.04, 0.38), (-0.06, 0.1)], 0.05).paint('#c2322a', CLAY), upright(board(0.62, 0.06, 0.09, rng, rough=0)).move(0, -0.19, 0.03).paint('#efece0', CLAY)]
        a = np.linspace(-0.4, PI + 0.4, 15)
        for t in a:
            hat.append(more.ball(0.075, LOOK['trim'], GILT, 7).scale(1.4, 0.6, 0.5).turn('z', t + PI / 2).move(math.cos(t) * 0.62, 0.42 - math.sin(t) * 0.62, 0.02))
        put(stand(join(hat).scale(0.85)))


def figurehead(x, y):
    """The gnomes' admiral in gilt, blowing his own trumpet. Ours is another one, stolen, and nailed on upside down."""
    skin, coat, hat, white = ('#c9977a', '#3f5a78', '#93402e', '#cfc8b4') if OURS else ('#e2a98a', '#33588a', '#b8322a', '#f1efe6')
    m = (0, 0.6, 1)
    g = [lathe([(1e-4, -0.02), (0.2, 0), (0.25, 0.1), (0.23, 0.32), (0.16, 0.55), (0.1, 0.62), (1e-4, 0.64)], 14).paint(coat, m), lathe([(0.245, 0.17), (0.256, 0.2), (0.25, 0.25)], 14).paint('#3a2c26', m),
         more.ball(0.165, skin, m, 14).move(0, 0.73, 0), more.ball(0.055, '#d2795f', m, 8).move(0.17, 0.72, 0),
         lathe([(0.2, 0.82), (0.19, 0.85), (0.13, 1.02), (0.06, 1.2), (1e-4, 1.36)], 14).warp(lambda p: p - np.outer(np.clip(p[:, 1] - 0.95, 0, 1) ** 2, (0.7, 0, 0))).paint(hat, m), kit.ring(0.185, 0.03, 6, 16).paint(white if not OURS else '#8a7a5c', m).move(0, 0.83, 0),
         lathe([(1e-4, 0), (0.09, 0.06), (0.15, 0.2), (0.13, 0.32), (1e-4, 0.36)], 12).turn('z', 0.12).scale(0.7, 1, 1).move(0.12, 0.36, 0).paint(white, m)]
    for s in (-1, 1):
        g.append(more.ball(0.022, '#1c1618', m, 6).move(0.145, 0.79, s * 0.065))
        g.append(tube(smooth_path([(0, 0.55, s * 0.17), (0.12, 0.42, s * 0.27), (0.28, 0.52, s * 0.16)] if not OURS else [(0, 0.55, s * 0.17), (0.02, 0.4, s * 0.27), (0.12, 0.25, s * 0.26)], 0.05), 0.055, 8).paint(coat, m))
    if not OURS:
        g.append(lathe([(0.018, 0), (0.02, 0.4), (0.05, 0.52), (0.13, 0.6), (0.11, 0.59), (1e-4, 0.45)], 12).turn('z', -1.35).move(0.18, 0.68, 0).paint(LOOK['trim'], GILT))
    g = join(g).scale(1.05)
    if OURS:
        g.turn('z', PI - 0.35).move(x + 0.02, y + 0.95, 0)
        put(rope([(x - 0.35, y + 0.35, 0.24), (x + 0.2, y + 0.3, 0.28), (x + 0.42, y + 0.42, 0), (x + 0.2, y + 0.3, -0.28), (x - 0.35, y + 0.35, -0.24)], 0.024, LOOK['rope'], step=1.8))
    else:
        g.turn('z', -0.3).move(x - 0.12, y + 0.1, 0)
    put(g)


# --- decks -----------------------------------------------------------------------------------------

def decks():
    holes = [(o['x0'], o['x1'], o['z0'], o['z1']) for o in SHIP['openings'][1:3]]
    floor(BREAK, FRONT + 0.25, TOP, holes, LOOK['deck'])
    floor(STERN - 0.02, BREAK, WHEEL, [], LOOK['deck'])
    # A step in the bow where the two sides meet.
    for i, y in enumerate((TOP + 0.09, TOP + 0.2)):
        s = flat_boards(rng, 10.45 + i * 0.3, STEM - 0.03, -1.7, 1.7, y, LOOK['trim'] if OURS else LOOK['deck'], 0.2, 0.3, (1, 2), 0.09)
        put(fit(s, 0.02))
    # The front of the cabin: a door, a window, and the edge of the deck above.
    h = SHIP['hatches'][1]
    door = (-h['z1'], -h['z0'], h['y0'], h['y1'])
    glass = (-1.95, -1.25, TOP + 0.78, TOP + 1.38)
    wide = float(half(BREAK, WHEEL)) + 0.02
    for piece in without([door, glass], -wide, wide, TOP, WHEEL - 0.02):
        put(fit(across(wall(*piece, LOOK['high']), BREAK, 1), 0.02))
    for piece in without([door], -wide, wide, TOP - 0.05, WHEEL):
        put(fit(across(black(*piece), BREAK, 1), 0.05))
    window(lambda s: across(s, BREAK, 1).move(0, (glass[2] + glass[3]) / 2, 1.6), 0.7, 0.6)
    put(timber((BREAK + 0.03, WHEEL - 0.09, -wide), (BREAK + 0.03, WHEEL - 0.09, wide), 0.24, 0.16, LOOK['trim'] if OURS else None))
    for z in (-3.1, -0.86, 0.86, 2.4):
        put(timber((BREAK + 0.04, TOP, z), (BREAK + 0.04, WHEEL - 0.2, z), 0.12, 0.13, LOOK['dark'] if OURS else LOOK['stripe']))
    if OURS:
        put(across(upright(board(1.6, 0.05, 0.13, rng, chips=0.8)).paint('#a8823f', WOOD), BREAK + 0.06, 1).turn('x', 0.03, (0, WHEEL - 0.3, 0)).move(0, WHEEL - 0.31, 0))
        # The frying pan, over a hole.
        put(across(kit.pan(np.random.default_rng(4)).scale(1.4).turn('x', PI / 2), BREAK + 0.03, 1).move(0, TOP + 1.32, -2.75))
        put(across(patch(rng, 0.8, 0.16, 0.25, 2), BREAK + 0.02, 1).move(0, TOP + 0.55, 2.55))


def mast():
    x = SHIP['mast']['x']
    foot, head = (0.26, 0.12) if OURS else (0.17, 0.13)
    thick = lambda y: foot + (head - foot) * (np.asarray(y, float) - TOP) / (NEST + 2.4 - TOP)
    ys = np.linspace(TOP - 0.05, NEST + 2.4, 24)
    wood = lathe(np.column_stack([thick(ys), ys]), 18, wear=np.full(24, 0.1)).paint(LOOK['trim'] if OURS else '#c9a469', WOOD)
    wood.uv = wood.uv[..., ::-1]
    if OURS:
        wood.warp(lambda p: p + np.column_stack([0.035 * noise(p[:, 1] * 0.5, 3), 0 * p[:, 1], 0.03 * noise(p[:, 1] * 0.45, 8)]) * np.clip((p[:, 1:2] - TOP) / 2, 0, 1) * np.clip((NEST + 2.5 - p[:, 1:2]) / 2, 0, 1))
    bits = [wood, lathe([(0.38, TOP), (0.37, TOP + 0.08), (0.24, TOP + 0.14)], 12).paint(LOOK['dark'], WOOD), more.ball(0.17, LOOK['band'] if OURS else LOOK['trim'], IRON if OURS else GILT, 12).scale(1, 0.7, 1).move(0, NEST + 2.42, 0)]
    for y in (TOP + 1.9, TOP + 3.6, TOP + 5.3, NEST - 0.5, NEST + 1.2):
        bits.append(more.hoop(thick, y, y + 0.08, 0.013, 18, LOOK['band']))
    for y, n in ((TOP + 0.75, 9), (TOP + 2.7, 6), (TOP + 4.5, 7)):
        t = np.linspace(0, n * 2 * PI, n * 11)
        r = thick(y) + 0.014
        bits.append(winding(np.column_stack([np.cos(t) * r, y + t / (2 * PI) * 0.035, np.sin(t) * r]), 0.018))
    put(join(bits).move(x, 0, 0))
    # The nest: whatever would hold a goblin, on brackets.
    x0, x1, w = 0.9, 2.4, 0.75
    for z0, z1, a, b in ((-w, w, x0, x - 0.2), (-w, -0.2, x - 0.2, x1), (0.2, w, x - 0.2, x1)):
        put(flat_boards(rng, a, b, z0, z1, NEST, LOOK['deck'], 0.2, 0.3, (0.7, 1.6), 0.05), flat_boards(rng, a, b, z0, z1, NEST - 0.12, LOOK['dark'], 0.2, 0.3, (0.7, 1.6), 0.05, down=True))
    for z in (-w, w):
        put(timber((x0 - 0.05, NEST - 0.07, z), (x1 + 0.03, NEST - 0.07, z), 0.15, 0.09, LOOK['trim'] if OURS else None))
    for q in (x0, x1):
        put(timber((q, NEST - 0.07, -w), (q, NEST - 0.07, w), 0.15, 0.09, LOOK['trim'] if OURS else None))
    for z in (-0.5, 0.5):
        put(sweep([(x - 0.1, NEST - 0.95, z * 0.25), (x - 0.35, NEST - 0.5, z * 0.7), (x0 + 0.15, NEST - 0.15, z * 1.2)], 0.09, 0.08, LOOK['trim']))
    count = 0
    for side, a, b in (('x', -w, w), ('z', x0, x1), ('z-', x0, x1)):
        edges = rows(rng, a, b, 0.17, 0.26) if OURS else rows(rng, a, b, 0.18, 0.2)
        for p, q in zip(edges, edges[1:]):
            tall = 0.62 + (rng.uniform(-0.1, 0.13) if OURS else 0)
            s = board(tall, 0.04, q - p - 0.012, rng, step=0.25, chips=0.8 if OURS else 0, rough=0.008 if OURS else 0).turn('z', PI / 2).move(0, tall / 2 + NEST - 0.03, 0)
            count += 1
            tone = ['#8a6844', '#6b5038', '#3f6a68', '#7a5a40', '#94754e', '#7a3a2c'][count % 6] if OURS else ['#dcdfd2', '#a8322a'][count % 2]
            s.paint(tone, WOOD, 0.15 if OURS else 0.02, rng)
            put(s.move(x0 - 0.045, 0, (p + q) / 2) if side == 'x' else s.turn('y', PI / 2).move((p + q) / 2, 0, (w + 0.045) * (1 if side == 'z' else -1)))
    for y in (NEST + 0.14, NEST + 0.5):
        loop = [(x1, y, -w - 0.085), ((x0 + x1) / 2, y - 0.015, -w - 0.09), (x0 - 0.02, y, -w - 0.085), (x0 - 0.09, y, -w), (x0 - 0.095, y - 0.015, 0), (x0 - 0.09, y, w), (x0 - 0.02, y, w + 0.085), ((x0 + x1) / 2, y - 0.015, w + 0.09), (x1, y, w + 0.085)]
        put(rope(loop, 0.02, LOOK['rope'], step=1.9))


def stays():
    x = SHIP['mast']['x']
    head = np.array((x, NEST - 0.3, 0))
    line = lambda a, b, r=0.028: put(rope([a, (np.asarray(a) + b) / 2 - (0, 0.02, 0), b], r, LOOK['rope'], step=7, strands=3))
    foot = lambda k, s: np.array((k, RAIL + 0.32, s * (float(half(k, TOP)) + 0.16)))
    for s in (-1, 1):
        for k in (-2.6, -1.75, 0.2, 5.4):
            f = foot(k, s)
            line(f, head + (0, 0, s * 0.12))
            # Two eyes with cord between them, and iron down to her side.
            for y, r in ((0, 0.075), (-0.24, 0.075)):
                put(more.ball(r, LOOK['dark'], WOOD, 10).scale(0.9, 1, 0.5).move(*(f + (0, y, 0))))
            for d in (-0.035, 0, 0.035):
                put(tube([f + (d, 0, s * 0.03), f + (d, -0.24, s * 0.03)], 0.008, 4).paint(LOOK['rope'], ROPE))
            put(tube([f + (0, -0.28, 0), PLUMB[s].spot(np.array([PLUMB[s].u(k)]), np.array([TOP - 0.38]))[0][0] + (0, 0, s * (SKIN + 0.12))], 0.02, 6, 0.4).paint(LOOK['band'], IRON))
        # Rungs of rope between the after pair.
        a, b = foot(-2.6, s), foot(-1.75, s)
        for i, k in enumerate(np.arange(0.05, 0.86, 0.052)):
            p, q = a + (head - a) * k, b + (head - b) * k
            if OURS and i in (5, 11):
                put(rope([p, p + (0.03, -0.2, 0.02), p + (0.0, -0.42, 0)], 0.011, LOOK['rope'], step=3))
                continue
            put(winding([p, (p + q) / 2 - (0, 0.03 if OURS else 0.008, 0), q], 0.013))
    top = np.array((x, NEST + 1.75, 0))
    fore, back = np.array((14.3, RAIL + 1.68, 0)), np.array((STERN, POOP + 0.6, 0))
    line(fore, top, 0.03)
    line(back, top, 0.03)
    if OURS:
        points = [back + (top - back) * k - (0, 0.5 * math.sin(k * PI) + 0.12, 0) for k in np.linspace(0.02, 0.97, 9)]
        wire, glass, _ = more.bulbs(points, ['#ff9a3c', '#ffc65a', '#ff6a3c', '#7fd0a0'])
        put(wire.copy())
        glowing.append(glass.warp(lambda p: p))
    else:
        for k in np.linspace(0.06, 0.94, 22):
            p = back + (top - back) * k
            put(prism([(-0.13, 0), (0.13, 0), (0, -0.3)], 0.01, 0.002).paint(['#a8322a', '#efece0', '#2f6a4c', '#d0a23c'][int(k * 100) % 4], CLOTH).turn('z', math.atan2(*(top - back)[[1, 0]])).move(*p))


def lantern(x, y, z, size):
    put(kit.lantern(np.random.default_rng(5)).scale(size).move(x, y, z))
    glowing.append(lathe([(1e-4, -0.09), (0.05, -0.07), (0.062, 0.0), (0.045, 0.06), (1e-4, 0.085)], 10, wear=np.zeros(5)).paint((1.0, 0.55, 0.2) if OURS else (0.75, 0.85, 1.0), CLAY).scale(size).move(x, y, z))


def fittings():
    trim_, dark = LOOK['trim'] if OURS else None, LOOK['dark']
    # What the wheel turns on.
    post = SHIP['posts'][0]['at']
    put(kit.wheel_stand(rng).scale(0.95 / 0.76).turn('y', PI).scale(1, 1, 0.62).move(post['x'] - 0.02, WHEEL, 0))
    # The post of the gun in her bow, bound with iron.
    b = SHIP['bowgun']
    put(lathe([(0.24, 0), (0.24, 0.05), (0.17, 0.08), (0.145, 0.3), (0.135, 0.5), (0.17, 0.55), (0.17, 0.62), (1e-4, 0.63)], 14).paint(LOOK['trim'], WOOD).move(b['x'], TOP, 0), more.hoop(lambda v: 0.155 - 0.03 * np.asarray(v), 0.2, 0.27, 0.012, 14, LOOK['band']).move(b['x'], TOP, 0))
    for i in range(6):
        put(bolt(0.022).move(b['x'] + math.cos(i * PI / 3) * 0.205, TOP + 0.05, math.sin(i * PI / 3) * 0.205))
    # Rails with pins in, where the sail's ropes are made fast.
    pins = SIZES['pins']
    for s in (-1, 1):
        x, z = pins['x'], s * pins['z']
        for d in (-0.38, 0.38):
            put(lathe([(0.07, 0), (0.07, 0.1), (0.045, 0.16), (0.055, 0.36), (0.045, 0.56), (0.065, 0.64), (0.065, 0.86), (0.03, 0.9), (1e-4, 0.91)], 10).paint(LOOK['trim'], TRIM, 0.1, rng).move(x + d, TOP, z))
        put(timber((x - 0.52, TOP + 0.74, z), (x + 0.52, TOP + 0.74, z), 0.09, 0.17, trim_))
        for i in (-1, 0, 1):
            p = x + i * 0.24
            put(lathe([(0.012, -0.2), (0.016, 0), (0.026, 0.05), (0.018, 0.09), (0.027, 0.16), (0.02, 0.2), (1e-4, 0.205)], 9).paint('#a98652', WOOD, 0.1, rng).move(p, TOP + 0.78, z))
            for k in range(4):
                a = np.linspace(0, 2 * PI, 13)
                r = 0.075 + k * 0.008
                put(winding(np.column_stack([p + np.cos(a) * r * 0.8, TOP + 0.52 - k * 0.02 + np.sin(a) * r * 2.2, np.full(13, z - s * (0.105 + k * 0.017))]), 0.014, ['#a58a5c', '#b89a64'][k % 2]))
            put(rope([(p, TOP + 0.8, z - s * 0.03), (p + 0.03, TOP + 0.76, z - s * 0.12), (p, TOP + 0.66, z - s * 0.13)], 0.014, '#a58a5c', step=2.2))
    # The bell.
    bell = SHIP['bell']
    x, y, z = bell['x'] + 0.12, bell['y'] - 0.06, bell['z']
    put(sweep([(BREAK, y + 0.14, z), (BREAK + 0.1, y + 0.3, z), (x + 0.03, y + 0.31, z)], 0.045, 0.05, LOOK['band'], step=0.08, mat=IRON))
    put(join(lathe([(0.15, 0), (0.156, 0.012), (0.12, 0.08), (0.095, 0.17), (0.075, 0.21), (0.03, 0.23), (1e-4, 0.235)], 22).paint('#c08a3a', BRASS), flipped(lathe([(0.147, 0.002), (0.11, 0.08), (0.08, 0.18), (1e-4, 0.2)], 22, wear=np.zeros(4)).paint('#4a3418', BRASS)), more.ball(0.028, '#33323a', IRON, 8).move(0, 0.0, 0), kit.ring(0.03, 0.009, 5, 10).turn('x', PI / 2).paint('#33323a', IRON).move(0, 0.255, 0)).move(x, y, z))
    put(rope([(x, y - 0.01, z), (x + 0.01, y - 0.14, z), (x, y - 0.3, z)], 0.012, LOOK['rope'], step=2))
    put(more.ball(0.03, '#7a3a2c', ROPE, 7).move(x, y - 0.3, z))
    diving(trim_, dark)
    lantern(STERN - SKIN - 0.42, POOP + 1.12, 0, 2.1)
    # One on the end of the bowsprit, so that whatever she hits is well lit.
    tip = (14.3, RAIL + 1.6, 0)
    lantern(tip[0], tip[1] - 0.62, 0, 1.5)
    put(more.chain(tip, (tip[0], tip[1] - 0.24, 0), 0.03))
    put(sweep([(STERN - 0.05, POOP + 0.35, 0), (STERN - 0.2, POOP + 1.5, 0), (STERN - SKIN - 0.42, POOP + 1.76, 0)], 0.06, 0.07, LOOK['band'], step=0.1, mat=IRON), more.chain((STERN - SKIN - 0.42, POOP + 1.76, 0), (STERN - SKIN - 0.42, POOP + 1.6, 0), 0.03))
    for side in (-1, 1):
        lantern(BREAK + 0.36, WHEEL + 0.9, side * 2.95, 1.25)
        put(sweep([(BREAK - 0.04, WHEEL - 0.05, side * 2.95), (BREAK - 0.04, WHEEL + 0.5, side * 2.95), (BREAK, WHEEL + 1.2, side * 2.95), (BREAK + 0.36, WHEEL + 1.27, side * 2.95)], 0.045, 0.05, LOOK['band'], step=0.08, mat=IRON))


def diving(trim_, dark):
    """What a crew needs over a wreck, all but what turns: a rope ladder, an arm over the side, and somewhere to wind the cable."""
    ladder, block = SIZES['ladder'], SIZES['block']
    s = 1 if ladder['z'] > 0 else -1
    x = ladder['x']
    foot = ladder['foot']['y'] - 0.9
    at = lambda y, d=0: (x + d, y, s * (float(half(x, RAIL)) + 0.12 if y > RAIL - 0.1 else float(half(x, max(y, FLOAT))) + SKIN + 0.16))
    for d in (-0.24, 0.24):
        put(rope([(x + d, TOP + 0.4, s * (float(half(x, RAIL)) - 0.12)), (x + d, RAIL + 0.07, s * (float(half(x, RAIL)) + 0.02))] + [at(y, d) for y in np.linspace(RAIL + 0.05, foot, 9)], 0.022, '#b89a64', step=2.4))
    for i, y in enumerate(np.arange(RAIL - 0.25, foot, -0.31)):
        put(board(0.62, 0.045, 0.09, rng, chips=0.7, step=0.2).turn('z', rng.uniform(-0.05, 0.05) if OURS else 0).paint(['#96784f', '#a08c62', '#7d6246'][i % 3], WOOD, 0.1, rng).move(*at(y)))
    # The arm.
    bx, by, bz = block['x'], block['y'], block['z']
    z = float(half(bx, TOP)) - 0.24
    put(timber((bx, TOP, z), (bx, by + 0.42, z), 0.19, 0.19, trim_), timber((bx, by + 0.3, z - 0.35), (bx, by + 0.25, bz + 0.28), 0.17, 0.15, trim_))
    put(sweep([(bx, TOP + 1.05, z + 0.02), (bx, TOP + 1.55, z + 0.18), (bx, by + 0.17, bz - 0.35)], 0.11, 0.11, dark if OURS else LOOK['trim']))
    put(more.hoop(lambda v: np.full(np.shape(v), 0.137), TOP + 0.9, TOP + 1.0, 0.012, 4, LOOK['band']).turn('y', PI / 4, (0, 0, 0)).move(bx, 0, z))
    wheel = lathe([(0.03, -0.045), (0.14, -0.045), (0.145, -0.035), (0.11, -0.012), (0.11, 0.012), (0.145, 0.035), (0.14, 0.045), (0.03, 0.045)], 18).turn('z', PI / 2).paint('#8f6330', BRASS)
    put(wheel.move(bx, by, bz))
    for d in (-0.075, 0.075):
        put(across(prism([(-0.1, -0.17), (0.1, -0.17), (0.12, 0.05), (0.05, 0.26), (-0.05, 0.26), (-0.12, 0.05)], 0.02).paint(LOOK['band'], IRON), bx + d - (0.0 if d < 0 else 0.02), 1).move(0, by, bz))
    # The winch's cheeks, bolted down.
    w = SHIP['winch']
    put(board(0.8, 0.07, 0.66, rng, chips=0.6).paint(dark, WOOD, 0.1, rng).move(w['x'], TOP + 0.035, w['z']))
    for d in (-1, 1):
        put(across(prism([(-0.26, 0), (0.26, 0), (0.2, 0.2), (0.11, 0.62), (0.13, 0.84), (0, 0.9), (-0.13, 0.84), (-0.11, 0.62), (-0.2, 0.2)], 0.07, 0.01).paint(LOOK['trim'], WOOD, 0.1, rng), w['x'] + d * 0.275 - 0.035, 1).move(0, TOP + 0.06, w['z']))
        put(lathe([(0.075, 0), (0.07, 0.025), (0.03, 0.035), (1e-4, 0.036)], 12).turn('z', -d * PI / 2).paint('#8f6330', BRASS).move(w['x'] + d * 0.31, w['y'], w['z']))
        for e in (-0.24, 0.24):
            put(bolt(0.022).move(w['x'] + d * 0.36, TOP + 0.07, w['z'] + e))
    put(rope([(w['x'], w['y'] - 0.02, w['z'] + 0.17), (w['x'], by - 0.35, z - 0.16), (w['x'], by + 0.1, bz - 0.12)], 0.024, '#d9b878', step=2.2))
    # The windlass's posts, their knees, and the eye the cable goes out by.
    w = SHIP['windlass']
    for d in (-1, 1):
        put(timber((w['x'], TOP - 0.02, d * 0.79), (w['x'], TOP + 0.92, d * 0.79), 0.26, 0.17, trim_))
        put(sweep([(w['x'] + 0.1, TOP + 0.6, d * 0.79), (w['x'] + 0.2, TOP + 0.28, d * 0.79), (w['x'] + 0.6, TOP + 0.07, d * 0.79)], 0.15, 0.14, dark))
        put(lathe([(0.1, 0), (0.1, 0.03), (0.04, 0.05), (1e-4, 0.052)], 14).turn('x', d * PI / 2).paint('#8f6330', BRASS).move(w['x'], w['y'], d * 0.875))
        for y in (0.14, 0.78):
            put(more.hoop(lambda v: np.full(np.shape(v), 0.155), TOP + y, TOP + y + 0.06, 0.01, 4, LOOK['band']).turn('y', PI / 4).scale(1.18, 1, 0.8).move(w['x'], 0, d * 0.79))
    put(more.ringed(0.13, 0.05, LOOK['band'], IRON, 8, 20).turn('y', 0.95).move(SIZES['hawse'] + 0.14, TOP + 0.3, 0.62))


# --- what makes them different -----------------------------------------------------------------------

def plate(side, x0, x1, y0, y1, colour):
    """A sheet of iron beaten to her side and riveted down."""
    s = OUT[side]
    a, b = s.span(x0, x1)
    c, d = s.v(y0), s.v(y1)
    n, m = max(4, int((b - a) / 0.2)), max(4, int((d - c) / 0.2))
    U, V = np.meshgrid(np.linspace(a, b, n), np.linspace(c, d, m), indexing='ij')
    crook = rng.uniform(-0.06, 0.06, 4)
    U, V = U + crook[0] * (V - c) + 0.0, V + crook[1] * (U - a)
    Z = 0.05 + 0.012 * noise(U * 5 + V * 3, int(rng.integers(99)))
    edge = np.zeros(U.shape)
    edge[[0, -1]], edge[:, [0, -1]] = 0.9, 0.9
    bits = [sheet(np.stack([U, V, Z], -1), np.stack([U, V], -1), edge).paint(colour, IRON, 0.08, rng)]
    rim = np.concatenate([np.stack([U, V], -1)[:, 0], np.stack([U, V], -1)[-1, 1:], np.stack([U, V], -1)[::-1, -1][1:], np.stack([U, V], -1)[0, ::-1][1:]])
    bits.append(tube(np.column_stack([rim, np.full(len(rim), 0.035)]), 0.02, 5, 0.7).paint(colour, IRON))
    for u, v in rim[::1]:
        middle = np.array(((a + b) / 2, (c + d) / 2))
        p = np.array((u, v)) + (middle - (u, v)) * 0.09
        bits.append(more.ball(0.024, '#5a565e', IRON, 6).move(p[0], p[1], 0.058))
    put(s.bend(join(bits)))


def stitch():
    """Goblin repairs, and all they have hung on her."""
    for side, x0, x1, y0, y1, tone in ((1, -9.4, -8.1, 0.75, 1.5, '#5a4a44'), (1, 6.4, 7.6, 0.55, 1.35, '#8c4326'), (-1, -8.4, -7.2, 0.7, 1.4, '#8c4326'), (-1, 0.4, 1.6, 0.6, 1.3, '#4c4a52'), (-1, 7.4, 8.4, 0.7, 1.5, '#5a4a44'), (1, 0.6, 1.7, -0.5, 0.1, '#4c4a52'), (-1, -4.6, -3.4, -0.7, 0.15, '#6b4a35'), (1, -6.0, -4.9, 2.6, 3.4, '#4c4a52')):
        plate(side, x0, x1, y0, y1, tone)
    for side, x, y, a, k in ((1, 1.2, 1.15, 0.3, 3), (1, -4.4, 1.1, -0.25, 2), (-1, 2.2, 1.6, 0.2, 1), (-1, -5.2, 1.2, 0.35, 3), (1, 8.6, 1.2, -0.3, 2), (-1, 6.0, 1.1, -0.3, 2), (1, -7.8, 3.92, 0.2, 1), (-1, -10.05, 3.0, -0.3, 1), (-1, 9.2, 0.9, 0.25, 1), (1, 3.0, 0.9, 0.05, 1)):
        put(OUT[side].stand(patch(rng, 0.85, 0.17, a, k).scale(1.25), x, y, 0.01))
    # The cupboard door, handle and all.
    panel = [upright(board(0.24, 0.035, 0.86, rng)).move((i - 1) * 0.235, 0, 0).paint('#54708a', WOOD, 0.1, rng) for i in range(3)] + [upright(board(0.7, 0.03, 0.09, rng)).move(0, y, 0.03).paint('#46607a', WOOD) for y in (-0.3, 0.3)] + [more.ball(0.035, '#c08a3a', BRASS, 9).move(0.25, 0, 0.06)]
    put(OUT[1].stand(join(panel).turn('z', 0.16), 5.75, 1.05, 0.04))
    # Windows on the cabin, behind frames that do not match.
    for side in (-1, 1):
        for x, w in ((-8.9, 0.72), (-6.75, 0.8)):
            window(lambda s, x=x, side=side: OUT[side].stand(s, x, TOP + 1.1, 0.04, upright=True), w, 0.64)
    # Fenders of old rope, buoys, coils, a net full of floats.
    for side, x in ((1, -6.4), (1, 3.3), (1, 7.9), (-1, -6.6), (-1, 5.6), (-1, -0.8)):
        y = 0.62
        ball = more.ball(0.2, '#8f7a52', ROPE, 10).scale(1, 1.35, 1)
        seams = [winding(np.column_stack([np.cos(t) * 0.2 * np.sin(np.linspace(0.25, PI - 0.25, 9)), 0.27 * np.cos(np.linspace(0.25, PI - 0.25, 9)), np.sin(t) * 0.2 * np.sin(np.linspace(0.25, PI - 0.25, 9))]), 0.02, '#a58a5c') for t in np.arange(0, 2 * PI, PI / 4)]
        put(PLUMB[side].stand(join(ball, seams), x, y, 0.26))
        a = PLUMB[side].spot(np.array([PLUMB[side].u(x)]), np.array([y + 0.27]))[0][0] + (0, 0, side * (SKIN + 0.26))
        b = PLUMB[side].spot(np.array([PLUMB[side].u(x)]), np.array([TOP + BULWARK]))[0][0] + (0, 0, side * (SKIN + 0.06))
        put(rope([a, b, b + (0, 0.07, -side * 0.2)], 0.02, LOOK['rope'], step=2.4))
    for i, (side, x, tone) in enumerate(((-1, -3.0, '#a3412c'), (-1, -2.65, '#c9b98c'), (1, -8.0, '#a8823f'), (1, 9.3, '#a3412c'))):
        y = TOP - 0.25 - 0.1 * (i % 2)
        put(PLUMB[side].stand(join(more.ball(0.17, tone, CLAY, 12), kit.ring(0.172, 0.018, 5, 16).paint('#33323a', IRON)), x, y, 0.2))
        a = PLUMB[side].spot(np.array([PLUMB[side].u(x)]), np.array([TOP + BULWARK]))[0][0]
        put(rope([a + (0, 0.06, -side * 0.1), a + (0, 0.05, side * (SKIN + 0.12)), a + (0, y + 0.16 - TOP - BULWARK, side * (SKIN + 0.2))], 0.014, LOOK['rope'], step=2.6))
    for side, x in ((1, -9.3), (-1, 3.9), (-1, 8.7)):
        put(PLUMB[side].stand(hung_coil(rng, 0.5, 0.3, 0.018).scale(1.4), x, TOP + 0.12, 0.03))
    s = OUT[-1]
    a0, a1, b0, b1 = -10.4, -8.7, 0.9, 2.3
    grid = lambda i, j: s.spot(np.array([s.u(a0 + (a1 - a0) * i / 8 + 0.04 * math.sin(j * 2.1))]), np.array([s.v(b0 + (b1 - b0) * j / 7 + 0.05 * math.sin(i * 1.7))]))
    knot = lambda i, j: (lambda p, n: p[0] + n[0] * (SKIN + 0.07))(*grid(i, j))
    for i in range(9):
        for j in range(7):
            for k in (i + 1, i - 1):
                if 0 <= k <= 8:
                    put(tube(np.array([knot(i, j), knot(k, j + 1)]), 0.01, 4, 0, caps=False).paint('#8d7f5e', ROPE))
    for i in range(6):
        p, n = grid(int(rng.integers(1, 8)), int(rng.integers(0, 4)))
        r = rng.uniform(0.08, 0.13)
        put(more.ball(r, ['#3f8d82', '#7fae5a', '#b9763a', '#4d7fa0'][i % 4], more.GLASS).move(*(p[0] + n[0] * (SKIN + r + 0.02))))
    # Rope looped all along the purple, from pegs.
    for side in (-1, 1):
        for x0, x1, y in ((-10.5, BREAK - 0.1, TOP + 1.62), (BREAK + 0.1, 10.0, TOP + 0.2)):
            pegs = np.linspace(x0, x1, int((x1 - x0) / 1.05) + 1)
            line = []
            for i, (a, b) in enumerate(zip(pegs, pegs[1:])):
                for k in np.linspace(0, 1, 6)[:-1]:
                    line.append((a + (b - a) * k, y - math.sin(k * PI) * (0.24 + 0.05 * math.sin(i * 2.3))))
            line.append((x1, y))
            spot = lambda x, h, out: PLUMB[side].spot(np.array([PLUMB[side].u(x)]), np.array([h]))[0][0] + (0, 0, side * (SKIN + out))
            put(rope(np.array([spot(x, h, 0.05) for x, h in line]), 0.024, LOOK['rope'], step=3))
            for x in pegs:
                put(more.ball(0.045, LOOK['trim'], WOOD, 7).move(*spot(x, y, 0.05)))
    # On deck, out of everyone's way against her side.
    for x, side in ((3.9, -1), (-1.1, 1), (8.6, -1), (-6.2, -1)):
        y = TOP if x > BREAK else WHEEL
        put(kit.rope_coil(np.random.default_rng(int(x * 7) + 90)).move(x, y, side * (float(half(x, y)) - 0.42)))
    for x, side, tone in ((0.7, 1, '#a3412c'), (-4.2, 1, '#8a7858')):
        put(more.sack(rng, 0.42, tone if side < 0 else '#8a7858').move(x, TOP, side * (float(half(x, TOP)) - 0.32)))
    growth()


def growth():
    """Below where the sea stands she is barnacles and weed."""
    for k in range(30):
        x, y, side = rng.uniform(-10.4, 10.2), rng.uniform(-2.3, FLOAT - 0.15), rng.choice([-1, 1])
        put(OUT[side].stand(more.barnacles(rng, 0.62, 0.4, 9).scale(rng.uniform(1.5, 2.3)), x, y, 0.02))
    for k in range(150):
        x, y, side = rng.uniform(-10.7, 10.6), FLOAT - 0.1 - 1.9 * rng.random() ** 1.6, rng.choice([-1, 1])
        long = rng.uniform(0.2, 0.7)
        t = np.linspace(0, 1, 6)
        p, n = PLUMB[side].spot(np.array([PLUMB[side].u(x)]), np.array([y]))
        root = p[0] + n[0] * (SKIN + 0.02)
        line = root + np.column_stack([-0.4 * long * t, -long * t, side * (0.05 * np.sin(t * 5 + k) - 0.32 * long * t)])
        put(tube(line, np.maximum(0.034 * (1 - t), 0.004), 4, 0, caps=False).paint(['#3f5a34', '#55703a', '#2f4d3a'][k % 3], CLOTH, 0.1, rng))


def polish():
    """Gold leaf, brass, and a garden."""
    for side in (-1, 1):
        bent(side, STERN - 0.1, STEM - 0.05, TOP + 0.08, 0.06, 0.05, LOOK['trim'], 0.03, long=(3, 5))
        bent(side, STERN - 0.1, STEM - 0.05, PORT['top'] + 0.1, 0.045, 0.04, LOOK['trim'], 0.02, long=(3, 5))
        for x in (-8.9, -6.75):
            window(lambda s, x=x, side=side: OUT[side].stand(s, x, TOP + 1.1, 0.04, upright=True), 0.72, 0.64)
        # Scrolls along the red.
        for x in np.arange(-10.2, 10.6, 1.05):
            t = np.linspace(0, 2.2 * PI, 14)
            curl = np.column_stack([np.cos(t) * (0.02 + t * 0.016), np.sin(t) * (0.02 + t * 0.016), np.full(14, 0.03)])
            put(OUT[side].stand(join(tube(curl, 0.016, 4, 0.3), tube(curl * (-1, -1, 1) + (0.24, 0, 0), 0.016, 4, 0.3)).paint(LOOK['trim'], GILT), x, TOP - 0.13, 0.0))
        for x in (-3.9, -0.3, 6.6):
            z = side * (float(half(x, TOP)) - 0.35)
            put(lathe([(0.1, 0), (0.15, 0.22), (0.165, 0.23), (0.165, 0.27), (0.13, 0.26), (1e-4, 0.24)], 12).paint('#b5613c', CLAY).move(x, TOP, z))
            for y, r in ((0.42, 0.2), (0.68, 0.15), (0.88, 0.1)):
                put(more.ball(r, '#3f7a42', CLAY, 9).shade(lambda p: 1 + 0.4 * noise(p[:, 0] * 40 + p[:, 1] * 30, 3)).move(x, TOP + y, z))
        for x0, x1, y0, y1 in ports(side):
            shut.append(lid(side, (x0 + x1) / 2))


def lid(side, x):
    high = PORT['top'] - PORT['sill']
    bits = [upright(board(PORT['half'] * 2 + 0.05, 0.06, high / 3 - 0.008, rng, chips=0.5 if OURS else 0)).move(0, (i - 1) * high / 3, 0).paint('#6b4868' if OURS else LOOK['stripe'], WOOD, 0.12 if OURS else 0.02, rng) for i in range(3)]
    for d in (-0.32, 0.32):
        bits.append(upright(strap(high + 0.05, 0.08, 0.014, rng, 3, LOOK['band'])).turn('z', PI / 2).move(d, 0.02, 0.03))
    bits.append(more.ringed(0.05, 0.012, LOOK['band']).move(0, -0.22, 0.05))
    return PLUMB[side].stand(join(bits), x, (PORT['top'] + PORT['sill']) / 2, 0.05, upright=True)


def closed():
    """What fills her openings while nobody is aboard."""
    for side in (-1, 1):
        for x0, x1, *_ in ports(side):
            shut.append(lid(side, (x0 + x1) / 2))
    for o in SHIP['openings'][1:3]:
        shut.append(flat_boards(rng, o['x0'], o['x1'], o['z0'], o['z1'], TOP, '#7d6042', 0.16, 0.2, (2, 3), 0.05))
    h = SHIP['hatches'][1]
    shut.append(across(rough_planks(-h['z1'], -h['z0'], h['y0'], h['y1'], '#7a5b40'), BREAK - 0.05, 1))


for build in (sides, ends, decks, mast, stays, fittings, stitch if OURS else polish, *([closed] if OURS else [])):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
ship = join(parts) if OURS else join(parts, shut)
if not OURS:
    # Nobody is ever nearer to her than a stone's throw.
    ship.keep(ship.mat[:, 1] < 2)
sky = bake.open_sky(ship)
deep = 0.3 + 0.7 * sky ** 0.8
ship.tint *= deep[..., None]
# Light is only known at corners, so a long piece with both ends buried is kept: its middle may well show.
longest = np.linalg.norm(ship.co - np.roll(ship.co, 1, axis=1), axis=2).max(1)
seen = (sky.max(1) > 0.02) | (ship.mat[:, 1] > 0.99) | (longest > 0.3)
print(f'dropping {(~seen).sum() * 2:,} triangles nobody can see')
ship.keep(seen)
shapes = {'hull': ship, 'glow': join(glowing)}
if OURS:
    shapes['shut'] = join(shut)
write_glb(f'public/models/ship-{WHOSE}.glb', shapes)
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    lamps = [('AREA', (-18, 22, 26), (1, 0.8, 0.6), 9000, 9, (0, 2, 0)), ('AREA', (10, 20, -30), (0.5, 0.6, 1), 5000, 20, (0, 2, 0))]
    for name, eye, target in (('bow', (19, 5, 13), (3, 2.5, 0)), ('stern', (-20, 5, 11), (-5, 2.5, 0)), ('deck', (-8.5, 6.2, 0.6), (6, 2, 0))):
        stage.picture(f"{os.environ['GROTWORKS_LOOK']}/{WHOSE}-{name}.png", [ship] + shut * OURS, eye, target, 32 if name != 'deck' else 20, (1200, 800), 24, lamps)
