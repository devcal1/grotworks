"""
The two other places the sub is sent to: public/models/sump.glb, a goblin village that sank with its street still in
order, and public/models/kettles.glb, a steam works among geysers. Both are built over the same walls, beams and drums
that divers bump into, from src/sim/ruins.ts. What is not in that file is too small or too thin to bump into.
Everything is about the middle of its site, in the world's directions and at the world's heights.
  sump     village; crank, the street organ's handle, about its axle; hub, the end of that axle, where it is; glass_0 to glass_3, the street lanterns' panes
  kettles  works; wheel, one valve's handwheel, about its foot; hammer, what goes up and down, about its lower face
  both     life, small bright things along what is left, `wear` being how far along its string each is
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.outdoor import board, timber
from grot.shape import BRASS, CLAY, CLOTH, IRON, WOOD, join, lathe, noise, rgb, sheet, smooth_path, tube
from grot.sunken import Sunken, cask

PI = math.pi
NAME = sys.argv[-1]
with open(os.environ['GROTWORKS_LEVEL']) as f:
    W = json.load(f)['sunk']
SITE = W[NAME]
M = SITE['mid']
rng = np.random.default_rng({'sump': 881, 'kettles': 1412}[NAME])
it = Sunken(rng)
put, splinters, weed, grow = it.put, it.splinters, it.weed, it.grow
MID = np.array([M['x'], 0, M['z']])
P = lambda q: np.array([q['x'], q['y'], q['z']], float) - MID
SAND = np.array(SITE['sand'])
FAR = SAND.shape[0] // 2
LOOT = np.array(W['loot'], float) - MID[[0, 2]]
CHORES = [{**c, 'at': P(c)} for c in W['chores'] if c['kind'] == {'sump': 'lantern', 'kettles': 'valve'}[NAME]]
EDGES = []  # Where bright things settle.
C, S = math.cos(M['turn']), math.sin(M['turn'])


def floor(x, z):
    a, b = np.clip(x + FAR, 0, SAND.shape[0] - 1.001), np.clip(z + FAR, 0, SAND.shape[1] - 1.001)
    i, k = np.floor(a).astype(int), np.floor(b).astype(int)
    s, t = a - i, b - k
    return (SAND[i, k] * (1 - s) + SAND[i + 1, k] * s) * (1 - t) + (SAND[i, k + 1] * (1 - s) + SAND[i + 1, k + 1] * s) * t


def at(u, w, up=0.0):
    """A place given along and across the site, and up from the sand there."""
    x, z = u * C - w * S, u * S + w * C
    return np.array([x, float(floor(x, z)) + up, z])


def lie(s, u, w, sunk=0.0, tilt=0.0, turn=0.0):
    """Set something made standing at the origin down on the sand."""
    put(s.turn('x', tilt).turn('y', turn - M['turn']).move(*at(u, w, -sunk)))


def free(u, w, r):
    """Is there nothing to fetch or to do near here?"""
    x, _, z = at(u, w)
    return np.hypot(LOOT[:, 0] - x, LOOT[:, 1] - z).min() > r and min(np.hypot(c['at'][0] - x, c['at'][2] - z) for c in CHORES) > r


buried = lambda q, deep=0.3: q[1] < floor(q[0], q[2]) - deep

# --- walls -----------------------------------------------------------------------------------------

PAINT = ['#9c7a4e', '#6f8f86', '#a0604c', '#8a8550', '#6d7a99', '#a5794f']
SLATE = [['#4c5a6e', '#566a74'], ['#6b4a44', '#7a564a'], ['#4b6458', '#5a7262']]
STONE = ['#7d7a69', '#6c6d62', '#87806a', '#646a66']
FRAME = ['#4a3c30', '#55453a', '#3f362f']


class Face:
    """A wall as somewhere to lay things: `s` along it, `t` up it, `o` out of it."""

    def __init__(self, w):
        self.w = w
        self.o, self.a, self.b = P(w['o']), np.array([w['a'][k] for k in 'xyz']), np.array([w['b'][k] for k in 'xyz'])
        self.n = np.cross(self.b, self.a)
        self.n /= np.linalg.norm(self.n)
        # A roof's slates go on top of it, whichever way round it was drawn.
        self.way = -1 if w['of'] == 'roof' and self.n[1] < 0 else 1
        self.n *= self.way
        self.long, self.high, self.peak = w['long'], w['high'], w['peak']

    def spot(self, s, t, o=0.0):
        return self.o + self.a * s + self.b * t + self.n * o

    def spans(self, t, pad=0.0):
        """What is left of it at this height."""
        lo, hi = 0.0, self.long
        if t > self.high:
            k = (t - self.high) / self.peak if self.peak else 1
            if k >= 1:
                return []
            lo, hi = self.long * k / 2, self.long * (1 - k / 2)
        left = [(lo, hi)]
        for s0, s1, t0, t1 in self.w['holes']:
            if t0 - pad < t < t1 + pad:
                left = [q for a, b in left for q in ((a, min(b, s0)), (max(a, s1), b)) if q[1] - q[0] > 0.12]
        return left

    def lay(self, piece, s, t, o=0.0, lift=0.0):
        """Something made along X, its thickness in Y and its width in Z. `lift` raises its lower edge, as a slate's is."""
        frame = np.stack([self.a * self.way, self.n, self.b])
        put(piece.warp(lambda q: (q + np.column_stack([0 * q[:, 0], -q[:, 2] * lift, 0 * q[:, 0]])) @ frame + self.spot(s, t, o)))

    def beam(self, s0, t0, s1, t1, thick, wide, colour, o=0.0):
        a, b = self.spot(s0, t0, o), self.spot(s1, t1, o)
        if buried(a) and buried(b):
            return
        put(timber(rng, a, b, thick, wide, colour))


