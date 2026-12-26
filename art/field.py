"""
What the flying wing of the dock has collected: public/models/field.glb, about FIELD.x along the quay and in its own directions,
with its boards at y = 0. `field` is all of it, and `glow` the bulbs. Whatever is big enough to bump into has a box in src/sim/dock.ts.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.hull import hung_coil, upright
from grot.outdoor import board, timber
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, join, lathe, noise, rgb, rope, sheet, strap, tube

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    F = json.load(f)['field']
rng = np.random.default_rng(1927)
BACK, FRONT = -3.4, 3.4
IRONS, BRASSY = '#33323a', '#a8742f'
LUCKY = ['#b8432c', '#d6b24a', '#3f7f78', '#c9bfa4', '#6b4a7e', '#6c8f3e']
parts, lit = [], []
at = lambda x: x - F['x']


def put(s, x, y=0.0, z=0.0, turn=0.0):
    parts.append(s.turn('y', turn).move(at(x), y, z))


def peg(x, y):
    put(tube([(0, 0, 0), (0, 0.01, 0.1), (0, 0.05, 0.13)], 0.018, 7, 0.5).paint(IRONS, IRON), x, y, BACK + 0.02)


# --- on the floor: just what the simulation has there ------------------------------------------------

put(kit.crate(np.random.default_rng(31), 1.06, 0.88, 1.06), F['x0'] + 0.9, 0, -2.7)
put(kit.crate(np.random.default_rng(32), 0.76, 0.78, 0.76), F['x0'] + 2.1, 0, -2.85)
put(kit.barrel(np.random.default_rng(33)), F['x1'] - 0.7, 0, -2.8)
put(kit.barrel(np.random.default_rng(34)), F['x1'] - 1.4, 0, -2.95, 1.0)
# A flying helmet, a map and somebody's supper on them.
put(kit.chart(np.random.default_rng(35)).scale(0.9), F['x0'] + 0.8, 0.895, -2.62, 0.3)
put(kit.mug(np.random.default_rng(36)), F['x0'] + 1.2, 0.89, -2.5)
put(more.books(np.random.default_rng(37), 4), F['x0'] + 2.1, 0.79, -2.95)
put(kit.candle(np.random.default_rng(38)), F['x1'] - 0.7, 0.86, -2.8)

# --- on the wall --------------------------------------------------------------------------------------

# A propeller that came off, and one blade of another.
def blade(long, tone, tip):
    s = board(long, 0.05, 0.24, rng, step=0.12, chips=0.7).turn('z', PI / 2).move(0, long / 2, 0)

    def shape(p):
        q = np.clip(p[:, 1] / long, 0, 1)
        t, w = 1.2 - 0.6 * q, 0.4 + 0.7 * np.sin(np.clip(q * 1.25, 0, 1) * PI / 2)
        z, x = p[:, 2] * w, p[:, 0]
        return np.column_stack([z * np.sin(t) - x * np.cos(t), p[:, 1], z * np.cos(t) + x * np.sin(t)])
    s = s.warp(shape).paint(tone, WOOD, 0.08, rng)
    s.tint[s.centres[:, 1] > long * 0.86] = rgb(tip)
    return s


hub = join(upright(lathe([(0.17, 0), (0.18, 0.03), (0.14, 0.1), (0.05, 0.14), (1e-4, 0.15)], 18)).paint(BRASSY, BRASS))
put(join(hub, blade(1.15, '#7d5a3a', '#b8432c'), blade(1.15, '#8a6844', '#d6b24a').turn('z', 2.09), blade(0.45, '#75564a', '#75564a').turn('z', -2.09)).turn('z', 0.35), 238.3, 2.35, BACK + 0.12)

# Goggles, scarves, coats and a row of umbrellas, which are what there is for parachutes.
rail = timber(rng, (-1.5, 0, 0), (1.5, 0, 0), 0.14, 0.05, '#6b5038')
put(rail, 248.1, 2.05, BACK + 0.04)
for i in range(6):
    x = 246.85 + i * 0.5
    peg(x, 2.05)
    if i in (0, 3):
        put(more.garment(rng, ['#6d3a30', '#5a5038'][i // 3], [None, ['#5a5038', '#6b5a42']][i // 3]), x, 1.98, BACK + 0.16)
    elif i == 1:
        for k, tone in ((-1, '#b8432c'), (1, '#c9bfa4')):
            put(more.cloth(rng, 0.13, 0.9 + 0.2 * k, tone, [tone, '#3f6a68'], 0.8, torn=0.1), x + k * 0.05, 2.06, BACK + 0.15 + k * 0.01)
    elif i == 2:
        for k in (-1, 1):
            put(join(upright(lathe([(0.05, 0), (0.055, 0.03), (0.045, 0.045)], 14)).paint(BRASSY, BRASS), upright(lathe([(0.044, 0.035), (1e-4, 0.05)], 12, wear=[0, 0])).paint('#3c5a60', (0, 0.12, 1))), x + k * 0.065, 1.9, BACK + 0.12)
        put(tube([(-0.1, 0, 0), (-0.06, 0.16, 0.02), (0.06, 0.16, 0.02), (0.1, 0, 0)], 0.012, 6, 0.3).paint('#5b3a28', CLOTH), x, 1.9, BACK + 0.12)
    else:
        for k in range(2):
            tone = LUCKY[(i + k * 2) % 6]
            n = 9
            a = np.linspace(0, 2 * PI, 25)
            hs = np.linspace(0, 0.62, n)
            r = 0.02 + 0.055 * np.sin(np.linspace(0.15, 1, n) * PI * 0.62) ** 1.2
            R = r[None] * (1 + 0.22 * np.cos(a * 6))[:, None]
            P = np.stack([np.cos(a)[:, None] * R, np.tile(-hs[::-1] - 0.12, (25, 1)), -np.sin(a)[:, None] * R], -1)
            put(join(sheet(P, np.stack([np.tile(a[:, None] * 0.05, (1, n)), np.tile(hs, (25, 1))], -1), 0.2).paint(tone, CLOTH, 0.1, rng), tube([(0, -0.82, 0), (0, 0.02, 0), (0.03, 0.05, 0), (0.06, 0.02, 0)], 0.01, 6, 0.4).paint('#7a4a34', WOOD)).turn('z', 0.08 * (k * 2 - 1)), x + k * 0.17 - 0.08, 2.0, BACK + 0.15)

for x, y, kind, w in ((239.9, 1.65, 0, 0.5), (246.2, 1.75, 2, 0.42), (253.1, 1.8, 1, 0.5), (236.2, 1.55, 2, 0.44)):
    put(more.poster(rng, w, w * 1.35, kind).turn('z', rng.uniform(-0.05, 0.05)), x, y, BACK + 0.02)
put(more.tools(rng, 1.2, 0.7), 254.3, 1.9, BACK + 0.04)
put(hung_coil(rng, 0.6, 0.34, 0.022), 252.3, 2.1, BACK + 0.02)
put(hung_coil(rng, 0.5, 0.3, 0.018), 236.9, 2.35, BACK + 0.02)
# A cartwheel, spare, and a shelf of whatever was found in the hedge afterwards.
R = 0.5
wheel = [upright(lathe([(R - 0.1, 0), (R, 0), (R, 0.08), (R - 0.1, 0.08), (R - 0.1, 0)], 30)).paint('#7a4a34', WOOD, 0.1, rng), upright(lathe([(R, -0.01), (R + 0.02, 0), (R + 0.02, 0.08), (R, 0.09)], 30)).paint(IRONS, IRON), upright(lathe([(0.09, 0), (0.09, 0.1), (0.04, 0.14), (1e-4, 0.14)], 12)).paint(BRASSY, BRASS)]
wheel += [tube([(math.cos(k * PI / 5) * 0.07, math.sin(k * PI / 5) * 0.07, 0.04), (math.cos(k * PI / 5) * (R - 0.09), math.sin(k * PI / 5) * (R - 0.09), 0.04)], 0.026, 7, 0.4).paint('#94683f', WOOD, 0.2, rng) for k in range(10) if k != 3]
put(join(wheel), 233.0, 2.1, BACK + 0.04)
put(timber(rng, (-0.75, 0, 0), (0.75, 0, 0), 0.05, 0.26, '#8a6844'), 234.7, 1.75, BACK + 0.15)
for x, s in ((-0.55, more.globe(rng, 0.13)), (-0.2, more.jar(rng)), (0.0, kit.bottle(rng)), (0.22, kit.mug(rng)), (0.52, more.helmet(rng))):
    put(s, 234.7 + x, 1.78, BACK + 0.17)
for x in (-0.6, 0.6):
    put(tube([(0, -0.22, -0.12), (0, -0.03, 0.1)], 0.014, 6, 0.4).paint(IRONS, IRON), 234.7 + x, 1.75, BACK + 0.14)

# --- overhead -------------------------------------------------------------------------------------------

def model():
    """The aeroplane as she was drawn, before anybody built her."""
    bits = [lathe([(1e-4, -0.62), (0.05, -0.6), (0.1, -0.35), (0.12, 0.1), (0.1, 0.42), (0.05, 0.54), (1e-4, 0.57)], 14).turn('z', -PI / 2).paint('#c9bfa4', CLAY, 0.05, rng)]
    bits.append(board(1.7, 0.03, 0.28, rng, chips=0.3).turn('y', PI / 2).paint('#b8432c', CLOTH).move(0.1, 0.07, 0))
    bits.append(board(0.55, 0.02, 0.16, rng, chips=0.3).turn('y', PI / 2).paint('#b8432c', CLOTH).move(-0.52, 0.03, 0))
    bits.append(board(0.2, 0.02, 0.17, rng, chips=0.3).turn('x', PI / 2).paint('#d6b24a', CLOTH).move(-0.53, 0.13, 0))
    for z in (-0.55, -0.28, 0.28, 0.55):
        bits += [lathe([(0.04, 0), (0.04, 0.16), (1e-4, 0.18)], 10).turn('z', -PI / 2).paint(BRASSY, BRASS).move(0.17, 0.07, z), board(0.24, 0.008, 0.03, rng).turn('z', PI / 2).turn('x', z * 5).paint('#7a5a3c', WOOD).move(0.36, 0.07, z)]
    return join(bits)


put(join(model().turn('x', 0.22).turn('z', 0.12), tube([(0, 0.1, 0), (0, 1.1, 0)], 0.005, 4).paint('#ab9064', ROPE)), 236.0, 2.95, 0.4, 0.5)
# A windsock that has been brought in out of the wind.
a, k = np.linspace(0, 2 * PI, 21), np.linspace(0, 1, 12)
R = (0.2 - 0.1 * k)[None] * (1 + 0.05 * np.sin(a * 3))[:, None]
P = np.stack([np.cos(a)[:, None] * R, np.tile(-k * 1.25, (21, 1)), -np.sin(a)[:, None] * R], -1)[:, ::-1]
sock = sheet(P, np.stack([np.tile(a[:, None] * 0.2, (1, 12)), np.tile(k, (21, 1))], -1), 0.2)
sock.paint('#c9bfa4', CLOTH)
sock.tint[(np.floor(-sock.centres[:, 1] / 0.25).astype(int) % 2) == 0] = rgb('#b8432c')
put(join(sock, more.ringed(0.205, 0.014, IRONS), *[tube([(math.cos(t) * 0.2, 0, math.sin(t) * 0.2), (0, 0.35, 0)], 0.006, 4).paint('#ab9064', ROPE) for t in (0, 2.1, 4.2)]), 255.3, 3.3, -0.6)
for (xa, za), (xb, zb) in (((232.2, -3.0), (238.2, 0.8)), ((238.2, 0.8), (244.6, -2.9)), ((244.6, -2.9), (250.4, 0.8)), ((250.4, 0.8), (256.3, -3.0))):
    wire, glass, _ = more.bulbs([(at(xa), 3.72 - za * 0.05, za), (at((xa * 2 + xb) / 3), 3.35, (za * 2 + zb) / 3), (at((xa + xb * 2) / 3), 3.35, (za + zb * 2) / 3), (at(xb), 3.72 - zb * 0.05, zb)], ['#ffb45a', '#ff7a4a', '#ffd98a', '#7fd0a0', '#ffb45a', '#c98ae0'])
    parts.append(wire)
    lit.append(glass)

field = join(parts)
# The wall and the boards are there while shade is worked out, and then are not.
L = 13
flat = lambda a, b, c: sheet(np.array([[a, np.add(a, c)], [np.add(a, b), np.add(np.add(a, b), c)]], float), np.zeros((2, 2, 2)))
room = [flat((-L, 0, BACK), (2 * L, 0, 0), (0, 0, 2 * FRONT)), flat((-L, 0, BACK), (2 * L, 0, 0), (0, 4.2, 0))]
shade = bake.open_sky(join(field, room), 1.1, 32)[:len(field)]
field.tint *= (0.32 + 0.68 * np.clip(shade * 1.25, 0, 1) ** 0.8)[..., None]
write_glb('public/models/field.glb', {'field': field, 'glow': join(lit)})
