"""
What the sailing wing of the dock has collected: public/models/wing.glb, about WING.x along the quay and in its own
directions, with the quay's boards at y = 0. `wing` is all of it, and `glow` the bulbs. Whatever is big enough to
bump into has a box in src/sim/dock.ts.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.outdoor import board, sweep, timber
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, join, lathe, noise, prism, rgb, rope, sheet, smooth_path, tube

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    W = json.load(f)['wing']
rng = np.random.default_rng(4107)
BACK, FRONT = -3.4, 3.4
HEMP, BLACK, CANVAS = '#a58a5c', '#33323a', '#c2b28c'
LUCKY = ['#b8432c', '#d6b24a', '#3f7f78', '#c9bfa4', '#6b4a7e', '#6c8f3e']
parts, lit = [], []
at = lambda x: x - W['x']  # A place along the quay.


def put(s, x, y=0.0, z=0.0, turn=0.0):
    parts.append(s.turn('y', turn).move(at(x), y, z))


def trestle(high, wide):
    legs = [timber(rng, (s * 0.16, 0, z), (0, high, z * 0.9), 0.07, 0.06, '#6b5642') for s in (-1, 1) for z in (-wide / 2, wide / 2)]
    return join(legs, timber(rng, (0, high, -wide / 2 - 0.08), (0, high, wide / 2 + 0.08), 0.08, 0.1, '#7d6246'), timber(rng, (0.09, high * 0.42, -wide / 2), (0.09, high * 0.42, wide / 2), 0.06, 0.04, '#6b5642'))


# --- nets, floats and pots ---------------------------------------------------------------------------

def pot(wide=0.62, high=0.4):
    """A crab pot: hoops on a board, with netting over, and a way in."""
    a = np.linspace(0, PI, 13)
    arch = lambda x, k=1.0: np.column_stack([np.full(13, x), np.sin(a) ** 0.8 * high * k + 0.05, np.cos(a) * 0.25 * k])
    bits = [board(wide, 0.03, 0.16, rng, chips=0.9).move(0, 0.03, z).paint('#7a6144', WOOD, 0.2, rng) for z in (-0.17, 0, 0.17)]
    for x in (-wide / 2 + 0.03, 0, wide / 2 - 0.03):
        bits.append(tube(arch(x), 0.016, 6, 0.4).paint('#8a6a42', WOOD))
    n = 11
    for k in range(-6, n, 1):
        for way in (1, -1):
            line = []
            for j in range(13):
                i = k + j if way > 0 else k + 12 - j
                if 0 <= i <= n:
                    line.append((-wide / 2 + 0.03 + i / n * (wide - 0.06), math.sin(a[j]) ** 0.8 * high * 0.985 + 0.05, math.cos(a[j]) * 0.246))
            if len(line) > 1:
                bits.append(tube(np.array(line), 0.005, 4, 0, caps=False).paint('#3f7f78', ROPE))
    bits.append(kit.ring(0.09, 0.013, 5, 14).turn('z', PI / 2).paint(HEMP, ROPE).move(wide / 2 - 0.02, 0.22, 0))
    return join(bits)


for x, y, z, turn in ((209.45, 0, -2.95, 0.05), (210.2, 0, -2.9, -0.08), (209.8, 0.45, -2.95, 0.2), (210.95, 0, -2.98, 0.12)):
    put(pot(), x, y, z, turn)
# The net, hung up to dry along the wall, and glass floats strung with it.
wall = more.net(rng, 3.4, 0.55, 1.5, 0, (13, 7), '#8d7f5e').turn('x', PI / 2 - 0.12)
put(wall, 210.3, 2.95, BACK + 0.22)
for i in range(7):
    r = rng.uniform(0.09, 0.15)
    x, y = 209.0 + i * 0.43 + rng.uniform(-0.08, 0.08), 1.95 + 0.35 * abs(i - 3) / 3 - rng.uniform(0, 0.25)
    put(join(more.ball(r, ['#3f8d82', '#7fae5a', '#b9763a', '#4d7fa0'][i % 4], (0, 0.12, 1), 12), tube([(0, r * 0.9, 0), (0.01, 2.85 - y, -0.05)], 0.008, 4).paint(HEMP, ROPE), *[tube(np.column_stack([np.cos(t) * r * 1.02 * math.cos(b), np.sin(t) * r * 1.02, np.cos(t) * r * 1.02 * math.sin(b)]), 0.006, 4, 0, caps=False).paint(HEMP, ROPE) for b in (0, PI / 2) for t in [np.linspace(0, 2 * PI, 15)]]), x, y, BACK + 0.22 + r)
for x in (208.65, 212.0):
    put(join(tube([(0, 0, -0.1), (0, 0, 0.16), (0, 0.06, 0.2)], 0.022, 6, 0.5).paint(BLACK, IRON)), x, 2.97, BACK + 0.08)

# --- a boat on trestles, being tarred by nobody at the moment ----------------------------------------

LONG = 3.0
half = lambda u: 0.62 * (1 - np.clip((u - 0.42) / 0.58, 0, 1) ** 2.4) * (1 - 0.32 * np.clip((0.42 - u) / 0.42, 0, 1) ** 2)
deep = lambda u: 0.44 + 0.1 * (2 * u - 1) ** 2
hull, us = [], np.linspace(0, 1, 17)
STRAKES = 6
girth = lambda v: (np.sin(v * PI / 2 * 0.98) ** 0.75, 1 - np.clip(v, 0, 1) ** 2.1)  # Out from the keel, and up from her rail, which is down.
for s in (-1, 1):
    for i in range(STRAKES):
        vs = np.linspace(i / STRAKES, (i + 1.16) / STRAKES, 5)
        grid = np.zeros((17, 5, 3))
        for j, v in enumerate(vs):
            w, h = girth(min(v, 1.0))
            lap = 0.022 * (j / 4)
            grid[:, j] = np.column_stack([(us - 0.5) * LONG, h * deep(us) + 0.02 * (2 * us - 1) ** 2 - max(0, v - 1) * 0.2 + lap * 0.5, s * (half(us) * w + lap + 0.012)])
        uv = np.stack([np.tile((us * LONG)[:, None], (1, 5)) + i * 3.1, np.tile(vs * 0.9, (17, 1))], -1)
        plank = sheet(grid, uv, np.array([0, 0, 0, 0.3, 0.9])[None], flip=s > 0).paint('#4f7f86' if i > 1 else '#2c2a2e', WOOD, 0.16, rng)
        if i == 3 and s > 0:  # One plank is new, and has not been painted yet.
            plank.tint[20:44] = np.array([0.42, 0.27, 0.13])
        hull.append(plank)
for i in range(4):  # Her stern, planked across.
    y = (i + 0.5) / 4
    across = 2 * float(half(np.array(0.0))) * (1 - y ** 2.1) ** (1 / 2.6)
    hull.append(board(across, 0.04, deep(0.0) / 4 - 0.006, rng, chips=0.7).turn('x', PI / 2).turn('y', PI / 2).move(-LONG / 2 - 0.02, y * deep(0.0) + 0.02, 0).paint('#b8432c', WOOD, 0.12, rng))
hull.append(sweep(rng, np.column_stack([(us - 0.5) * (LONG + 0.06), deep(us) + 0.05 + 0.02 * (2 * us - 1) ** 2, us * 0]), 0.1, 0.07, '#3a3236'))
hull.append(sweep(rng, np.array([(LONG / 2 + 0.02, 0.0, 0), (LONG / 2 + 0.05, 0.3, 0), (LONG / 2 - 0.02, 0.57, 0)]), 0.08, 0.08, '#6b4a34'))
for s in (-1, 1):
    hull.append(sweep(rng, np.column_stack([(us - 0.5) * LONG, 0.0 + 0.02 * (2 * us - 1) ** 2, s * (half(us) + 0.04)]), 0.07, 0.05, '#8a6c4a'))
hull.append(join([board(0.5, 0.03, 0.24, rng, chips=0.9).turn('x', 0.5 + 0.3 * k).turn('y', 0.15).move(-0.55 + k * 0.1, 0.44 - k * 0.12, 0.42 + k * 0.1) for k in range(2)]).paint('#a8823f', WOOD, 0.2, rng))
put(join(hull).turn('x', 0.02), 213.9, 0.63, -2.55, 0.02)
for x in (213.0, 214.8):
    put(trestle(0.6, 1.05), x, 0, -2.55)
# Tar in a bucket with the brush left standing in it, and where it dripped.
put(join(kit.bucket(rng).scale(1.15), lathe([(0.15, 0.2), (1e-4, 0.205)], 14).paint('#0d0c0f', (0, 0.08, 1)), tube([(0.02, 0.16, 0), (-0.1, 0.56, 0.04)], 0.016, 7, 0.4).paint('#8a6c4a', WOOD)), 212.35, 0, -1.95)
put(more.puddle(rng, 0.2), 212.62, 0.004, -1.85)
for i, (x, lean) in enumerate(((215.75, 0.12), (216.05, 0.07), (216.3, -0.05))):  # Oars, against the wall.
    oar = join(tube([(0, 0.7, 0), (0, 2.65, 0)], [0.028, 0.024], 9, 0.3).paint('#a8875a', WOOD), prism([(-0.035, 0.75), (-0.085, 0.55), (-0.08, 0.04), (0, 0), (0.08, 0.04), (0.085, 0.55), (0.035, 0.75)], 0.025, 0.008).paint(['#b8432c', '#c9bfa4', '#3f7f78'][i], WOOD), tube([(-0.12, 2.62, 0), (0.12, 2.62, 0)], 0.02, 7, 0.5).paint('#8a6c4a', WOOD) if i == 1 else tube([(0, 1.6, 0), (0, 1.75, 0)], 0.034, 9, 0.4).paint('#5a3a28', CLOTH))
    put(oar.turn('x', -0.14).turn('z', lean), x, 0, BACK + 0.45 + i * 0.03)

# --- either side of the board ------------------------------------------------------------------------

for x, y, kind, tilt in ((216.65, 1.62, 1, 0.05), (219.35, 1.75, 0, -0.04), (208.1, 1.8, 0, 0.06), (225.9, 1.7, 1, -0.05)):
    put(more.poster(rng, 0.44, 0.6, kind).turn('z', tilt), x, y, BACK + 0.03)
# The cup, in a case to itself, polished by somebody who does not trust us with it.
gold = (1.0, 0.1, 1.0)
cup = join(lathe([(0.11, 0), (0.115, 0.02), (0.05, 0.05), (0.028, 0.09), (0.04, 0.115), (0.028, 0.14), (0.05, 0.18), (0.115, 0.25), (0.135, 0.36), (0.142, 0.375), (0.13, 0.375), (0.1, 0.26), (1e-4, 0.21)], 26, wear=np.zeros(13)).paint('#d9a63a', gold),
           *[tube(smooth_path([(s * 0.12, 0.34, 0), (s * 0.21, 0.36, 0), (s * 0.215, 0.27, 0), (s * 0.1, 0.225, 0)], 0.02), 0.012, 7, 0).paint('#d9a63a', gold) for s in (-1, 1)],
           prism([(-0.05, -0.03), (0.05, -0.03), (0, 0.075)], 0.014, 0.004).move(0, 0.31, 0.137).paint('#b8322a', CLAY),
           lathe([(0.15, -0.09), (0.15, -0.02), (0.13, 0), (1e-4, 0)], 20).paint('#2a1d1a', (0, 0.25, 1)))
case = [board(0.9, 0.06, 0.52, rng).move(0, 0.95, 0).paint('#6d3f2c', WOOD, 0.1, rng), board(0.96, 0.05, 0.56, rng).move(0, 1.72, 0).paint('#6d3f2c', WOOD, 0.1, rng), board(0.86, 0.04, 0.46, rng).move(0, 0.08, 0).paint('#6d3f2c', WOOD, 0.1, rng)]
case += [timber(rng, (sx * 0.41, 0, sz * 0.22), (sx * 0.41, 1.7, sz * 0.22), 0.05, 0.05, '#7d4c34') for sx in (-1, 1) for sz in (-1, 1)]
case += [board(0.8, 0.03, 0.27, rng).turn('x', PI / 2).move(0, 0.22 + i * 0.27, 0.2).paint('#7d4c34', WOOD, 0.12, rng) for i in range(3)]
case += [board(0.8, 0.02, 0.36, rng).turn('x', PI / 2).move(0, 1.16 + i * 0.36, -0.22).paint('#27405e', CLOTH, 0.05, rng) for i in range(2)]
case.append(cup.scale(1.15).move(0, 1.09, 0))
case.append(tube([(-0.41, 1.02, 0.235), (0.41, 1.02, 0.235)], 0.012, 6, 0.6).paint('#b98a3c', BRASS))
case += [tube([(x, 1.0, 0.235), (x, 1.7, 0.235)], 0.009, 5, 0.6).paint('#b98a3c', BRASS) for x in (-0.27, -0.13, 0.0, 0.13, 0.27)]
# Three padlocks, each from after the last attempt.
for x, y, r in ((0.02, 1.36, 0.05), (-0.13, 1.22, 0.04), (0.14, 1.5, 0.036)):
    case.append(join(board(r * 2, 0.035, r * 1.7, rng).turn('x', PI / 2).paint('#a07a34', BRASS), tube(smooth_path([(-r * 0.6, r * 0.8, 0), (-r * 0.6, r * 1.7, 0), (0, r * 2.1, 0), (r * 0.6, r * 1.7, 0), (r * 0.6, r * 0.8, 0)], 0.01), r * 0.17, 6, 0.3).paint('#8d929c', IRON)).move(x, y, 0.262))
put(join(case), 221.1, 0, BACK + 0.32)

# --- where sails are mended --------------------------------------------------------------------------

for x in (222.3, 224.8):
    put(trestle(0.8, 0.8), x, 0, -2.75)
for i in range(4):
    put(board(3.1, 0.05, 0.24, rng, chips=0.9).paint(['#8a6c4a', '#7d6246'][i % 2], WOOD, 0.14, rng), 223.55, 0.88, -3.13 + i * 0.25)
n, m = 36, 34
X, S = np.meshgrid(np.linspace(-1.05, 1.05, n), np.linspace(0, 2.7, m), indexing='ij')
pile = lambda x, s: 0.035 + 0.05 * (1 + noise(x * 3 + s * 2, 4)) + 0.05 * (1 + np.sin(s * 7 + x * 1.5)) * 0.5
Zs = np.where(S < 0.95, -3.1 + S * 0.95, np.where(S < 1.72, -2.2 + 0.1 * np.sin((S - 0.95) * 3), -2.12 + (S - 1.72) * 0.9))
Ys = np.where(S < 0.95, 0.91 + pile(X, S), np.where(S < 1.72, 0.96 - (S - 0.95) * 1.16, 0.02 + pile(X, S)))
wavy = 0.07 * np.sin(X * 9 + 1) * np.clip((S - 0.9) * 2, 0, 1)
G = np.stack([X * (1 + 0.14 * np.clip(S - 0.9, 0, 1)) + 0.05 * np.sin(S * 4), Ys, Zs + wavy], -1)
for _ in range(2):  # Softened, as cloth is.
    G[1:-1, 1:-1] = (G[1:-1, 1:-1] * 2 + G[:-2, 1:-1] + G[2:, 1:-1] + G[1:-1, :-2] + G[1:-1, 2:]) / 6
uv = np.stack([X, S], -1)
sail = sheet(G, uv, np.where((np.abs(X) > 1.03) | (S > 2.65), 0.8, 0.0), flip=True).paint(CANVAS, CLOTH)
i_, j_ = np.divmod(np.arange(len(sail)), m - 1)
for (i0, i1, j0, j1), colour in (((3, 11, 3, 10), '#b8432c'), ((20, 28, 13, 19), '#3f7f78'), ((13, 18, 21, 28), '#d6b24a')):
    sail.tint[(i_ >= i0) & (i_ < i1) & (j_ >= j0) & (j_ < j1)] = rgb(colour)
sail.shade(lambda p: 0.85 + 0.2 * noise(p[:, 0] * 4 + p[:, 2] * 3, 2))
under = sheet(G - (0, 0.006, 0.004), uv, 0.2).paint(CANVAS, CLOTH)
put(join(sail, under), 223.3)
# Thread, a mallet, shears as long as a goblin's arm, and tea.
reel = join(lathe([(0.06, 0), (0.06, 0.015), (0.03, 0.02), (0.03, 0.12), (0.06, 0.125), (0.06, 0.14), (1e-4, 0.14)], 12).paint('#8a6c4a', WOOD), lathe([(0.032, 0.02), (0.05, 0.03), (0.052, 0.11), (0.032, 0.12)], 14).paint('#b8432c', ROPE))
put(reel.copy(), 224.75, 0.91, -2.6)
put(reel.copy().turn('x', PI / 2).move(0, 0.06, 0), 224.9, 0.91, -2.85, 0.6)
put(kit.mug(rng).scale(1.15), 224.62, 0.91, -3.0, 0.7)
blade = lambda s: join(prism([(-0.02, 0), (0.025, 0), (0.004, 0.34)], 0.008, 0.002).paint('#9aa0a8', IRON), kit.ring(0.055, 0.012, 6, 14).turn('x', PI / 2).move(0.01 * s, -0.1, 0).paint(BLACK, IRON), tube([(0, 0, 0), (0.01 * s, -0.05, 0)], 0.012, 6, 0.4).paint(BLACK, IRON)).turn('z', s * 0.2)
put(join(blade(1), blade(-1).move(0, 0, 0.008)).turn('x', -PI / 2), 224.45, 0.92, -2.42, 0.9)
# A sail on its yard, hoisted to the rafters out of the way of the mice, and bolts of cloth under the bench.
for x, colour, r in ((222.75, '#c2b28c', 0.13), (223.05, '#b8432c', 0.1), (222.9, '#3f7f78', 0.11), (224.1, '#c9bfa4', 0.14)):
    y = 0.02 + r + (0.2 if x == 222.9 else 0)
    roll = lathe([(1e-4, 0), (r * 0.25, 0.004), (r * 0.27, -0.01), (r * 0.9, 0.0), (r, 0.03), (r, 0.72), (r * 0.9, 0.75), (r * 0.27, 0.74), (r * 0.25, 0.75), (1e-4, 0.746)], 16).paint(colour, CLOTH, 0.1, rng)
    put(roll.turn('x', PI / 2), x, y, -3.1)
k = np.linspace(0, 1, 27)
bundle = tube(np.column_stack([(k - 0.5) * 4.6, 0.07 * np.sin(k * 11) - 0.1 * np.sin(k * PI), 0.03 * np.sin(k * 7)]), 0.17 + 0.035 * np.sin(k * 26 * PI / 2) - 0.12 * (np.abs(2 * k - 1) ** 6), 14, 0.1).paint('#b5a37a', CLOTH).shade(lambda p: 0.8 + 0.25 * noise(p[:, 0] * 3 + np.arctan2(p[:, 1], p[:, 2]) * 2, 7))
spar = tube([(-2.6, 0.16, 0), (2.6, 0.16, 0)], [0.05, 0.04], 9, 0.3).paint('#7d6246', WOOD)
ties = [tube(np.column_stack([np.full(13, x), 0.05 + np.cos(t) * 0.235, np.sin(t) * 0.21]), 0.014, 5, 0.2).paint(HEMP, ROPE) for x in np.linspace(-1.9, 1.9, 7) for t in [np.linspace(0, 2 * PI, 13)]]
slings = [tube([(x, 0.2, 0), (x, 0.75, 0)], 0.015, 5, 0).paint(HEMP, ROPE) for x in (-1.55, 1.55)]
put(join(bundle, spar, ties, slings), 223.6, 3.25, -1.6, 0.03)

# --- the gnomes' own corner, behind a fence ----------------------------------------------------------

WHITE = '#e4dfd0'
def pickets(long):
    n = round(long / 0.13)
    bits = [prism([(-0.035, 0.03), (0.035, 0.03), (0.035, 0.58), (0, 0.65), (-0.035, 0.58)], 0.022, 0.005).move((i + 0.5) / n * long, 0, 0).paint(WHITE, WOOD) for i in range(n)]
    return join(bits, [board(long, 0.03, 0.05, rng, chips=0.1).turn('x', PI / 2).move(long / 2, y, -0.025).paint(WHITE, WOOD) for y in (0.18, 0.46)])


x0, x1, z1 = 227.4, 229.5, -2.1
put(pickets(x1 - x0), x0, 0, z1)
put(pickets(z1 - BACK), x0, 0, z1, PI / 2)
put(pickets(z1 - BACK), x1, 0, z1, PI / 2)
for x in (x0, x1):
    put(join(board(0.72, 0.08, 0.08, rng, chips=0.1).turn('z', PI / 2).move(0, 0.36, 0).paint(WHITE, WOOD), more.ball(0.06, '#b8322a', CLAY, 10).move(0, 0.77, 0)), x, 0, z1)
lawn = np.stack(np.meshgrid(np.linspace(x0 + 0.03, x1 - 0.03, 22) - W['x'], np.linspace(BACK, z1 - 0.04, 14), indexing='ij'), -1)
parts.append(sheet(np.stack([lawn[..., 0], 0.05 + 0.012 * noise(lawn[..., 0] * 9 + lawn[..., 1] * 7, 2), lawn[..., 1]], -1), lawn, flip=True).paint('#5c8a3c', CLOTH).shade(lambda p: 0.85 + 0.25 * (np.floor(p[:, 0] * 3.4) % 2)))  # Mown, in stripes.


def flower(colour, high):
    s = [tube([(0, 0, 0), (0.01, high, 0)], 0.007, 4).paint('#4d6b34', CLOTH), more.ball(0.017, '#d6b24a', CLAY, 6).move(0.01, high, 0.0)]
    s += [more.ball(1, colour, CLAY, 6).scale(0.022, 0.01, 0.015).move(0.028, 0, 0).turn('y', a).move(0.01, high, 0) for a in np.arange(5) * 2 * PI / 5]
    s += [more.ball(1, '#5c8a3c', CLAY, 5).scale(0.03, 0.006, 0.013).move(0.03, high * 0.35, 0).turn('y', a) for a in (0.4, 3.4)]
    return join(s)


for i in range(3):
    tub = [lathe([(0.12, 0), (0.17, 0.2), (0.185, 0.2), (0.185, 0.24), (0.155, 0.24), (0.15, 0.2), (1e-4, 0.2)], 16).paint('#b05c3a', CLAY), *[flower(['#c8405a', '#e4dfd0', '#c8405a'][j % 3], rng.uniform(0.1, 0.18)).turn('y', j * 1.3).move(math.cos(j * 1.2) * 0.09 * (j > 0), 0.2, math.sin(j * 1.2) * 0.09 * (j > 0)) for j in range(6)]]
    put(join(tub), 227.75 + i * 0.7, 0.04, z1 - 0.28)
for x, z, s in ((227.8, -3.05, 1.0), (228.08, -3.15, 0.65)):  # Toadstools, kept as pets.
    cap = lathe([(0.05, 0.2), (0.17, 0.19), (0.19, 0.22), (0.14, 0.32), (0.06, 0.37), (1e-4, 0.38)], 18, wear=np.zeros(6)).paint('#b8322a', (0, 0.4, 1))
    dots = [more.ball(1, '#efe8d8', CLAY, 7).scale(0.028, 0.012, 0.028).turn('z', -0.75).move(0.125, 0.325, 0).turn('y', t) for t in (0.2, 1.5, 2.7, 4.0, 5.2)]
    put(join(lathe([(0.05, 0), (0.035, 0.1), (0.045, 0.21)], 10).paint('#e4d9bd', CLAY), cap, dots, more.ball(0.03, '#efe8d8', CLAY, 7).move(0, 0.365, 0)).scale(s * 1.2), x, 0.04, z)
bench = [board(0.8, 0.04, 0.12, rng, chips=0.1).move(0, 0.3, z).paint('#3f7a52', WOOD, 0.05, rng) for z in (-0.07, 0.07)] + [board(0.8, 0.04, 0.12, rng, chips=0.1).turn('x', PI / 2).move(0, y, -0.15).paint('#3f7a52', WOOD, 0.05, rng) for y in (0.44, 0.58)] + [timber(rng, (s * 0.33, 0, z), (s * 0.33, h, z), 0.05, 0.05, WHITE) for s in (-1, 1) for z, h in ((0.1, 0.28), (-0.15, 0.62))]
put(join(bench), 228.85, 0.04, -3.02)
coil = np.concatenate([np.column_stack([np.cos(t) * r, np.full(20, 0.075), np.sin(t) * r]) for r in np.linspace(0.05, 0.2, 5) for t in [np.linspace(0, 2 * PI, 21)[:-1]]])
put(rope(coil, 0.018, '#e6dcc0', step=2), 228.35, 0, -2.75)  # Their rope is coiled flat, and clean.

# --- the edge of the quay ----------------------------------------------------------------------------

def bollard():
    iron = lathe([(0.2, 0), (0.21, 0.03), (0.15, 0.06), (0.125, 0.12), (0.115, 0.34), (0.13, 0.4), (0.18, 0.43), (0.19, 0.47), (0.17, 0.52), (0.08, 0.56), (1e-4, 0.565)], 20, wear=[0.5, 0.6, 0.2, 0.1, 0.1, 0.2, 0.8, 0.9, 0.5, 0.2, 0]).paint(BLACK, IRON)
    t = np.linspace(0, 4 * 2 * PI, 60)
    return join(iron, rope(np.column_stack([np.cos(t) * 0.158, 0.13 + t / t[-1] * 0.17, np.sin(t) * 0.158]), 0.028, HEMP, step=2))


RAILED = 1.14  # The height of our ship's rail as she lies here.
for x, to, off in ((212.6, 218.0, 8.2), (221.9, 223.0, 7.6), (229.6, 233.0, 8.35)):
    put(bollard(), x, 0, 2.85)
    a, b = np.array([at(x), 0.27, 3.0]), np.array([at(to), RAILED, off])
    parts.append(rope(smooth_path([a, a * 0.78 + b * 0.22 - (0, 0.42, 0), a * 0.45 + b * 0.55 - (0, 0.45, 0), b], 0.15), 0.032, HEMP, step=2.6))
for x, z in ((217.4, 2.6), (230.8, 2.35), (208.3, 2.55)):
    put(kit.rope_coil(rng).scale(1.35), x, 0, z)
put(more.sack(rng, 0.55), 207.9, 0, -1.75)
put(more.trunk(rng, 0.75, 0.36, 0.45), 220.1, 0, -3.0, 0.06)
put(more.strung(rng, 'fish', 9, 0.75), 211.9, 2.7, -2.75)
put(more.strung(rng, 'fish', 7, 0.6), 212.25, 2.72, -2.8)
put(tube([(-0.35, 0, 0), (0.5, 0.02, -0.04)], 0.018, 6, 0.4).paint('#7d6246', WOOD), 212.0, 2.72, -2.78)
# More bunting than the occasion calls for, and bulbs, for the regatta.
flags = []
line = lambda a, b, sag, n=40: np.array([np.array(a) * (1 - t) + np.array(b) * t - (0, sag * 4 * t * (1 - t), 0) for t in np.linspace(0, 1, n)])
hangs = [(206.95, 3.5), (211.6, 3.55), (216.6, 3.5), (221.4, 3.55), (226.0, 3.5), (231.3, 3.5)]
for i, ((xa, ya), (xb, yb)) in enumerate(zip(hangs, hangs[1:])):
    p = line((at(xa), ya, 3.2), (at(xb), yb, 3.2), 0.34)
    flags.append(tube(p, 0.008, 4, 0, caps=False).paint(HEMP, ROPE))
    for j in range(2, 38, 3):
        if rng.random() < 0.1:
            continue
        c, w = p[j], 0.11
        sway = rng.uniform(-0.07, 0.07)
        tri = np.stack([np.array([c + (-w, -0.004, 0), c + (0, -0.004, 0), c + (w, -0.004, 0)]), np.array([c + (-w * 0.52, -0.13, sway * 0.4), c + (0, -0.13, 0.02 + sway * 0.4), c + (w * 0.52, -0.13, sway * 0.4)]), np.array([c + (-0.004, -0.26, sway), c + (0, -0.265, sway), c + (0.004, -0.26, sway)])], 1)
        for f in (False, True):
            flags.append(sheet(tri, tri[..., :2], 0.35, flip=f).paint(LUCKY[(i * 5 + j) % len(LUCKY)], CLOTH, 0.12, rng))
parts.append(join(flags))
for (xa, za), (xb, zb) in (((206.9, -3.0), (213.4, 0.6)), ((213.4, 0.6), (220.2, -3.0)), ((220.2, -3.0), (226.4, 0.6)), ((226.4, 0.6), (231.3, -3.0))):
    wire, glass, _ = more.bulbs([(at(xa), 3.72 - za * 0.05, za), (at((xa * 2 + xb) / 3), 3.3, (za * 2 + zb) / 3), (at((xa + xb * 2) / 3), 3.3, (za + zb * 2) / 3), (at(xb), 3.72 - zb * 0.05, zb)], ['#ffb45a', '#ff7a4a', '#ffd98a', '#7fd0a0', '#ffb45a', '#c98ae0'])
    parts.append(wire)
    lit.append(glass)

wing = join(parts)
# The wall and the boards are there while shade is worked out, and then are not.
L = 13.5
flat = lambda a, b, c: sheet(np.array([[a, np.add(a, c)], [np.add(a, b), np.add(np.add(a, b), c)]], float), np.zeros((2, 2, 2)))
room = [flat((-L, 0, BACK), (2 * L, 0, 0), (0, 0, 2 * FRONT)), flat((-L, 0, BACK), (2 * L, 0, 0), (0, 4.2, 0))]
shade = bake.open_sky(join(wing, room), 1.1, 32)[:len(wing)]
wing.tint *= (0.32 + 0.68 * np.clip(shade * 1.25, 0, 1) ** 0.8)[..., None]
write_glb('public/models/wing.glb', {'wing': wing, 'glow': join(lit)})
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    for r in room:
        r.paint('#6a5a4c', WOOD)
    for name, eye, target in (('west', (at(213.5), 2.0, 3.2), (at(212), 1.1, -3)), ('east', (at(223.5), 2.0, 3.2), (at(224.5), 1.1, -3))):
        stage.picture(f"{os.environ['GROTWORKS_LOOK']}/wing-{name}.png", [wing, join(lit), *room], eye, target, 22, (1300, 700), 16, [('AREA', (eye[0], 4, 4), (1, 0.8, 0.6), 500, 4, target)])
