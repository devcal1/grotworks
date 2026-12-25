"""What is common to wrecks: snapped timbers, weed, whatever settles on old wood, and what spilled out."""
import math

import numpy as np

from . import cabin_kit as more
from .outdoor import board, timber
from .shape import CLAY, CLOTH, IRON, WOOD, join, lathe, noise, sheet, tube

PI = math.pi


def facing(s, at, n, up=(0, 1, 0)):
    """Stand a thing made facing +Z at a place, facing `n`."""
    n = np.asarray(n, float) / np.linalg.norm(n)
    side = np.cross(up, n)
    if np.linalg.norm(side) < 1e-3:
        side = np.array([1.0, 0, 0])
    side /= np.linalg.norm(side)
    frame = np.stack([side, np.cross(n, side), n])
    return s.warp(lambda q: q @ frame + at)


def cask(r, h):
    """A barrel from a tenth of what those aboard are made of."""
    ys = np.linspace(0, h, 9)
    side = r * (0.8 + 0.2 * np.sin(ys / h * PI))
    body = lathe([*zip(side, ys), (side[-1] - 0.03, h), (side[-1] - 0.035, h - 0.04), (1e-4, h - 0.04)], 16).paint('#7a5f42', WOOD).shade(lambda p: 0.8 + 0.4 * (np.floor(np.arctan2(p[:, 0], p[:, 2]) * 8 / PI) % 2))
    body.uv = body.uv[..., ::-1]
    hoops = [lathe([(np.interp(y, ys, side) + d, y + e) for d, e in ((0, -0.03), (0.01, -0.025), (0.01, 0.025), (0, 0.03))], 16, wear=[0, 0.7, 0.7, 0]).paint('#4a3a36', IRON) for y in (0.1 * h, 0.32 * h, 0.68 * h, 0.9 * h)]
    return join(body, hoops)


