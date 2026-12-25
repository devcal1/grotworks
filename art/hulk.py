"""
The wreck the sub goes to: public/models/hulk.glb, a timber ship broken in two on a shelf above the trench. She is
planked over the same shape that divers bump into, from src/sim/wreck.ts. What is not in that file is too small, too
thin or too ragged to bump into. Everything is about her middle, in the world's directions and at the world's heights.
  hulk  the ship, what spilled out of her, and the frame of her bell
  bell  the bell, about the pin it swings on
  lamp  the glass of the two lanterns that have not gone out
  life  small bright things that have settled along her edges, `wear` being how far along its string each is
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
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, join, lathe, noise, rgb, rope, sheet, smooth_path, tube
from grot.sunken import Sunken, cask, facing

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    W = json.load(f)['hulk']
rng = np.random.default_rng(1607)
her = Sunken(rng)
put, splinters, weed, grow = her.put, her.splinters, her.weed, her.grow
MID = np.array([W['mid']['x'], 0, W['mid']['z']])
P = lambda q: np.array([q['x'], q['y'], q['z']], float) - MID
SAND = np.array(W['sand'])
CORNER = np.array(W['corner'], float) - MID[[0, 2]]
LOOT = np.array(W['loot'], float) - MID[[0, 2]]
S = W['ship']
STERN, BOW = W['halves']
PLANKS = ['#6a604f', '#565f52', '#74664f', '#4a5a54', '#655146', '#5b5a50']
FRAME = ['#54493e', '#5e5143', '#4a453d']
RED, OCHRE = '#8a4236', '#a5803e'


def floor(x, z):
    a, b = np.clip(x - CORNER[0], 0, SAND.shape[0] - 1.001), np.clip(z - CORNER[1], 0, SAND.shape[1] - 1.001)
    i, k = np.floor(a).astype(int), np.floor(b).astype(int)
    s, t = a - i, b - k
    return (SAND[i, k] * (1 - s) + SAND[i + 1, k] * s) * (1 - t) + (SAND[i, k + 1] * (1 - s) + SAND[i + 1, k + 1] * s) * t


# --- her shape, as in wreck.ts, for many places at once --------------------------------------------

def beam_at(u):
    u = np.asarray(u, float)
    return S['half'] * np.maximum(0.03, 1 - np.minimum(1, np.abs(u) / S['long']) ** np.where(u > 0, 2.4, 5.0)) ** 0.6


keel_at = lambda u: np.where(np.asarray(u) > 9, ((np.asarray(u, float) - 9) / 6) ** 2 * 1.8, 0)
rail_at = lambda u: S['tall'] + (np.asarray(u, float) / 15) ** 2 * np.where(np.asarray(u) > 0, 1.5, 1.1)


def from_half(h, along, up, aside):
    along, up, aside = np.broadcast_arrays(np.asarray(along, float), up, aside)
    cr, sr, cp, sp, ch, sh = (f(h[k]) for k in ('roll', 'pitch', 'heading') for f in (math.cos, math.sin))
    y1, z1 = up * cr - aside * sr, up * sr + aside * cr
    x2, y2 = along * cp - y1 * sp, along * sp + y1 * cp
    return np.stack([h['x'] + x2 * ch - z1 * sh, h['y'] + y2, h['z'] + x2 * sh + z1 * ch], -1) - MID


def skin(h, u, v, out=0.0):
    """On her side: metres towards the bow, metres round from the port rail under the keel, and how far out from the inner face."""
    turn = np.clip(np.asarray(v, float) / S['girth'], 0, 1) * 2 - 1
    a = np.abs(turn) * PI / 2
    side = np.where(turn < 0, -1, 1)
    low, high = keel_at(u), rail_at(u)
    # Past a rail she simply goes on up.
    over = np.maximum(0, np.maximum(-np.asarray(v, float), np.asarray(v, float) - S['girth']))
    c, s = np.cos(a), np.sin(a)
    return from_half(h, u, high - (high - low) * np.maximum(c, 0) ** 0.85 - c * out + over, side * (beam_at(u) * s ** 0.8 + s * out))


def out_at(h, u, v):
    n = skin(h, u, v, 1.0) - skin(h, u, v, 0.0)
    return n / np.linalg.norm(n)


def plank(h, u0, u1, v, wide, thick, colour, off=0.1, mat=WOOD, vary=0.18, end=None, chips=0.8):
    """A board bent to her side. `end` peels it away from her: (which end, how far, over how long)."""
    long = u1 - u0
    s = board(long, thick, wide, rng, step=0.3, rough=0.014, bow=0.0, chips=chips, radius=0.016, wear_width=0.032)

    def bend(p):
        u, o = p[:, 0] + (u0 + u1) / 2, p[:, 1] + off
        w = v - p[:, 2]
        if end:
            t = np.clip(((p[:, 0] * end[0]) - (long / 2 - end[2])) / end[2], 0, 1) ** 2
            o, w = o + t * end[1], w + t * end[1] * 0.4
        return skin(h, u, w, o)
    return s.warp(bend).paint(colour, mat, vary, rng)


def spans(h, u0, u1, v, pad=0.0):
    """What of a strake is left between the holes."""
    left = [(u0, u1)]
    for q in h['holes']:
        if not q['v0'] - pad < v < q['v1'] + pad:
            continue
        left = [s for a, b in left for s in ((a, min(b, q['u0'])), (max(a, q['u1']), b)) if s[1] - s[0] > 0.25]
    return left


buried = lambda p, deep=0.35: p[1] < floor(p[0], p[2]) - deep

# --- her two halves --------------------------------------------------------------------------------

EDGES = []  # Where bright things settle: lines through the water along what is left of her.
for h in (STERN, BOW):
    stern = h['name'] == 'stern'
    torn, away = (h['u1'], 1) if stern else (h['u0'], -1)
    v = 0.12
    row = 0
    while v < S['girth'] - 0.2:
        wide = rng.uniform(0.36, 0.5)
        mid = min(v + wide / 2, S['girth'] - 0.15)
        for a, b in spans(h, h['u0'], h['u1'], mid):
            whole = (abs(a - h['u0']) < 1e-6, abs(b - h['u1']) < 1e-6)
            # At the break every plank goes on by whatever was left of it. At a hole it stops short, or not quite.
            ragged = [rng.uniform(-0.1, 0.34), rng.uniform(-0.1, 0.34)]
            if whole[0]:
                ragged[0] = rng.uniform(0.1, 1.7) if not stern else 0.0
            if whole[1]:
                ragged[1] = rng.uniform(0.1, 1.7) if stern else 0.0
            ends = (a - ragged[0], b + ragged[1])
            u = ends[0]
            while u < ends[1] - 0.05:
                long = rng.uniform(1.9, 3.8)
                if ends[1] - u - long < 0.7:
                    long = ends[1] - u
                u2 = u + long
                here = skin(h, (u + u2) / 2, mid, 0.1)
                first, last = u == ends[0], u2 >= ends[1] - 1e-6
                sound = rng.random()
                if not buried(here) and sound > (0.05 if mid > 1.5 else 0.14):
                    high = min(mid, S['girth'] - mid)
                    colour = PLANKS[int(rng.integers(len(PLANKS)))]
                    if 2.0 < high < 2.7 and rng.random() < 0.85:
                        colour = RED
                    elif 1.35 < high < 1.8 and rng.random() < 0.7:
                        colour = OCHRE
                    loose = None
                    free = (first and not (whole[0] and stern)) or (last and not (whole[1] and not stern))
                    if free and rng.random() < 0.6:
                        loose = (1 if last else -1, rng.uniform(-0.12, 0.5), min(long, 1.5))
                    elif sound < 0.12:  # Sprung at one end, with the sea working at it.
                        loose = (1 if rng.random() < 0.5 else -1, rng.uniform(0.15, 0.4), 1.0)
                    put(plank(h, u + 0.006, u2 - 0.006, mid, wide - rng.uniform(0.01, 0.035), 0.1, colour, 0.05, end=loose))
                    for e, yes in ((ends[0], first and not (whole[0] and stern)), (ends[1], last and not (whole[1] and not stern))):
                        if yes:
                            to = 1 if e == ends[1] else -1
                            tip = skin(h, e, mid, 0.05 + (loose[1] if loose and loose[0] == to else 0))
                            splinters(tip, tip - skin(h, e - to * 0.4, mid, 0.05), 0.16, 4)
                    if high < 6.6:
                        for k in (u + 0.12, u2 - 0.12):
                            for w in (-0.12, 0.12):
                                at = skin(h, k, mid + w, 0.1)
                                put(facing(lathe([(0.025, 0), (1e-4, 0.018)], 5).turn('x', PI / 2).paint('#5a3426', IRON), at, out_at(h, k, mid + w)))
                    if rng.random() < 0.34:
                        k = rng.uniform(u, u2)
                        grow(skin(h, k, mid, 0.1), out_at(h, k, mid), rng.uniform(0.9, 1.5))
                    if rng.random() < 0.3 and high < 5:
                        k = rng.uniform(u, u2)
                        weed(skin(h, k, mid, 0.12), rng.uniform(0.3, 1.1), wide=0.05)
                u = u2
        v += wide
        row += 1

    # Frames, eaten thin where the planks have gone. Those in a hole have snapped, and stick out into it.
    for u in np.arange(h['u0'] + 0.35, h['u1'] - 0.1, 1.05):
        for side in (0, 1):
            vs = np.linspace(0.1, 7.7, 14) if side == 0 else np.linspace(8.3, 15.9, 14)
            gone = np.array([any(q['u0'] < u < q['u1'] and q['v0'] < v_ < q['v1'] for q in h['holes']) for v_ in vs])
            runs = np.split(np.arange(14), np.flatnonzero(np.diff(gone.astype(int))) + 1)
            for r_ in runs:
                if gone[r_[0]]:
                    continue
                a, b = vs[r_[0]], vs[r_[-1]]
                snapped = [r_[0] > 0, r_[-1] < 13]
                a, b = a - (rng.uniform(0.1, 0.55) if snapped[0] else 0), b + (rng.uniform(0.1, 0.55) if snapped[1] else 0)
                if b - a < 0.5:
                    continue
                line = np.array([skin(h, u, k, -0.13) for k in np.linspace(a, b, max(3, int((b - a) / 0.6)))])
                if (line[:, 1] < floor(line[:, 0], line[:, 2]) - 0.2).all():
                    continue
                put(sweep(rng, line, 0.24, 0.24, FRAME[int(rng.integers(3))], step=0.4))
                if snapped[0]:
                    splinters(line[0], line[0] - line[1], 0.24)
                if snapped[1]:
                    splinters(line[-1], line[-1] - line[-2], 0.24)
                for _ in range(2):
                    k = rng.uniform(a, b)
                    if rng.random() < 0.6 and not buried(skin(h, u, k, -0.3), 0):
                        grow(skin(h, u, k, -0.26), -out_at(h, u, k), 0.9)

    # Two wales down each side, a capped rail, and the keel.
    for v0, wide, thick, off, colour in ((0.02, 0.4, 0.14, 0.05, '#7d6a52'), (15.98, 0.4, 0.14, 0.05, '#7d6a52'), (2.9, 0.3, 0.17, 0.15, '#4b4038'), (13.1, 0.3, 0.17, 0.15, '#4b4038'),
                                          (1.95, 0.16, 0.12, 0.13, '#8e713c'), (14.05, 0.16, 0.12, 0.13, '#8e713c'), (8, 0.42, 0.42, 0.2, '#4b4038')):
        for a, b in spans(h, h['u0'], h['u1'], v0, 0.05):
            for u in np.arange(a, b - 0.3, 3.1):
                to = min(u + 3.1, b)
                if not buried(skin(h, (u + to) / 2, v0, off), 0.5):
                    put(plank(h, u, to + (0.05 if to < b else rng.uniform(0, 0.3)), v0, wide, thick, colour, off, vary=0.08))
    # Posts of a rail that was above it, some with their cap still on.
    for port in (0, 1):
        v0 = 0.0 if port == 0 else S['girth']
        up = 1 if port else -1
        for a, b in spans(h, h['u0'] + 0.3, h['u1'] - 0.6, v0 + (0.01 if port == 0 else -0.01)):
            us = np.arange(a, b, 0.62)
            stood = rng.random(len(us)) < 0.72
            tops = []
            for u, on in zip(us, stood):
                foot = skin(h, u, v0, 0.04)
                high = rng.uniform(0.62, 0.66) if on else rng.uniform(0.08, 0.34)
                top = skin(h, u, v0 + up * high, 0.04)
                put(timber(rng, foot, top, 0.1, 0.1, '#7a6850'))
                if not on:
                    splinters(top, top - foot, 0.1, 3)
                tops.append(top)
            for i in range(len(us) - 1):
                if stood[i] and stood[i + 1]:
                    d = (tops[i + 1] - tops[i]) * 0.07
                    put(timber(rng, tops[i] - d, tops[i + 1] + d, 0.09, 0.2, '#8a7456'))
    for v0 in (0.0, 1.95, 14.05, S['girth']):
        for a, b in spans(h, h['u0'], h['u1'], np.clip(v0, 0.02, 15.98)):
            EDGES.append(np.array([skin(h, u, v0, 0.2) for u in np.arange(a, b, 0.25)]))
    # The break itself, where every plank ends in light.
    EDGES.append(np.array([skin(h, torn + away * 0.5 * math.sin(k * 3.1), k, 0.12) for k in np.arange(0.4, 7, 0.25)]))
    EDGES.append(np.array([skin(h, torn + away * 0.5 * math.sin(k * 2.7), k, 0.12) for k in np.arange(9, 15.6, 0.25)]))

    # Gun ports along the red band, their lids hanging every way.
    for v0, up in ((2.35, -1), (13.65, 1)):
        for u in ((-12.4, -6.9) if stern else (5.8, 10.6, 12.6)):
            if not spans(h, u - 0.4, u + 0.4, v0, 0.3) or spans(h, u - 0.4, u + 0.4, v0, 0.3)[0] != (u - 0.4, u + 0.4):
                continue
            n = out_at(h, u, v0)
            at = skin(h, u, v0, 0.105)
            x = skin(h, u + 0.3, v0, 0.105) - at
            x /= np.linalg.norm(x)
            y = np.cross(n, x)
            y *= np.sign(y[1])
            hole = sheet(np.array([[at + x * a * 0.3 + y * b * 0.28 + n * 0.012 for b in (-1, 1)] for a in (-1, 1)]), np.array([[(a, b) for b in (0, 0.6)] for a in (0, 0.6)]))
            if hole.flat_normals[0] @ n < 0:
                hole = sheet(np.array([[at + x * a * 0.3 + y * b * 0.28 + n * 0.012 for b in (1, -1)] for a in (-1, 1)]), np.array([[(a, b) for b in (0, 0.6)] for a in (0, 0.6)]))
            put(hole.paint('#07060a', CLAY))
            for a, b, c, d in ((-1, -1, -1, 1), (1, -1, 1, 1), (-1.1, 1, 1.1, 1), (-1.1, -1, 1.1, -1)):
                put(timber(rng, at + x * a * 0.34 + y * b * 0.32 + n * 0.04, at + x * c * 0.34 + y * d * 0.32 + n * 0.04, 0.1, 0.09, '#6f5c46'))
            swing = rng.uniform(0.1, 1.9)
            hinge = at + y * 0.34 + n * 0.1
            reach = -y * math.cos(swing) + n * math.sin(swing)
            for e in (-0.2, 0, 0.2):
                put(timber(rng, hinge + x * e, hinge + x * e + reach * 0.62, 0.05, 0.19, RED))
            for e in (-0.17, 0.17):
                put(timber(rng, hinge + x * e - reach * 0.04, hinge + x * e + reach * 0.5, 0.075, 0.05, '#3a3338', IRON, 0.05))

# Her stem, and the knees where the lady stood. She is lying a little way off.
line = np.array([from_half(BOW, u, y, 0) for u, y in ((13.0, 0.55), (14.6, 1.45), (15.7, 2.6), (16.15, 4.2), (16.3, 6.2), (16.2, 7.4))])
put(sweep(rng, line, 0.42, 0.46, '#4b4038', step=0.35))
for s_ in (-1, 1):
    put(sweep(rng, np.array([from_half(BOW, u, y, s_ * w) for u, y, w in ((14.7, 5.6, 1.15), (15.8, 5.5, 0.5), (16.8, 5.9, 0.2), (17.4, 6.5, 0.12))]), 0.2, 0.16, OCHRE, step=0.3))
splinters(from_half(BOW, 17.4, 6.5, 0), from_half(BOW, 18, 7, 0) - from_half(BOW, 17.4, 6.5, 0), 0.4, 9)

# What the sea has left of the cabin windows across her stern.
place = lambda y, w, u=-14.5: from_half(STERN, u, y, w)
half = float(beam_at(-14.5))
for y in (2.2, 3.55, 5.0):
    a, b = -half * (0.98 if y > 3 else 0.9), half * (0.98 if y > 3 else 0.9)
    if y == 3.55:
        b = 0.4
    put(timber(rng, place(y, a), place(y, b), 0.22, 0.24, '#5c4d3d'))
    if y == 3.55:
        splinters(place(y, b), place(y, b) - place(y, a), 0.22, 6)
for w in (-2.0, -1.0, 0.0, 2.0):
    top = 4.95 if w != 0 else 4.4
    put(timber(rng, place(3.6 if w < 1 else 2.3, w), place(top, w), 0.13, 0.13, OCHRE))
    if w == 0:
        splinters(place(top, w), place(top + 1, w) - place(top, w), 0.13, 4)
for w0 in (-2.0, -1.0):  # Leaded lights, most of them empty.
    for i in range(1, 4):
        a = i / 4
        put(tube([place(3.65, w0 + a), place(4.9, w0 + a)], 0.014, 4).paint('#39343a', IRON), tube([place(3.6 + a * 1.35, w0 + 0.06), place(3.6 + a * 1.35, w0 + 0.94)], 0.014, 4).paint('#39343a', IRON))
    for i in range(4):
        for k in range(4):
            if rng.random() < 0.3:
                pane = np.array([[place(3.6 + (k + b) * 0.337, w0 + (i + a) * 0.25) for b in (0.04, 0.96)] for a in (0.04, 0.96)])
                for flip in (False, True):
                    put(sheet(pane, pane[..., 1:], 0.0, flip=flip).paint('#4f8478', (0, 0.15, 1), 0.2, rng))
for s_ in (-1, 1):
    put(sweep(rng, np.array([place(y, s_ * half * k) for y, k in ((1.0, 0.55), (2.2, 0.95), (3.6, 1.03), (5.1, 1.0), (6.5, 0.94))]), 0.26, 0.2, OCHRE, step=0.4))
for y, w0, w1 in ((2.6, -2.3, -0.6), (3.0, -2.35, 0.3), (2.6, 1.2, 2.3), (5.3, -2.3, 1.1), (5.7, -2.2, -0.4)):
    put(timber(rng, place(y, w0, -14.45), place(y, w1, -14.45), 0.36, 0.08, [RED, *PLANKS][int(rng.integers(4))]))
    for w, d in ((w0, -1), (w1, 1)):
        if abs(w) < 2:
            splinters(place(y, w, -14.45), (place(y, 1) - place(y, 0)) * d, 0.2, 4)
EDGES.append(np.array([place(5.05, w, -14.7) for w in np.arange(-half, half, 0.22)]))

# Decks: boards fore and aft on beams, chewed at the break, with a grating let into each.
for d in W['decks']:
    h = W['halves'][d['half']]
    stern = h['name'] == 'stern'
    edge = d['u1'] if stern else d['u0']
    for u in np.arange(d['u0'] + 0.2, d['u1'], 0.95):
        w = float(beam_at(u)) * 0.92
        put(timber(rng, from_half(h, u, d['up'] - 0.16, -w), from_half(h, u, d['up'] - 0.16, w), 0.2, 0.2, FRAME[int(rng.integers(3))]))
        if rng.random() < 0.8:
            weed(from_half(h, u, d['up'] - 0.25, rng.uniform(-0.8, 0.8) * w), rng.uniform(0.3, 0.9))
    w0 = float(beam_at(edge)) * 0.92
    for w in np.arange(-w0 + 0.15, w0, 0.31):
        us = np.linspace(d['u0'], d['u1'], 40)
        us = us[beam_at(us) * 0.93 > abs(w)]
        if len(us) < 3 or rng.random() < 0.04:
            continue
        a, b = us[0], us[-1]
        out = rng.uniform(-0.25, 0.75)
        a, b = (a, b + out) if stern else (a - out, b)
        cut = a + (b - a) * rng.uniform(0.3, 0.7)
        for p, q in ((a, cut), (cut, b)):
            put(timber(rng, from_half(h, p + 0.005, d['up'], w), from_half(h, q - 0.005, d['up'], w), 0.09, 0.3 - rng.uniform(0.005, 0.03), PLANKS[int(rng.integers(5))]))
        tip = from_half(h, b if stern else a, d['up'], w)
        splinters(tip, from_half(h, 1 if stern else -1, 0, 0) - from_half(h, 0, 0, 0), 0.14, 3)
        if rng.random() < 0.35:
            grow(from_half(h, rng.uniform(a, b), d['up'] + 0.05, w), (0, 1, 0), 1.1)
    c = (d['u0'] + d['u1']) / 2 + (0.8 if stern else 0)
    for i in range(7):
        put(timber(rng, from_half(h, c - 0.6, d['up'] + 0.09, -0.6 + i * 0.2), from_half(h, c + 0.6, d['up'] + 0.09, -0.6 + i * 0.2), 0.06, 0.07, '#54493e'))
        put(timber(rng, from_half(h, c - 0.6 + i * 0.2, d['up'] + 0.1, -0.6), from_half(h, c - 0.6 + i * 0.2, d['up'] + 0.1, 0.6), 0.06, 0.07, '#54493e'))
    EDGES.append(np.array([from_half(h, edge + 0.2 * math.sin(w * 4), d['up'] - 0.1, w) for w in np.arange(-w0, w0, 0.22)]))
# A ladder to the deck aft.
for s_ in (-0.28, 0.28):
    put(timber(rng, from_half(STERN, -7.6, 0.4, 1.4 + s_), from_half(STERN, -8.7, 3.7, 1.4 + s_), 0.14, 0.07, '#7a6850'))
for i in range(8):
    if i not in (2, 5):
        t = (i + 0.6) / 8.4
        put(timber(rng, from_half(STERN, -7.6 - 1.1 * t, 0.4 + 3.3 * t, 1.12), from_half(STERN, -7.6 - 1.1 * t, 0.4 + 3.3 * t, 1.68), 0.05, 0.16, '#8a7456'))

# --- spars and what hangs from them ----------------------------------------------------------------

SPARS = [(P(a), P(b), r) for a, b, r in W['spars']]


def on_spar(k, t):
    a, b, _ = SPARS[k]
    return a + (b - a) * t


for k, (a, b, r) in enumerate(SPARS):
    long = np.linalg.norm(b - a)
    d = (b - a) / long
    side = np.cross(d, (0, 1, 0)) if abs(d[1]) < 0.9 else np.array([1.0, 0, 0])
    side -= d * (side @ d)
    side /= np.linalg.norm(side)
    frame = np.stack([side, d, np.cross(side, d)])
    ys = np.linspace(0, long, int(long / 0.35) + 2)
    pole = lathe([(r * (1 - 0.4 * y / long) * (1 + 0.05 * noise(y * 3, k)), y) for y in ys] + [(1e-4, long)], 16, wear=[*(0.12 + 0.12 * noise(ys * 2, 5)), 0])
    pole.uv = pole.uv[..., ::-1]
    bits = [pole.paint('#75614a', WOOD)]
    for y in np.arange(0.6, long - 0.2, 1.7):
        rr = r * (1 - 0.4 * y / long)
        bits.append(lathe([(rr, y - 0.07), (rr + 0.025, y - 0.06), (rr + 0.025, y + 0.06), (rr, y + 0.07)], 16, wear=[0, 0.7, 0.7, 0]).paint('#4a3a36', IRON))
    put(join(bits).warp(lambda q: q @ frame + a))
    splinters(b, d, r * 1.3, 8)
    if k == 0:
        splinters(a, -d, r * 2, 10)
    for _ in range(int(long * 1.1)):
        t, w = rng.uniform(0.05, 0.95), rng.uniform(0, 2 * PI)
        n = side * math.cos(w) + frame[2] * math.sin(w)
        grow(a + d * long * t + n * r * (1 - 0.4 * t), n, rng.uniform(0.8, 1.2))
        weed(a + d * long * rng.uniform(0.05, 0.98), rng.uniform(0.3, 1.4), wide=0.045)
    EDGES.append(np.array([a + d * long * t + side * r * 1.1 * math.cos(t * long * 1.1) + frame[2] * r * 1.1 * math.sin(t * long * 1.1) for t in np.arange(0.05, 1, 0.22 / long)]))

top = on_spar(1, 1)
m0, m1 = SPARS[1][0], SPARS[1][1]
mast = (m1 - m0) / np.linalg.norm(m1 - m0)
# The crow's nest, with its floor half out.
c = on_spar(1, 0.8)
for i in range(11):
    if i in (4, 5, 9):
        continue
    a = i / 11 * 2 * PI
    out = np.array([math.cos(a), 0, math.sin(a)])
    put(timber(rng, c + out * 0.55, c + out * 0.78 + mast * 0.8, 0.05, 0.3, PLANKS[i % 5]))
for t, r in ((0.08, 0.6), (0.62, 0.76)):
    ring = np.linspace(0, 1.55 * PI, 26)
    put(tube(c + mast * t + np.stack([np.cos(ring + 2.7) * r, 0 * ring, np.sin(ring + 2.7) * r], 1), 0.03, 6, 0.5).paint('#4a3a36', IRON))
for i in range(5):
    w = -0.44 + i * 0.22
    e = math.sqrt(max(0.02, 0.58 ** 2 - w * w))
    put(timber(rng, c + (-e, 0, w), c + (e if i % 2 else e * 0.4, 0, w), 0.05, 0.19, PLANKS[(i + 2) % 5]))
# A yard, hanging by one end of its tie, and the topsail still laced to it, in ribbons.
y0, y1 = on_spar(1, 0.62) + (0.75, 0.75, 3.3), on_spar(1, 0.62) + (-0.15, -0.65, -2.9)
yard = (y1 - y0) / np.linalg.norm(y1 - y0)
ts = np.linspace(0, 1, 19)
pole = tube(y0 + np.outer(ts, y1 - y0), 0.085 + 0.055 * np.sin(ts * PI), 10, 0.25).paint('#6f5b45', WOOD)
put(pole)
splinters(y1, y1 - y0, 0.2, 6)
seams = np.linspace(0.05, 0.93, 12)
tatters = np.random.default_rng(14)
for k, (s0, s1) in enumerate(zip(seams, seams[1:])):
    long = [2.9, 3.4, 1.2, 2.2, 3.0, 0.7, 2.6, 3.3, 1.6, 2.4, 1.0][k]
    m = 26
    t = np.linspace(0, 1, m)
    for n in range(4):  # Whole at the top, then split down the weave into tatters that drift apart.
        reach = long * tatters.uniform(0.5, 1.0) * (1 if n % 3 else 0.8)
        drop = t * reach
        free = np.clip((drop - 0.35) / 1.6, 0, 1) ** 1.4
        half = 0.5 * (1 + 0.04 * (1 - free)) * (1 - 0.35 * free) * (0.12 + 0.88 * np.clip((1 - t) / 0.16, 0, 1) ** 0.5)
        half *= 1 - 0.3 * free * np.clip(noise(t * reach * 2.6 + k * 9 + n * 31, 4), 0, 1)
        turn, lean, way = tatters.uniform(-1.3, 1.3), tatters.uniform(-0.22, 0.22), tatters.uniform(0, 6)
        spin = turn * free + 0.35 * free * np.sin(drop * 2.1 + way)
        belly = np.sin(np.minimum(1, drop / 3.4) * PI * 0.8) * 0.8
        grid = np.zeros((5, m, 3))
        for i, f in enumerate(np.linspace(-1, 1, 5)):
            wide = (s1 - s0) * np.linalg.norm(y1 - y0) / 4
            e = s0 + (s1 - s0) * (n + 0.5) / 4
            off = f * half * wide
            along = off * np.cos(spin)
            q = y0 + (y1 - y0) * e + (0.1, -0.1, 0)
            fold = 0.07 * np.sin((e * 8.1 + along) * 7.4 + drop * 0.6) + 0.02 * f * f * free
            grid[i] = q + np.outer(along, yard) + np.column_stack([
                belly + fold + off * np.sin(spin) + 0.16 * free * np.sin(drop * 1.5 + way),
                -drop, lean * free * reach + 0.1 * free * np.sin(drop * 1.9 + way + 2)])
        uv = np.stack(np.meshgrid(np.linspace(0, 0.18, 5) + n * 0.18, drop, indexing='ij'), -1)
        for flip in (False, True):
            put(sheet(grid, uv, 0.25, flip=flip).paint('#a39a7c' if k not in (3, 7) else RED, CLOTH).shade(lambda q: 0.72 + 0.4 * noise(q[:, 1] * 1.7 + q[:, 2] * 3, 4)))
EDGES.append(y0 + np.outer(np.arange(0.02, 0.98, 0.035), y1 - y0) + (0, 0.13, 0))
# Shrouds with their ratlines on one side; on the other they have mostly gone.
for port in (0, 1):
    v0 = 0.0 if port == 0 else S['girth']
    feet = [skin(STERN, u, v0, 0.15) for u in (-12.6, -11.9, -11.2)]
    head = on_spar(1, 0.78)
    ropes = []
    for i, foot in enumerate(feet):
        t = np.linspace(0, 1, 15)
        line = head + np.outer(t, foot - head) - np.outer(np.sin(t * PI) * (0.18 + 0.12 * i), (0, 1, 0))
        if port and i == 1:  # Parted, and trailing.
            line = line[:9] - np.outer(np.linspace(0, 1, 9) ** 3 * 1.5, (0.2, 1, 0))
        put(rope(line, 0.032, '#7b6f55', step=2.6))
        ropes.append(line)
        EDGES.append(line[::1])
    if port == 0:
        for j in range(3, 14):
            if j in (6, 10):
                continue
            put(rope([ropes[0][j], (ropes[0][j] + ropes[1][j]) / 2 - (0, 0.04, 0), ropes[1][j], (ropes[1][j] + ropes[2][j]) / 2 - (0, 0.05, 0), ropes[2][j]], 0.018, '#8a7c5e', step=3.2))
for (u, v0) in ((-6.7, 0.0), (-6.7, S['girth'])):
    foot = skin(STERN, u, v0, 0.15)
    t = np.linspace(0, 1, 15)
    line = on_spar(1, 0.96) + np.outer(t, foot - on_spar(1, 0.96)) - np.outer(np.sin(t * PI) * 0.8, (0, 1, 0))
    put(rope(line, 0.036, '#7b6f55', step=2.6))
    EDGES.append(line)
    for k in range(4):
        weed(line[3 + k * 3], rng.uniform(0.4, 1.0), wide=0.05)
# From the bowsprit: a chain back to her stem, and a net hanging in rags.
put(more.chain(on_spar(2, 0.75), from_half(BOW, 15.6, 2.6, 0), 0.075, '#4f3b34'))
n0, n1 = on_spar(2, 0.15), on_spar(2, 0.8)
for i in range(9):
    t = i / 8
    p, long = n0 + (n1 - n0) * t, [1.0, 1.7, 1.4, 2.0, 1.2, 0.6, 1.5, 1.0, 0.4][i]
    put(tube([p, p + (0.05, -long * 0.5, 0.06), p + (0.0, -long, -0.05)], 0.013, 4).paint('#8a7c5e', ROPE))
    if i < 8:
        for j in range(1, 5):
            if j * 0.3 < min(long, [1.7, 1.4, 2.0, 1.2, 0.6, 1.5, 1.0, 0.4][i]):
                q = n0 + (n1 - n0) * (i + 1) / 8
                put(tube([p - (0, j * 0.3, 0), (p + q) / 2 - (0, j * 0.3 + 0.07, 0), q - (0, j * 0.3, 0)], 0.011, 4).paint('#8a7c5e', ROPE))

# --- her bell, in a frame somebody tore off her and stood up in the silt -----------------------------

B = P(W['bell'])
ground = float(floor(B[0], B[2]))
peak = B[1] + 0.75
for s_ in (-1, 1):
    foot, head = np.array([B[0] + s_ * 0.05, ground - 0.4, B[2] + s_ * 0.98]), np.array([B[0], peak + 0.22, B[2] + s_ * 0.8])
    put(timber(rng, foot, head, 0.24, 0.24, '#5f4e3e'))
    for e in (-1, 1):
        put(timber(rng, (B[0] + e * 0.95, floor(B[0] + e * 0.95, B[2] + s_ * 0.98) - 0.1, B[2] + s_ * 0.98), (B[0] + e * 0.06, ground + 1.5, B[2] + s_ * 0.9), 0.15, 0.13, '#6b5844'))
    t = np.linspace(0, 8 * PI, 80)
    put(rope(np.stack([B[0] + np.cos(t) * 0.16, peak - 0.04 + t / (8 * PI) * 0.18, B[2] + s_ * 0.8 + np.sin(t) * 0.16], 1), 0.022, '#93825c', step=2.4))
    for _ in range(5):
        k = rng.uniform(0.15, 0.95)
        n = np.array([rng.uniform(-1, 1), 0, rng.uniform(-1, 1)])
        grow(foot + (head - foot) * k + n / np.linalg.norm(n) * 0.12, n, 0.9)
put(timber(rng, (B[0], peak, B[2] - 1.25), (B[0], peak + 0.05, B[2] + 1.25), 0.24, 0.26, '#6b5844'))
put(timber(rng, (B[0] - 0.1, peak + 0.17, B[2]), (B[0] + 1.25, peak + 0.2, B[2]), 0.12, 0.13, '#6b5844'))
put(timber(rng, (B[0] + 0.05, peak - 0.5, B[2] + 0.02), (B[0] + 0.75, peak + 0.14, B[2]), 0.09, 0.09, '#5f4e3e'))
lamp_at = [B + (0.95, 0.25, 0), top + (0, 0.9, 0)]
glass = []
for k, at in enumerate(lamp_at):
    s = 1.0 if k == 0 else 0.8
    body = [lathe([(0.15 * s, -0.2 * s), (0.16 * s, -0.17 * s), (0.12 * s, -0.13 * s)], 10), lathe([(0.13 * s, 0.13 * s), (0.17 * s, 0.14 * s), (0.08 * s, 0.24 * s), (0.03 * s, 0.27 * s), (1e-4, 0.27 * s)], 10)]
    body += [tube([(math.cos(a) * 0.13 * s, -0.17 * s, math.sin(a) * 0.13 * s), (math.cos(a) * 0.13 * s, 0.14 * s, math.sin(a) * 0.13 * s)], 0.012, 5, 0.5) for a in np.arange(5) * 2 * PI / 5]
    body += [kit.ring(0.045, 0.011, 5, 12).turn('x', PI / 2).move(0, 0.3 * s, 0)]
    put(join(body).paint('#4c5a44', BRASS).move(*at))
    glass.append(lathe([(0.04 * s, -0.13 * s), (0.1 * s, -0.09 * s), (0.105 * s, 0.05 * s), (0.05 * s, 0.13 * s)], 12).paint('#7dffc0' if k == 0 else '#7fd0ff', CLAY).move(*at))
put(more.chain(lamp_at[0] + (0, 0.32, 0), np.array([B[0] + 0.95, peak + 0.13, B[2]]), 0.025, '#4a3a36'))
put(tube([top - mast * 0.3, top + (0.0, 0.7, 0)], 0.03, 6, 0.4).paint('#4a3a36', IRON))

bell = [lathe([(0.02, 0.02), (0.14, 0.0), (0.235, -0.07), (0.275, -0.2), (0.3, -0.42), (0.36, -0.58), (0.475, -0.7), (0.5, -0.76), (0.47, -0.79), (0.42, -0.745), (0.3, -0.58), (0.24, -0.4), (0.2, -0.16), (1e-4, -0.1)][::-1], 30)]
bell += [lathe([(r - 0.004, y - 0.018), (r + 0.016, y), (r - 0.004, y + 0.018)], 30, wear=[0, 0.9, 0]) for r, y in ((0.262, -0.14), (0.29, -0.36), (0.372, -0.6))]
bell += [kit.ring(0.07, 0.025, 7, 14).move(0, 0.06, 0)]
bell = join(bell).paint('#b08a3e', BRASS)
green = rgb('#4f8a72')
k = np.clip(0.5 + noise(bell.co[..., 1] * 7 + np.arctan2(bell.co[..., 0], bell.co[..., 2]) * 2.5, 3), 0, 1)[..., None] ** 1.5
bell.tint = bell.tint * (1 - k * 0.8) + green * k * 0.8
bell = join(bell, tube([(0, -0.12, 0), (0, -0.7, 0)], 0.022, 6, 0.4).paint('#3f3634', IRON), more.ball(0.085, '#3f3634', IRON, 10).move(0, -0.76, 0))

# --- what spilled out of her, on the shelf and down the steps of the trench --------------------------

r2 = np.random.default_rng(12)


def clear(x, z, near):
    q = np.array([x, 0, z])
    if np.hypot(LOOT[:, 0] - x, LOOT[:, 1] - z).min() < near or np.hypot(x - B[0], z - B[2]) < 1.6:
        return False
    return True


def level(x, z):
    """Is it flat enough here for a thing to have come to rest?"""
    return max(abs(floor(x + 0.6, z) - floor(x - 0.6, z)), abs(floor(x, z + 0.6) - floor(x, z - 0.6))) < 0.7


def lie(s, x, z, sunk, tilt=0.0, turn=0.0):
    put(s.turn('x', tilt).turn('y', turn).move(x, float(floor(x, z)) - sunk, z))


count = 0
while count < 150:  # Close in, and thinner further off and further down.
    a, far = r2.uniform(0, 2 * PI), 2 + 26 * r2.random() ** 0.9
    x, z = math.cos(a) * far * 0.9, math.sin(a) * far + 4
    if r2.random() < 0.3:
        x, z = r2.uniform(-16, 24), r2.uniform(24, 56)
    if not level(x, z) or not clear(x, z, 0.9):
        count += 1
        continue
    kind = count % 10
    turn = r2.uniform(0, 6)
    if kind == 0:
        s = cask(0.32, 0.86)
        s.tint = s.tint * np.array([0.62, 0.74, 0.66])
        lie(s, x, z, 0.26, r2.choice([1.5, 0.5, 1.25]), turn)
        grow(np.array([x, float(floor(x, z)) + 0.3, z]), (0, 1, 0), 1.0)
    elif kind == 1:
        s = her.box(0.72, 0.58, 0.6)
        s.tint = s.tint * np.array([0.62, 0.74, 0.66])
        lie(s, x, z, 0.24, r2.uniform(-0.45, 0.45), turn)
    elif kind in (2, 3):
        for _ in range(int(r2.integers(2, 6))):
            q = x + r2.uniform(-0.4, 0.4), z + r2.uniform(-0.4, 0.4)
            lie(more.ball(0.085, '#4a3c38', IRON, 9), *q, -0.04)
    elif kind == 4:
        s = lathe([(1e-4, 0), (0.05, 0), (0.055, 0.02), (0.055, 0.17), (0.02, 0.23), (0.02, 0.3), (1e-4, 0.3)], 10).paint(['#3f6a4a', '#4a6a72'][count % 2], (0, 0.2, 1))
        lie(s, x, z, -0.04, 1.4, turn)
    elif kind == 5:
        r = r2.uniform(0.13, 0.24)
        lie(lathe([(r * 0.6, 0), (r, r * 0.8), (r * 0.8, r * 1.7), (r * 0.5, r * 1.9), (r * 0.55, r * 2.1), (r * 0.4, r * 2.1), (r * 0.36, r * 1.7), (1e-4, r)], 14).paint('#9a6a4c', CLAY, 0.15, rng), x, z, r * 0.5, r2.uniform(0.5, 1.5), turn)
    elif kind == 6:  # A length of her frame, half sunk.
        t = np.linspace(-1, 1, 7)
        line = np.stack([t * 1.3, 0.9 * (1 - t * t), 0 * t], 1)
        lie(sweep(rng, line, 0.22, 0.2, FRAME[count % 3], step=0.4), x, z, 0.3, r2.uniform(-0.5, 0.5), turn)
    else:
        for _ in range(3):
            q = x + r2.uniform(-0.8, 0.8), z + r2.uniform(-0.8, 0.8)
            s = board(r2.uniform(0.7, 2.6), 0.08, r2.uniform(0.2, 0.36), rng, step=0.3, rough=0.012, chips=0.9).paint(PLANKS[int(r2.integers(5))], WOOD, 0.2, rng)
            lie(s.turn('z', r2.uniform(-0.16, 0.16)), *q, 0.0, r2.uniform(-0.25, 0.25), r2.uniform(0, 6))
        grow(np.array([x, float(floor(x, z)) + 0.05, z]), (0, 1, 0), 1.0)
    count += 1
# The anchor that did not hold, its chain over the lip, and a stove that went a step further.
hook = join(tube([(0, 0, 0), (0, 2.6, 0)], 0.1, 10, 0.4), tube(smooth_path([(-1.1, 0.75, 0), (-0.75, 0.2, 0), (0, -0.05, 0), (0.75, 0.2, 0), (1.1, 0.75, 0)], 0.09), 0.11, 9, 0.4), kit.ring(0.22, 0.045, 7, 18).turn('x', PI / 2).move(0, 2.8, 0),
            *(lathe([(0.02, 0), (0.2, 0.12), (0.03, 0.5)], 4).move(s_ * 1.12, 0.6, 0) for s_ in (-1, 1))).paint('#4f3b34', IRON)
ax, az = 13.5, 16.6
lie(join(hook, timber(rng, (0, 2.3, -1.1), (0, 2.3, 1.1), 0.2, 0.18, '#5c4d3c')), ax, az, 0.4, 0.75, 0.6)
way = [from_half(BOW, 14.2, 5.4, 1.5), from_half(BOW, 14.6, 2.0, 2.3)]
for t in np.linspace(0, 1, 5):
    q = way[1] * (1 - t) + np.array([ax, 0, az]) * t + (math.sin(t * 5) * 0.6, 0, math.cos(t * 7) * 0.4)
    q[1] = float(floor(q[0], q[2])) + 0.07
    way.append(q)
for a, b in zip(way, way[1:]):
    put(more.chain(a, b, 0.085, '#4f3b34'))
# Her wheel leans in the silt between the halves.
wheel = kit.wheel(np.random.default_rng(4), 0.72)
wheel.tint = wheel.tint * np.array([0.6, 0.72, 0.64])
put(wheel.turn('x', -0.95).turn('y', 2.2).move(-0.6, float(floor(-0.6, 5.5)) + 0.42, 5.5))

# --- bright things along her edges -------------------------------------------------------------------

life = []
for line in EDGES:
    if len(line) < 3:
        continue
    run = noise(np.arange(len(line)) * 0.16 + rng.uniform(0, 99), 3)
    hue = rng.random()
    for i, q in enumerate(line):
        if run[i] < -0.05 or rng.random() < 0.25 or q[1] < floor(q[0], q[2]):
            continue
        r = rng.uniform(0.014, 0.032) * (0.8 + run[i])
        bud = lathe([(1e-4, -r), (r, 0), (1e-4, r)], 5).move(*(q + rng.uniform(-0.08, 0.08, 3)))
        t = np.clip(hue + rng.uniform(-0.25, 0.25), 0, 1)
        bud.paint(rgb('#2fe6d8') * (1 - t) + rgb('#7a6cff') * t, CLAY)
        bud.wear[:] = (i * 0.045) % 1
        life.append(bud)

wreck = join(her.parts)
gx, gz = np.arange(SAND.shape[0]) + CORNER[0], np.arange(SAND.shape[1]) + CORNER[1]
G = np.stack(np.meshgrid(gx, gz, indexing='ij'), -1)
sand = sheet(np.stack([G[..., 0], SAND, G[..., 1]], -1), G, flip=True)
if sand.flat_normals[:, 1].mean() < 0:
    sand = sheet(np.stack([G[..., 0], SAND, G[..., 1]], -1), G)
sky = bake.open_sky(join(wreck, sand), 1.8, 32)[:len(wreck)]
wreck.tint *= (0.26 + 0.74 * sky ** 0.8)[..., None]
# Silt on whatever faces up, and a century of green on the rest.
up = np.clip(wreck.normals()[..., 1], 0, 1)[..., None] ** 2
speck = np.clip(0.5 + 0.6 * noise(wreck.co[..., 0] * 3.1 + wreck.co[..., 2] * 4.3, 6), 0, 1)[..., None]
dull = (wreck.mat[:, 2] < 0.5)[:, None, None]
wreck.tint += (rgb('#8f9384') * (0.35 + 0.65 * sky[..., None]) - wreck.tint) * up * speck * 0.4 * dull
patch = np.clip(noise(wreck.co[..., 0] * 0.9 + wreck.co[..., 1] * 1.3, 11) + 0.1, 0, 1)[..., None]
wreck.tint += (wreck.tint.mean(-1, keepdims=True) * rgb('#7fb597') * 2.2 - wreck.tint) * patch * 0.5 * dull
seen = (sky.max(1) > 0.02) | (np.linalg.norm(wreck.co - np.roll(wreck.co, 1, axis=1), axis=2).max(1) > 0.3)
wreck.keep(seen)
write_glb('public/models/hulk.glb', {'hulk': wreck, 'bell': bell, 'lamp': join(glass), 'life': join(life)})
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    y = float(floor(0, 0))
    lamps = [('AREA', (4, y + 24, 10), (0.8, 1, 0.95), 9000, 14, (0, y, 0)), ('AREA', (-28, y + 10, 26), (0.5, 0.65, 1), 5000, 14, (0, y, 0))]
    sand.paint('#8a8a6c', CLAY)
    for name, eye, target in (('port', (-6, y + 9, 27), (0, y + 3, 0)), ('stern', (-25, y + 5, 9), (-8, y + 3, 0)), ('bow', (24, y + 6, 18), (9, y + 3, 4)), ('break', (3, y + 3, 14), (-4, y + 2, 0))):
        stage.picture(f"{os.environ['GROTWORKS_LOOK']}/hulk-{name}.png", [wreck, sand], eye, target, 30, (800, 500), 8, lamps)
