"""
What marks the race's course: public/models/marks.glb. Buoys floating about their origins, `buoy_port`, `buoy_starboard`
and `buoy_wreck`, the lighthouse standing on its own, and the lamp glass and lit windows of each, ending in `_glow`.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more
from grot.glb import write_glb
from grot.outdoor import board, timber
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, join, lathe, noise, prism, rgb, rope, sheet, smooth_path, tube

PI = math.pi
rng = np.random.default_rng(3310)
BLACK, BONE, HEMP = '#33323a', '#d8cba8', '#a58a5c'
LAMP = 3.05  # Where seamarks.ts hangs a buoy's light.
TOWER = 14   # And the great one's.
shapes = {}


def staves(profile, count, colours, vary=0.1):
    """Something round built up of boards, by its outline (radius, height)."""
    p = np.array(profile, float)
    ys = np.concatenate([np.linspace(a, b, max(2, int((b - a) / 0.35) + 1))[:-1] for a, b in zip(p[:-1, 1], p[1:, 1])] + [p[-1:, 1]])
    out = []
    for i in range(count):
        a0, a1 = (i + 0.03) / count * 2 * PI, (i + 0.97) / count * 2 * PI
        across = np.array([a0, a0 + 0.12 * (a1 - a0), (a0 + a1) / 2, a1 - 0.12 * (a1 - a0), a1])
        r = np.interp(ys, p[:, 1], p[:, 0]) + rng.uniform(-0.008, 0.01)
        sink = np.array([-0.035, 0, 0.008, 0, -0.035])
        A, Y = np.meshgrid(across, ys, indexing='ij')
        rr = r[None] + sink[:, None]
        s = sheet(np.stack([np.cos(A) * rr, Y, -np.sin(A) * rr], -1), np.stack([Y + rng.uniform(0, 30), A * r.mean()], -1), np.array([0.2, 0.7, 0.05, 0.7, 0.2])[:, None])
        s.paint(colours[int(rng.integers(len(colours)))] if isinstance(colours, list) else colours, WOOD, vary, rng)
        out.append(s)
    return join(out)


def girdle(r, y, tall=0.07, colour=BLACK, mat=IRON, segments=20):
    return lathe([(r - 0.02, y - tall / 2), (r + 0.012, y - tall / 2 + 0.008), (r + 0.012, y + tall / 2 - 0.008), (r - 0.02, y + tall / 2)], segments, wear=[0, 0.8, 0.8, 0]).paint(colour, mat)


def cage(y, r=0.21, high=0.62, bars=6):
    """An iron cage for a lamp, with a hat on, its lamp at height `y`."""
    bits = [lathe([(1e-4, y - high / 2 - 0.05), (r + 0.04, y - high / 2 - 0.05), (r + 0.05, y - high / 2 - 0.02), (r + 0.03, y - high / 2), (0.1, y - high / 2 + 0.03), (0.09, y - 0.13), (1e-4, y - 0.13)], 14)]
    for i in range(bars):
        a = i * 2 * PI / bars
        c, s = math.cos(a), math.sin(a)
        bits.append(tube(smooth_path([(c * r, y - high / 2, s * r), (c * (r + 0.05), y, s * (r + 0.05)), (c * r, y + high / 2, s * r)], 0.12), 0.016, 5, 0.6))
    bits.append(lathe([(r + 0.09, y + high / 2 - 0.02), (r + 0.1, y + high / 2 + 0.01), (r * 0.7, y + high / 2 + 0.12), (0.05, y + high / 2 + 0.24), (0.05, y + high / 2 + 0.3), (0.07, y + high / 2 + 0.33), (1e-4, y + high / 2 + 0.37)], 14))
    return join(bits).paint(BLACK, IRON)


glass = lambda y, size, colour: lathe([(1e-4, y - 0.13 * size), (0.07 * size, y - 0.1 * size), (0.088 * size, y), (0.06 * size, y + 0.1 * size), (1e-4, y + 0.14 * size)], 10, wear=np.zeros(5)).paint(np.array(colour), CLAY)


def gull():
    """It has the best seat for miles, and has shown its gratitude."""
    body = more.ball(1, '#e9e6dc', CLAY, 12).scale(0.17, 0.105, 0.1).turn('z', 0.18).move(0, 0.2, 0)
    head = more.ball(0.062, '#f1eee6', CLAY, 9).move(0.17, 0.315, 0)
    neck = tube([(0.1, 0.22, 0), (0.16, 0.3, 0)], [0.065, 0.05], 8).paint('#efece2', CLAY)
    beak = tube([(0.21, 0.312, 0), (0.27, 0.305, 0), (0.295, 0.285, 0)], [0.02, 0.014, 0.004], 6).paint('#d9952e', CLAY)
    bits = [body, head, neck, beak, prism([(-0.36, 0.0), (-0.12, -0.045), (-0.12, 0.045)], 0.025).turn('x', -PI / 2).turn('z', 0.05).move(0, 0.19, 0).paint('#3a3a42', CLAY)]
    for s in (-1, 1):
        bits.append(more.ball(1, '#8d929c', CLAY, 9).scale(0.17, 0.075, 0.03).turn('z', 0.1).move(-0.045, 0.22, s * 0.085))
        bits.append(more.ball(0.011, '#141216', CLAY, 5).move(0.2, 0.33, s * 0.048))
        bits.append(tube([(0.0, 0.13, s * 0.035), (0.01, 0, s * 0.04), (0.05, 0, s * 0.045)], 0.009, 4).paint('#d9952e', CLAY))
    return join(bits)


def droppings(at, count=5):
    return [tube([np.array(at) + (rng.uniform(-0.1, 0.1), 0, rng.uniform(-0.1, 0.1)), np.array(at) + (rng.uniform(-0.12, 0.12), -rng.uniform(0.02, 0.05), rng.uniform(-0.12, 0.12))], [0.022, 0.008], 5).paint('#e6e2d4', CLAY) for _ in range(count)]


def buoy(paint, side):
    """A great cask for a float, ballasted, with a mast through it, a lamp in a cage and a board on the side it marks."""
    other = '#d2c5a4'
    bits = [staves([(0.4, -0.72), (0.56, -0.45), (0.655, -0.05)], 14, ['#4d3f30', '#453a30']), staves([(0.655, -0.05), (0.665, 0.12), (0.655, 0.34)], 14, [paint], 0.14), staves([(0.655, 0.34), (0.625, 0.62)], 14, [other], 0.1), staves([(0.625, 0.62), (0.56, 0.86), (0.48, 1.0)], 14, [paint], 0.14)]
    bits += [girdle(0.6, -0.34), girdle(0.662, 0.0), girdle(0.652, 0.36), girdle(0.612, 0.68), girdle(0.5, 0.97)]
    bits.append(lathe([(0.47, 0.96), (0.46, 0.93), (1e-4, 0.94)], 14).paint('#6a5238', WOOD))
    # A tyre of old rope, for ships that come too near.
    for k in range(3):
        a = np.linspace(0, 2 * PI, 25)[:-1]
        bits.append(rope(np.column_stack([np.cos(a) * (0.70 + 0.012 * np.sin(a * 5 + k)), 0.13 + k * 0.075 + 0.015 * np.sin(a * 3 + k), np.sin(a) * 0.70]), 0.045, HEMP, closed=True, step=2.4))
    # Lashed legs, holding the mast up.
    top = 2.62
    for i in range(3):
        a = i * 2 * PI / 3 + 0.4
        foot = np.array([math.cos(a) * 0.4, 0.93, math.sin(a) * 0.4])
        bits.append(timber(rng, foot, (math.cos(a) * 0.09, 1.95, math.sin(a) * 0.09), 0.07, 0.07, '#7a6144'))
    bits.append(tube([(0, 0.8, 0), (0.02, 1.7, 0.01), (0, top, 0)], [0.085, 0.075, 0.07], 9, 0.3).paint('#6a5238', WOOD))
    t = np.linspace(0, 7 * 2 * PI, 70)
    bits.append(tube(np.column_stack([np.cos(t) * 0.125, 1.8 + t / t[-1] * 0.24, np.sin(t) * 0.125]), 0.02, 5, 0.3).paint(HEMP, ROPE))
    if side:  # A square to one hand and a point to the other, so that they differ in shape as well as colour.
        if side < 0:
            for i in range(3):
                bits.append(board(0.72 - i * 0.02, 0.05, 0.17, rng, chips=0.8, rough=0.01).turn('x', PI / 2).move(0.36, 2.14 + i * 0.18, 0.09).paint(paint if i != 1 else other, WOOD, 0.12, rng))
        else:
            bits.append(prism([(0, -0.3), (0.86, 0), (0, 0.3)], 0.05, 0.012).move(0, 2.32, 0.07).paint(paint, WOOD))
            bits.append(prism([(0, -0.13), (0.38, 0), (0, 0.13)], 0.02, 0.006).move(0.07, 2.32, 0.115).paint(other, WOOD))
        bits.append(timber(rng, (0.06, 2.0, 0.055), (0.06, 2.6, 0.055), 0.05, 0.05, '#5a4430'))
    # The bell under it, that the sea rings.
    bits.append(join(lathe([(0.13, 0), (0.136, 0.015), (0.1, 0.09), (0.075, 0.17), (0.03, 0.21), (1e-4, 0.215)], 14).paint('#b98a3c', BRASS), more.ball(0.03, BLACK, IRON, 7).move(0.02, -0.01, 0)).move(0.0, 1.3, 0.34))
    bits.append(tube([(0, 1.62, 0.05), (0, 1.62, 0.34), (0, 1.5, 0.34)], 0.02, 6, 0.5).paint(BLACK, IRON))
    bits.append(cage(LAMP))
    for i in range(16):  # Weed and barnacles round her waterline.
        a, long = i * 2 * PI / 16 + rng.uniform(-0.1, 0.1), rng.uniform(0.25, 0.6)
        c = np.array([math.cos(a), 0, math.sin(a)])
        bits.append(tube([c * 0.67 + (0, -0.05, 0), c * 0.69 + (0, -0.05 - long / 2, 0), c * 0.6 + (0.05, -0.05 - long, 0.03)], [0.045, 0.035, 0.006], 4).paint(['#4d6b34', '#3a5a40', '#5f6a34'][i % 3], CLOTH, 0.1, rng))
    return bits


bits = buoy('#a83c2c', -1)
g = gull().turn('y', 0.7).scale(1.15).move(0.52, 2.60, 0.09)
shapes['buoy_port'] = join(bits, g, droppings((0.5, 2.62, 0.13)))
shapes['buoy_port_glow'] = glass(LAMP - 0.02, 1.0, (1.0, 0.5, 0.17))
shapes['buoy_starboard'] = join(buoy('#3f7a4c', 1))
shapes['buoy_starboard_glow'] = glass(LAMP - 0.02, 1.0, (1.0, 0.5, 0.17))

# The wreck's: tarred black, with a flag, and what somebody thought would keep other people off.
bits = buoy('#2f2a36', 0)
bits.append(tube([(0, 2.6, 0.32), (0.0, 4.6, 0.3), (0.02, 5.75, 0.3)], [0.045, 0.04, 0.028], 8, 0.3).paint('#6a5238', WOOD))
bits.append(timber(rng, (0, 2.66, 0), (0, 2.66, 0.36), 0.05, 0.08, '#5a4430'))
n, m = 15, 9
X, Y = np.meshgrid(np.linspace(0, 1, n), np.linspace(-0.5, 0.5, m), indexing='ij')
ragged = 1.35 * (1 - 0.16 * np.abs(noise(Y * 9, 4)))
F = np.stack([0.03 + X * ragged, 5.25 + Y * 0.86 - 0.12 * X ** 2, 0.3 + 0.10 * np.sin(X * 8 + Y) * X], -1)
for f in (False, True):
    bits.append(sheet(F, np.stack([X * 1.3, Y], -1), np.where((X > 0.95) | (np.abs(Y) > 0.45), 0.6, 0), flip=f).paint('#201c26', CLOTH))


def onflag(p, back):
    x, y = 0.62 + p[:, 0], p[:, 1]
    k = x / 1.3
    return np.column_stack([0.03 + k * 1.3, 5.27 + y - 0.12 * k ** 2, 0.3 + 0.10 * np.sin(k * 8 + y) * k + back * 0.012])


for back in (-1, 1):
    skull = [lathe([(1e-4, 0), (0.17, 0.0), (0.18, 0.004), (1e-4, 0.006)], 16).turn('x', PI / 2).scale(1, 0.92, 1).move(0, 0.06, 0), prism([(-0.09, -0.2), (0.09, -0.2), (0.1, -0.05), (-0.1, -0.05)], 0.004)]
    for s in skull:
        s.paint(BONE, CLAY)
    eyes = [lathe([(1e-4, 0), (0.045, 0.001), (1e-4, 0.008)], 9).turn('x', PI / 2).move(s * 0.07, 0.06, 0.004).paint('#17141b', CLAY) for s in (-1, 1)] + [prism([(x - 0.008, -0.2), (x + 0.008, -0.2), (x + 0.008, -0.1), (x - 0.008, -0.1)], 0.009).paint('#17141b', CLAY) for x in (-0.045, 0, 0.045)]
    q = join(skull, eyes)
    if back < 0:
        q.turn('y', PI)
    bits.append(q.warp(lambda p, back=back: onflag(p, back) + np.column_stack([np.zeros((len(p), 2)), p[:, 2]])))
bits.append(gull().turn('y', 2.6).scale(1.1).move(0.02, 5.75, 0.3))
shapes['buoy_wreck'] = join(bits)
shapes['buoy_wreck_glow'] = glass(LAMP - 0.02, 1.0, (0.4, 1.0, 0.6))


# --- the far light ---------------------------------------------------------------------------------
# It stands on a rock about 5 metres high, and is never seen from nearer than a ship dares to come.

FOOT, HEAD = 2.6, TOWER - 1.05
wide = lambda y: 2.15 - 1.0 * ((y - FOOT) / (HEAD - FOOT)) ** 0.8
lean = lambda y: np.stack([0.16 * np.sin((y - FOOT) * 0.42), 0.12 * np.sin((y - FOOT) * 0.33 + 1)], -1)
tower, lit = [], []
levels = np.linspace(FOOT, HEAD, 8)
for i, (a, b) in enumerate(zip(levels, levels[1:])):  # Seven bands, and a new builder for each.
    tower.append(staves([(wide(a), a), (wide((a + b) / 2) + 0.02, (a + b) / 2), (wide(b), b)], 20, ['#a8402e', '#9a3a2c', '#b04c34'] if i % 2 == 0 else ['#d6c8a4', '#c9b992', '#ddd2b2'], 0.12))
    tower.append(girdle(wide(b) + 0.03, b, 0.16, BLACK if i % 2 else '#6b4c30', IRON if i % 2 else WOOD, 24))
tower.append(lathe([(2.9, 1.2), (2.75, 1.9), (2.45, 2.55), (2.4, 2.75), (2.1, 2.8)], 18, wear=[0, 0.3, 0.8, 0.8, 0]).paint('#77706c', CLAY).shade(lambda p: 0.75 + 0.35 * (np.floor(p[:, 1] * 2.4) + np.floor(np.arctan2(p[:, 0], p[:, 2]) * 4 + np.floor(p[:, 1] * 2.4) * 0.5)) % 2 * 0.6 + 0.15 * noise(p[:, 0] * 3 + p[:, 2] * 2, 2)))


def on(s, y, turn, out=0.0):
    """Stand something made facing +Z against the tower."""
    return s.move(0, y, wide(y) + out).turn('y', turn)


def pane(w, h):
    frame = [board(w + 0.16, 0.1, 0.1, rng).move(0, s * (h / 2 + 0.05), 0) for s in (-1, 1)] + [board(h + 0.1, 0.1, 0.1, rng).turn('z', PI / 2).move(s * (w / 2 + 0.05), 0, 0) for s in (-1, 1)] + [board(h, 0.04, 0.05, rng).turn('z', PI / 2), board(w, 0.04, 0.05, rng)]
    light = sheet([[(-w / 2, -h / 2, -0.02), (-w / 2, h / 2, -0.02)], [(w / 2, -h / 2, -0.02), (w / 2, h / 2, -0.02)]], np.zeros((2, 2, 2))).paint(np.array([1.0, 0.52, 0.18]), CLAY)
    return join(frame).paint('#5a4430', WOOD, 0.1, rng), light


for y, turn, w, h in ((5.4, 0.5, 0.5, 0.7), (7.6, 2.4, 0.46, 0.62), (9.6, 4.4, 0.42, 0.56), (5.9, 3.7, 0.5, 0.7), (10.9, 1.2, 0.38, 0.5)):
    f, l = pane(w, h)
    tower.append(on(f, y, turn, 0.05))
    lit.append(on(l, y, turn, 0.05))
# A door that never quite shut, steps down the rock, and patches.
door = join([board(1.75, 0.08, 0.28, rng, chips=0.8).turn('x', PI / 2).turn('z', PI / 2).move((i - 1) * 0.29, 0, 0).paint('#3f6a68', WOOD, 0.14, rng) for i in range(3)], [board(0.95, 0.1, 0.12, rng).turn('x', PI / 2).move(0, y, 0.06).paint('#5a4430', WOOD) for y in (-0.55, 0.5)], more.ball(0.05, '#b98a3c', BRASS, 7).move(0.3, 0, 0.1))
tower.append(on(door, FOOT + 1.05, 5.4, 0.06))
for k in range(9):
    tower.append(board(1.1, 0.1, 0.34, rng, chips=0.8).paint('#7a6144', WOOD, 0.15, rng).move(0, FOOT + 0.1 - k * 0.24, 2.4 + k * 0.32).turn('y', 5.4))
for y, turn, tilt in ((4.4, 1.5, 0.3), (8.5, 0.2, -0.4), (6.7, 5.2, 0.25), (9.9, 2.9, 0.5)):
    tower.append(on(join([board(rng.uniform(0.7, 1.1), 0.06, 0.2, rng, chips=0.9).turn('x', PI / 2).turn('z', tilt + i * 0.5).move(0, i * 0.12, 0.03 * i).paint(['#8a6c4a', '#a8823f'][i % 2], WOOD, 0.15, rng) for i in range(2)]), y, turn, 0.06))
# The gallery: brackets, boards, a rail, and the washing.
deck = HEAD
for i in range(14):
    a = i * 2 * PI / 14
    c, s = math.cos(a), math.sin(a)
    tower.append(timber(rng, (c * 1.05, deck - 0.75, s * 1.05), (c * 1.85, deck - 0.06, s * 1.85), 0.1, 0.1, '#5a4430'))
    tower.append(timber(rng, (c * 1.88, deck, s * 1.88), (c * 1.92, deck + 0.95, s * 1.92), 0.07, 0.07, '#7a6144'))
    for h in (0.5, 0.95):
        b = (i + 1) * 2 * PI / 14
        if (i, h) != (5, 0.5):
            tower.append(timber(rng, (c * 1.91, deck + h, s * 1.91), (math.cos(b) * 1.91, deck + h, math.sin(b) * 1.91), 0.06, 0.07, '#8a6c4a'))
tower.append(lathe([(1.0, deck - 0.1), (1.98, deck - 0.08), (2.0, deck - 0.02), (1.98, deck + 0.03), (0.9, deck + 0.04)], 28, wear=[0, 0.8, 0.8, 0.6, 0]).paint('#6f5338', WOOD))
line = [np.array([math.cos(a) * 1.95, deck + 0.98, math.sin(a) * 1.95]) for a in (2.3, 3.6)]
for i, (colour, w, h) in enumerate((('#cfc3a6', 0.34, 0.5), ('#a5302a', 0.3, 0.42), ('#2c4a63', 0.36, 0.62))):
    k = (i + 0.7) / 3.4
    p = line[0] * (1 - k) + line[1] * k
    tower.append(more.cloth(rng, w, h, colour, torn=0.2).turn('y', -math.atan2(*(line[1] - line[0])[[2, 0]])).move(*(p * (1.12, 1, 1.12))))
# The lamp room, under a hat of green copper with a fish on it to say which way the wind blows.
for i in range(8):
    a = i * PI / 4
    c, s = math.cos(a), math.sin(a)
    tower.append(tube([(c * 1.0, deck, s * 1.0), (c * 1.0, TOWER + 0.95, s * 1.0)], 0.055, 6, 0.6).paint(BLACK, IRON))
for y in (deck + 0.35, TOWER, TOWER + 0.95):
    tower.append(girdle(1.02, y, 0.08, BLACK, IRON, 24))
tower.append(lathe([(1.0, deck + 0.02), (1.02, deck + 0.33), (0.7, deck + 0.36)], 16).paint('#a8402e', WOOD))
tower.append(lathe([(1.42, TOWER + 0.9), (1.45, TOWER + 0.96), (1.1, TOWER + 1.3), (0.55, TOWER + 1.85), (0.2, TOWER + 2.3), (0.16, TOWER + 2.45), (0.24, TOWER + 2.55), (0.16, TOWER + 2.68), (1e-4, TOWER + 2.72)], 12, wear=[0.2, 0.9, 0.3, 0.3, 0.4, 0.3, 0.8, 0.4, 0]).paint('#4f8a78', (0.5, 0.6, 1)).shade(lambda p: 0.85 + 0.3 * noise(np.arctan2(p[:, 0], p[:, 2]) * 4, 6)))
tower.append(tube([(0, TOWER + 2.7, 0), (0, TOWER + 3.7, 0)], 0.03, 6, 0.5).paint(BLACK, IRON))
fish = prism([(-0.5, 0.18), (-0.36, 0), (-0.5, -0.18), (-0.2, -0.06), (0.1, -0.17), (0.4, -0.08), (0.52, 0.02), (0.36, 0.12), (0.08, 0.2), (-0.2, 0.07)], 0.05, 0.01)
tower.append(join(fish, fish.copy().turn('y', PI).move(0, 0, 0)).paint('#b98a3c', BRASS).turn('y', 0.6).move(0, TOWER + 3.45, 0))
lens = lathe([(1e-4, TOWER - 0.42), (0.3, TOWER - 0.36), (0.42, TOWER - 0.12), (0.46, TOWER), (0.42, TOWER + 0.12), (0.3, TOWER + 0.36), (1e-4, TOWER + 0.42)], 14, wear=np.zeros(7)).paint(np.array([1.0, 0.86, 0.55]), CLAY)
# The keeper's lean-to, with a stove going.
hut, T0 = [], 1.9
for x, z, w, t in ((0, 1.05, 2.3, 0), (0, -1.05, 2.3, PI), (1.15, 0, 2.1, PI / 2)):
    for i in range(7):
        hut.append(board(w, 0.07, 0.26, rng, chips=0.8, rough=0.01).turn('x', PI / 2).turn('y', t).move(x, T0 + 0.14 + i * 0.265, z).paint(['#6f5a48', '#7d6750', '#5c5048'][int(rng.integers(3))], WOOD, 0.15, rng))
for i in range(9):
    hut.append(board(1.55, 0.05, 0.31, rng, chips=0.9).turn('z', -0.42).move(0.68, T0 + 2.08, -1.25 + i * 0.31).paint(['#4a4550', '#544a48'][i % 2], WOOD, 0.15, rng))
    hut.append(board(1.55, 0.05, 0.31, rng, chips=0.9).turn('z', 0.16).move(-0.6, T0 + 2.28, -1.25 + i * 0.31).paint(['#544a48', '#4a4550'][i % 2], WOOD, 0.15, rng))
hut.append(tube(smooth_path([(0.5, T0 + 2.0, 0.6), (0.5, T0 + 2.9, 0.6), (0.56, T0 + 3.1, 0.6), (0.72, T0 + 3.16, 0.6)], 0.08), 0.09, 9, 0.4).paint(BLACK, IRON))
f, l = pane(0.55, 0.5)
hut.append(f.move(0.3, T0 + 1.05, 1.13))
hut = join(hut).move(2.6, 0, 0).turn('y', 2.2)
lit.append(l.move(0.3, T0 + 1.05, 1.13).move(2.6, 0, 0).turn('y', 2.2))


def crooked(s):
    def fn(p):
        d = lean(np.clip(p[:, 1], FOOT, None)) * np.clip((p[:, 1] - FOOT) / 4, 0, 1)[:, None] * (1 - np.clip((p[:, 1] - HEAD + 2) / 2, 0, 1))[:, None]
        return p + np.column_stack([d[:, 0], np.zeros(len(p)), d[:, 1]])
    return s.warp(fn)


shapes['light'] = join(crooked(join(tower)), hut)
shapes['light_glow'] = join(crooked(join(lit)), lens)

for name in ('buoy_port', 'buoy_starboard', 'buoy_wreck', 'light'):
    sky = bake.open_sky(shapes[name], 0.9 if name != 'light' else 1.8, 32)
    shapes[name].tint *= (0.3 + 0.7 * sky ** 0.8)[..., None]
    shapes[name].keep((sky.max(1) > 0.02) | (np.linalg.norm(shapes[name].co - np.roll(shapes[name].co, 1, axis=1), axis=2).max(1) > 0.3))
write_glb('public/models/marks.glb', shapes)
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    row = []
    for i, k in enumerate(('buoy_port', 'buoy_starboard', 'buoy_wreck')):
        row += [shapes[k].copy().move((i - 1) * 2.4, 0, 0), shapes[f'{k}_glow'].copy().move((i - 1) * 2.4, 0, 0)]
    out = os.environ['GROTWORKS_LOOK']
    stage.picture(f'{out}/buoys.png', row, (1.5, 3.2, 9.5), (0.2, 2.3, 0), 38, (1200, 900), 20)
    stage.picture(f'{out}/light.png', [shapes['light'], shapes['light_glow']], (9, 7, 19), (0, 9.2, 0), 38, (800, 1000), 20, [('AREA', (16, 18, 14), (1, .75, .5), 6000, 6, (0, 8, 0)), ('AREA', (-18, 12, 10), (.4, .5, 1), 3000, 14, (0, 8, 0))])
