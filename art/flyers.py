"""
What the gnomes send up after the aeroplane, in pieces that the game moves, each with its bow along +X.
`craft` makes public/models/flyers.glb: the pedal-copter, the rocket goose, the boarding balloon, an umbrella, and our own
turrets' guns, which point along -Z. `decorum` makes public/models/decorum.glb: the airship, its gas bags, lids and screws.
Everything of theirs is new, straight, and polished on Thursdays. `GROTWORKS_LOOK=folder` leaves pictures, and `GROTWORKS_VIEWS=copter,goose` says which.
"""
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake, cabin_kit as more
from grot.clay import ball, chain, clay, limb, meet, mirrored
from grot.glb import write_glb
from grot.hull import upright
from grot.outdoor import board, timber
from grot.piece import Piece, painted
from grot.shape import BRASS, CLOTH, IRON, ROPE, WOOD, join, lathe, rgb, sheet, smooth_path, tube

PI = math.pi
WHAT = sys.argv[-1]
rng = np.random.default_rng(1907)
CREAM, BLUE, RED, GOLD, STEEL, LEATHER, WICKER, OAK = '#efe8d6', '#3f6f9c', '#b3392c', '#d0a13c', '#565862', '#5b3626', '#b98f56', '#8d6a45'
ENAMEL = (0.05, 0.35, 0.8)
V = lambda *a: np.array(a, float)


def bar(points, r, colour=STEEL, mat=IRON, sides=7, wear=0.25, step=0.06):
    return tube(smooth_path(points, step) if len(points) > 2 else np.array(points, float), r, sides, wear).paint(colour, mat)


def cord(points, r=0.012, colour='#cbb78a', sides=5):
    return bar(points, r, colour, ROPE, sides, 0, 0.12)


def two(s):
    """Something thin, seen from both sides."""
    back = s.copy()
    for f in ('co', 'uv', 'tint', 'wear'):
        setattr(back, f, getattr(back, f)[:, ::-1])
    return join(s, back)