def planked(face, colour, frame):
    """Boards the length of a wall, the paint still on some of them, in a frame of darker timber."""
    top, t = face.high + face.peak, 0.0
    while t < top - 0.08:
        wide = rng.uniform(0.26, 0.4)
        for a, b in face.spans(t + wide / 2):
            s = a
            while s < b - 0.1:
                long = min(b - s, rng.uniform(1.4, 3.4))
                if b - s - long < 0.5:
                    long = b - s
                q = face.spot(s + long / 2, t + wide / 2)
                gone = rng.random()
                if not buried(q) and gone > 0.05:
                    short = rng.uniform(0, 0.1) if long > 0.6 else 0
                    p = board(long - 0.01 - short, 0.07, wide - 0.012, rng, step=0.3, rough=0.01, chips=0.7).paint(colour if rng.random() < 0.7 else '#6d5c46', WOOD, 0.2, rng)
                    if gone < 0.14:  # Hanging by one nail.
                        p.turn('y', rng.uniform(-0.09, 0.09))
                    face.lay(p, s + long / 2, t + wide / 2, rng.uniform(-0.012, 0.012))
                s += long
        t += wide
    for s in (0, face.long):
        face.beam(s, -0.2, s, face.high + 0.05, 0.24, 0.24, frame)
    face.beam(0, face.high, face.long, face.high, 0.2, 0.2, frame)
    if face.peak:
        for s in (0, face.long):
            face.beam(s, face.high, face.long / 2, face.high + face.peak, 0.19, 0.19, frame)
        face.beam(face.long / 2, face.high, face.long / 2, face.high + face.peak, 0.15, 0.17, frame)
    for s0, s1, t0, t1 in face.w['holes']:
        for o in (-0.06, 0.06):
            for s in (s0, s1):
                face.beam(s, t0 - 0.05, s, t1 + 0.1, 0.09, 0.13, frame, o)
            for t in ((t0, t1) if t0 > 0 else (t1,)):
                face.beam(s0 - 0.16, t, s1 + 0.16, t, 0.1, 0.13, frame, o)
        if t0 > 0:
            # A shutter that has kept one hinge.
            p = board(t1 - t0, 0.045, (s1 - s0) * 0.5, rng, step=0.3, chips=0.7).turn('y', PI / 2 + rng.uniform(-0.3, 0.3)).paint('#4f7a6c', WOOD, 0.15, rng)
            face.lay(p, s0 - (s1 - s0) * 0.3, (t0 + t1) / 2, 0.1)
    EDGES.append([face.spot(s, face.high + 0.1) for s in np.arange(0, face.long, 0.3)])


def slate(wide, tall, thick=0.04):
    """One slate, laid like a board: its face, its lower edge and its two sides. There are thousands of them."""
    line = [(thick / 2, tall / 2, 0), (thick / 2, 0.03 - tall / 2, 0.1), (thick / 2, -tall / 2, 0.9), (-thick / 2, -tall / 2, 0.5)]
    lift = rng.uniform(-0.006, 0.006)
    grid = np.array([[(x, y + lift * np.sign(x), z) for y, z, _ in line] for x in (-wide / 2, wide / 2)])
    uv = np.array([[(x + wide, z) for _, z, _ in line] for x in (0, wide)]) + rng.uniform(0, 30, 2)
    out = [sheet(grid, uv, np.array([[w for *_, w in line]] * 2))]
    for x in (-wide / 2, wide / 2):
        side = np.array([[(x, thick / 2, tall / 2), (x, thick / 2, -tall / 2)], [(x, -thick / 2, tall / 2), (x, -thick / 2, -tall / 2)]])
        out.append(sheet(side, side[..., [1, 2]], np.array([[0.7, 0.9], [0, 0]]), flip=x < 0))
    out = join(out)
    # Which way round they came out is settled by looking.
    if out.flat_normals[0][1] < 0:
        for f in ('co', 'uv', 'tint', 'wear'):
            setattr(out, f, getattr(out, f)[:, ::-1])
    return out


def slated(face, colours):
    """Slates in rows, each row over the one below, on bare rafters where they have gone."""
    top, t = face.high + face.peak, 0.0
    if not face.peak:
        for s in np.linspace(0.3, face.long - 0.3, max(2, round(face.long / 1.1))):
            face.beam(s, 0.05, s, top, 0.13, 0.13, FRAME[1], -0.12)
        face.beam(0, top, max([b for _, b in face.spans(top - 0.1)], default=face.long), top, 0.2, 0.2, FRAME[0])
    while t < top - 0.1:
        for a, b in face.spans(t + 0.18):
            s = a - rng.uniform(0, 0.2)
            while s < b - 0.05:
                wide = rng.uniform(0.3, 0.52)
                run = min(wide, b - s)
                edge = min(s - a, b - s - run) < 0.4 and not face.peak
                if run > 0.1 and rng.random() > (0.25 if edge else 0.05):
                    p = slate(run - 0.012, 0.46).paint(colours[int(rng.integers(len(colours)))], CLAY, 0.22, rng).turn('y', rng.normal(0, 0.03))
                    face.lay(p, s + run / 2, t + 0.17, 0.06, 0.13)
                s += wide
        t += 0.3
    line = [face.spot(s, top + 0.08) for a, b in face.spans(top - 0.12) for s in np.arange(a, b, 0.3)]
    EDGES.append(line)


def coursed(face):
    """Blocks in courses, with whatever is over a hole sagging into it."""
    top, t, odd = face.high + face.peak, 0.0, False
    while t < top - 0.1:
        tall = rng.uniform(0.36, 0.46)
        for a, b in face.spans(t + tall / 2):
            s = a - (0.35 if odd else 0) - rng.uniform(0, 0.1)
            while s < b:
                wide = rng.uniform(0.55, 0.95)
                s0, s1 = max(a, s), min(b, s + wide)
                if s1 - s0 > 0.12 and not buried(face.spot((s0 + s1) / 2, t), 0.5):
                    p = board(s1 - s0 - 0.025, 0.42, tall - 0.025, rng, step=0.45, radius=0.035, rough=0.02, chips=0.9, wear_width=0.03).paint(STONE[int(rng.integers(4))], CLAY, 0.18, rng)
                    face.lay(p, (s0 + s1) / 2, t + tall / 2, rng.uniform(-0.025, 0.025))
                s += wide
        t += tall
        odd = not odd
    for s0, s1, t0, t1 in face.w['holes']:
        if t0 > 0 and s1 - s0 < 1.6:  # A window: a stone sill, an arch and a mullion.
            put(timber(rng, face.spot(s0 - 0.12, t0, 0), face.spot(s1 + 0.12, t0, 0), 0.14, 0.56, STONE[2], CLAY))
            arch = [face.spot((s0 + s1) / 2 + math.cos(a) * (s1 - s0) * 0.52, t1 - 0.35 + math.sin(a) * 0.42, 0) for a in np.linspace(0, PI, 9)]
            put(tube(arch, 0.12, 7, 0.5).paint(STONE[2], CLAY))
            put(tube([face.spot((s0 + s1) / 2, t0, 0), face.spot((s0 + s1) / 2, t1, 0)], 0.045, 6, 0.5).paint(STONE[1], CLAY))
    if face.high > 1:
        EDGES.append([face.spot(s, face.high + 0.1) for s in np.arange(0, face.long, 0.3)])


for w in W['walls']:
    if w['site'] != NAME:
        continue
    face = Face(w)
    if w['of'] == 'stone':
        coursed(face)
    elif w['of'] == 'roof':
        slated(face, SLATE[w['house'] % 3])
    else:
        planked(face, PAINT[w['house'] % 6], FRAME[w['house'] % 3])

