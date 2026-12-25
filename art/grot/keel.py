"""The sailing ship's sides, as in src/sim/ship.ts, and ways of bending and standing things on them."""
import json
import math
import os
import numpy as np
from .shape import Shape, sheet

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    _level = json.load(f)
SHIP, SIZES = _level['ship'], _level['shipSizes']
LOW, GUN, TOP, WHEEL = (SIZES['decks'][k] for k in ('low', 'gun', 'top', 'wheel'))
KEEL, RAIL, NEST, BULWARK, FLOAT, WIDEST = (SIZES[k] for k in ('keel', 'rail', 'nest', 'bulwark', 'float', 'widest'))
STERN, STEM = SIZES['ends']['aft'], SIZES['ends']['fore']
PORT = SIZES['port']
THICK = 0.2
SKIN = 0.16  # How far her outer boards lie beyond the inner ones.


def beam(x):
    """Half her width at the main deck."""
    x = np.clip(np.asarray(x, float), STERN, STEM)
    return np.where(x < 0, WIDEST - 1.5 * np.abs(x / STERN) ** 2.6, WIDEST * np.maximum(1 - np.abs(x / STEM) ** 2.4, 0) ** (1 / 1.7))


def narrow(y):
    return np.clip((np.maximum(np.asarray(y, float) - KEEL, 0) / (1 - KEEL)) ** 0.38, 0, 1)


def half(x, y):
    return beam(x) * narrow(y)


# Distances along her side as seen from above, and round her middle as seen from ahead.
_x = np.concatenate([np.linspace(STERN, STEM - 0.4, 400), STEM - 0.4 * np.linspace(1, 0, 200)[1:] ** 2])
_along = np.concatenate([[0], np.cumsum(np.hypot(np.diff(_x), np.diff(beam(_x))))])
_along -= np.interp(0, _x, _along)
_y = KEEL + (WHEEL + 3 - KEEL) * np.linspace(0, 1, 900) ** 2
_round = np.concatenate([[0], np.cumsum(np.hypot(np.diff(_y), WIDEST * np.diff(narrow(_y))))])


def along(x):
    return np.interp(x, _x, _along)


def girth(y):
    return np.interp(y, _y, _round)


class Side:
    """
    One of her sides, seen from within or from without. Shapes made in a wall's frame, facing +Z, lie
    along it: x is metres along her side, and y is a height, or with `round_` metres round from her keel.
    """

    def __init__(self, side, outside=False, round_=False):
        self.side, self.way, self.round = side, 1 if outside else -1, round_
        self.sign = side * self.way
        self.out = SKIN if outside else 0.0

    def u(self, x):
        return float(along(x)) * self.sign

    def v(self, y):
        return float(girth(y)) if self.round else y

    def span(self, x0, x1):
        a, b = sorted((self.u(x0), self.u(x1)))
        return a, b

    def spot(self, a, v):
        """Points on her inner boards, and the way outwards there."""
        s = a * self.sign
        x, y = np.interp(s, _along, _x), np.interp(v, _round, _y) if self.round else v
        # Past her ends the boards carry straight on.
        over = np.minimum(s - _along[0], 0)
        d = 0.01
        w = beam(x)
        dx = (beam(x + d) - beam(x - d)) / (np.minimum(x + d, STEM) - np.maximum(x - d, STERN)) * narrow(y)
        dy = w * (narrow(y + d) - narrow(y - d)) / (2 * d)
        n = np.column_stack([-dx, -np.clip(dy, 0, 3), np.full(len(x), float(self.side))])
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        return np.column_stack([x + over, y, self.side * w * narrow(y)]), n

    def bend(self, s):
        def fn(p):
            at, n = self.spot(p[:, 0], p[:, 1])
            return at + n * (self.out + self.way * p[:, 2])[:, None]
        return s.warp(fn)

    def stand(self, s, x, y, out=0.0, upright=False):
        """Fix a rigid thing, made facing +Z, to her side. `upright` keeps it so where she leans."""
        at, n = self.spot(np.array([self.u(x)]), np.array([self.v(y)]))
        n = n[0] * self.way
        if upright:
            n = np.array([n[0], 0, n[2]])
        n /= np.linalg.norm(n)
        side = np.cross((0, 1, 0), n)
        side /= np.linalg.norm(side)
        frame = np.stack([side, np.cross(n, side), n])
        place = at[0] + n * (out + self.out)
        return s.warp(lambda q: q @ frame + place)


def across(s, x, facing):
    """Stand a wall-frame shape across her. `facing` is 1 for towards the bow."""
    return s.turn('y', facing * PI / 2).move(x, 0, 0)


def fit(s, spare=0.0, near=True):
    """Cut a deck, or a wall across her, to her sides."""
    def fn(p):
        w = half(p[:, 0], p[:, 1]) + spare
        p[:, 2] = np.clip(p[:, 2], -w, w)
        return p
    s.warp(fn)
    size = np.linalg.norm(np.cross(s.co[:, 2] - s.co[:, 0], s.co[:, 3] - s.co[:, 1]), axis=1)
    return s.keep(size > 1e-6)


def without(rects, u0, u1, v0, v1):
    """What is left of a wall round some holes (u0, u1, v0, v1), as pieces of the same kind."""
    rects = [(max(a, u0), min(b, u1), max(c, v0), min(d, v1)) for a, b, c, d in rects]
    rects = [r for r in rects if r[1] - r[0] > 0.01 and r[3] - r[2] > 0.01]
    levels = sorted({v0, v1, *(r[2] for r in rects), *(r[3] for r in rects)})
    out = []
    for lo, hi in zip(levels, levels[1:]):
        if hi - lo < 0.01:
            continue
        a = u0
        for r in sorted(r for r in rects if r[2] < hi - 0.005 and r[3] > lo + 0.005):
            if r[0] - a > 0.01:
                out.append((a, r[0], lo, hi))
            a = max(a, r[1])
        if u1 - a > 0.01:
            out.append((a, u1, lo, hi))
    return out


def black(u0, u1, v0, v1, step=0.5, z=-0.085):
    """Darkness behind the boards of a wall."""
    # Every piece runs a little under the next, or daylight finds the join.
    u0, u1, v0, v1 = u0 - 0.04, u1 + 0.04, v0 - 0.04, v1 + 0.04
    us, vs = np.linspace(u0, u1, max(2, int((u1 - u0) / step) + 1)), np.linspace(v0, v1, max(2, int((v1 - v0) / 0.35) + 1))
    A, B = np.meshgrid(us, vs, indexing='ij')
    return sheet(np.stack([A, B, np.full(A.shape, z)], -1), np.stack([A, B], -1)).paint('#0a0709', (0, 1, 0))


def flipped(s):
    for f in ('co', 'uv', 'tint', 'wear'):
        setattr(s, f, getattr(s, f)[:, ::-1])
    return s