def cloth(P, colours=(CREAM,), across=False, wear=None):
    """A cloth through a grid of points, in stripes down it, or across."""
    P = np.asarray(P, float)
    run = lambda ax: np.concatenate([np.zeros((1,) + P.shape[1 - ax:2 - ax]) if ax == 0 else np.zeros((P.shape[0], 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=ax), axis=2), ax)], ax)
    s = sheet(P, np.stack([run(0), run(1)], -1), wear).paint(colours[0], CLOTH)
    m, n = P.shape[0] - 1, P.shape[1] - 1
    i, j = np.divmod(np.arange(m * n), n)
    k = (j * len(colours) // n) if across else (i * len(colours) // m)
    s.tint = np.array([rgb(c) for c in colours])[k][:, None].repeat(4, 1)
    return s


def wicker(rx, rz, y0, y1, flare=0.12, square=2.0, rows=None, posts=22):
    """A basket, woven: rx and rz half across, `square` how far from oval it is."""
    rows = rows or int((y1 - y0) / 0.052)
    a = np.linspace(0, 2 * PI, posts * 2 + 1)
    c, s = np.cos(a), np.sin(a)
    ring = lambda k: np.column_stack([np.sign(c) * np.abs(c) ** (2 / square) * rx * k, np.sign(s) * np.abs(s) ** (2 / square) * rz * k])
    bits = []
    for i in range(rows):
        part = i / max(1, rows - 1)
        # In front of one stake and behind the next, and the other way about above.
        k = 1 - flare * (1 - part) ** 1.6 + 0.028 * np.where((np.arange(len(a)) // 1 + i) % 2, 1, -1) * 0.6
        xz = ring(k)
        p = np.column_stack([xz[:, 0], np.full(len(a), y0 + (y1 - y0) * part), xz[:, 1]])
        bits.append(tube(p, 0.031, 5, 0.25, caps=False).paint(WICKER, ROPE, 0.16, rng))
    inner = [ring(1 - flare * (1 - t) ** 1.6 - 0.03) for t in np.linspace(0, 1, 6)]
    P = np.stack([np.column_stack([q[:, 0], np.full(len(a), y0 + (y1 - y0) * t), q[:, 1]]) for q, t in zip(inner, np.linspace(0, 1, 6))], 1)
    bits.append(two(sheet(P, P[..., :2]).paint('#4d3520', ROPE)))
    base = ring(1 - flare)
    P = np.stack([np.column_stack([base[:, 0] * k, np.full(len(a), y0), base[:, 1] * k]) for k in (1, 0.02)], 1)
    bits.append(two(sheet(P, P[..., [0, 2]]).paint('#6e4d2c', ROPE)))
    top = ring(1.0)
    bits.append(tube(np.column_stack([top[:, 0], np.full(len(a), y1 + 0.02), top[:, 1]]), 0.048, 8, 0.5, caps=False).paint(LEATHER, (0, 0.5, 1)))
    return join(bits)


def spoked(r, thick=0.03, spokes=12, colour=GOLD):
    """A bicycle's wheel, its axle along Z."""
    a = np.linspace(0, 2 * PI, 33)
    rim = np.column_stack([np.cos(a), np.sin(a), 0 * a])
    bits = [tube(rim * r, thick, 8, 0.2, caps=False).paint('#2a2628', (0, 0.8, 1)), tube(rim * (r - thick), thick * 0.62, 6, 0.6, caps=False).paint(colour, BRASS)]
    for i in range(spokes):
        t = i / spokes * 2 * PI
        bits.append(tube([(math.cos(t) * 0.03, math.sin(t) * 0.03, 0.04 * (-1) ** i), (math.cos(t) * (r - thick), math.sin(t) * (r - thick), 0)], 0.006, 4, 0.2).paint('#c4c6cc', IRON))
    bits.append(lathe([(0.012, -0.07), (0.045, -0.06), (0.035, 0), (0.045, 0.06), (0.012, 0.07)], 10).turn('x', PI / 2).paint(colour, BRASS))
    return join(bits)


def turned(profile, axis='x', colour=GOLD, mat=BRASS, sides=16):
    s = lathe(profile, sides).paint(colour, mat)
    return s.turn('z', -PI / 2) if axis == 'x' else s.turn('x', -PI / 2) if axis == '-z' else s


def pennant(at, long, tall, colours, waves=1.5):
    """A flag flying aft from a place."""
    x, y = np.linspace(0, 1, 13), np.linspace(0, 1, 5)
    X, Y = np.meshgrid(x, y, indexing='ij')
    P = np.stack([at[0] - X * long, at[1] - Y * tall * (1 - 0.55 * X) - X * tall * 0.22, at[2] + 0.12 * long * X * np.sin(X * waves * 2 * PI + 0.6)], -1)
    return two(cloth(P, colours, across=True))


def lamp(at, r=0.09):
    """A carriage lamp facing forwards. What shines in it is put into `glowing`."""
    glowing.append(turned([(1e-4, 0), (r * 0.8, 0.0), (r * 0.8, 0.012), (1e-4, 0.03)], colour='#ffd9a0').move(at[0] + r * 1.12, at[1], at[2]))
    return turned([(1e-4, -r * 1.2), (r * 0.5, -r * 1.1), (r * 0.95, -r * 0.3), (r, r), (r * 1.18, r * 1.1), (r * 1.18, r * 1.35), (r * 0.9, r * 1.3), (r * 0.8, r)]).move(*at)


glowing, shapes = [], {}


def feather(long, wide, tip, colour=CREAM, bend=0.05):
    """One feather, along +Z, its flat side up."""
    t, w = np.linspace(0, 1, 7), np.array([-1, -0.5, 0, 0.5, 1])
    wide_at = wide / 2 * np.sin(np.clip(t * 0.93 + 0.07, 0, 1) * PI) ** 0.42 * (0.62 + 0.38 * t)
    T, W = np.meshgrid(t, w, indexing='ij')
    P = np.stack([W * wide_at[:, None], 0.012 * (1 - W ** 2) - bend * T ** 2 * long, T * long], -1)
    s = cloth(P, (colour,), wear=np.tile(np.array([0.5, 0, 0.7, 0, 0.5]), (7, 1)))
    if tip:
        far = s.centres[:, 2] > long * 0.62
        s.tint[far] = rgb(tip)
    s.shade(lambda p: 0.78 + 0.22 * np.clip(p[:, 2] / long * 2, 0, 1))
    return two(s)


def craft():
    # --- the pedal-copter: a bath chair that has been told it can fly ---
    bits = [wicker(0.56, 0.4, -0.42, 0.06, 0.2, 2.6).move(0.02, 0, 0)]
    hub = V(0.1, 1.12, 0)
    for x in (-0.46, 0.52):
        for s in (-1, 1):
            bits.append(bar([(x, 0.02, s * 0.3), (x * 0.92, 0.5, s * 0.29), tuple(hub + V(x * 0.12, -0.02, s * 0.03))], 0.026, CREAM, ENAMEL))
            bits.append(more.ball(0.045, GOLD, BRASS, 8).move(x, 0.04, s * 0.3))
    # The gear that the chain turns, and the chain.
    bits.append(turned([(0.03, -0.02), (0.15, -0.02), (0.16, 0), (0.15, 0.02), (0.03, 0.02)], 'y', sides=18).move(*(hub - V(0, 0.1, 0))))
    for i in range(12):
        t = i / 12 * 2 * PI
        bits.append(turned([(0.018, 0), (0.012, 0.03), (1e-4, 0.03)], sides=5).turn('y', -t).move(hub[0] + math.cos(t) * 0.16, hub[1] - 0.1, math.sin(t) * 0.16))
    for d in (-0.05, 0.05):
        bits.append(bar([(0.3 + d, -0.3, 0.47), (0.24 + d, 0.4, 0.36), (0.13 + d, 0.98, 0.17)], 0.011, '#3a3a40', IRON, 5))
    # Wheels, for landing on lawns.
    for (x, y, z, r) in ((0.72, -0.62, 0, 0.3), (-0.52, -0.7, 0.33, 0.22), (-0.52, -0.7, -0.33, 0.22)):
        bits.append(spoked(r, 0.03 if r > 0.25 else 0.026).move(x, y, z))
        for s in (-1, 1) if z == 0 else (0,):
            bits.append(bar([(x, y, z + s * 0.07), (x * 0.82, -0.42, z * 0.8 + s * 0.09), (x * 0.6, -0.2, z * 0.7 + s * 0.12)], 0.022, CREAM, ENAMEL))
    bits.append(bar([(-0.52, -0.7, -0.33), (-0.52, -0.7, 0.33)], 0.018))
    # A mudguard, as it would not do to be splashed.
    a = np.linspace(0.35, 2.5, 12)
    guard = np.stack([np.stack([0.72 + np.cos(a) * 0.37, -0.62 + np.sin(a) * 0.37, np.full(12, z)], -1) for z in (0.07, 0, -0.07)], 1)
    guard[:, 1, :2] += np.stack([np.cos(a), np.sin(a)], -1) * 0.02
    bits.append(two(sheet(guard, guard[..., :2]).paint(RED, ENAMEL)))
    # The tail, in lattice, with a fin that has somebody's arms on it.
    end = V(-1.72, 0.12, 0)
    rails = [V(-0.5, 0.0, -0.2), V(-0.5, 0.0, 0.2), V(-0.48, 0.42, 0)]
    for r in rails:
        bits.append(bar([tuple(r), tuple(end + (r - rails[0]) * 0.08)], 0.02, CREAM, ENAMEL))
    for k in np.linspace(0.12, 0.86, 6):
        q = [r + (end - r) * k for r in rails]
        q2 = [r + (end - r) * min(1, k + 0.13) for r in rails]
        for i in range(3):
            bits.append(tube([q[i], q2[(i + 1) % 3]], 0.009, 4, 0.2).paint(GOLD, BRASS))
    u, v = np.linspace(0, 1, 9), np.linspace(0, 1, 7)
    U, W = np.meshgrid(u, v, indexing='ij')
    fin = np.stack([-1.42 - U * 0.62 - 0.14 * np.sin(W * PI), 0.12 + (W - 0.42) * (0.55 + 0.4 * U), 0.015 * np.sin(U * 9)], -1)
    bits.append(two(cloth(fin, (RED, RED, CREAM, RED, RED), across=True)))
    bits.append(bar([tuple(p) for p in np.concatenate([fin[:, 0], fin[-1, 1:], fin[::-1, -1][1:]])], 0.016, GOLD, BRASS, 6))
    for s in (-1, 1):
        plane = np.stack([-1.3 - U * 0.42, 0.14 + 0 * U, s * (0.03 + W * 0.52)], -1)
        bits.append(two(cloth(plane, (RED, CREAM, RED), across=True)))
        bits.append(bar([(-1.3, 0.14, s * 0.03), (-1.34, 0.14, s * 0.55), (-1.72, 0.14, s * 0.55)], 0.014, GOLD, BRASS, 6))
    # In front: a windscreen's frame, handlebars, a bell, a lamp, and a horn for corners.
    a = np.linspace(0, PI, 13)
    bits.append(bar([(0.5 + 0.06 * math.sin(t), 0.08 + 0.32 * math.sin(t), 0.33 * math.cos(t)) for t in a], 0.018, GOLD, BRASS))
    bits.append(bar([(0.27, 0.12, -0.27), (0.34, 0.2, -0.16), (0.42, 0.14, 0), (0.34, 0.2, 0.16), (0.27, 0.12, 0.27)], 0.018))
    for s in (-1, 1):
        bits.append(bar([(0.27, 0.12, s * 0.27), (0.17, 0.09, s * 0.29)], 0.026, LEATHER, (0, 0.6, 1)))
    bits.append(turned([(0.055, 0), (0.05, 0.03), (0.02, 0.05), (1e-4, 0.055)], 'y').move(0.36, 0.2, -0.12))
    bits.append(lamp((0.66, 0.0, 0)))
    bits.append(bar([(0.45, -0.06, -0.43), (0.62, -0.05, -0.47), (0.72, 0.05, -0.47), (0.62, 0.12, -0.47), (0.56, 0.02, -0.47), (0.8, -0.02, -0.47)], 0.018, GOLD, BRASS))
    bits.append(turned([(0.018, 0), (0.03, 0.1), (0.09, 0.17), (0.1, 0.17), (0.03, 0.08)]).move(0.8, -0.02, -0.47))
    # What it shoots with: a blunderbuss, with a hopper of whatever comes to hand.
    bits.append(turned([(1e-4, 0), (0.07, 0.0), (0.08, 0.05), (0.06, 0.12), (0.052, 0.55), (0.062, 0.57), (0.062, 0.6), (0.055, 0.63), (0.09, 0.8), (0.13, 0.86), (0.135, 0.89), (0.11, 0.88), (0.05, 0.7)]).move(0.42, -0.02, 0.47))
    bits.append(turned([(0.03, 0), (0.05, 0.06), (0.13, 0.17), (0.14, 0.17), (0.12, 0.15)], 'y', STEEL, IRON).move(0.52, 0.04, 0.47))
    bits.append(bar([(0.42, -0.02, 0.47), (0.3, -0.04, 0.47), (0.2, -0.12, 0.46)], 0.035, OAK, WOOD))
    bits += [bar([(0.1, 1.1, 0), (0.1, 1.42, 0)], 0.012), pennant((0.1, 1.62, 0), 0.5, 0.2, (BLUE, CREAM, BLUE)).move(0, 0, 0), bar([(0.1, 1.3, 0), (0.1, 1.64, 0)], 0.01, GOLD, BRASS)]
    shapes['copter'] = join(bits)
    # Its pedals, about the axle they turn on.
    bits = [bar([(0, 0, -0.5), (0, 0, 0.5)], 0.018), turned([(0.02, -0.012), (0.12, -0.012), (0.12, 0.012), (0.02, 0.012)], 'y', sides=20).turn('x', PI / 2).move(0, 0, 0.47)]
    for s in (-1, 1):
        bits += [bar([(0, 0, s * 0.5), (s * 0.15, 0, s * 0.52)], 0.014), board(0.1, 0.03, 0.12, rng, crooked=False).move(s * 0.15, 0, s * 0.59).paint('#2f2a2a', (0, 0.8, 1))]
    shapes['crank'] = join(bits)
    # Four sails, like a windmill's that has been to a good school.
    bits = [turned([(0.05, -0.08), (0.12, -0.05), (0.13, 0.02), (0.08, 0.07), (0.035, 0.1), (0.04, 0.13), (1e-4, 0.16)], 'y')]
    for k in range(4):
        u, v = np.linspace(0, 1, 10), np.linspace(0, 1, 5)
        U, W = np.meshgrid(u, v, indexing='ij')
        z = -0.05 + W * 0.34 * (0.75 + 0.25 * U)
        P = np.stack([0.26 + U * 1.42, 0.02 - z * 0.3 - 0.035 * np.sin(W * PI) + 0.03 * U, z], -1)
        bits.append(join(two(cloth(P, (CREAM, BLUE, CREAM, CREAM, CREAM, CREAM, CREAM, RED, CREAM))), bar([(0.08, 0.02, 0), (1.7, 0.06, -0.03)], 0.022, OAK, WOOD, 6),
                         *[bar([tuple(p) for p in P[i]], 0.009, OAK, WOOD, 4) for i in (0, 2, 4, 6, 9)], cord([(0, 0.15, 0), tuple(P[5, 3])], 0.006)).turn('y', k * PI / 2))
    shapes['rotor'] = join(bits)

    # --- the goose. It did not volunteer ---
    g = Piece()
    down = lambda p, n: painted(CREAM, ('#b9b6bd', (0, -.3, .2), .3, .5))(p, n) * (0.9 + 0.12 * np.sin(p[:, 2] * 46 + 2.2 * np.sin(p[:, 0] * 25) + 3 * np.sin(p[:, 1] * 17)))[:, None]
    body = clay((ball((0, 0, .05), (.35, .32, .70)), 0), (ball((0, -.04, -.36), (.29, .28, .36)), .12), (chain([(0, .06, -.6), (0, .20, -.9), (0, .30, -1.18), (0, .40, -1.42)], [.19, .125, .105, .10], .03), .12),
                (ball((0, .43, -1.46), (.125, .125, .175)), .05), (limb((0, .06, .62), (0, .20, 1.02), .17, .05), .12))
    g.add(body, ((-.45, -.45, -1.75), (.45, .7, 1.2)), .016, 5200, down, rough=.9, wear=.1)
    bill = clay((limb((0, .41, -1.58), (0, .365, -1.82), .072, .042), .0), (ball((0, .36, -1.80), (.062, .024, .07)), .03))
    lower = clay((limb((0, .355, -1.57), (0, .275, -1.76), .042, .026), 0), (ball((0, .27, -1.75), (.042, .014, .05)), .02))
    g.add(bill, ((-.1, .28, -1.95), (.1, .52, -1.5)), .009, 700, painted('#e0761c', ('#6b2c10', (.03, .40, -1.72), .02, .8)), rough=.4)
    g.add(lower, ((-.1, .2, -1.9), (.1, .42, -1.5)), .009, 400, '#c65f16', rough=.4)
    eye = mirrored(ball((.108, .475, -1.50), .042))
    g.add(eye, ((-.16, .42, -1.56), (.16, .53, -1.44)), .008, 400, lambda p, n: np.where((np.hypot(p[:, 1] - .475, p[:, 2] + 1.515) < .02)[:, None], rgb('#0e0a0c'), rgb('#f6f0e2')), rough=.12, wear=0)
    # It has been insulted.
    g.add(mirrored(limb((.085, .515, -1.60), (.128, .555, -1.44), .020, .012)), ((-.17, .48, -1.65), (.17, .59, -1.40)), .008, 300, '#8f8b92', wear=0)
    helmet = lambda p: np.maximum(np.maximum(body(p) - .018, p[:, 2] + 1.30 - 0), np.maximum(-1.47 - p[:, 2] + .0, .395 - p[:, 1]))
    g.add(helmet, ((-.18, .38, -1.5), (.18, .62, -1.25)), .009, 700, painted(LEATHER), rough=.45)
    goggles = mirrored(lambda p: np.hypot(np.hypot(p[:, 1] - .475, p[:, 2] + 1.505) - .060, p[:, 0] - .118) - .016)
    g.add(goggles, ((-.16, .37, -1.62), (.16, .58, -1.40)), .008, 800, GOLD, rough=.25, metal=.9)
    feet = mirrored(clay((limb((.13, -.27, .30), (.15, -.30, .72), .032, .024), 0), *[(limb((.15, -.30, .72), (.15 + d, -.27, 1.0), .022, .015), .02) for d in (-.07, 0, .07)], (ball((.15, -.285, .88), (.075, .012, .12)), .02)))
    g.add(feet, ((-.3, -.4, .2), (.3, -.18, 1.05)), .010, 700, '#d8701c', rough=.5)
    for z in (-.18, .42):
        g.add(lambda p, z=z: meet(body(p) - .016, np.abs(p[:, 2] - z) - .032, .006), ((-.42, -.42, z - .06), (.42, .42, z + .06)), .012, 700, painted(LEATHER), rough=.5)
    bits = [g.shape()]
    rocket = [turned([(0.11, 0.0), (0.15, 0.02), (0.13, 0.1), (0.17, 0.12), (0.17, 0.16)], colour=STEEL, mat=IRON)]
    for i, c in enumerate((RED, CREAM, RED, CREAM, RED)):
        rocket.append(turned([(0.18, 0.16 + i * 0.22), (0.18, 0.17 + i * 0.22), (0.18, 0.37 + i * 0.22), (0.18, 0.38 + i * 0.22)], colour=c, mat=ENAMEL, sides=18))
    rocket += [turned([(0.19, 1.25), (0.2, 1.27), (0.19, 1.3)]), turned([(0.185, 1.29), (0.165, 1.4), (0.11, 1.56), (0.04, 1.68), (1e-4, 1.71)], colour='#e2b02c', mat=ENAMEL, sides=18)]
    for k in range(3):
        P = np.array([[(0.42, 0.17, 0), (0.42, 0.18, 0)], [(0.2, 0.17, 0), (0.12, 0.34, 0)], [(0.04, 0.17, 0), (-0.14, 0.38, 0)]], float)
        rocket.append(two(sheet(P, P[..., :2], 0.5).paint(BLUE, ENAMEL)).turn('x', PI / 2 + k * 2 * PI / 3))
    bits.append(join(rocket).move(-1.0, 0.52, 0))
    bits.append(join(*[bar([(x, 0.0, -0.36), (x, 0.34, -0.31), (x, 0.7, -0.12), (x, 0.725, 0), (x, 0.7, 0.12), (x, 0.34, 0.31), (x, 0.0, 0.36)], 0.022, LEATHER, (0, 0.6, 1)) for x in (-0.42, 0.18)]))
    # A scarf. Whoever tied the rocket on is not a monster.
    a = np.linspace(0, 2 * PI, 15)
    bits.append(tube(np.column_stack([1.02 + 0.03 * np.sin(a * 2), 0.24 + np.cos(a) * 0.15, np.sin(a) * 0.15]), 0.045, 7, 0.1, caps=False).paint(RED, CLOTH))
    for s, long in ((-1, 0.95), (1, 0.75)):
        X, Y = np.meshgrid(np.linspace(0, 1, 14), np.linspace(0, 1, 3), indexing='ij')
        P = np.stack([0.98 - X * long, 0.3 + 0.12 * np.sin(X * 7 + s) * X - 0.1 * Y, s * (0.14 + X * 0.38) + 0.05 * np.sin(X * 9)], -1)
        bits.append(two(cloth(P, (RED, CREAM) * 3 + (RED,))))
    shapes['goose'] = join(bits)
    # A wing in two parts, out along +Z from the shoulder and from the elbow.
    for name, long, n, chord, tip in (('wing_in', 0.72, 9, 0.62, None), ('wing_out', 0.62, 9, 0.7, '#3b3a42')):
        out = name == 'wing_out'
        bits = [bar([(0.2, 0, -0.06), (0.24, 0.02, long * 0.5), (0.2, 0, long)] if not out else [(0.2, 0, 0), (0.16, 0.01, 0.3), (0.02, 0, 0.62)], [0.062, 0.05, 0.04][0] if not out else 0.045, CREAM, CLOTH, 8)]
        for row, (size, lift) in enumerate(((1, 0), (0.55, 0.022))):
            for i in range(n):
                t = i / (n - 1)
                z = t * long
                # Backwards by the body, and fanned out at the tip.
                fan = -PI / 2 + (0.12 + (1.25 * t ** 1.4 if out else 0.1 * t))
                f = feather(chord * size * (1 + (0.35 * math.sin(t * PI) if out else 0)), 0.15, tip if row == 0 else None).turn('y', fan)
                front = 0.2 - (0.18 * t ** 2 if out else 0)
                bits.append(f.move(front, lift + i * 0.0012, z))
        shapes[name] = join(bits)

    # --- the boarding balloon: as clean as the day it was sewn ---
    prof = np.array([(1e-3, 8.02), (0.5, 7.97), (1.2, 7.66), (1.95, 7.02), (2.45, 6.2), (2.66, 5.35), (2.6, 4.6), (2.25, 3.8), (1.7, 3.1), (1.1, 2.5), (0.72, 2.16)])
    k = np.linspace(0, len(prof) - 1, 25)
    from_ = np.arange(len(prof))
    prof = smooth_path(np.column_stack([prof, 0 * from_]), 0.24)[:, :2]
    gores, each = 14, 6
    a = np.linspace(0, 2 * PI, gores * each + 1)
    puff = 1 + 0.045 * np.abs(np.sin(a * gores / 2)) ** 0.7
    P = np.stack([np.outer(np.cos(a) * puff, prof[:, 0]), np.tile(prof[:, 1], (len(a), 1)), -np.outer(np.sin(a) * puff, prof[:, 0])], -1)[:, ::-1]
    s = cloth(P, (CREAM, BLUE) * (gores // 2))
    mid = s.centres[:, 1]
    band = np.abs(mid - 5.0) < 0.36
    s.tint[band] = rgb(RED)
    s.tint[(np.abs(np.abs(mid - 5.0) - 0.42) < 0.1)] = rgb(GOLD)
    s.shade(lambda p: 0.72 + 0.28 * np.clip((p[:, 1] - 2) / 3.2, 0, 1))
    bits = [s]
    inside = s.copy()
    for f in ('co', 'uv', 'tint', 'wear'):
        setattr(inside, f, getattr(inside, f)[:, ::-1])
    bits.append(inside.scale(0.975, 1, 0.975).keep(inside.centres[:, 1] < 3.3))
    # The gnomes' arms, on the band: a teapot, over and over.
    for i in range(7):
        t = (i * 2 + 0.5) / gores * 2 * PI
        pot = join(turned([(0.09, 0), (0.17, 0.05), (0.2, 0.14), (0.15, 0.25), (0.07, 0.29), (0.03, 0.33), (1e-4, 0.36)], 'y', '#f2d27a', (0, 0.6, 1), 10), bar([(0.16, 0.1, 0), (0.28, 0.16, 0), (0.33, 0.27, 0)], 0.028, '#f2d27a', (0, 0.6, 1), 5), bar([(-0.15, 0.22, 0), (-0.29, 0.22, 0), (-0.27, 0.08, 0), (-0.16, 0.07, 0)], 0.02, '#f2d27a', (0, 0.6, 1), 5)).scale(1, 1, 0.16)
        bits.append(pot.scale(1.7).move(0, 4.7, 2.78).turn('y', t + PI / 2))
    for i in range(gores):
        t = i / gores * 2 * PI
        line = [(math.cos(t) * r * 1.012, y, -math.sin(t) * r * 1.012) for r, y in prof[::3]]
        bits.append(cord(line, 0.022, sides=4))
        # Swags of rope between them, with a tassel at each.
        t1 = (i + 1) / gores * 2 * PI
        swag = [(math.cos(t + (t1 - t) * q) * 2.73, 4.42 - 0.28 * math.sin(q * PI), -math.sin(t + (t1 - t) * q) * 2.73) for q in np.linspace(0, 1, 7)]
        bits += [cord(swag, 0.026, GOLD, 4), turned([(1e-4, -0.26), (0.06, -0.25), (0.035, -0.07), (0.05, -0.03), (1e-4, 0)], 'y', GOLD, CLOTH, 6).move(math.cos(t) * 2.73, 4.42, -math.sin(t) * 2.73)]
    bits.append(turned([(0.3, 7.95), (0.34, 8.0), (0.2, 8.1), (0.06, 8.18), (0.05, 8.4), (0.09, 8.46), (0.05, 8.54), (1e-4, 8.56)], 'y'))
    bits += [bar([(0, 8.5, 0), (0, 9.05, 0)], 0.018, GOLD, BRASS), pennant((0, 9.05, 0), 0.95, 0.4, (BLUE, CREAM, BLUE))]
    # A frill round its mouth.
    a = np.linspace(0, 2 * PI, 97)
    r = 0.72 + 0.06 * np.sin(a * 16)
    P = np.stack([np.stack([np.cos(a) * r * q, np.full(97, y), -np.sin(a) * r * q], -1) for q, y in ((1.0, 2.2), (0.96, 2.0), (1.06, 1.8))], 1)
    bits.append(two(cloth(P, (RED, CREAM) * 8)))
    shapes['envelope'] = join(bits)
    bits = [wicker(0.66, 0.66, -0.4, 0.34, 0.06, 5.0, posts=26)]
    hoop = np.linspace(0, 2 * PI, 25)
    bits.append(tube(np.column_stack([np.cos(hoop) * 0.62, np.full(25, 1.72), np.sin(hoop) * 0.62]), 0.035, 7, 0.4, caps=False).paint(OAK, WOOD))
    for i in range(8):
        t = (i + 0.5) / 8 * 2 * PI
        c, s_ = math.cos(t), math.sin(t)
        big = 0.62 / max(abs(c), abs(s_))
        bits += [cord([(c * big, 0.34, s_ * big), (c * 0.62, 1.72, s_ * 0.62)], 0.016), cord([(c * 0.62, 1.72, s_ * 0.62), (c * 0.72, 2.2, s_ * 0.72)], 0.014)]
    for i, (x, z) in enumerate(((0.75, -0.3), (0.75, 0.3), (-0.75, -0.3), (-0.75, 0.32), (-0.3, 0.75), (0.32, -0.75))):
        bits += [turned([(1e-4, -0.32), (0.09, -0.31), (0.125, -0.2), (0.11, -0.06), (0.04, 0), (0.06, 0.05), (1e-4, 0.05)], 'y', '#cbb68c', CLOTH, 10).move(x, 0.05, z), cord([(x, 0.08, z), (x * 0.9, 0.36, z * 0.9)], 0.012)]
    # A grapnel, a hamper for afterwards, and a mat to wipe one's boots on.
    bits.append(cord([(0.3, 0.3, 0.72), (0.32, -0.4, 0.8), (0.3, -1.3, 0.76)], 0.018))
    for i in range(4):
        t = i * PI / 2
        bits.append(bar([(0.3, -1.62, 0.76), (0.3 + math.cos(t) * 0.14, -1.6, 0.76 + math.sin(t) * 0.14), (0.3 + math.cos(t) * 0.2, -1.42, 0.76 + math.sin(t) * 0.2)], 0.02, sides=5))
    bits.append(bar([(0.3, -1.3, 0.76), (0.3, -1.63, 0.76)], 0.024))
    bits.append(wicker(0.2, 0.15, -0.36, -0.12, 0.05, 5, posts=8).move(-0.36, 0, -0.4))
    for s in (-1, 1):
        P = np.stack([np.stack([np.linspace(-0.45, 0.45, 10), np.full(10, y), np.full(10, s * (0.715 + q))], -1) for y, q in ((0.3, 0), (0.06, 0.02), (-0.14, 0.0))], 1)
        P[:, 2, 1] += 0.07 * np.abs(np.sin(np.linspace(0, 3 * PI, 10)))
        bits.append(two(cloth(P, (BLUE, CREAM) * 4 + (BLUE,))))
    shapes['basket'] = join(bits)

    # --- an umbrella each, with their own name in it ---
    ribs = 8
    a, q = np.linspace(0, 2 * PI, ribs * 4 + 1), np.linspace(0, 1, 7)
    A, Q = np.meshgrid(a, q, indexing='ij')
    sag = np.abs(np.sin(A * ribs / 2))
    R = np.sin(Q * 1.2) / math.sin(1.2) * (1 - 0.07 * sag * Q)
    Y = 2.0 - (1 - np.cos(Q * 1.2)) * 0.86 - 0.05 * sag * Q + 0.05 * sag * Q ** 6
    P = np.stack([np.cos(A) * R, Y, -np.sin(A) * R], -1)[:, ::-1]
    bits = [two(cloth(P, (RED, CREAM) * 4)), bar([(0, 0.5, 0), (0, 2.12, 0)], 0.018, OAK, WOOD), turned([(0.03, 1.98), (0.035, 2.02), (0.012, 2.05), (1e-4, 2.2)], 'y'), bar([(0, 0.52, 0), (0, 0.42, 0), (0.05, 0.36, 0), (0.1, 0.42, 0)], 0.026, '#7a3f1c', (0, 0.4, 1))]
    for i in range(ribs):
        t = i / ribs * 2 * PI
        end = (math.cos(t), 2.0 - (1 - math.cos(1.2)) * 0.86 - 0.015, -math.sin(t))
        bits += [bar([(0, 1.45, 0), (math.cos(t) * 0.5, 1.83, -math.sin(t) * 0.5)], 0.007, sides=4), more.ball(0.022, GOLD, BRASS, 6).move(*end)]
    shapes['umbrella'] = join(bits)

    # --- our own guns: two lengths of drainpipe with pretensions ---
    bits = []
    for s in (-1, 1):
        x = s * 0.2
        bits.append(turned([(0.05, 0.0), (0.078, 0.02), (0.08, 0.16), (0.062, 0.2), (0.06, 0.24)], '-z', '#6d5a48', IRON).move(x, -0.3, -0.05))
        # A jacket full of holes, which is what keeps it cool, as far as anything does.
        bits.append(turned([(0.056, 0.2), (0.058, 0.22), (0.058, 1.12), (0.056, 1.14)], '-z', '#45454e', IRON, 18).move(x, -0.3, -0.12))
        for k in range(6):
            bits.append(turned([(0.058, -0.012), (0.067, -0.01), (0.067, 0.01), (0.058, 0.012)], '-z', '#a8742f', BRASS, 18).move(x, -0.3, -0.38 - k * 0.16))
            for j in range(6):
                t = j / 6 * 2 * PI + (k % 2) * 0.5
                bits.append(turned([(0.017, 0), (0.012, 0.004), (1e-4, 0.004)], 'y', '#0b090b', (0, 1, 1), 7).move(0, 0.0565, -0.46 - k * 0.16).turn('z', t).move(x, -0.3, 0))
        # The mouth of a trumpet, as somebody had one.
        bits.append(turned([(0.05, 0), (0.05, 0.1), (0.058, 0.16), (0.085, 0.24), (0.115, 0.27), (0.12, 0.285), (0.105, 0.28), (0.04, 0.18), (0.035, 0.05)], '-z', '#b98435', BRASS, 22).move(x, -0.3, -1.4))
        # Its magazine is a biscuit tin.
        bits += [board(0.12, 0.2, 0.17, rng, radius=0.02).move(x + s * 0.02, -0.19, -0.18).paint(('#8a3a2c', '#3f5f4a')[s > 0], IRON), board(0.13, 0.025, 0.18, rng, radius=0.01).move(x + s * 0.02, -0.085, -0.18).paint('#a8742f', BRASS)]
        bits.append(bar([(x, -0.32, 0.02), (x, -0.34, 0.1), (x * 0.95, -0.43, 0.13)], 0.024, '#7a5636', WOOD))
    for z, y in ((-0.3, -0.37), (-0.98, -0.37)):
        bits.append(board(0.54, 0.045, 0.09, rng).move(0, y, z).paint('#6d5138', WOOD, 0.1, rng))
    bits.append(bar([(0, -0.37, -0.3), (0, -0.42, -0.62), (0, -0.37, -0.98)], 0.03, '#4a4a52', IRON))
    # A sight, out of a curtain ring.
    a = np.linspace(0, 2 * PI, 21)
    bits += [bar([(0, -0.36, -0.98), (0, -0.21, -0.98)], 0.01), tube(np.column_stack([np.cos(a) * 0.05, -0.16 + np.sin(a) * 0.05, np.full(21, -0.98)]), 0.007, 6, 0.6, caps=False).paint('#a8742f', BRASS)]
    shapes['guns'] = join(bits)


# --- the airship ---------------------------------------------------------------------------------------------------

DECK, PORTS, SIZE, APART = -11.5, 7, 6.0, 17.0  # As in airship.ts and tuning.ts.


def decorum():
    # One of three gas bags, sewn in gores, with a net over it and the arms of the Gnomish Air Board on its side.
    n = 25
    t = np.linspace(-PI / 2, PI / 2, n)
    xs, rs = np.sin(t) * SIZE * 1.38, np.cos(t) ** 0.86 * SIZE
    gores, each = 16, 4
    a = np.linspace(0, 2 * PI, gores * each + 1)
    puff = 1 + 0.02 * np.abs(np.sin(a * gores / 2)) ** 0.7
    P = np.stack([np.tile(xs, (len(a), 1)), np.outer(np.sin(a) * puff, rs), np.outer(np.cos(a) * puff, rs)], -1)[:, ::-1]
    s = cloth(P, (CREAM, BLUE) * (gores // 2))
    s.wear[:] = 0
    x = s.centres[:, 0]
    s.tint[np.abs(x) < 1.0] = rgb(RED)
    s.tint[np.abs(np.abs(x) - 7.75) < 0.6] = rgb(GOLD)
    s.shade(lambda p: 0.7 + 0.3 * np.clip((p[:, 1] + 5) / 8, 0, 1))
    bits = [s]
    wide = lambda x_: SIZE * np.cos(np.arcsin(np.clip(np.asarray(x_, float) / (SIZE * 1.38), -1, 1))) ** 0.86
    ring = np.linspace(0, 2 * PI, 49)
    for x_, r in ((-5.4, 0.09), (-1.1, 0.14), (1.1, 0.14), (5.4, 0.09)):
        w = float(wide(x_)) + 0.08
        bits.append(tube(np.column_stack([np.full(49, x_), np.sin(ring) * w, np.cos(ring) * w]), r, 6, 0.5, caps=False).paint(GOLD, BRASS))
    for i in range(gores):
        q = i / gores * 2 * PI
        line = [(x_, math.sin(q) * (float(wide(x_)) + 0.05), math.cos(q) * (float(wide(x_)) + 0.05)) for x_ in np.linspace(-8.0, 8.0, 15)]
        bits.append(cord(line, 0.05, '#c9b98e', 4))
    for e in (-1, 1):
        cap = turned([(0.95, 0), (1.0, 0.1), (0.85, 0.3), (0.45, 0.55), (0.18, 0.7), (0.2, 0.86), (0.1, 1.0), (1e-4, 1.05)], sides=20).move(7.9, 0, 0)
        bits.append(cap if e > 0 else cap.turn('y', PI))
    for side in (-1, 1):
        # A gold plate as big as a door, and a teapot on it, for want of a lion.
        pot = [turned([(1e-4, 0), (1.95, 0.02), (2.0, 0.1), (1.86, 0.16), (1.8, 0.12), (1e-4, 0.12)], 'y', sides=32).turn('x', PI / 2), turned([(1e-4, 0), (1.78, 0), (1.78, 0.02), (1e-4, 0.02)], 'y', BLUE, ENAMEL, 32).turn('x', PI / 2).move(0, 0, 0.13)]
        pot.append(join(turned([(0.4, -0.75), (0.5, -0.68), (0.8, -0.35), (0.85, 0.05), (0.6, 0.45), (0.3, 0.55), (0.12, 0.62), (0.16, 0.78), (1e-4, 0.86)], 'y', '#f2d27a', BRASS, 20), bar([(0.75, -0.1, 0), (1.1, 0.0, 0), (1.3, 0.45, 0)], 0.12, '#f2d27a', BRASS, 7), bar([(-0.65, 0.35, 0), (-1.2, 0.4, 0), (-1.2, -0.25, 0), (-0.72, -0.35, 0)], 0.09, '#f2d27a', BRASS, 7)).scale(1, 1, 0.22).move(0, 0, 0.2))
        s = join(pot).turn('x', -0.18).move(0, 1.0, SIZE + 0.02)
        bits.append(s if side > 0 else s.turn('y', PI))
    shapes['bag'] = join(bits)

    # Under them: a town hall with the manners of a warship. First the hull it stands on.
    bits = []
    xs = np.concatenate([[-15.6, -15.2, -14.6], np.linspace(-13.5, 9, 14), [10.5, 12, 13.4, 14.8, 16.2, 17.4]])
    half = np.interp(xs, [-15.6, -14.6, -13, 9, 12, 14.8, 17.4], [2.1, 2.45, 2.62, 2.62, 2.25, 1.35, 0.12])
    keel = np.interp(xs, [-15.6, -13, 8, 12, 15, 17.4], [-2.3, -3.6, -3.9, -3.5, -2.3, -0.3])
    top = np.interp(xs, [-15.6, 10, 14, 17.4], [0.0, 0.0, 0.35, 1.0])
    # Down the side: where each line of it is, from the deck to the keel, and its colour.
    down = [(0.0, 1.0, GOLD), (0.05, 1.03, GOLD), (0.1, 1.0, CREAM), (0.34, 1.0, CREAM), (0.36, 1.03, BLUE), (0.44, 1.03, BLUE), (0.46, 1.0, CREAM), (0.8, 0.98, CREAM), (0.82, 1.0, GOLD), (0.86, 0.96, BLUE), (0.95, 0.62, BLUE), (1.0, 0.06, BLUE)]
    for side in (-1, 1):
        P = np.array([[(x_, DECK + tp + (k - tp) * d, side * h * w) for d, w, _ in down] for x_, h, k, tp in zip(xs, half, keel, top)])
        s = sheet(P, P[..., :2], np.tile(np.array([0.8, 0.8, 0.1, 0, 0.3, 0.3, 0, 0, 0.6, 0.3, 0, 0.2]), (len(xs), 1)), flip=side > 0).paint(CREAM, ENAMEL)
        j = np.arange(len(s)) % (len(down) - 1)
        s.tint = np.array([rgb(c) for *_, c in down])[j][:, None].repeat(4, 1)
        s.mat[np.isin(j, (0, 1, 8))] = BRASS
        bits.append(s)
    P = np.array([[(x_, DECK + tp - 0.02, -h), (x_, DECK + tp - 0.02, h)] for x_, h, tp in zip(xs, half, top)])
    bits.append(sheet(P, P[..., [0, 2]], flip=True).paint('#a07c50', WOOD))
    # Its stern is all windows, where the captain can be seen having dinner.
    stern = np.array([[(-15.6, DECK - 2.3 * d, z * 2.1) for z in (1, -1)] for d in (0, 1)])
    bits.append(sheet(stern, stern[..., 1:], flip=False).paint(CREAM, ENAMEL))
    def window(x_, y, z, w, h, facing='z', side=1):
        """A lit window, with a frame, a sill and a flower box."""
        pane = np.array([[(-w / 2, 0, 0.03), (-w / 2, h, 0.03)], [(w / 2, 0, 0.03), (w / 2, h, 0.03)]])
        lit = sheet(pane, pane[..., :2]).paint('#ffc27a', CLOTH)
        frame = [timber(rng, p, q, 0.12, 0.12, GOLD, BRASS, 0) for p, q in (((-w / 2, 0, 0.04), (-w / 2, h, 0.04)), ((w / 2, 0, 0.04), (w / 2, h, 0.04)), ((-w / 2, h, 0.04), (w / 2, h, 0.04)), ((-w / 2 - 0.1, 0, 0.08), (w / 2 + 0.1, 0, 0.08)), ((0, 0, 0.04), (0, h, 0.04)), ((-w / 2, h * 0.6, 0.04), (w / 2, h * 0.6, 0.04)))]
        turn = (0 if side > 0 else PI) if facing == 'z' else (PI / 2 if side > 0 else -PI / 2)
        glowing.append(lit.turn('y', turn).move(x_, y, z))
        bits.append(join(frame).turn('y', turn).move(x_, y, z))
        if facing == 'z':
            box = [board(w + 0.2, 0.22, 0.24, rng).paint(OAK, WOOD)] + [more.ball(0.13, c, CLOTH, 6).move(k, 0.16, 0) for k, c in zip(np.linspace(-w / 2, w / 2, 5), (RED, '#e8c04a', RED, '#d66a92', RED))]
            bits.append(join(box).turn('y', turn).move(x_, y - 0.16, z + side * 0.2))
    for z in (-1.3, -0.43, 0.43, 1.3):
        window(-15.62, DECK - 1.75, z, 0.68, 1.25, 'x', -1)
    # Guns, run out, and a gold frame to each port.
    for i in range(PORTS):
        x_ = (i - 3) * 3.4
        for side in (-1, 1):
            hole = np.array([[(x_ - 0.8, DECK - 3.0, side * 2.66), (x_ - 0.8, DECK - 1.5, side * 2.66)], [(x_ + 0.8, DECK - 3.0, side * 2.66), (x_ + 0.8, DECK - 1.5, side * 2.66)]])
            bits.append(sheet(hole, hole[..., :2], flip=side < 0).paint('#100d12', (0, 1, 1)))
            for p, q in (((-0.88, -3.08), (0.88, -3.08)), ((-0.88, -1.42), (0.88, -1.42)), ((-0.88, -3.08), (-0.88, -1.42)), ((0.88, -3.08), (0.88, -1.42))):
                bits.append(timber(rng, (x_ + p[0], DECK + p[1], side * 2.68), (x_ + q[0], DECK + q[1], side * 2.68), 0.14, 0.14, GOLD, BRASS, 0))
            gun = turned([(0.2, 0), (0.36, 0.0), (0.38, 0.2), (0.3, 0.3), (0.28, 1.5), (0.34, 1.62), (0.42, 1.74), (0.42, 1.84), (0.3, 1.84), (0.24, 1.4)], 'y', '#b98435', BRASS, 18).turn('x', PI / 2)
            bits.append((gun if side > 0 else gun.turn('y', PI)).move(x_, DECK - 2.25, side * 1.75))
    # The rail: turned balusters, and a lamp on every fourth post.
    for side in (-1, 1):
        for x_ in np.arange(-6.6, 13.4, 0.62):
            h, tp = float(np.interp(x_, xs, half)) - 0.12, float(np.interp(x_, xs, top))
            bits.append(turned([(0.08, 0), (0.05, 0.1), (0.1, 0.35), (0.045, 0.6), (0.08, 0.85)], 'y', CREAM, ENAMEL, 6).move(x_, DECK + tp, side * h))
        rail_ = [(x_, DECK + 0.92 + float(np.interp(x_, xs, top)), side * (float(np.interp(x_, xs, half)) - 0.12)) for x_ in np.linspace(-7, 13.6, 14)]
        bits.append(bar(rail_, 0.09, GOLD, BRASS, 6, 0.6, 0.8))
        for x_ in (-6.8, -1.8, 3.2, 8.2):
            h = float(np.interp(x_, xs, half)) - 0.12
            bits += [bar([(x_, DECK, side * h), (x_, DECK + 1.9, side * h)], 0.07, '#26384a', IRON), turned([(0.05, 1.86), (0.2, 1.95), (0.2, 2.0)], 'y').move(x_, DECK, side * h), turned([(0.24, 2.4), (0.18, 2.55), (0.05, 2.65), (1e-4, 2.75)], 'y').move(x_, DECK, side * h)]
            glowing.append(turned([(0.15, 1.98), (0.21, 2.2), (0.18, 2.4)], 'y', '#ffe0a8', CLOTH, 10).move(x_, DECK, side * h))
    # The hall.
    walls = [((-14.2, 0, -2.0), (-7.8, 3.0, 2.0))]
    for (x0, y0, z0), (x1, y1, z1) in walls:
        for side in (-1, 1):
            q = np.array([[(x0, DECK + y0, side * z1), (x0, DECK + y1, side * z1)], [(x1, DECK + y0, side * z1), (x1, DECK + y1, side * z1)]])
            bits.append(sheet(q, q[..., :2], flip=side < 0).paint('#e7d9b8', (0, 0.9, 1)))
            q = np.array([[(x0 if side < 0 else x1, DECK + y0, z0), (x0 if side < 0 else x1, DECK + y1, z0)], [(x0 if side < 0 else x1, DECK + y0, z1), (x0 if side < 0 else x1, DECK + y1, z1)]])
            bits.append(sheet(q, q[..., [2, 1]], flip=side > 0).paint('#e7d9b8', (0, 0.9, 1)))
    for side in (-1, 1):
        for x_ in (-13.1, -11.0, -8.9):
            window(x_, DECK + 0.95, side * 2.01, 0.95, 1.35, 'z', side)
        for x_ in (-14.2, -12.05, -9.95, -7.8):
            bits.append(turned([(0.24, 0), (0.24, 0.16), (0.16, 0.22), (0.14, 2.6), (0.22, 2.75), (0.24, 3.0)], 'y', CREAM, ENAMEL, 10).move(x_, DECK, side * 2.05))
        # Slates, blue ones, in courses.
        P = np.array([[(x_, DECK + 3.0 + 1.55 * d - 0.07 * (k % 2), side * (2.45 - 2.4 * d)) for k, d in enumerate(np.repeat(np.linspace(0, 1, 8), 2)[1:])] for x_ in np.linspace(-14.6, -7.4, 9)])
        bits.append(sheet(P, P[..., [0, 1]], 0.15, flip=side > 0).paint('#33587d', (0, 0.6, 1)))
    for x_, side in ((-14.3, -1), (-7.7, 1)):
        q = np.array([[(x_, DECK + 3.0, -2.35), (x_, DECK + 3.0, 2.35)], [(x_, DECK + 4.5, 0), (x_, DECK + 4.5, 0)]])
        bits.append(sheet(q, q[..., [2, 1]], flip=side > 0).paint(CREAM, ENAMEL))
        for s in (-1, 1):
            bits.append(timber(rng, (x_ + side * 0.08, DECK + 2.98, s * 2.5), (x_ + side * 0.08, DECK + 4.6, 0), 0.2, 0.2, GOLD, BRASS, 0))
    bits.append(timber(rng, (-14.5, DECK + 3.02, 0), (-7.5, DECK + 3.02, 0), 0.16, 4.9, CREAM, ENAMEL, 0))
    # A front door up some steps, with columns, and a clock over it that is never wrong.
    for k in range(3):
        bits.append(timber(rng, (-7.7 + k * 0.32, DECK + 0.42 - k * 0.14, -1.3), (-7.7 + k * 0.32, DECK + 0.42 - k * 0.14, 1.3), 0.14, 0.34, '#cfc4b0', (0, 0.9, 1), 0))
    q = np.array([[(-7.76, DECK + 0.45, 0.6), (-7.76, DECK + 2.5, 0.6)], [(-7.76, DECK + 0.45, -0.6), (-7.76, DECK + 2.5, -0.6)]])
    bits.append(sheet(q, q[..., [2, 1]]).paint(RED, ENAMEL))
    bits.append(more.ball(0.09, GOLD, BRASS, 8).move(-7.7, DECK + 1.4, 0.4))
    bits.append(turned([(1e-4, 0), (0.62, 0), (0.66, 0.05), (0.6, 0.1), (0.54, 0.06), (1e-4, 0.06)], sides=24).move(-7.66, DECK + 3.6, 0))
    glowing.append(turned([(1e-4, 0), (0.53, 0), (1e-4, 0.01)], sides=24, colour='#fff0cf').move(-7.58, DECK + 3.6, 0))
    for q in ((0.0, 0.42, 0.0), (0.24, 0.12, 0.0)):
        bits.append(timber(rng, (-7.54, DECK + 3.6, 0), (-7.54, DECK + 3.6 + q[1], q[0]), 0.05, 0.05, '#1c1a20', IRON, 0))
    for x_, z in ((-13.2, 1.1), (-9.3, -1.1)):
        bits += [timber(rng, (x_, DECK + 3.3, z), (x_, DECK + 5.0, z), 0.5, 0.5, '#a5533c', (0, 0.9, 1), 0), turned([(0.16, 0), (0.2, 0.1), (0.13, 0.45), (0.17, 0.5)], 'y', '#c9764a', (0, 0.9, 1), 9).move(x_, DECK + 5.0, z)]
    # Amidships is a lawn, with a path, box trees cut into better shapes than they had, and somewhere to have tea.
    q = np.array([[(-6.2, DECK + 0.05, -1.75), (-6.2, DECK + 0.05, 1.75)], [(4.4, DECK + 0.05, -1.75), (4.4, DECK + 0.05, 1.75)]])
    bits.append(sheet(q, q[..., [0, 2]], flip=True).paint('#5e8a3c', CLOTH))
    q = q * [1, 1, 0.22] + [0, 0.02, 0]
    bits.append(sheet(q, q[..., [0, 2]], flip=True).paint('#dccba2', (0, 0.9, 1)))
    leaf = lambda prof, x_, z: join(turned([(0.22, 0), (0.28, 0.32), (0.3, 0.36)], 'y', '#b5623c', (0, 0.9, 1), 9), turned(prof, 'y', '#3f6b34', CLOTH, 10).move(0, 0.3, 0)).move(x_, DECK + 0.05, z)
    for i, x_ in enumerate((-5.4, -2.6, 0.2, 3.0)):
        for z in (-1.25, 1.25):
            bits.append(leaf([(0.34, 0), (0.3, 0.1), (0.14, 0.95), (1e-4, 1.35)] if i % 2 else [(0.06, 0), (0.06, 0.25), (0.32, 0.35), (0.38, 0.6), (0.26, 0.86), (0.1, 0.92), (0.2, 1.05), (0.18, 1.22), (1e-4, 1.32)], x_, z))
    X, Z = np.meshgrid(np.linspace(0, 1, 13), np.linspace(-1, 1, 9), indexing='ij')
    awning = np.stack([5.4 + X * 5.4, DECK + 2.75 + 0.55 * (1 - Z ** 2) - 0.12 * np.sin(X * PI), Z * 2.2], -1)
    bits.append(two(cloth(awning, (RED, CREAM) * 6)))
    for side in (-1, 1):
        fringe = np.stack([awning[:, 0 if side < 0 else -1], awning[:, 0 if side < 0 else -1] - [0, 0.28, 0]], 1)
        bits.append(two(cloth(fringe, (CREAM, RED) * 6)))
        for x_ in (5.4, 8.1, 10.8):
            bits.append(bar([(x_, DECK, side * 2.2), (x_, DECK + 2.75, side * 2.2)], 0.06, GOLD, BRASS))
    for x_ in (6.7, 9.3):
        bits += [turned([(0.3, 0), (0.08, 0.08), (0.07, 0.6), (0.62, 0.66), (0.66, 0.7), (0.6, 0.73), (1e-4, 0.73)], 'y', '#f6f2ea', CLOTH, 14).move(x_, DECK, 0), turned([(0.1, 0.73), (0.16, 0.8), (0.12, 0.96), (1e-4, 1.02)], 'y').move(x_, DECK, 0.1)]
    # Her figurehead: a swan, looking down her beak at everybody. And a ship's boat, slung aft.
    neck = smooth_path([(16.6, DECK + 0.3, 0), (17.9, DECK + 0.9, 0), (18.2, DECK + 2.0, 0), (17.5, DECK + 2.9, 0), (17.9, DECK + 3.7, 0), (18.6, DECK + 3.65, 0)], 0.14)
    bits.append(tube(neck, np.interp(np.linspace(0, 1, len(neck)), [0, 0.3, 0.75, 0.88, 1], [0.75, 0.5, 0.26, 0.32, 0.2]), 12, 0.3).paint(GOLD, BRASS))
    bits += [turned([(0.2, 0), (0.13, 0.3), (0.05, 0.62), (1e-4, 0.66)], colour=RED, mat=ENAMEL, sides=9).turn('z', -0.35).move(18.55, DECK + 3.62, 0)]
    for side in (-1, 1):
        for k in range(5):
            f = feather(2.4 - k * 0.25, 0.6, None, '#d9b04a').turn('y', -PI / 2).turn('z', 0.25 + k * 0.12).turn('y', side * 0.5)
            bits.append(f.move(16.8 - k * 0.12, DECK - 0.5 + k * 0.3, side * (0.7 + k * 0.05)))
    # Bunting, from the swan to the chimney pots, and an ensign at the stern.
    for side in (-1, 1):
        line = np.column_stack([np.linspace(17.6, -7.6, 26), DECK + 3.0 + 1.4 * np.linspace(0, 1, 26) - 0.9 * np.sin(np.linspace(0, 1, 26) * 3 * PI) ** 2 + 0.9, side * np.interp(np.linspace(0, 1, 26), [0, 0.3, 1], [0.05, 2.1, 2.2])])
        bits.append(cord([tuple(p) for p in line], 0.03, sides=4))
        for i, p in enumerate(line[1:-1]):
            c = (RED, CREAM, BLUE, GOLD)[i % 4]
            tri = np.array([[p + (-0.3, 0, 0), p + (-0.02, -0.62, 0.05)], [p + (0.3, 0, 0), p + (0.02, -0.62, 0.05)]])
            bits.append(two(sheet(tri, tri[..., :2]).paint(c, CLOTH)))
    bits += [bar([(-15.4, DECK, 0), (-17.0, DECK + 3.4, 0)], 0.07, GOLD, BRASS), pennant((-17.0, DECK + 3.4, 0), 3.4, 1.9, (BLUE, CREAM, RED, CREAM, BLUE), 1.2)]
    # What holds it all up: a keel under the bags, and ropes from that to the rail.
    for z in (-0.5, 0.5):
        bits.append(bar([(-24, -SIZE - 0.5, z), (24, -SIZE - 0.5, z)], 0.14, OAK, WOOD, 6, 0.4))
    for x_ in np.arange(-23, 23.5, 2.3):
        bits.append(timber(rng, (x_, -SIZE - 0.5, -0.6), (x_ + (1.1 if int(x_) % 2 else 0), -SIZE - 0.5, 0.6), 0.12, 0.12, GOLD, BRASS, 0))
    for side in (-1, 1):
        for x_ in np.linspace(-13.5, 12.5, 11):
            h = float(np.interp(x_, xs, half)) - 0.12
            for lean in (-1.6, 1.6):
                bits.append(cord([(x_, DECK + 0.9, side * h), (x_ * 1.45 + lean, -SIZE - 0.5, side * 0.5)], 0.045, sides=4))
        for k in (-1, 0, 1):
            for e in (-3.4, 0, 3.4):
                bits.append(cord([(k * APART + e, -SIZE - 0.4, side * 0.5), (k * APART + e * 1.1, -SIZE * 0.72, side * SIZE * 0.68), (k * APART + e * 1.05, 0, side * float(wide(e)) * 1.02)], 0.05, sides=4))
    # Shafts for the screws, and the engine house they come out of, with its funnel.
        bits += [bar([(-13.4, DECK - 1.6, side * 2.4), (-14.6, DECK - 1.6, side * 4.8)], 0.16, '#26384a', IRON), turned([(0.18, 0), (0.42, 0.2), (0.46, 0.8), (0.4, 1.6), (0.2, 1.9), (0.14, 1.95)], colour=CREAM, mat=ENAMEL).move(-16.2 - 0.3, DECK - 1.6, side * 4.8), turned([(0.47, 0.7), (0.5, 0.75), (0.47, 0.8)]).move(-16.5, DECK - 1.6, side * 4.8)]
    shapes['hull'] = join(bits)
    # Four fins aft of the last bag, ribbed, and scalloped like a dress.
    bits = []
    for k in range(4):
        U, W = np.meshgrid(np.linspace(0, 1, 13), np.linspace(0, 1, 11), indexing='ij')
        edge = 0.35 * np.abs(np.sin(W * 3 * PI))
        P = np.stack([-21.5 - 2.6 * W - U * (6.0 - edge), 1.6 + W * 5.6 * (0.75 + 0.25 * U), 0.12 * np.sin(U * 5 + W * 3)], -1)
        fin = [two(cloth(P, (RED, RED, CREAM, RED, RED), across=True)), bar([tuple(p) for p in np.concatenate([P[0, ::2], P[::3, -1]])], 0.12, GOLD, BRASS, 6, 0.5, 0.5)]
        fin += [bar([tuple(P[i, j]) for i in (0, 4, 8, 12)], 0.06, GOLD, BRASS, 5, 0.4, 0.6) for j in (0, 3, 7)]
        bits.append(join(fin).turn('x', k * PI / 2 + PI / 4))
    shapes['rudder'] = join(bits)
    lid = [timber(rng, (-0.82, -0.26 - k * 0.5, 0), (0.82, -0.26 - k * 0.5, 0), 0.5, 0.1, (RED, '#a53326', RED)[k], ENAMEL, 0) for k in range(3)]
    lid += [timber(rng, (x_, -0.03, 0.06), (x_, -1.3, 0.06), 0.03, 0.1, GOLD, BRASS, 0) for x_ in (-0.5, 0.5)] + [more.ringed(0.13, 0.03, GOLD).move(0, -1.1, 0.1)]
    shapes['lid'] = join(lid)
    bits = [turned([(0.12, -0.3), (0.3, -0.2), (0.32, 0.1), (0.16, 0.3), (1e-4, 0.38)]).turn('y', PI)]
    for k in range(4):
        U, W = np.meshgrid(np.linspace(0, 1, 8), np.linspace(-1, 1, 5), indexing='ij')
        w = 0.42 * np.sin(np.clip(U * 0.9 + 0.1, 0, 1) * PI) ** 0.5
        tw = 1.0 - 0.6 * U
        P = np.stack([W * w * np.sin(tw), 0.2 + U * 1.8, W * w * np.cos(tw)], -1)
        bits.append(two(cloth(P, (GOLD, OAK, OAK, OAK, OAK, OAK, GOLD))).turn('x', k * PI / 2))
        bits[-1].mat[:] = WOOD
    shapes['screw'] = join(bits)


def shaded(s, reach):
    """Shade in the creases is painted in, as nothing out there has a light map."""
    sky = bake.open_sky(s, reach, 24)
    s.tint *= (0.34 + 0.66 * sky ** 0.8)[..., None]


began = time.time()
took = lambda what: print(f'public/ {what}: {time.time() - began:.0f}s')
{'craft': craft, 'decorum': decorum}[WHAT]()
took('modelled')
for name, s in shapes.items():
    # What is hollow or turns inside out would go black: those were shaded as they were made.
    if name not in ('envelope', 'bag', 'umbrella', 'rotor', 'wing_in', 'wing_out'):
        shaded(s, 2.2 if WHAT == 'decorum' else 0.45)
    print(f'{name}: {len(s) * 2:,} triangles')
took('shaded')
if glowing:
    shapes['glow'] = join(glowing)
write_glb(f"public/models/{'flyers' if WHAT == 'craft' else WHAT}.glb", shapes)
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    out = os.environ['GROTWORKS_LOOK']
    views = os.environ.get('GROTWORKS_VIEWS')
    draw = stage.picture

    def picture(path, *rest):
        if not views or os.path.basename(path)[:-4] in views.split(','):
            draw(path, *rest)
            took(os.path.basename(path))
    at = lambda n, *m: shapes[n].copy().move(*m)
    far = lambda d: [('AREA', (d, d * 1.3, d), (1, 0.85, 0.65), 260 * d * d, d * 0.4, (0, 0, 0)), ('AREA', (-d, d * 0.6, -d), (0.6, 0.7, 1), 180 * d * d, d, (0, 0, 0)), ('AREA', (d, d * 0.2, -d), (0.8, 0.8, 1), 90 * d * d, d, (0, 0, 0))]
    if WHAT == 'craft':
        copter = [shapes['copter'], at('rotor', 0.1, 1.2, 0), at('crank', 0.3, -0.3, 0), shapes['glow']]
        picture(f'{out}/copter.png', copter, (2.9, 1.0, 2.9), (-0.25, 0.25, 0), 42, (1000, 760), 16, far(6))
        out_ = at('wing_out', 0, 0, 0).turn('x', 0.25).move(0, 0, 0.72)
        wing = join(shapes['wing_in'].copy(), out_).turn('x', -0.35).move(0.05, 0.12, 0.24)
        picture(f'{out}/goose.png', [shapes['goose'], wing, wing.copy().scale(1, 1, -1)], (3.4, 1.2, 2.6), (0.2, 0.15, 0), 42, (1000, 760), 16, far(6))
        picture(f'{out}/balloon.png', [shapes['envelope'], shapes['basket']], (9.5, 3.4, 9), (0, 3.7, 0), 38, (800, 1000), 16, far(12))
        picture(f'{out}/basket.png', [shapes['envelope'], shapes['basket'], at('umbrella', -2.4, -1, -0.6)], (3.2, 1.2, 3.2), (-0.5, 0.4, 0), 40, (1000, 760), 16, far(6))
        picture(f'{out}/guns.png', [shapes['guns']], (0.05, 0.12, 0.45), (0, -0.3, -1.2), 26, (1000, 700), 16, far(3))
    else:
        ship = [shapes['hull'], shapes['rudder'], shapes['glow'], *[at('bag', k * APART, 0, 0) for k in (-1, 0, 1)], *[at('screw', -16.6, DECK - 1.6, s * 4.8) for s in (-1, 1)], *[at('lid', (i - 3) * 3.4, DECK - 1.45, 2.74) for i in range(3)]]
        picture(f'{out}/decorum.png', ship, (34, 4, 48), (-1, -4, 0), 40, (1400, 760), 16, far(60))
        picture(f'{out}/decorum-hull.png', ship, (17, -6, 17), (0, -11, 0), 36, (1400, 760), 16, far(40))
        picture(f'{out}/decorum-hall.png', ship, (-1, -8.5, 9), (-10, -10, 0), 36, (1200, 760), 16, far(40))