# --- beams and drums -------------------------------------------------------------------------------


def flanged(a, b, r, colour):
    """An iron pipe, bolted together every couple of metres."""
    d = b - a
    long = np.linalg.norm(d)
    put(tube([a, b], r, 14, 0.15).paint(colour, IRON, 0.12, rng).shade(lambda q: 0.85 + 0.35 * noise(q[:, 0] * 2.1 + q[:, 1] * 1.7 + q[:, 2] * 2.6, 5)))
    for k in np.linspace(0, 1, max(2, round(long / 1.9) + 1)):
        q = a + d * k
        put(tube([q - d / long * 0.07, q + d / long * 0.07], r + 0.07, 14, 0.7).paint('#4d3d36', IRON, 0.1, rng))


for b in W['beams']:
    if b['site'] != NAME or b['of'] == 'none':
        continue
    p, q = P(b['a']), P(b['b'])
    if b['of'] == 'pipe':
        flanged(p, q, b['r'], '#6d4a38')
        put(more.ball(b['r'] * 1.25, '#5d4136', IRON).move(*q))
    elif b['of'] == 'iron':
        # Two plates and a web, as a girder is.
        for s_ in (-1, 1):
            d = (q - p) / np.linalg.norm(q - p)
            side = np.cross(d, (S, 0.0, -C) if abs(d[1]) > 0.5 else (0, 1, 0))
            side /= np.linalg.norm(side)
            put(timber(rng, p + side * s_ * b['r'] * 0.8, q + side * s_ * b['r'] * 0.8, 0.09, b['r'] * 1.9, '#5b4238', IRON))
        put(timber(rng, p, q, b['r'] * 1.5, 0.07, '#4b3a35', IRON))
    else:
        put(timber(rng, p, q, b['r'] * 2, b['r'] * 2, FRAME[int(rng.integers(3))]))
        EDGES.append([p + (q - p) * t + (0, b['r'], 0) for t in np.arange(0.2, 1, 0.3 / max(0.4, np.linalg.norm(q - p)))])
    if np.linalg.norm(q - p) > 1.5:
        grow(p + (q - p) * 0.6 + (0, b['r'], 0), (0, 1, 0.3), 1.0)
for d in W['drums'] if NAME == 'kettles' else []:
    a, b, r = P(d['a']), P(d['b']), d['r']
    way = (b - a) / np.linalg.norm(b - a)
    long = np.linalg.norm(b - a)
    side = np.cross(way, (0, 1, 0) if abs(way[1]) < 0.9 else (1, 0, 0))
    side /= np.linalg.norm(side)
    frame = np.stack([side, way, np.cross(side, way)])
    lean = lambda s: s.warp(lambda q: q @ frame + a)
    rust = lambda q: np.column_stack([0.9 + 0.4 * noise(q[:, 1] * 1.4 + q[:, 0] * 2 + q[:, 2] * 1.7, 9 + k * 4) for k in range(3)])
    if d['open']:
        body = lathe([(r, 0), (r, long * 0.3), (r, long * 0.65), (r * 1.02, long), (r * 0.9, long), (r * 0.9, long * 0.6), (r * 0.9, 0)], 26, wear=[0.3, 0, 0, 0.9, 0.9, 0, 0]).paint('#5f4438', IRON)
        put(lean(body.shade(rust)))
    else:
        body = lathe([(1e-4, -0.5), (r * 0.5, -0.42), (r * 0.86, -0.2), (r, 0), (r, long * 0.33), (r, long * 0.66), (r, long), (r * 0.86, long + 0.2), (r * 0.5, long + 0.42), (1e-4, long + 0.5)], 40, wear=np.zeros(10)).paint('#66493c', IRON)
        put(lean(body.shade(rust)))
    for k in np.linspace(0.03, 0.97, max(3, round(long / 1.5))):
        put(lean(lathe([(r, k * long - 0.09), (r + 0.045, k * long - 0.08), (r + 0.045, k * long + 0.08), (r, k * long + 0.09)], 40).paint('#41332f', IRON)))
        n = round(r * 2 * PI / 0.28)
        for i in range(n):
            t = i / n * 2 * PI
            put(lean(more.ball(0.035, '#7a6050', IRON, 5).move(math.cos(t) * (r + 0.05), k * long, math.sin(t) * (r + 0.05))))
    EDGES.append([a + way * k + (0, r + 0.06, 0) for k in np.arange(0, long, 0.3)])
    if not d['open']:
        # What is on the end of it: a fire door that nobody shut, two dials and a glass.
        e = b + way * 0.36
        ring = more.ringed(0.62, 0.1, '#3b302e')
        put(ring.warp(lambda q: q @ np.stack([side, np.cross(way, side), way]) + e + (0, -0.55, 0)))
        put(more.ball(0.55, '#130f12', CLAY).scale(1, 1, 0.16).warp(lambda q: q @ np.stack([side, np.cross(way, side), way]) + e + (0, -0.55, 0)))
        for i, s_ in enumerate((-0.55, 0.5)):
            face_ = join(more.ringed(0.27, 0.05, '#a5803e', BRASS), lathe([(1e-4, 0), (0.26, 0)], 20).turn('x', PI / 2).paint('#d8cfae', CLAY).move(0, 0, 0.01), lathe([(1e-4, 0), (0.26, 0)], 20).turn('x', -PI / 2).paint('#d8cfae', CLAY).move(0, 0, 0.012), tube([(0, 0, 0.03), (0.14 - i * 0.26, 0.13, 0.03)], 0.014, 4).paint('#8c2f24', IRON))
            put(face_.warp(lambda q: q @ np.stack([side, np.cross(way, side), way]) + e + side * s_ + (0, 0.55, 0)))

moving = {}
SPILL = np.array([0.66, 0.76, 0.68])


def table(wide, tall, deep):
    legs = [timber(rng, (x * wide * 0.42, 0, z * deep * 0.38), (x * wide * 0.42, tall - 0.04, z * deep * 0.38), 0.09, 0.09, FRAME[1]) for x in (-1, 1) for z in (-1, 1)]
    return join(*legs, *(board(wide, 0.05, deep / 3 - 0.01, rng, step=0.4, chips=0.8).move(0, tall, (k - 1) * deep / 3).paint('#7a5f42', WOOD, 0.15, rng) for k in range(3)))


def drab(s):
    s.tint = s.tint * SPILL
    return s


