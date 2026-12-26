"""The *Flying Fortnight*'s round body and her wings, as in src/sim/plane.ts, and ways of bending and standing things on them."""
import json
import math
import os
import numpy as np
from .keel import black, flipped, without
from .shape import sheet

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    _level = json.load(f)
PLANE, SIZES = _level['plane'], _level['planeSizes']
FLOORS, CRAWL, DOME, WALLS, TUNNEL, SPAN, BAY = (SIZES[k] for k in ('floors', 'crawl', 'dome', 'walls', 'tunnel', 'span', 'bay'))
SKIN = SIZES['skin']  # Her inside is this much of her outside.
GLASS = SIZES['glass']  # All glass forward of here.
_x = np.linspace(SPAN['aft'], SPAN['fore'], len(SIZES['thick']))
GIRTH = 2.0  # Metres round her for each radian: her true size amidships.


def thick(x):
    return np.interp(x, _x, SIZES['thick'])


def middle(x):
    return np.interp(x, _x, SIZES['middle'])


def side_at(x, y, share=SKIN):
    """Half her width at a height."""
    return np.sqrt(np.maximum((thick(x) * share) ** 2 - (np.asarray(y, float) - middle(x)) ** 2, 0))


def angle(x, y, share=SKIN):
    """How far round from starboard, going over the top, her side reaches a height."""
    return math.asin(float(np.clip((y - middle(x)) / max(float(thick(x)) * share, 1e-3), -1, 1)))


class Barrel:
    """
    Her body, seen from within or without. Shapes made in a wall's frame, facing +Z, lie along it: x runs along her,
    forwards from without and aft from within, and y is metres round her from starboard over the top.
    """

    def __init__(self, outside=False):
        self.way, self.share = (1, 1.0) if outside else (-1, SKIN)

    def u(self, x):
        return x * self.way

    def span(self, x0, x1):
        return tuple(sorted((self.u(x0), self.u(x1))))

    def spot(self, u, v):
        x, a = np.asarray(u, float) * self.way, np.asarray(v, float) / GIRTH
        out = np.column_stack([np.zeros(len(x)), np.sin(a), np.cos(a)])
        at = out * (thick(x) * self.share)[:, None]
        at[:, 0] = x
        at[:, 1] += middle(x)
        return at, out

    def bend(self, s):
        def fn(p):
            at, out = self.spot(p[:, 0], p[:, 1])
            return at + out * (self.way * p[:, 2])[:, None]
        return s.warp(fn)

    def stand(self, s, x, a, out=0.0, upright=False):
        """Fix a rigid thing, made facing +Z with its top up, at an angle round her. `upright` keeps it so where she leans."""
        at, n = self.spot(np.array([self.u(x)]), np.array([a * GIRTH]))
        n = n[0] * self.way
        flat = np.array([0, 0, n[2]]) if upright else n
        flat = flat / np.linalg.norm(flat)
        side = np.cross((0, 1, 0), flat)
        side /= np.linalg.norm(side)
        frame = np.stack([side, np.cross(flat, side), flat])
        place = at[0] + n * out
        return s.warp(lambda q: q @ frame + place)


def fit(s, spare=0.0, share=SKIN):
    """Cut a deck, or a wall across her, to her sides."""
    def fn(p):
        w = side_at(p[:, 0], p[:, 1], share) + spare
        p[:, 2] = np.clip(p[:, 2], -w, w)
        return p
    s.warp(fn)
    size = np.linalg.norm(np.cross(s.co[:, 2] - s.co[:, 0], s.co[:, 3] - s.co[:, 1]), axis=1)
    return s.keep(size > 1e-6)


def disc(s, x, spare=0.0):
    """Cut a wall across her, in its own frame, to a circle of her size there."""
    r, m = float(thick(x)) * SKIN + spare, float(middle(x))

    def fn(p):
        # Drawn in along the boards, so that they stay level.
        y = np.clip(p[:, 1], m - r, m + r)
        w = np.sqrt(np.maximum(r * r - (y - m) ** 2, 0))
        return np.column_stack([np.clip(p[:, 0], -w, w), y, p[:, 2]])
    s.warp(fn)
    size = np.linalg.norm(np.cross(s.co[:, 2] - s.co[:, 0], s.co[:, 3] - s.co[:, 1]), axis=1)
    return s.keep(size > 1e-6)


def hoop_path(x, r, a0=0.0, a1=2 * PI, n=60):
    """Points round her at this far from her middle line."""
    a = np.linspace(a0, a1, n)
    return np.column_stack([np.full(n, x), float(middle(x)) + np.sin(a) * r, np.cos(a) * r])


CHORD = 5.5


def chord(z):
    """How far fore and aft a wing goes at this distance out, and half how thick it is. As in aircraft.ts."""
    z = np.asarray(z, float)
    part = np.maximum(0, z - 1.8) / 11.4
    return -1.1 + 2.2 * part, 4.4 - 1.4 * part, 0.7 * np.where(z < 10, 1, 1 - 0.6 * ((z - 10) / 3.2) ** 2)


def on_wing(z, along, over, out=0.0):
    """A place on a wing. `z` is out to starboard, or to port if less than nothing, `along` 0 at its back edge and 1 in front, `over` 1 on top and -1 below."""
    x0, x1, t = chord(np.abs(z))
    round_ = np.sin(PI * np.clip(along, 0.0, 1.0)) ** 0.25
    return np.column_stack([x0 + (x1 - x0) * along, 1.15 + over * (t * round_ + out), z])


def wing_skin(s, over):
    """Lay a shape made flat, facing +Z, on a wing: x is metres out along it, and y is 0 to 5.5 from its back edge (or its front, below)."""
    def fn(p):
        along = p[:, 1] / CHORD
        return on_wing(p[:, 0], along if over > 0 else 1 - along, over, p[:, 2])
    return s.warp(fn)
