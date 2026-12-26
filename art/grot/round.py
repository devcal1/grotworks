"""The sub's round hull, as in src/sim/hull.ts, and ways of bending and standing things on it."""
import json
import math
import os
import numpy as np

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    HULL = json.load(f)['hull']


def radius(x):
    part = np.clip(np.abs(np.asarray(x, float)) / HULL['long'], 0, 0.9999)
    return HULL['radius'] * (1 - part ** HULL['blunt']) ** (1 / HULL['blunt'])


def half(x, y):
    """Half the hull's width at a place along it and a height."""
    return np.sqrt(np.maximum(radius(x) ** 2 - (np.asarray(y, float) - HULL['axis']) ** 2, 0.01))


def on_hull(s, side):
    """
    Bend a shape made in a wall's frame (u along, y up, z out into the room) onto the hull.
    To port u is x; to starboard, seen from inside, it is -x. `side` is -1 or 1.
    """
    def bend(p):
        x = p[:, 0] if side < 0 else -p[:, 0]
        return np.column_stack([x, p[:, 1], side * (half(x, p[:, 1]) - p[:, 2])])
    return s.warp(bend)


def mounted(s, m):
    """Stand a rigid thing, made facing +Z, square to the hull at one of the level's mounts."""
    return s.turn('x', -m['tilt']).turn('y', m['yaw']).move(m['x'], m['y'], m['z'])


def mount_at(x, y, side, out=0.0):
    """A place on the hull and the way it faces, `out` metres into the room. As `mountAt` in hull.ts."""
    z = side * float(half(x, y))
    slope = float(radius(x + 0.01) - radius(x - 0.01)) / 0.02
    across_ = math.hypot(y - HULL['axis'], z) or 1
    n = np.array([slope, -(y - HULL['axis']) / across_, -z / across_])
    n /= np.linalg.norm(n)
    return {'x': x + n[0] * out, 'y': y + n[1] * out, 'z': z + n[2] * out, 'yaw': math.atan2(n[0], n[2]), 'tilt': math.asin(n[1])}


def across(s, x, facing):
    """Stand a wall-frame shape across the sub. `facing` is 1 for towards the bow."""
    return s.turn('y', facing * PI / 2).move(x, 0, 0)


def trim(s, spare=0.1):
    """Drop whatever lies outside the hull."""
    c = s.centres
    inside = np.hypot(c[:, 2], c[:, 1] - HULL['axis']) < radius(c[:, 0]) + spare
    return s.keep(inside)


class Girth:
    """
    One stretch of hull in a room: 'port' or 'starboard' from floor to ceiling, or 'over' the top from
    one side to the other. Shapes made in a wall's frame lie along it with y measured round the curve.
    """

    def __init__(self, x0, x1, floor, ceiling, part):
        self.floor, self.ceiling, self.part = floor, ceiling, part
        middle = min(max(0.0, x0), x1)
        a, b = self.ends(np.array([middle]))
        self.long = float(abs(b - a)[0] * radius(middle))

    def angle(self, x, y):
        return np.arcsin(np.clip((y - HULL['axis']) / np.maximum(radius(x), 0.1), -1, 1))

    def ends(self, x):
        low, high = self.angle(x, self.floor), self.angle(x, self.ceiling)
        if self.part == 'port':
            return low, high
        return (PI - low, PI - high) if self.part == 'starboard' else (low, PI - low)

    def u(self, x):
        return -x if self.part == 'starboard' else x

    def v(self, x, y, side=-1):
        """How far round the curve a height is. `side` matters only for 'over'."""
        a, b = self.ends(np.array([x]))
        turn = self.angle(np.array([x]), y)
        if self.part == 'starboard' or (self.part == 'over' and side > 0):
            turn = PI - turn
        return float(((turn - a) / (b - a))[0] * self.long)

    def bend(self, s):
        def fn(p):
            x = p[:, 0] if self.part != 'starboard' else -p[:, 0]
            a, b = self.ends(x)
            turn = a + (b - a) * p[:, 1] / self.long
            r = radius(x) - p[:, 2]
            return np.column_stack([x, HULL['axis'] + np.sin(turn) * r, -np.cos(turn) * r])
        return s.warp(fn)


# As BARS in src/client/scene/bow.ts.
BARS = (0.5, 1, 1.32, 1.68, 2, 2.5)


def bow_spot(u, y, out, front, x0):
    """A place on her glass nose, as `bowSpot` in bow.ts: `u` goes forward to port, across the front, and aft to starboard."""
    wide = lambda x: math.sqrt(max(0.0, (float(radius(x)) + out) ** 2 - (y - HULL['axis']) ** 2))
    if 1 <= u <= 2:
        return np.array([front, y, (u * 2 - 3) * wide(front)])
    x = x0 + (front - x0) * (u if u < 1 else 3 - u)
    return np.array([x, y, (-1 if u < 1 else 1) * wide(x)])