if NAME == 'sump':
    # --- the street -----------------------------------------------------------------------------
    r2 = np.random.default_rng(5)
    for _ in range(620):  # Cobbles, what the silt has left of them.
        u, w = r2.uniform(-25, 16.5), r2.normal(0, 2.1)
        if abs(w) > 4.6 or noise(np.array([u * 0.35 + w * 0.5]), 3)[0] < -0.15:
            continue
        r = r2.uniform(0.16, 0.27)
        lie(lathe([(r, -0.03), (r * 0.92, 0.05), (r * 0.6, 0.09), (1e-4, 0.1)], 7).scale(1, 1, r2.uniform(0.7, 1)).paint(STONE[int(r2.integers(4))], CLAY, 0.25, rng), u, w, 0.02, 0, r2.uniform(0, 6))
    # The lanterns on their brackets, each leaning in over the street.
    for i, c in enumerate(CHORES):
        q = c['at']
        u, w = q[0] * C + q[2] * S, q[2] * C - q[0] * S
        inward = np.array([math.sin(M['turn']), 0, -math.cos(M['turn'])]) * (1 if w > 0 else -1)
        head = q + inward * 0.62
        put(tube(smooth_path([q + (0, 0.62, 0), q + inward * 0.35 + (0, 0.86, 0), head + (0, 0.72, 0), head + (0, 0.56, 0)], 0.06), 0.035, 7, 0.5).paint('#33343a', IRON))
        put(tube(smooth_path([q + (0, 0.1, 0), q + inward * 0.2 + (0, 0.38, 0), q + inward * 0.42 + (0, 0.8, 0)], 0.08), 0.022, 6, 0.5).paint('#33343a', IRON))
        put(lathe([(0.24, 0.3), (0.31, 0.29), (0.3, 0.34), (0.16, 0.47), (0.05, 0.53), (0.04, 0.6), (1e-4, 0.61)], 6).paint('#3b3b40', IRON).move(*head))
        put(lathe([(1e-4, -0.33), (0.1, -0.32), (0.2, -0.27), (0.22, -0.22), (0.18, -0.2), (1e-4, -0.2)], 6).paint('#3b3b40', IRON).move(*head))
        for k in range(6):
            t = k / 6 * 2 * PI
            put(tube([head + (math.cos(t) * 0.2, -0.22, math.sin(t) * 0.2), head + (math.cos(t) * 0.27, 0.31, math.sin(t) * 0.27)], 0.017, 5, 0.6).paint('#8a6a3a', BRASS))
        moving[f'glass_{i}'] = lathe([(0.17, -0.2), (0.235, 0.29)], 6).paint('#ffd9a0', CLAY).move(*head)
        weed(q + (0.1, 0.3, 0), 0.7)
    # The organ on its two wheels, still being turned by nothing at all.
    box = [board(1.5, 0.06, 0.9, rng, chips=0.3).move(0, y, 0).paint('#8a3f36', WOOD, 0.05, rng) for y in (0.55, 1.42)]
    box += [board(1.5, 0.05, 0.84, rng, chips=0.3).turn('x', PI / 2).move(0, 0.98, s_ * 0.4).paint('#2f6a66', WOOD, 0.05, rng) for s_ in (-1, 1)]
    box += [board(0.84, 0.05, 0.8, rng, chips=0.3).turn('x', PI / 2).turn('y', PI / 2).move(s_ * 0.71, 0.98, 0).paint('#2f6a66', WOOD, 0.05, rng) for s_ in (-1, 1)]
    for s_ in (-1, 1):
        for i in range(9):
            tall = 0.34 + 0.3 * abs(i - 4) / 4
            box.append(lathe([(0.03, 0), (0.05, 0.08), (0.05, tall), (0.062, tall + 0.01), (0.04, tall), (0.04, 0.1), (1e-4, 0.1)], 10).move(-0.56 + i * 0.14, 0.62, s_ * 0.46).paint('#c39a48', BRASS, 0.1, rng))
        rim = more.ringed(0.42, 0.05, '#8a5a34', WOOD, 7, 26)
        spokes = [tube([(0, 0, 0), (math.cos(a) * 0.4, math.sin(a) * 0.4, 0)], 0.026, 6, 0.4).paint('#8a5a34', WOOD) for a in np.arange(8) * PI / 4]
        box.append(join(rim, *spokes).move(0.2, 0.42, s_ * 0.56))
        box.append(tube([(-0.7, 0.55, s_ * 0.3), (-0.75, 0.0, s_ * 0.34)], 0.04, 7, 0.4).paint('#6a4a30', WOOD))
        box.append(tube([(0.75, 0.62, s_ * 0.3), (1.5, 0.92, s_ * 0.27)], 0.035, 7, 0.5).paint('#6a4a30', WOOD))
    # A tin monkey on the lid, with its cap out.
    for q, r, colour in (((0, 1.62, 0), 0.15, '#6e4a34'), ((0, 1.86, 0.02), 0.12, '#7a553c'), ((0, 1.85, 0.1), 0.075, '#c79a74'), ((0.12, 1.9, 0), 0.045, '#c79a74'), ((-0.12, 1.9, 0), 0.045, '#c79a74')):
        box.append(more.ball(r, colour, CLAY).move(*q))
    box += [lathe([(0.1, 0), (0.09, 0.1), (1e-4, 0.11)], 12).paint('#b0382e', CLOTH).move(0, 1.94, 0.01), tube([(0.1, 1.68, 0.05), (0.24, 1.66, 0.16), (0.3, 1.74, 0.24)], 0.03, 6).paint('#6e4a34', CLAY), lathe([(1e-4, 0), (0.08, 0), (0.09, 0.05)], 10).paint('#b0382e', CLOTH).move(0.31, 1.75, 0.25)]
    organ = drab(join(*box))
    lie(organ, 0, 0, 0.06, 0.03, 0.3)
    axle = np.array([-0.78, 0.98, 0.0])
    hub = more.ball(0.01, '#000000', BRASS).move(*axle).turn('x', 0.03).turn('y', 0.3 - M['turn']).move(*at(0, 0, -0.06)).centres.mean(0)
    crank = join(tube([(0.1, 0, 0), (-0.12, 0, 0)], 0.028, 8, 0.4), tube([(-0.12, 0, 0), (-0.12, 0.3, 0)], 0.026, 8, 0.4)).paint('#b08a44', BRASS)
    moving['crank'] = join(crank, lathe([(1e-4, 0), (0.04, 0.02), (0.045, 0.12), (1e-4, 0.16)], 9).turn('z', PI / 2).paint('#8a3f36', WOOD).move(-0.12, 0.3, 0)).turn('x', 0.03).turn('y', 0.3 - M['turn'])
    # About her middle like the rest, so the game need not be told where its axle is.
    moving['hub'] = more.ball(0.05, '#b08a44', BRASS, 8).move(*hub)

    # --- what hung about the houses ---------------------------------------------------------------
    for i, h in enumerate(W['houses']):
        front = np.array([-math.sin(h['turn']), math.cos(h['turn'])])
        along_ = np.array([math.cos(h['turn']), math.sin(h['turn'])])
        base = np.array([h['u'], h['w']])
        put_on = lambda x, z: base + along_ * x + front * z
        # A sign on an arm: a boot, a fish, a mug, a pair of spectacles, a key, a loaf.
        q = put_on(h['wide'] / 2 - 0.4, h['deep'] / 2 + 0.05)
        up = h['tall'] - 0.5 - h['sunk'] + 0.35
        foot, out = at(*q, 0), at(*(q + front * 1.05), 0)
        foot[1] = out[1] = M['floor'] + up
        put(tube([foot, out], 0.032, 7, 0.5).paint('#33343a', IRON))
        plate = lathe([(1e-4, -0.03), (0.33, -0.03), (0.36, 0), (0.33, 0.03), (1e-4, 0.03)], 18).turn('x', PI / 2).scale(1, 1.1 if i % 2 else 0.8, 1).paint(['#b08a44', '#4f8f88', '#a5463a'][i % 3], WOOD, 0.1, rng)
        mark = [tube([(-0.12, 0.16, 0.05), (-0.12, -0.1, 0.05), (0.16, -0.13, 0.05)], 0.06, 7), lathe([(1e-4, -0.2), (0.09, -0.05), (0.07, 0.1), (0.12, 0.2)], 8).turn('z', 1.57).move(0, 0, 0.04), more.ringed(0.13, 0.035).move(0, 0, 0.05)][i % 3].paint('#e0cfa0', CLAY)
        sign = join(plate, mark, mark.copy().scale(1, 1, -1)).turn('z', 0.16 * (-1) ** i).turn('y', PI / 2 - h['turn'] - M['turn'])
        put(drab(sign).move(*((foot + out) / 2 * 0.3 + out * 0.7 - (0, 0.46, 0))))
        for k in (0.5, 0.85):
            c_ = foot + (out - foot) * k
            put(tube([c_, c_ - (0, 0.16, 0)], 0.012, 4).paint('#33343a', IRON))
        # Inside: a table that has slid downhill, stools, a bunk and a shelf.
        turn = -h['turn']
        for piece, x, z, sunk, tilt, spin in ((table(1.5, 0.8, 0.85), -0.8, -0.7, 0.1, 0.1, 0.3), (cask(0.3, 0.8), h['wide'] / 2 - 1.0, -h['deep'] / 2 + 0.7, 0.16, 0.12, 0), (cask(0.24, 0.5), 0.2, 0.3, 0.12, 1.45, 1.1)):
            q = put_on(x, z)
            if free(*q, 1.0):
                lie(drab(piece), *q, sunk + h['sunk'] * 0.4, tilt, turn + spin)
        # A flower box, which has never done better.
        q = put_on(-h['wide'] / 2 + 1.1, h['deep'] / 2 + 0.24)
        spot = at(*q, 0)
        spot[1] = M['floor'] + 1.1 - h['sunk'] * 0.5
        put(drab(it.box(1.1, 0.26, 0.3)).turn('y', turn - M['turn']).move(*spot))
        for k in range(7):
            p = spot + np.array([math.cos(h['turn'] + M['turn']), 0, math.sin(h['turn'] + M['turn'])]) * (k - 3) * 0.16
            tip = p + (rng.uniform(-0.1, 0.1), rng.uniform(0.5, 0.85), rng.uniform(-0.1, 0.1))
            put(tube([p + (0, 0.2, 0), (p + tip) / 2 + (0.03, 0.1, 0), tip], [0.018, 0.014, 0.01], 5).paint('#4f7a44', CLAY))
            put(more.ball(0.07, ['#e0705a', '#e0b04a', '#b8649a'][k % 3], CLAY, 9).scale(1, 0.6, 1).move(*tip))
        # A chimney, out of true.
        if h['roof'][1] or h['roof'][0]:
            x, z = (-h['wide'] / 2 + 0.7), (0.6 if h['roof'][0] else -0.6)
            q = put_on(x, z)
            foot = at(*q, 0)
            foot[1] = M['floor'] + h['tall'] + h['peak'] * 0.62 - h['sunk']
            for k in range(5):
                put(board(0.62, 0.26, 0.56, rng, step=0.6, radius=0.03, chips=0.9).paint(STONE[k % 4], CLAY, 0.12, rng).turn('y', rng.uniform(-0.08, 0.08) - M['turn'] + turn).move(*(foot + (k * 0.03, k * 0.27, 0))))
            put(lathe([(0.13, 0), (0.17, 0.05), (0.13, 0.12), (0.12, 0.5), (0.17, 0.56), (0.11, 0.56), (0.1, 0.1)], 12).paint('#a5603f', CLAY).turn('z', 0.12).move(*(foot + (0.14, 1.3, 0))))
    # Washing, which was out on the day.
    for (u0, w0, y0), (u1, w1, y1), n in (((-13.6, -7.9, 3.0), (-11.6, 8.8, 3.0), 5), ((1.8, -8.7, 2.6), (0.4, 9.8, 2.5), 6)):
        a, b = at(u0, w0, y0), at(u1, w1, y1)
        run = [a + (b - a) * t - (0, 0.9 * math.sin(t * PI), 0) for t in np.linspace(0, 1, 15)]
        put(tube(run, 0.014, 5).paint('#a8976c', CLOTH))
        for k in range(n):
            t = (k + 1) / (n + 1)
            q = a + (b - a) * t - (0, 0.9 * math.sin(t * PI), 0)
            cloth = more.garment(rng, ['#a5463a', '#d0c49a', '#4f7f8a', '#b08a44'][k % 4], stripes=['#e6dcc0', '#a5463a'] if k % 3 == 0 else None)
            size = np.ptp(cloth.co.reshape(-1, 3), axis=0).max()
            top = cloth.co[..., 1].max()
            put(cloth.move(0, -top, 0).scale(1.05 / size).turn('y', PI / 2 - M['turn'] + rng.uniform(-0.15, 0.15)).turn('x', rng.uniform(-0.12, 0.12)).move(*q))
    # Bunting from the inn to the chapel: there had been a wedding.
    for a, b in ((at(-9, -8.2, 3.7), at(6.5, -7.9, 3.2)), (at(-9.5, 8.6, 3.5), at(9, 9.2, 3.9)), (at(9, 9.2, 3.9), at(17, 2.6, 5.4)), (at(6.5, -7.9, 3.2), at(17, -2.6, 5.6))):
        run = [a + (b - a) * t - (0, 0.8 * math.sin(t * PI), 0) for t in np.linspace(0, 1, 15)]
        put(tube(run, 0.01, 4).paint('#a8976c', CLOTH))
        for t in np.arange(0.04, 0.97, 0.45 / np.linalg.norm(b - a)):
            if rng.random() < 0.18:
                continue
            q = a + (b - a) * t - (0, 0.8 * math.sin(t * PI), 0)
            d = (b - a) / np.linalg.norm(b - a) * 0.13
            tip = q - (0, 0.34, 0) + rng.uniform(-0.06, 0.06, 3)
            grid = np.array([[q - d, q + d], [tip - d * 0.02, tip + d * 0.02]])
            uv = np.array([[(0, 0), (0.26, 0)], [(0.12, 0.34), (0.14, 0.34)]])
            colour = ['#c4483a', '#d9a63e', '#3f8f8a', '#8f5a9a', '#d8d0b4'][int(rng.integers(5))]
            put(sheet(grid, uv).paint(colour, CLOTH, 0.1, rng), sheet(grid, uv, flip=True).paint(colour, CLOTH, 0.1, rng))
    # The chapel: pews, what is left of its beams, and its yard.
    for i, (u, w, turn, tilt) in enumerate(((23.6, -1.7, 1.5, 0.05), (25.2, -1.8, 1.7, 0.1), (26.8, -1.6, 1.45, -0.06), (31, -2.2, 0.8, 1.3))):
        pew = join(board(2, 0.07, 0.42, rng).move(0, 0.45, 0), board(2.05, 0.06, 0.5, rng).turn('x', PI / 2 - 0.15).move(0, 0.8, -0.24), *(board(0.5, 0.07, 0.8, rng).turn('x', PI / 2).turn('y', PI / 2).move(s_ * 0.98, 0.42, 0) for s_ in (-1, 1))).paint('#6b4c36', WOOD, 0.1, rng)
        lie(drab(pew), u, w, 0.08, tilt, turn)
    for i in range(16):
        u, w = 20.5 + (i % 6) * 2.4 + rng.uniform(-0.5, 0.5), (6.2 + (i // 6) * 2.3) * (1 if i < 12 else -1) + rng.uniform(-0.4, 0.4)
        if not free(u, w, 1.2):
            continue
        w0, h0 = rng.uniform(0.45, 0.7), rng.uniform(0.6, 1.05)
        stone = join(board(h0, 0.13, w0, rng, radius=0.03, step=0.4, chips=0.9).turn('x', PI / 2).turn('z', PI / 2).move(0, h0 / 2, 0), lathe([(1e-4, -0.065), (w0 / 2, -0.065), (w0 / 2, 0.065), (1e-4, 0.065)], 16).turn('x', PI / 2).move(0, h0, 0)).paint(STONE[i % 4], CLAY, 0.15, rng)
        lie(stone.turn('z', rng.uniform(-0.2, 0.2)), u, w, 0.15, rng.uniform(-0.25, 0.25), rng.uniform(-0.3, 0.3))
        grow(at(u, w, h0 * 0.9), (0, 1, 0), 0.8)
    # A cock on the spire that always points down the street.
    top = max((q['o']['y'] + 5.7 for q in W['walls'] if q['peak'] > 5), default=0)
    head = at(19 - 0.3, 0.6)
    head[1] = top + 0.1
    vane = join(tube([(0, -0.5, 0), (0, 0.6, 0)], 0.03, 6), tube([(-0.7, 0.3, 0), (0.7, 0.3, 0)], 0.022, 6), lathe([(1e-4, 0), (0.09, 0.02), (1e-4, 0.25)], 4).turn('z', -PI / 2).move(0.66, 0.3, 0), more.ball(0.2, '#c39a48', BRASS).scale(1.3, 1, 0.3).move(0, 0.75, 0), tube([(0.14, 0.8, 0), (0.24, 1.1, 0)], [0.09, 0.05], 7), tube([(-0.16, 0.8, 0), (-0.42, 1.02, 0), (-0.5, 0.86, 0)], [0.08, 0.07, 0.03], 7)).paint('#c39a48', BRASS)
    put(vane.turn('y', 0.5).turn('z', 0.12).move(*head))
    fill = 46
else:
    # --- the works ----------------------------------------------------------------------------------
    for i, g in enumerate(W['geysers']):
        # Each has built itself a cup of whatever it brings up, in rings.
        q = P({**g, 'y': 0})
        big = 1.45 if i == 4 else 1
        base = float(floor(q[0], q[2]))
        cup = lathe([(3.1 * big, -0.75), (2.7 * big, -0.28), (2.45 * big, -0.2), (2.15 * big, 0.02), (1.9 * big, 0.08), (1.62 * big, 0.36), (1.42 * big, 0.44), (1.2 * big, 0.72), (1.05 * big, 0.78), (0.82 * big, 0.62), (0.6 * big, 0.1), (0.45 * big, -0.8), (1e-4, -1.1)], 44, wear=np.zeros(13))

        def rough(p, i=i):
            a = np.arctan2(p[:, 2], p[:, 0])
            r = np.hypot(p[:, 0], p[:, 2])
            k = 1 + 0.13 * noise(np.cos(a) * 1.7 + np.sin(a) * 2.3 + r * 0.6, 60 + i) + 0.05 * noise(a * 5 + r * 3, 70 + i) * np.minimum(1, PI - np.abs(a))
            return np.column_stack([p[:, 0] * k, p[:, 1] + 0.1 * noise(np.cos(a) * 3 + r * 2, 80 + i), p[:, 2] * k])
        cup.warp(rough).paint('#b9a680', CLAY)
        r = np.hypot(cup.co[..., 0], cup.co[..., 2]) / big
        band = np.clip(0.5 + 0.5 * np.sin(r * 9 + noise(cup.co[..., 0] * 1.3 + cup.co[..., 2], 7) * 2), 0, 1)[..., None]
        cup.tint = rgb('#c9b68c') * band + rgb('#b0643a') * (1 - band)
        cup.tint = np.where((r < 0.9)[..., None], rgb('#e08a3c') * np.clip(r / 0.9, 0.1, 1)[..., None], cup.tint)
        # Its skirts go down with the ground, or they would bury what lies beside it.
        cup.warp(lambda p: np.column_stack([p[:, 0], p[:, 1] + np.array([(float(floor(q[0] + x, q[2] + z)) - base) * min(1, max(0, math.hypot(x, z) / big - 1.2) / 0.7) for x, z in p[:, [0, 2]]]), p[:, 2]]))
        put(cup.move(q[0], base, q[2]))
        EDGES.append([q + (math.cos(t) * 1.15 * big, base + 0.82, math.sin(t) * 1.15 * big) for t in np.linspace(0, 6.1, 26)])
        for k in range(11):  # And small chimneys about it.
            t, far = rng.uniform(0, 2 * PI), rng.uniform(2.9, 5.2) * big
            x, z = q[0] + math.cos(t) * far, q[2] + math.sin(t) * far
            u, w = x * C + z * S, z * C - x * S
            if not free(u, w, 1.0):
                continue
            tall, r_ = rng.uniform(0.3, 1.1), rng.uniform(0.09, 0.2)
            spire = lathe([(r_ * 1.7, -0.2), (r_ * 1.2, tall * 0.3), (r_ * 1.25, tall * 0.5), (r_ * 0.8, tall * 0.8), (r_ * 0.7, tall), (r_ * 0.4, tall), (r_ * 0.35, tall * 0.7), (1e-4, tall * 0.7)], 10).paint(['#8a5a40', '#b9a680', '#5a4a46'][k % 3], CLAY, 0.15, rng)
            lie(spire, u, w, 0.05, rng.uniform(-0.15, 0.15), rng.uniform(0, 6))
    # The valves: a bonnet on the end of each pipe, for the wheel to stand on, and a dial that has an opinion.
    for i, c in enumerate(CHORES):
        q = c['at']
        put(lathe([(0.36, -0.4), (0.36, -0.28), (0.26, -0.24), (0.2, -0.1), (0.24, -0.06), (0.24, 0), (0.1, 0.03), (1e-4, 0.03)], 14).paint('#6a4a3a', IRON).move(*q))
        for t in np.arange(8) * PI / 4:
            put(more.ball(0.04, '#8a7060', IRON, 6).move(*(q + (math.cos(t) * 0.31, -0.27, math.sin(t) * 0.31))))
        # A stand beside it, striped so that it is found again in a hurry.
        for k in range(5):
            put(tube([q + (0.75, -1.25 + k * 0.4, 0.2), q + (0.75, -0.85 + k * 0.4, 0.2)], 0.06, 8, 0.3).paint('#c9a23a' if k % 2 else '#2f2c30', IRON))
        put(more.ball(0.12, '#a5362a', IRON).move(*(q + (0.75, 0.85, 0.2))))
    moving['wheel'] = join(more.valve_wheel(0.44, '#b23a2a').turn('x', -PI / 2), tube([(0, 0, 0), (0, 0.3, 0)], 0.05, 8).paint('#a5803e', BRASS)).move(0, 0.06, 0)
    # The hammer. It has gone on by itself for thirty years.
    block = join(board(1.15, 0.9, 0.95, rng, radius=0.05, step=0.5).move(0, 0.75, 0).paint('#5a4d4a', IRON), board(0.85, 0.32, 0.75, rng, radius=0.04, step=0.5).move(0, 0.16, 0).paint('#8a7f78', IRON),
                 tube([(0, 1.1, 0), (0, 4.6, 0)], 0.13, 12, 0.2).paint('#b0a596', BRASS), *(board(0.16, 0.7, 0.3, rng).move(s_ * 0.62, 0.75, 0).paint('#8a6a3a', BRASS) for s_ in (-1, 1)))
    moving['hammer'] = block.turn('y', -M['turn'])
    lie(join(board(1.5, 0.45, 1.15, rng, radius=0.05, step=0.5).move(0, 0.2, 0).paint('#4f4340', IRON), board(1.05, 0.4, 0.85, rng, radius=0.05, step=0.5).move(0, 0.6, 0).paint('#7a706a', IRON)), 2, 3, 0.1)
    put(lathe([(0.42, 0), (0.42, 1.5), (0.46, 1.5), (0.46, 1.65), (0.2, 1.75), (1e-4, 1.75)], 20).paint('#6a4a3a', IRON).move(*at(2, 3, 6.6)))
    # A track, a truck that has left it, and what the shift put down.
    for s_ in (-0.45, 0.45):
        a = [at(-14 + t, 1.2 + math.sin(t * 0.25) * 1.4 + s_, 0.1) for t in np.arange(0, 13, 0.6)]
        put(tube(a, 0.045, 6, 0.6).paint('#6a4436', IRON))
    for t in np.arange(0, 13, 0.75):
        lie(board(1.4, 0.12, 0.22, rng, chips=0.9).paint(FRAME[int(rng.integers(3))], WOOD, 0.2, rng), -14 + t, 1.2 + math.sin(t * 0.25) * 1.4, -0.02, 0, PI / 2 + rng.uniform(-0.1, 0.1))
    truck = join(it.box(1.3, 0.8, 0.95).move(0, 0.3, 0), *(more.ringed(0.2, 0.05, '#4a3b36').move(x, 0.2, z) for x in (-0.4, 0.4) for z in (-0.5, 0.5)))
    lie(drab(truck), -4.6, 2.6, 0.1, 0.9, 0.5)
    lie(more.coal(rng, 1.5, 1.2, 0.35, 60), -4.4, 3.9, 0.05)
    for u, w, piece, tilt in ((-1, -3.6, 'box', 0.1), (0.2, -3.4, 'box', -0.2), (8.2, 3.2, 'cask', 1.45), (-8.6, -7.6, 'cask', 0.1), (-9.5, -7.4, 'cask', 0.05), (12.8, -5.6, 'box', 0.3), (-15.8, -9, 'cask', 1.5), (4.8, 10.6, 'box', 0.15)):
        if free(u, w, 0.9):
            lie(drab(it.box(0.8, 0.62, 0.65) if piece == 'box' else cask(0.33, 0.88)), u, w, 0.15, tilt, rng.uniform(0, 6))
    for u, w in ((-3.5, -2.6), (10.4, 1.8)):  # Picks, where they were dropped.
        pick = join(tube([(-0.5, 0, 0), (0.5, 0, 0)], 0.028, 7, 0.4).paint('#8a6a48', WOOD), tube(smooth_path([(0.42, 0, -0.35), (0.5, 0, 0), (0.42, 0, 0.35)], 0.06), 0.035, 6, 0.6).paint('#6a5a54', IRON))
        lie(pick, u, w, -0.06, 0.06, rng.uniform(0, 6))
    # The board at the gate: how many days it has been since the last one.
    a, b = at(-15.4, -2.8), at(-15.4, -0.2)
    for q in (a, b):
        put(timber(rng, q - (0, 0.4, 0), q + (0, 2.2, 0), 0.14, 0.14, FRAME[0]))
    for k in range(4):
        put(timber(rng, a + (0, 1.15 + k * 0.27, 0), b + (0, 1.15 + k * 0.27, 0), 0.25, 0.05, '#c9bd98' if k else '#a5362a'))
    put(more.ringed(0.2, 0.045, '#1f1a1c').turn('y', PI / 2 - M['turn']).move(*((a + b) / 2 + (-0.05, 1.5, 0))), more.ringed(0.2, 0.045, '#1f1a1c').turn('y', PI / 2 - M['turn']).move(*((a + b) / 2 + (0.05, 1.5, 0))))
    fill = 40

# --- what has come to rest all about ----------------------------------------------------------------

r3 = np.random.default_rng(77)
for i in range(fill * 3):
    a, far = r3.uniform(0, 2 * PI), 6 + 24 * r3.random() ** 0.7
    u, w = math.cos(a) * far * 1.1, math.sin(a) * far
    if not free(u, w, 1.0) or (NAME == 'sump' and abs(w) < 4 and u < 17) or (NAME == 'kettles' and min(math.dist(at(u, w)[[0, 2]], (g['x'] - M['x'], g['z'] - M['z'])) for g in W['geysers']) < 4):
        continue
    if i % 4 == 0:
        colour, wide = ('#6d5c46', 0.3) if NAME == 'sump' else ('#5f4438', 0.36)
        lie(board(r3.uniform(0.8, 2.6), 0.08, wide, rng, step=0.35, chips=0.9).paint(colour, WOOD if NAME == 'sump' else IRON, 0.2, rng).turn('z', r3.uniform(-0.15, 0.15)), u, w, 0.0, r3.uniform(-0.25, 0.25), r3.uniform(0, 6))
    elif i % 4 == 1:
        r = r3.uniform(0.15, 0.4)
        lie(more.ball(r, STONE[i % 4] if NAME == 'sump' else '#6a5a50', CLAY, 9).scale(1, 0.65, r3.uniform(0.7, 1.1)), u, w, -r * 0.25, 0, r3.uniform(0, 6))
    else:
        grow(at(u, w, 0.03), (0, 1, 0), 1.2)
for line in EDGES:
    for q in line[::3]:
        if not buried(q, 0) and rng.random() < 0.4:
            weed(q, rng.uniform(0.4, 1.3))
        if not buried(q, 0) and rng.random() < 0.12:
            grow(q, (0, 1, 0), 1.0)

# --- bright things along the edges --------------------------------------------------------------------

life = []
ends = ('#2fe6d8', '#7a6cff') if NAME == 'sump' else ('#ffb04a', '#ff5a7a')
for line in EDGES:
    if len(line) < 3:
        continue
    run = noise(np.arange(len(line)) * 0.16 + rng.uniform(0, 99), 3)
    hue = rng.random()
    for i, q in enumerate(line):
        if run[i] < -0.05 or rng.random() < 0.25 or buried(q, 0):
            continue
        r = rng.uniform(0.014, 0.032) * (0.8 + run[i])
        bud = lathe([(1e-4, -r), (r, 0), (1e-4, r)], 5).move(*(q + rng.uniform(-0.08, 0.08, 3)))
        t = np.clip(hue + rng.uniform(-0.25, 0.25), 0, 1)
        bud.paint(rgb(ends[0]) * (1 - t) + rgb(ends[1]) * t, CLAY)
        bud.wear[:] = (i * 0.045) % 1
        life.append(bud)

ruin = join(it.parts)
g_ = np.arange(SAND.shape[0], dtype=float) - FAR
G = np.stack(np.meshgrid(g_, g_, indexing='ij'), -1)
sand = sheet(np.stack([G[..., 0], SAND, G[..., 1]], -1), G, flip=True)
if sand.flat_normals[:, 1].mean() < 0:
    sand = sheet(np.stack([G[..., 0], SAND, G[..., 1]], -1), G)
sky = bake.open_sky(join(ruin, sand), 1.8, 32)[:len(ruin)]
ruin.tint *= (0.26 + 0.74 * sky ** 0.8)[..., None]
# Silt on whatever faces up, and years of green on the rest. The Kettles go to rust instead.
up = np.clip(ruin.normals()[..., 1], 0, 1)[..., None] ** 2
speck = np.clip(0.5 + 0.6 * noise(ruin.co[..., 0] * 3.1 + ruin.co[..., 2] * 4.3, 6), 0, 1)[..., None]
dull = (ruin.mat[:, 2] < 0.5)[:, None, None]
ruin.tint += (rgb('#8f9384' if NAME == 'sump' else '#a08a6c') * (0.35 + 0.65 * sky[..., None]) - ruin.tint) * up * speck * 0.35 * dull
patch = np.clip(noise(ruin.co[..., 0] * 0.9 + ruin.co[..., 1] * 1.3, 11) + 0.1, 0, 1)[..., None]
ruin.tint += (ruin.tint.mean(-1, keepdims=True) * rgb('#7fb597' if NAME == 'sump' else '#c98a5a') * 2.2 - ruin.tint) * patch * 0.4 * dull
seen = (sky.max(1) > 0.02) | (np.linalg.norm(ruin.co - np.roll(ruin.co, 1, axis=1), axis=2).max(1) > 0.3)
ruin.keep(seen)
print('public/ quads', len(ruin))
write_glb(f'public/models/{NAME}.glb', {{'sump': 'village', 'kettles': 'works'}[NAME]: ruin, **moving, 'life': join(life)})
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    y = M['floor']
    lamps = [('AREA', (4, y + 26, 10), (0.8, 1, 0.95), 9000, 14, (0, y, 0)), ('AREA', (-30, y + 12, 26), (0.5, 0.65, 1), 6000, 14, (0, y, 0))]
    sand.paint('#8a8a6c' if NAME == 'sump' else '#8a7458', CLAY)
    shown = [ruin, sand]
    if NAME == 'sump':
        shown += [moving[f'glass_{i}'] for i in range(4)] + [moving['crank'].copy().move(*hub), moving['hub']]
        views = {'street': (at(-24, 1.5, 3), at(10, 0, 2.5)), 'chapel': (at(12, 11, 6), at(23, 0, 3.5)), 'above': (at(-12, 26, 22), at(2, 0, 1)), 'organ': (at(-3.5, 2.6, 1.8), at(0, 0, 1))}
    else:
        shown += [moving['wheel'].copy().move(*c['at']) for c in CHORES] + [moving['hammer'].copy().move(*at(2, 3, 1.6))]
        views = {'works': (at(-12, 14, 7), at(1, -2, 2.5)), 'above': (at(4, 34, 24), at(2, -2, 0)), 'valve': (at(-10, 3, 2.4), at(-14, 6.6, 0.8)), 'hammer': (at(9, 9, 3), at(2, 0, 2.6))}
    for name, (eye, target) in views.items():
        stage.picture(f"{os.environ['GROTWORKS_LOOK']}/{NAME}-{name}.png", shown, eye, target, 28, (900, 560), 8, lamps)