class Sunken:
    """Gathers the pieces of a wreck in `parts`, all from one run of luck."""

    def __init__(self, rng):
        self.rng = rng
        self.parts = []

    def put(self, *s):
        self.parts.extend(s)

    def splinters(self, at, along, thick, count=5):
        """What is left where a timber has snapped."""
        along = along / np.linalg.norm(along)
        a = np.cross(along, (0.3, 1, 0.2))
        a /= np.linalg.norm(a)
        b = np.cross(along, a)
        for _ in range(count):
            off = a * self.rng.uniform(-1, 1) * thick * 0.36 + b * self.rng.uniform(-1, 1) * thick * 0.36
            long = self.rng.uniform(0.12, 0.42)
            lean = a * self.rng.uniform(-0.12, 0.12) + b * self.rng.uniform(-0.12, 0.12)
            self.put(tube([at + off - along * 0.08, at + off + along * long * 0.6 + lean * 0.4, at + off + (along + lean) * long], [thick * 0.17, thick * 0.11, 0.004], 5, 0.6).paint('#8d7a5c', WOOD, 0.2, self.rng))

    def weed(self, at, long, out=(0, 0, 0), wide=0.03):
        """A ribbon hanging from something, stirred by the swell."""
        t = np.linspace(0, 1, 7)
        a = self.rng.uniform(0, 2 * PI)
        way = np.array([math.cos(a), 0, math.sin(a)])
        line = np.asarray(at) + np.outer(t, np.array([0.2, -1, 0.12]) * long + np.asarray(out) * long) + np.outer(np.sin(t * 5 + a) * 0.07 * long, way)
        side = np.cross(way, (0, 1, 0)) * wide * 0.5
        k = np.sin(np.clip(t * 1.1, 0, 1) * PI) ** 0.5 + 0.12
        grid = np.stack([line - np.outer(k, side), line + np.outer(k, side)], 1)
        uv = np.stack([np.column_stack([t * long, np.full(7, s)]) for s in (0, wide)], 1)
        colour = ['#4d6b34', '#6a7a36', '#3a5a40', '#7a6a34'][int(self.rng.integers(4))]
        self.put(sheet(grid, uv, 0.3).paint(colour, CLOTH, 0.2, self.rng), sheet(grid, uv, 0.3, flip=True).paint(colour, CLOTH, 0.2, self.rng))

    def grow(self, at, n, size=1.0):
        """Whatever has settled on a timber here."""
        luck = self.rng.random()
        if luck < 0.5:
            self.put(facing(more.barnacles(self.rng, 0.45, 0.36, 4).scale(self.rng.uniform(1.8, 2.8) * size), at, n))
        elif luck < 0.68:  # An anemone.
            r, colour = self.rng.uniform(0.05, 0.09) * size, ['#c8605a', '#d98a4a', '#a85a92'][int(self.rng.integers(3))]
            bits = [lathe([(r, 0), (r * 0.8, r * 0.9), (1e-4, r)], 9).turn('x', PI / 2).paint(colour, CLAY, 0.1, self.rng)]
            for i in range(11):
                a = i * 2.4
                k = r * (0.35 + 0.5 * (i / 11))
                tip = np.array([math.cos(a) * k * 2.3, math.sin(a) * k * 2.3, r * self.rng.uniform(1.7, 2.4)])
                bits.append(tube([(math.cos(a) * k, math.sin(a) * k, r * 0.9), tip * (0.8, 0.8, 0.85), tip], [r * 0.16, r * 0.13, r * 0.07], 4).paint('#ecc39a', CLAY))
            self.put(facing(join(bits), at, n))
        elif luck < 0.84:  # A starfish.
            r = self.rng.uniform(0.09, 0.16) * size
            arms = [tube([(0, 0, 0.012), (math.cos(a) * r * 0.55, math.sin(a) * r * 0.55, 0.016), (math.cos(a + 0.12) * r, math.sin(a + 0.12) * r, 0.006)], [r * 0.24, r * 0.17, r * 0.05], 6, 0.4) for a in np.arange(5) * 2 * PI / 5 + self.rng.uniform(0, 1)]
            self.put(facing(join(arms).paint(['#d2683a', '#c9a04a', '#b04a52'][int(self.rng.integers(3))], CLAY), at, n))
        else:  # Sponge, in pipes.
            bits = []
            for i in range(4):
                r, long = self.rng.uniform(0.03, 0.055) * size, self.rng.uniform(0.14, 0.34) * size
                bits.append(lathe([(r * 0.7, 0), (r, long * 0.6), (r * 1.1, long), (r * 0.75, long * 1.01), (r * 0.6, long * 0.7), (1e-4, long * 0.6)], 8).turn('x', PI / 2 + self.rng.uniform(-0.3, 0.3)).move(self.rng.uniform(-0.08, 0.08), self.rng.uniform(-0.08, 0.08), 0))
            self.put(facing(join(bits).paint(['#b8794a', '#8a5a80', '#c2a24e'][int(self.rng.integers(3))], CLAY, 0.1, self.rng), at, n))

    def box(self, w, h, d):
        bits = [board(w, 0.04, h / 3 - 0.01, self.rng, step=0.3, chips=0.8).turn('x', PI / 2).turn('y', t).move(math.sin(t) * d / 2, (i + 0.5) * h / 3, math.cos(t) * d / 2).paint('#75604a', WOOD, 0.2, self.rng) for i in range(3) for t in (0, PI)]
        bits += [board(d, 0.04, h / 3 - 0.01, self.rng, step=0.3, chips=0.8).turn('x', PI / 2).turn('y', PI / 2).move(s_ * w / 2, (i + 0.5) * h / 3, 0).paint('#6b5842', WOOD, 0.2, self.rng) for i in range(3) for s_ in (-1, 1)]
        bits += [timber(self.rng, (a * w / 2, 0, c * d / 2), (a * w / 2, h + 0.02, c * d / 2), 0.08, 0.08, '#5c4b39') for a in (-1, 1) for c in (-1, 1)]
        return join(bits)
