"""
The wreck in the race: public/models/wreckage.glb, a goblin merchantman's bones, about her own middle in the world's
directions. Her timbers follow the bones and boards of src/sim/shallows.ts, which divers bump into. Whatever else is here
is too small or too soft to bump into.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.hull import aged
from grot.outdoor import board, sweep, timber
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, join, lathe, noise, rgb, rope, sheet, smooth_path, tube

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    W = json.load(f)['wreck']
rng = np.random.default_rng(2210)
MID = np.array([W['x'], 0, W['z']])
P = lambda q: np.array([q['x'], q['y'], q['z']]) - MID
SAND = np.array(W['sand'])
OLD = ['#6b5f4d', '#57604f', '#75664f', '#4a5a52', '#665146']
FRAME = ['#54493e', '#5e5143', '#4a453d']
parts = []


def put(*s):
    parts.extend(s)


def floor(x, z):
    """How high the sand is."""
    a, b = np.clip(x + 24, 0, 47.999), np.clip(z + 24, 0, 47.999)
    i, k = int(a), int(b)
    s, t = a - i, b - k
    return float((SAND[i, k] * (1 - s) + SAND[i + 1, k] * s) * (1 - t) + (SAND[i, k + 1] * (1 - s) + SAND[i + 1, k + 1] * s) * t)


FOOT = floor(0, 0)
_r, _h = W['roll'], W['heading']


def on(u, v, w):
    """A place on her, as onWreck in shallows.ts: towards her bow, up from her keel, and to starboard."""
    y, a = v * math.cos(_r) - w * math.sin(_r), v * math.sin(_r) + w * math.cos(_r)
    return np.array([u * math.cos(_h) - a * math.sin(_h), FOOT + y, u * math.sin(_h) + a * math.cos(_h)])


def facing(s, at, n, up=(0, 1, 0)):
    """Stand a thing made facing +Z at a place, facing `n`."""
    n = np.asarray(n, float) / np.linalg.norm(n)
    side = np.cross(up, n)
    if np.linalg.norm(side) < 1e-3:
        side = np.array([1.0, 0, 0])
    side /= np.linalg.norm(side)
    frame = np.stack([side, np.cross(n, side), n])
    return s.warp(lambda q: q @ frame + at)


def splinters(at, along, thick, count=5):
    """What is left where a timber has snapped."""
    along = along / np.linalg.norm(along)
    a = np.cross(along, (0.3, 1, 0.2))
    a /= np.linalg.norm(a)
    b = np.cross(along, a)
    for _ in range(count):
        off = a * rng.uniform(-1, 1) * thick * 0.36 + b * rng.uniform(-1, 1) * thick * 0.36
        long = rng.uniform(0.12, 0.42)
        lean = a * rng.uniform(-0.12, 0.12) + b * rng.uniform(-0.12, 0.12)
        put(tube([at + off - along * 0.08, at + off + along * long * 0.6 + lean * 0.4, at + off + (along + lean) * long], [thick * 0.17, thick * 0.11, 0.004], 5, 0.6).paint('#8d7a5c', WOOD, 0.2, rng))


def weed(at, long, out=(0, 0, 0), wide=0.03):
    """A ribbon hanging from something, stirred by the swell."""
    t = np.linspace(0, 1, 7)
    a = rng.uniform(0, 2 * PI)
    way = np.array([math.cos(a), 0, math.sin(a)])
    line = np.asarray(at) + np.outer(t, np.array([0.2, -1, 0.12]) * long + np.asarray(out) * long) + np.outer(np.sin(t * 5 + a) * 0.07 * long, way)
    side = np.cross(way, (0, 1, 0)) * wide * 0.5
    k = np.sin(np.clip(t * 1.1, 0, 1) * PI) ** 0.5 + 0.12
    grid = np.stack([line - np.outer(k, side), line + np.outer(k, side)], 1)
    uv = np.stack([np.column_stack([t * long, np.full(7, s)]) for s in (0, wide)], 1)
    colour = ['#4d6b34', '#6a7a36', '#3a5a40', '#7a6a34'][int(rng.integers(4))]
    put(sheet(grid, uv, 0.3).paint(colour, CLOTH, 0.2, rng), sheet(grid, uv, 0.3, flip=True).paint(colour, CLOTH, 0.2, rng))


def grow(at, n, size=1.0):
    """Whatever has settled on a timber here."""
    luck = rng.random()
    if luck < 0.5:
        put(facing(more.barnacles(rng, 0.45, 0.36, 4).scale(rng.uniform(1.8, 2.8) * size), at, n))
    elif luck < 0.68:  # An anemone.
        r, colour = rng.uniform(0.05, 0.09) * size, ['#c8605a', '#d98a4a', '#a85a92'][int(rng.integers(3))]
        bits = [lathe([(r, 0), (r * 0.8, r * 0.9), (1e-4, r)], 9).turn('x', PI / 2).paint(colour, CLAY, 0.1, rng)]
        for i in range(11):
            a = i * 2.4
            k = r * (0.35 + 0.5 * (i / 11))
            tip = np.array([math.cos(a) * k * 2.3, math.sin(a) * k * 2.3, r * rng.uniform(1.7, 2.4)])
            bits.append(tube([(math.cos(a) * k, math.sin(a) * k, r * 0.9), tip * (0.8, 0.8, 0.85), tip], [r * 0.16, r * 0.13, r * 0.07], 4).paint('#ecc39a', CLAY))
        put(facing(join(bits), at, n))
    elif luck < 0.84:  # A starfish.
        r = rng.uniform(0.09, 0.16) * size
        arms = [tube([(0, 0, 0.012), (math.cos(a) * r * 0.55, math.sin(a) * r * 0.55, 0.016), (math.cos(a + 0.12) * r, math.sin(a + 0.12) * r, 0.006)], [r * 0.24, r * 0.17, r * 0.05], 6, 0.4) for a in np.arange(5) * 2 * PI / 5 + rng.uniform(0, 1)]
        put(facing(join(arms).paint(['#d2683a', '#c9a04a', '#b04a52'][int(rng.integers(3))], CLAY), at, n))
    else:  # Sponge, in pipes.
        bits = []
        for i in range(4):
            r, long = rng.uniform(0.03, 0.055) * size, rng.uniform(0.14, 0.34) * size
            bits.append(lathe([(r * 0.7, 0), (r, long * 0.6), (r * 1.1, long), (r * 0.75, long * 1.01), (r * 0.6, long * 0.7), (1e-4, long * 0.6)], 8).turn('x', PI / 2 + rng.uniform(-0.3, 0.3)).move(rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), 0))
        put(facing(join(bits).paint(['#b8794a', '#8a5a80', '#c2a24e'][int(rng.integers(3))], CLAY, 0.1, rng), at, n))


# --- her bones -------------------------------------------------------------------------------------

BONES = [(P(b['a']), P(b['b']), b['r']) for b in W['bones']]
spine, ribs, spars = BONES[:3], BONES[3:-2], BONES[-2:]
inside = on(0, 3, 0)

for a, b, r in spine:
    put(timber(rng, a, b, r * 1.75, r * 1.6, '#4c4238', vary=0.05))
    for k in np.linspace(0.12, 0.88, 5):  # Straps, where she was pieced together.
        at = a + (b - a) * k
        d = (b - a) / np.linalg.norm(b - a)
        put(timber(rng, at - d * 0.05, at + d * 0.05, r * 1.84, r * 1.69, '#3a3338', IRON, 0.05))
splinters(spine[1][1], spine[1][1] - spine[1][0], 0.4, 6)
splinters(spine[2][1], spine[2][1] - spine[2][0], 0.36, 6)

for i in range(0, len(ribs), 4):
    line = np.array([ribs[i][0], *[b for _, b, _ in ribs[i:i + 4]]])
    s = sweep(rng, line, 0.32, 0.25, FRAME[(i // 4) % 3], step=0.3)
    # Eaten thinner towards the top.
    high = np.linalg.norm(line[-1] - line[0])
    middle = smooth_path(line, 0.1)

    def thin(p):
        d = ((p[:, None] - middle[None]) ** 2).sum(2)
        k = d.argmin(1)
        t = k / len(middle)
        return middle[k] + (p - middle[k]) * (1.08 - 0.42 * t ** 2 + 0.07 * noise(t * 17 + i, i))[:, None]
    put(s.warp(thin))
    splinters(line[-1], line[-1] - line[-2], 0.24)
    for _ in range(3):
        k = rng.uniform(0.25, 1)
        at = middle[int(k * (len(middle) - 1))]
        n = inside - at if rng.random() < 0.4 else at - inside
        n = n - (line[-1] - line[0]) * (n @ (line[-1] - line[0])) / high ** 2
        grow(at + n / np.linalg.norm(n) * 0.13, n)
    for _ in range(4):
        weed(middle[int(rng.uniform(0.4, 1) * (len(middle) - 1))], rng.uniform(0.3, 0.9))

for bi, b in enumerate(W['boards']):
    vec = lambda q: np.array([q['x'], q['y'], q['z']])
    at, u, v = P(b['at']), vec(b['u']), vec(b['v'])
    deck = bi == 18 or (np.linalg.norm(v) > 2)
    n = np.cross(u, v)
    n /= np.linalg.norm(n)
    if (at - inside) @ n < 0:
        n = -n
    wide = 2 * np.linalg.norm(v)
    count = max(2, round(wide / 0.34))
    for i in range(count):
        if rng.random() < 0.07:
            continue
        lost = rng.uniform(0.05, 0.32) if rng.random() < 0.35 else 0
        end = 1 if rng.random() < 0.5 else -1
        long = 2 * np.linalg.norm(u) * (1 - lost) + 0.14
        mid = at + v * (((i + 0.5) / count) * 2 - 1) - u * lost * end + n * rng.uniform(-0.02, 0.03)
        x = u / np.linalg.norm(u) + v / np.linalg.norm(v) * rng.uniform(-0.025, 0.025)
        x /= np.linalg.norm(x)
        frame = np.stack([x, n, np.cross(x, n)])
        s = board(long, 0.085, wide / count - rng.uniform(0.008, 0.03), rng, step=0.3, rough=0.012, bow=0.015, chips=0.9, radius=0.016, wear_width=0.03)
        for e in (-1, 1):
            for z in (-0.08, 0.08):
                s = join(s, lathe([(0.018, 0), (1e-4, 0.014)], 5).paint('#5a3426', IRON).move(e * (long / 2 - 0.12), 0.042, z))
        colour = OLD[int(rng.integers(5))]
        high = mid[1] - FOOT
        if not deck and 3.0 < high < 3.9 and rng.random() < 0.7:  # A band of paint that somebody was once proud of.
            colour = ['#8a4438', '#93503c', '#a07a3e'][int(rng.integers(3))]
        wood = s.mat[:, 0] < 0.5
        s.tint[wood] = rgb(colour) * (1 + rng.uniform(-0.18, 0.18))
        put(s.warp(lambda q: q @ frame + mid))
        if lost:
            splinters(mid + x * end * (1 if x @ u > 0 else -1) * long / 2, x * end, 0.13, 3)
        if rng.random() < 0.55:
            grow(mid + x * rng.uniform(-0.4, 0.4) * long + n * 0.05, n)
        if rng.random() < 0.5:
            weed(mid - n * 0.02 + x * rng.uniform(-0.4, 0.4) * long, rng.uniform(0.25, 0.8))

# The mast's stump and the mast, which fell over her side, with what is left of the rigging.
for k, (a, b, r) in enumerate(spars):
    long = np.linalg.norm(b - a)
    d = (b - a) / long
    side = np.cross(d, (0, 1, 0)) if abs(d[1]) < 0.9 else np.array([1.0, 0, 0])
    side /= np.linalg.norm(side)
    frame = np.stack([side, d, np.cross(side, d)])
    ys = np.linspace(0, long, int(long / 0.4) + 2)
    pole = lathe([(r * (1 - 0.28 * y / long) * (1 + 0.04 * noise(y * 3, k)), y) for y in ys] + [(1e-4, long)], 14, wear=[*(0.12 + 0.12 * noise(ys * 2, 5)), 0])
    pole.uv = pole.uv[..., ::-1]
    bits = [pole.paint('#75614a', WOOD)]
    for y in np.arange(0.5, long - 0.2, 1.5):
        rr = r * (1 - 0.28 * y / long)
        bits.append(lathe([(rr, y - 0.06), (rr + 0.022, y - 0.05), (rr + 0.022, y + 0.05), (rr, y + 0.06)], 14, wear=[0, 0.7, 0.7, 0]).paint('#4a3a36', IRON))
    put(join(bits).warp(lambda q: q @ frame + a))
    splinters(b if not k else a, d if not k else -d, r * 1.7, 9)
    for _ in range(9 if k else 4):
        t, w = rng.uniform(0.1, 0.95), rng.uniform(0, 2 * PI)
        n = side * math.cos(w) + frame[2] * math.sin(w)
        if n[1] > -0.3:
            grow(a + d * long * t + n * r * (1 - 0.28 * t), n)
        weed(a + d * long * rng.uniform(0.1, 0.95) - (0, r * 0.6, 0), rng.uniform(0.3, 1.0))
fa, fb, fr = spars[1]
fallen = lambda t: fa + (fb - fa) * t
# Her sail is still laced to it, and lies along the sand in rags.
yard = (fb - fa) / np.linalg.norm(fb - fa)
drift = np.cross(yard, (0, 1, 0))
if drift @ (on(-6, 0, -9) - on(2, 0, -9)) < 0:
    drift = -drift
seams = np.linspace(0.38, 0.93, 11)
for k, (s0, s1) in enumerate(zip(seams, seams[1:])):  # It has parted along its seams, and every strip has frayed to its own length.
    m, long = 15, rng.uniform(0.35, 1.0) if k % 3 else rng.uniform(0.85, 1.0)
    grid = np.zeros((4, m, 3))
    for j in range(m):
        t = j / (m - 1) * long
        gone = np.clip((j / (m - 1) - 0.55) / 0.45, 0, 1)
        lo, hi = 0.06 + 0.36 * gone * rng.uniform(0.3, 1), 0.94 - 0.36 * gone * rng.uniform(0.3, 1)
        for i, f in enumerate(np.linspace(lo, hi, 4)):
            e = s0 + (s1 - s0) * f
            q = fallen(e) + drift * (0.1 + 3.3 * t + 0.12 * math.sin(k * 2.1 + t * 4))
            q[1] = max(floor(q[0], q[2]) + 0.06 + 0.07 * (1 + math.sin(e * 90 + t * 5)) * t, fallen(e)[1] + 0.12 - 2.6 * t - 0.5 * t ** 2 + 0.05 * math.sin(f * 6 + k))
            grid[i, j] = q
    uv = np.stack(np.meshgrid(np.linspace(0, 0.6, 4), np.linspace(0, 3.4, m), indexing='ij'), -1)
    for f in (False, True):
        put(sheet(grid, uv, 0.25, flip=f).paint('#9a9072' if k != 4 else '#8a5a44', CLOTH, 0.1, rng).shade(lambda q: 0.85 + 0.25 * noise(q[:, 0] * 2 + q[:, 2] * 3, 4)))
for t in np.linspace(0.4, 0.92, 10):
    c = fallen(t)
    ring = np.linspace(0, 2 * PI, 11)
    up_ = np.cross(drift, yard)
    put(tube(c + np.outer(np.cos(ring), drift) * 0.25 + np.outer(np.sin(ring), up_) * 0.25, 0.022, 5, 0.2, caps=False).paint('#8f7a52', ROPE))
for t, (u, v, w) in ((0.12, (3.4, 3.9, -3.2)), (0.3, (-1.4, 3.3, -3.3)), (0.5, (5.4, 2.6, -3.5)), (0.72, (-4, 3.6, -3.4))):
    a, b = fallen(t), on(u, v, w)
    low = (a + b) / 2 - (0, 0.8, 0)
    low[1] = max(low[1], floor(low[0], low[2]) + 0.05)
    put(rope([a, low, b], 0.03, '#7b6f55', step=2.4))
    for k in (0.3, 0.5, 0.7):
        weed((a * (1 - k) + b * k) - (0, 0.8 * 4 * k * (1 - k), 0), rng.uniform(0.2, 0.55))

# --- what fell out of her --------------------------------------------------------------------------

LOOT = np.array(W['loot'])


def cask(r, h):
    """A barrel from a tenth of what those aboard are made of."""
    ys = np.linspace(0, h, 9)
    side = r * (0.8 + 0.2 * np.sin(ys / h * PI))
    body = lathe([*zip(side, ys), (side[-1] - 0.03, h), (side[-1] - 0.035, h - 0.04), (1e-4, h - 0.04)], 16).paint('#7a5f42', WOOD).shade(lambda p: 0.8 + 0.4 * (np.floor(np.arctan2(p[:, 0], p[:, 2]) * 8 / PI) % 2))
    body.uv = body.uv[..., ::-1]
    hoops = [lathe([(np.interp(y, ys, side) + d, y + e) for d, e in ((0, -0.03), (0.01, -0.025), (0.01, 0.025), (0, 0.03))], 16, wear=[0, 0.7, 0.7, 0]).paint('#4a3a36', IRON) for y in (0.1 * h, 0.32 * h, 0.68 * h, 0.9 * h)]
    return join(body, hoops)


def box_(w, h, d):
    bits = [board(w, 0.04, h / 3 - 0.01, rng, step=0.3, chips=0.8).turn('x', PI / 2).turn('y', t).move(math.sin(t) * d / 2, (i + 0.5) * h / 3, math.cos(t) * d / 2).paint('#75604a', WOOD, 0.2, rng) for i in range(3) for t in (0, PI)]
    bits += [board(d, 0.04, h / 3 - 0.01, rng, step=0.3, chips=0.8).turn('x', PI / 2).turn('y', PI / 2).move(s_ * w / 2, (i + 0.5) * h / 3, 0).paint('#6b5842', WOOD, 0.2, rng) for i in range(3) for s_ in (-1, 1)]
    bits += [timber(rng, (a * w / 2, 0, c * d / 2), (a * w / 2, h + 0.02, c * d / 2), 0.08, 0.08, '#5c4b39') for a in (-1, 1) for c in (-1, 1)]
    return join(bits)


def lie(s, x, z, sunk, tilt=0.0, turn=0.0):
    put(s.turn('x', tilt).turn('y', turn).move(x, floor(x, z) - sunk, z))


def clear(x, z, near):
    return np.hypot(LOOT[:, 0] - x, LOOT[:, 1] - z).min() > near


def spot(u, w):
    q = on(u, 0, w)
    return q[0], q[2]


r2 = np.random.default_rng(8)
for (u, w), what, sunk, tilt in (((-5.2, 5.6), 'cask', 0.26, 1.45), ((-6.1, 6.4), 'cask', 0.36, 0.5), ((-1.2, 5.9), 'crate', 0.22, 0.3), ((8.3, 5.0), 'cask', 0.3, 1.2), ((10.4, -4.4), 'crate', 0.28, -0.4), ((-11.8, -5.1), 'cask', 0.24, 1.6), ((4.6, -6.2), 'crate', 0.3, 0.22)):
    x, z = spot(u, w)
    if not clear(x, z, 0.9):
        continue
    s = cask(0.29, 0.78) if what == 'cask' else box_(0.6, 0.5, 0.55)
    s.tint = s.tint * np.array([0.62, 0.74, 0.66])
    lie(s, x, z, sunk, tilt, r2.uniform(0, 6))
for i in range(70):  # Shot, bottles, crocks, ballast and broken boards.
    u, w = rng.uniform(-13, 12), rng.uniform(-9, 9)
    x, z = spot(u, w)
    if not clear(x, z, 0.8):
        continue
    kind = i % 7
    if kind < 2:
        s = more.ball(rng.uniform(0.07, 0.1), '#4a3c38', IRON, 9)
        lie(s, x, z, -0.03)
    elif kind == 2:
        s = lathe([(1e-4, 0), (0.05, 0), (0.055, 0.02), (0.055, 0.17), (0.02, 0.23), (0.02, 0.3), (1e-4, 0.3)], 9).paint(['#3f6a4a', '#4a6a72'][i % 2], (0, 0.2, 1))
        lie(s, x, z, 0.05, 1.3, rng.uniform(0, 6))
    elif kind == 3:
        r = rng.uniform(0.1, 0.16)
        lie(lathe([(r * 0.6, 0), (r, r * 0.8), (r * 0.8, r * 1.7), (r * 0.5, r * 1.9), (r * 0.55, r * 2.1), (r * 0.4, r * 2.1), (r * 0.36, r * 1.7), (1e-4, r)], 12).paint('#9a6a4c', CLAY, 0.15, rng), x, z, r * 0.8, rng.uniform(0.6, 1.5), rng.uniform(0, 6))
    else:
        s = board(rng.uniform(0.6, 2.0), 0.07, rng.uniform(0.16, 0.3), rng, step=0.3, rough=0.012, chips=0.9).paint(OLD[int(rng.integers(5))], WOOD, 0.2, rng)
        lie(s.turn('z', rng.uniform(-0.14, 0.14)), x, z, 0.0, rng.uniform(-0.2, 0.2), rng.uniform(0, 6))
        if rng.random() < 0.5:
            grow(np.array([x, floor(x, z) + 0.04, z]), (0, 1, 0), 0.9)
# Her wheel, leaning where the cabin was, and an anchor that did not help.
wheel = kit.wheel(np.random.default_rng(4), 0.55)
wheel.tint = wheel.tint * np.array([0.6, 0.72, 0.64])
q = on(-8.6, 3.75, 0.7)
put(wheel.turn('x', -1.2).turn('y', 0.8).move(*(q + (0, 0.16, 0))))
x, z = spot(12.6, 4.2)
hook = join(tube([(0, 0, 0), (0, 1.9, 0)], 0.075, 9, 0.4), tube(smooth_path([(-0.75, 0.5, 0), (-0.5, 0.12, 0), (0, -0.05, 0), (0.5, 0.12, 0), (0.75, 0.5, 0)], 0.08), 0.08, 8, 0.4), kit.ring(0.16, 0.035, 7, 16).turn('x', PI / 2).move(0, 2.05, 0)).paint('#4f3b34', IRON)
lie(join(hook, tube([(0, 1.65, -0.8), (0, 1.65, 0.8)], 0.07, 8, 0.3).paint('#5c4d3c', WOOD)), x, z, 0.35, 0.9, 1.2)
top = np.array([x, floor(x, z), z])
put(more.chain(top + (0.4, 0.05, 1.5), np.array([*(q := on(10.6, 2.2, 0.4))]), 0.075, '#4f3b34'))

wreck = join(parts)
# The sand is there while shade is worked out, and then is not.
G = np.stack(np.meshgrid(np.arange(49) - 24.0, np.arange(49) - 24.0, indexing='ij'), -1)
sand = sheet(np.stack([G[..., 0], SAND, G[..., 1]], -1), G, flip=True)
if sand.flat_normals[:, 1].mean() < 0:
    sand = sheet(np.stack([G[..., 0], SAND, G[..., 1]], -1), G)
sky = bake.open_sky(join(wreck, sand), 1.4, 32)[:len(wreck)]
wreck.tint *= (0.28 + 0.72 * sky ** 0.8)[..., None]
# Silt lies on whatever faces up, and everything has gone a little green.
up = np.clip(wreck.normals()[..., 1], 0, 1)[..., None] ** 2
speck = np.clip(0.5 + 0.6 * noise(wreck.co[..., 0] * 3.1 + wreck.co[..., 2] * 4.3, 6), 0, 1)[..., None]
dull = (wreck.mat[:, 2] < 0.5)[:, None, None]
wreck.tint += (rgb('#8f9a7c') * (0.35 + 0.65 * sky[..., None]) - wreck.tint) * up * speck * 0.42 * dull
seen = (sky.max(1) > 0.02) | (np.linalg.norm(wreck.co - np.roll(wreck.co, 1, axis=1), axis=2).max(1) > 0.3)
wreck.keep(seen)
write_glb('public/models/wreckage.glb', {'wreck': wreck})
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    lamps = [('AREA', (4, 14, 6), (0.75, 1, 0.95), 4500, 12, (0, FOOT, 0)), ('AREA', (-18, 6, -16), (0.4, 0.6, 1), 1800, 12, (0, FOOT, 0))]
    sand.paint('#8a8a6c', CLAY)
    y = FOOT
    for name, eye, target in (('side', (-3, y + 6.5, -19), (0, y + 1.5, 0)), ('stern', (-17, y + 4, 6), (-5, y + 2, 0))):
        stage.picture(f"{os.environ['GROTWORKS_LOOK']}/wreck-{name}.png", [wreck, sand], eye, target, 30, (1200, 750), 20, lamps)
