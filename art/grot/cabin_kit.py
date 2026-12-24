"""
Machinery, stores and comforts for the rooms behind the helm. As in props_kit.py, each function returns
a Shape with its origin at the middle of its base and its front towards +Z, unless it says otherwise.
"""
import math
import numpy as np
from .hull import BEAM, aged, beam_between, gauge, nail, pipe, rail, upright
from .props_kit import BLACK_IRON, HEMP, OLD_BRASS, OLD_COPPER, hoop, knot, lantern, ring, stick, wobble
from .shape import (BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, Shape, board, bolt, join, lathe, noise, prism, rgb, rivet, rope,
                    sheet, smooth_path, strap, tube)

PI, TAU = math.pi, 2 * math.pi
GLASS = (0.0, 0.16, 1.0)
SOOT = '#37343b'
# Painted iron: dull, chipped, and a different leftover tin every time.
ENAMEL = (0.35, 0.5, 1.0)


def along(path, r, colour, mat=IRON, sides=7, wear=0.3, step=0.05):
    return tube(smooth_path(path, step), r, sides, wear).paint(colour, mat)


def ball(r, colour, mat, sides=14):
    a = np.linspace(-PI / 2, PI / 2, 9)
    p = np.column_stack([np.maximum(np.cos(a) * r, 1e-4), np.sin(a) * r])
    return lathe(p, sides, wear=np.zeros(9)).paint(colour, mat)


def ringed(r, r2, colour=BLACK_IRON, mat=IRON, sides=6, segments=24):
    """A hoop standing up, facing +Z."""
    return ring(r, r2, sides, segments).paint(colour, mat).turn('x', PI / 2)


def flame(size=1.0):
    """A teardrop of light, its foot at the origin. It goes among the glowing things."""
    return lathe([(1e-4, 0), (0.008, 0.004), (0.0125, 0.016), (0.0115, 0.028), (0.006, 0.046), (1e-4, 0.066)], 8, wear=np.zeros(6)).scale(size).paint((1.0, 0.42, 0.1), CLAY)


# --- iron and steam ------------------------------------------------------------------------------

def cog(r, teeth, thick, colour, mat=IRON, spokes=5):
    """A gear facing +Z, its back at z = 0."""
    out, tall = [], TAU * r / teeth / 2
    rim = lathe([(r * 0.76, 0), (r * 0.94, 0), (r * 0.94, thick), (r * 0.92, thick * 1.02), (r * 0.78, thick * 1.02), (r * 0.76, thick), (r * 0.76, 0)], 36,
                wear=[0, 0.2, 0.9, 0, 0, 0.9, 0.2]).paint(colour, mat)
    out.append(upright(rim))
    for i in range(teeth):
        a = i / teeth * TAU
        tooth = prism([(-tall * 0.55, -0.01), (tall * 0.55, -0.01), (tall * 0.34, r * 0.13), (-tall * 0.34, r * 0.13)], thick, 0.003).paint(colour, mat)
        out.append(tooth.move(0, r * 0.93, 0).turn('z', a))
    for i in range(spokes):
        out.append(prism([(-r * 0.075, 0), (r * 0.075, 0), (r * 0.05, r * 0.8), (-r * 0.05, r * 0.8)], thick * 0.6, 0.004).paint(colour, mat).move(0, 0, thick * 0.2).turn('z', i / spokes * TAU))
    out.append(upright(lathe([(r * 0.2, 0), (r * 0.2, thick * 1.3), (r * 0.17, thick * 1.45), (r * 0.09, thick * 1.45), (r * 0.09, thick * 1.7), (1e-4, thick * 1.75)], 14)).paint(OLD_BRASS, BRASS))
    return join(out)


def chain(a, b, size=0.03, colour=BLACK_IRON):
    """Links from one point to another."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    count = max(1, int(np.linalg.norm(d) / (size * 1.45)))
    way = d / np.linalg.norm(d)
    axis = np.cross((0, 1, 0), way)
    out = []
    t = np.linspace(0, TAU, 9)
    link = np.column_stack([np.sin(t) * size * 0.5, np.cos(t) * size, 0 * t])
    for i in range(count):
        s = tube(link, size * 0.19, 5, 0.5, caps=False).paint(colour, IRON).turn('y', PI / 2 * (i % 2) + 0.2)
        if np.linalg.norm(axis) > 1e-6:
            s.turn(axis, math.acos(np.clip(way[1], -1, 1)))
        out.append(s.move(*(a + d * (i + 0.5) / count)))
    return join(out)


def tackle(rng, drop=0.9):
    """A pulley block and hook on a chain. Origin on the ceiling."""
    out = [chain((0, 0, 0), (0, -drop + 0.28, 0), 0.026)]
    for s in (-1, 1):
        out.append(prism([(-0.055, -0.1), (0.055, -0.1), (0.075, 0), (0.05, 0.1), (-0.05, 0.1), (-0.075, 0)], 0.018, 0.004).paint('#6a4730', WOOD, 0.2, rng).move(0, -drop + 0.18, 0.02).turn('y', PI / 2 * (s - 1)))
    out.append(upright(lathe([(0.055, -0.016), (0.045, 0), (0.055, 0.016)], 16)).paint(OLD_BRASS, BRASS).move(0, -drop + 0.18, 0))
    hook = [(0, -drop + 0.08, 0), (0, -drop + 0.02, 0), (0.035, -drop - 0.03, 0), (0.02, -drop - 0.085, 0), (-0.035, -drop - 0.075, 0), (-0.045, -drop - 0.03, 0)]
    out.append(along(hook, 0.012, SOOT, step=0.015, wear=0.6))
    out.append(rope([(0.05, -drop + 0.18, 0), (0.06, -drop + 0.6, 0.03), (0.09, -0.02, 0.05)], 0.011, HEMP, step=2))
    return join(out)


def valve_wheel(r=0.1, colour='#8c3324'):
    """A handwheel on a short stem, facing +Z."""
    out = [ringed(r, r * 0.13, colour, ENAMEL, 7, 20).move(0, 0, 0.09)]
    for i in range(4):
        out.append(tube([(0, 0, 0.09), (0, r, 0.09)], r * 0.09, 6, 0.4).paint(colour, ENAMEL).turn('z', i * PI / 2 + 0.3))
    out.append(upright(lathe([(r * 0.3, 0), (r * 0.26, 0.03), (r * 0.12, 0.04), (r * 0.12, 0.09), (r * 0.22, 0.092), (r * 0.18, 0.112), (1e-4, 0.115)], 10)).paint(OLD_BRASS, BRASS))
    return join(out)


def boiler(rng, across, tall):
    """
    The boiler, standing on the floor with its fire door at the front (+Z), whose middle is 0.5 up. The
    game draws the fire in it, just proud of the front.
    """
    R = across / 2 * 0.96
    out, seams = [], [0.16, 0.92, 1.72, 2.5]
    body = lathe([(R * 0.99, 0), (R, 0.02), (R, tall * 0.5), (R, tall - 0.34), (R * 0.95, tall - 0.17), (R * 0.78, tall - 0.06), (R * 0.42, tall - 0.005), (1e-4, tall)], 36, wear=np.zeros(8)).paint('#4d3d3a', IRON)
    # Rust from every seam, and heat round the door.
    seed = int(rng.integers(999))

    def rust(p):
        a = np.arctan2(p[:, 0], p[:, 2])
        k = 0.9 + 0.25 * noise(a * 6 + p[:, 1] * 2, seed)
        hot = np.clip(1.2 - np.hypot(a * R, p[:, 1] - 0.5) / 0.55, 0, 1)
        return np.column_stack([k * (1 + hot * 0.7), k * (1 - hot * 0.15), k * (1 - hot * 0.3)])
    out.append(body.shade(rust))
    for y in seams:
        out.append(hoop(lambda v: np.full(np.shape(v), R), y - 0.045, y + 0.045, 0.014, 36, '#2f2c33'))
        for i in range(26):
            out.append(upright(rivet(0.014, '#4b4850', 6)).move(0, y, R + 0.012).turn('y', i / 26 * TAU))
    for a in (0.9, -0.8, 2.6):  # Plates riveted over old mistakes.
        w, h, y = rng.uniform(0.2, 0.3), rng.uniform(0.24, 0.4), rng.uniform(1.15, 1.4)
        P = np.stack([np.stack([np.full(4, 0.0), np.linspace(y - h / 2, y + h / 2, 4), np.full(4, 0.0)], -1)] * 7)
        t = a + np.linspace(-w / 2, w / 2, 7) / R
        P[..., 0], P[..., 2] = (np.sin(t) * (R + 0.012))[:, None], (np.cos(t) * (R + 0.012))[:, None]
        edge = np.zeros((7, 4)); edge[[0, -1]] = 0.9; edge[:, [0, -1]] = 0.9
        out.append(sheet(P, np.stack(np.meshgrid(t * R, np.linspace(0, h, 4), indexing='ij'), -1), edge).paint('#6b4a35', COPPER))
        for i in np.linspace(t[0] + 0.05, t[-1] - 0.05, 4):
            for v in (y - h / 2 + 0.025, y + h / 2 - 0.025):
                out.append(upright(rivet(0.011, '#5d5a62', 6)).move(0, v, R + 0.012).turn('y', i))
    # The door, open on its hinge, with a heavy frame round the fire.
    out.append(ringed(0.225, 0.034, '#2d2a30').move(0, 0.5, R + 0.005))
    out.append(upright(lathe([(0.22, 0), (0.33, 0), (0.33, 0.02), (0.32, 0.03), (0.22, 0.03)], 26)).paint(SOOT, IRON).move(0, 0.5, R - 0.03))
    for i in range(10):
        a = (i + 0.5) / 10 * TAU
        out.append(upright(bolt(0.016)).move(math.cos(a) * 0.29, 0.5 + math.sin(a) * 0.29, R))
    door = join(upright(lathe([(0.23, 0), (0.23, 0.025), (0.2, 0.04), (0.12, 0.045), (1e-4, 0.055)], 24)).paint(SOOT, IRON), valve_wheel(0.07).move(0, 0, 0.03))
    out.append(door.move(0.25, 0, 0).turn('y', -1.95).move(-0.27, 0.5, R + 0.04))
    # Dials, a whistle and a glass that shows the water.
    out.append(gauge(0.14, 0.72).turn('x', -0.06).move(0, 1.32, R + 0.05))
    out.append(gauge(0.085, 0.4).move(0, 1.32, R + 0.05).turn('y', 0.42))
    for x, colour in ((-0.45, '#8c3324'), (0.72, '#b98532')):
        out.append(valve_wheel(0.075, colour).move(0, 1.05, R).turn('y', x))
    out.append(join(tube([(0, 1.95, R + 0.05), (0, 2.32, R + 0.05)], 0.018, 8).paint('#8fd0b8', GLASS),
                    *[lathe([(0.032, -0.02), (0.036, 0), (0.032, 0.02)], 8).paint(OLD_BRASS, BRASS).move(0, y, R + 0.05) for y in (1.94, 2.33)]).turn('y', 0.25))
    return join(out)


def engine(rng, long, deep, tall):
    """The engine: long side along X, crank end at +X. Three cylinders in a row on an iron bed."""
    out, y = [], 0.0
    for z in (-1, 1):
        out.append(board(long, 0.2, 0.24, rng, chips=0.8).paint(BEAM, WOOD, 0.1, rng).move(0, 0.1, z * (deep / 2 - 0.13)))
    for x in np.linspace(-long / 2 + 0.2, long / 2 - 0.25, 4):
        out.append(board(deep, 0.12, 0.2, rng).turn('y', PI / 2).paint(BEAM, WOOD, 0.1, rng).move(x, 0.2, 0))
    # A crankcase with a rounded back, ribbed and bolted.
    w = deep / 2 - 0.17
    case = [(-w, 0.24), (-w, 0.52), (-w * 0.82, 0.7), (-w * 0.45, 0.78), (0, 0.8), (w * 0.45, 0.78), (w * 0.82, 0.7), (w, 0.52), (w, 0.24)]
    shape = prism(case[::-1], long - 0.35, 0.02).paint('#4c5a50', ENAMEL)
    out.append(shape.move(0, 0, -(long - 0.35) / 2).turn('y', PI / 2).move(-0.04, 0, 0))
    for x in np.linspace(-long / 2 + 0.2, long / 2 - 0.28, 5):
        c = [(a * 1.035, 0.24 + (b - 0.24) * 1.045) for a, b in case]
        out.append(prism(c[::-1], 0.06, 0.006).paint(SOOT, IRON).turn('y', PI / 2).move(x - 0.03, 0, 0))
        for z, b in ((-w, 0.33), (w, 0.33), (-w, 0.47), (w, 0.47)):
            out.append(upright(bolt(0.017)).turn('y', 0 if z > 0 else PI).move(x, b, z * 1.035))
    for i in range(3):
        x = long * (-0.27 + 0.25 * i)
        r = 0.185
        out.append(lathe([(r * 1.2, 0.74), (r * 1.2, 0.79), (r, 0.8), (r, 1.16)], 22).paint(SOOT, IRON).move(x))
        for k in range(5):  # Cooling fins.
            out.append(lathe([(r, 0.85 + k * 0.06), (r * 1.17, 0.855 + k * 0.06), (r * 1.17, 0.87 + k * 0.06), (r, 0.875 + k * 0.06)], 22, wear=[0, 0.9, 0.9, 0]).paint('#4a464c', IRON).move(x))
        out.append(lathe([(r * 1.1, 1.15), (r * 1.18, 1.16), (r * 1.18, 1.21), (r * 1.08, 1.235), (r * 0.6, 1.27), (r * 0.3, 1.28), (r * 0.3, 1.34), (1e-4, 1.35)], 22).paint(OLD_BRASS, BRASS).move(x))
        for k in range(8):
            out.append(bolt(0.014).move(r * 0.96, 1.225, 0).turn('y', k / 8 * TAU).move(x))
        # A copper pipe down to the crankcase on each side.
        for s in (-1, 1):
            out.append(along([(x, 1.1, s * 0.17), (x, 1.12, s * 0.33), (x, 0.98, s * 0.4), (x + 0.03, 0.7, s * 0.42)], 0.03, OLD_COPPER, COPPER, 9, 0.2))
        out.append(lathe([(0.02, 0), (0.05, 0.01), (0.05, 0.05), (0.02, 0.09), (1e-4, 0.092)], 10).paint(OLD_BRASS, BRASS).move(x + 0.14, 1.23, 0.1))
    # The steam chest that feeds them all.
    out.append(along([(-long / 2 + 0.1, 1.0, -0.36), (0, 1.02, -0.37), (long / 2 - 0.4, 1.0, -0.36)], 0.07, '#7b6a50', COPPER, 12, 0.2, 0.3))
    for x in (-0.95, -0.34, 0.27, 0.75):
        out.append(tube([(x - 0.03, 1.01, -0.365), (x + 0.03, 1.01, -0.365)], 0.095, 12, 0.6).paint(OLD_BRASS, BRASS))
    out.append(gauge(0.09, 0.55).move(-0.3, 0.5, w + 0.07))
    out.append(gauge(0.07, 0.3).move(0.02, 0.47, w + 0.07))
    out.append(valve_wheel(0.09).move(0.42, 0.5, w + 0.02))
    # What it leaks, and what somebody left on it.
    out.append(puddle(rng, 0.42, '#0d0b10').move(0.3, 0.002, deep / 2 + 0.1))
    return join(out)


def puddle(rng, r=0.4, colour='#0f1012'):
    """A thin shiny spill."""
    a = np.linspace(0, TAU, 25)
    k = r * (1 + 0.28 * noise(np.sin(a) * 2.1 + np.cos(a) * 1.3 + 7, int(rng.integers(999))))
    k[-1] = k[0]
    P = np.stack([np.column_stack([np.cos(a) * k * f, np.full(25, 0.003 * (f < 1)), -np.sin(a) * k * f * 0.7]) for f in (1.0, 0.92, 0.01)], 1)
    return sheet(P, P[..., [0, 2]], np.zeros((25, 3)), flip=False).paint(colour, (0.0, 0.08, 1.0))


def firebox(rng, w, tall, d):
    """
    The box coal goes in. The hole, 0.46 by 0.34 with its middle 0.6 up, faces +Z at z = d / 2 - 0.02,
    where the game draws the coals.
    """
    out, face = [], d / 2 - 0.02
    body = lambda x0, x1, y0, y1, z0, z1, colour=SOOT: stick(x1 - x0, y1 - y0, z1 - z0, rng, 0.002, 0.008).paint(colour, IRON, 0.1, rng).move((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    out.append(body(-w / 2, w / 2, 0, 0.12, -d / 2, d / 2, '#2b2a30'))
    out.append(body(-w / 2 + 0.03, w / 2 - 0.03, 0.12, tall - 0.06, -d / 2 + 0.03, face, '#4b3d3a'))
    out.append(body(-w / 2 - 0.03, w / 2 + 0.03, tall - 0.07, tall, -d / 2 - 0.02, d / 2 + 0.05, '#2b2a30'))
    half, high, mid = 0.23, 0.17, 0.6
    for s in (-1, 1):
        out.append(upright(strap(high * 2 + 0.17, 0.075, 0.03, rng, 4, OLD_BRASS)).turn('z', PI / 2).move(s * (half + 0.035), mid, face))
        out.append(upright(strap(half * 2 + 0.14, 0.075, 0.036, rng, 5, OLD_BRASS)).move(0, mid + s * (high + 0.035), face))
    # The door hangs open below, scorched.
    out.append(upright(strap(half * 2, 0.32, 0.03, rng, 0, '#4a3632')).move(0, mid - high - 0.25, face + 0.012))
    for x in (-0.16, 0.16):
        out.append(upright(strap(0.34, 0.045, 0.012, rng, 3)).turn('z', PI / 2).move(x, mid - high - 0.24, face + 0.042))
    for x in (-1, 1):
        for y in (0.2, 0.9):
            out.append(upright(bolt(0.018)).move(x * (w / 2 - 0.07), y, face))
    return join(out)


def coal(rng, wide, deep, high, count=80):
    """A heap against something behind it (-Z)."""
    out = []
    for i in range(count):
        u, v = rng.uniform(-1, 1), rng.uniform(0, 1)
        h = high * max(0, 1 - abs(u) ** 1.6) * (1 - v) ** 0.8
        r = rng.uniform(0.045, 0.085)
        s = ball(r, '#1b191f' if rng.random() > 0.12 else '#33303c', (0.3, 0.42, 1), 6)
        s.warp(lambda p: p * (0.75 + 0.35 * noise(p[:, :1] * 31 + p[:, 1:2] * 17 + i, i)))
        out.append(s.turn('x', rng.uniform(0, 6)).move(u * wide / 2, h * rng.uniform(0.55, 1) + r * 0.4, -deep / 2 + v * deep))
    return join(out)


def pump(rng, tall):
    """A bilge pump's barrel, brass-capped. The game adds the crank, dial and lamp."""
    r = 0.165
    out = [lathe([(r * 1.5, 0), (r * 1.5, 0.05), (r * 1.4, 0.065), (r * 1.05, 0.075), (r, 0.1), (r, tall - 0.12), (r * 1.1, tall - 0.1)], 24).paint('#4c5f55', ENAMEL)]
    out.append(lathe([(r * 1.1, tall - 0.1), (r * 1.3, tall - 0.095), (r * 1.3, tall - 0.045), (r * 1.15, tall - 0.03), (r * 0.7, tall - 0.005), (1e-4, tall)], 24).paint(OLD_BRASS, BRASS))
    for y in (0.27, 0.5):
        out.append(hoop(lambda v: np.full(np.shape(v), r), y - 0.025, y + 0.025, 0.012, 24))
    for i in range(6):
        a = i / 6 * TAU
        out.append(bolt(0.02).move(math.cos(a) * r * 1.28, 0.055, math.sin(a) * r * 1.28))
        out.append(bolt(0.016).move(math.cos(a) * r * 1.15, tall - 0.035, math.sin(a) * r * 1.15))
    return join(out)


def bench_vice(rng):
    out = [prism([(-0.09, 0), (0.09, 0), (0.06, 0.1), (-0.06, 0.1)], 0.12, 0.008).paint('#3f5560', ENAMEL).move(0, 0, -0.06)]
    out.append(prism([(-0.05, 0.03), (0.05, 0.03), (0.055, 0.15), (-0.055, 0.15)], 0.045, 0.006).paint('#3f5560', ENAMEL).move(0, 0, 0.09))
    out.append(tube([(0, 0.07, 0), (0, 0.07, 0.2)], 0.014, 8, 0.6).paint('#77757a', IRON))
    out.append(tube([(-0.08, 0.07, 0.19), (0.08, 0.075, 0.19)], 0.008, 6, 0.6).paint('#77757a', IRON))
    return join(out)


def tools(rng, wide=1.1, high=0.62):
    """A board of tools facing +Z, centred, each outlined where it should have been put back."""
    out = [upright(board(wide, 0.03, high / 3 - 0.01, rng, chips=0.7)).paint('#6c5a49', WOOD, 0.2, rng).move(0, (i - 1) * high / 3, 0) for i in range(3)]
    z = 0.03
    for i, x in enumerate(np.linspace(-wide / 2 + 0.12, wide / 2 - 0.12, 7)):
        k, t = i % 4, 0.1 + 0.03 * rng.random()
        out.append(upright(rivet(0.009)).move(x, high * 0.36, 0.016))
        if k == 0:  # A spanner.
            out.append(prism([(-0.013, -0.3), (0.013, -0.3), (0.011, 0.02), (-0.011, 0.02)], 0.012, 0.003).paint('#6b6971', IRON).move(x, high * 0.32, z))
            for y in (0.03, -0.31):
                out.append(ringed(0.026, 0.011, '#6b6971').move(x, high * 0.32 + y, z + 0.006))
        elif k == 1:  # A hammer.
            out.append(tube([(x, high * 0.34, z), (x + 0.012, high * 0.34 - 0.36, z)], 0.013, 7, 0.4).paint('#94714a', WOOD))
            out.append(tube([(x - 0.065, high * 0.3, z + 0.004), (x + 0.065, high * 0.3, z + 0.004)], [0.026, 0.02], 8, 0.7).paint('#4c4a50', IRON))
        elif k == 2:  # A saw.
            out.append(prism([(-0.045, -0.36), (0.02, -0.36), (0.05, 0), (-0.045, 0)], 0.006, 0.002).paint('#77757a', IRON).move(x, high * 0.2, z))
            out.append(ringed(0.045, 0.017, '#7c4a2c', WOOD).move(x, high * 0.28, z))
        else:  # Tongs.
            for s in (-1, 1):
                out.append(along([(x + s * 0.03, high * 0.34 - 0.42, z), (x + s * 0.028, high * 0.12, z), (x - s * 0.025, high * 0.3, z), (x, high * 0.36, z)], 0.009, '#3a3840'))
    return join(out)


# --- stores ----------------------------------------------------------------------------------------

def net(rng, wide=1.6, drop=0.5, deep=0.9, floats=4, cells=(9, 6), colour='#8d7f5e'):
    """A fishing net slung between two points on X, sagging, with glass floats caught in it. Origin midway along the line."""
    n, m = cells[0] * 2 + 1, cells[1] * 2 + 1
    seed = int(rng.integers(999))
    x, z = np.linspace(-1, 1, n), np.linspace(-1, 1, m)
    X, Z = np.meshgrid(x, z, indexing='ij')
    gather = 0.1 + 0.9 * np.clip(1 - np.abs(X) ** 4, 0, 1)
    P = np.stack([X * wide / 2, -drop * (1 - X ** 2) * (1 - 0.45 * Z ** 2) + 0.03 * noise(X * 4 + Z * 3, seed), Z * deep / 2 * gather], -1)
    out = []
    for k in range(-m, n, 2):  # Diamonds: lines run both ways across the grid.
        for way in (1, -1):
            line = [P[i, j if way > 0 else m - 1 - j] for j in range(m) for i in [k + j] if 0 <= i < n]
            if len(line) > 1:
                out.append(tube(np.array(line), 0.0042, 4, 0, caps=False).paint(colour, ROPE))
    for j in (0, m - 1):
        out.append(rope(P[:, j], 0.011, HEMP, step=2.6))
    for i in range(floats):
        a, b = int(rng.integers(n // 4, n * 3 // 4)), int(rng.integers(1, m - 1))
        r = rng.uniform(0.055, 0.1)
        out.append(ball(r, ['#3f8d82', '#7fae5a', '#b9763a', '#4d7fa0'][i % 4], GLASS).move(*(P[a, b] + (0, r * 0.92, 0))))
    return join(out)


def sack(rng, tall=0.5, colour='#9a8461'):
    """A slumped sack tied at the neck."""
    seed, r = int(rng.integers(999)), tall * 0.4
    s = lathe([(1e-4, 0), (r * 0.8, 0), (r, tall * 0.12), (r * 1.02, tall * 0.35), (r * 0.8, tall * 0.62), (r * 0.34, tall * 0.78), (r * 0.2, tall * 0.82), (r * 0.36, tall * 0.92), (r * 0.42, tall), (1e-4, tall * 0.9)], 18,
              wear=[0, 0.5, 0.4, 0, 0.1, 0, 0, 0.3, 0.9, 0]).paint(colour, CLOTH, 0.15, rng)
    def slump(p):
        a = np.arctan2(p[:, 2], p[:, 0])
        k = 1 + 0.07 * np.sin(a * 5 + seed) + 0.08 * noise(a * 1.5 + p[:, 1] * 6, seed)
        lean = np.clip(p[:, 1] / tall, 0, 1) ** 2 * tall * 0.16
        return np.column_stack([p[:, 0] * k + lean * math.sin(seed), p[:, 1], p[:, 2] * k + lean * math.cos(seed)])
    return join(s.warp(slump), ring(r * 0.25, 0.012, 5, 12).paint(HEMP, ROPE).move(math.sin(seed) * tall * 0.107, tall * 0.81, math.cos(seed) * tall * 0.107))


def jar(rng, r=0.06, tall=0.17):
    """A stoppered jar of something that was once alive."""
    colour = ['#6f8d3a', '#8c4a2c', '#3f7d74', '#a8792e', '#6d3f63'][int(rng.integers(5))]
    return join(lathe([(1e-4, 0.002), (r * 0.9, 0), (r, 0.012), (r, tall * 0.7), (r * 0.72, tall * 0.84), (r * 0.7, tall * 0.9)], 14, wear=np.zeros(6)).paint(colour, GLASS),
                lathe([(r * 0.8, tall * 0.88), (r * 0.82, tall * 0.98), (r * 0.74, tall), (1e-4, tall)], 12).paint('#a37c50', CLAY),
                lathe([(r * 1.012, tall * 0.2), (r * 1.012, tall * 0.5)], 10, wear=[0.6, 0.6], arc=(1.0, 2.2)).paint('#cbb98c', CLOTH))


def ham(rng, long=0.42):
    """Something hung up to cure. Origin at the hook."""
    s = lathe([(1e-4, -long), (0.06, -long * 0.98), (0.1, -long * 0.82), (0.105, -long * 0.66), (0.07, -long * 0.42), (0.03, -long * 0.24), (0.024, -long * 0.14), (0.034, -long * 0.1), (1e-4, -long * 0.08)], 14, wear=[0, 0.1, 0, 0, 0, 0.2, 0.3, 0.8, 0.4]).paint('#8a3f2c', CLAY)
    s.shade(lambda p: np.where(p[:, 1] > -long * 0.2, 1.9, 0.85 + 0.35 * noise(p[:, 0] * 30 + p[:, 1] * 11, 4))).scale(1, 1, 0.7)
    net_ = [along([(math.cos(a) * 0.107, -long * 0.75, math.sin(a) * 0.075), (math.cos(a) * 0.07, -long * 0.4, math.sin(a) * 0.05), (0, -0.03, 0)], 0.004, HEMP, ROPE, 4, 0) for a in np.linspace(0, TAU, 7)[:-1]]
    return join(s, net_, along([(0, -0.05, 0), (0, 0, 0)], 0.006, HEMP, ROPE, 5, 0)).turn('y', rng.uniform(0, 6))


def strung(rng, what, count=7, long=0.6):
    """Onions, or fish, tied down a string. Origin at the top."""
    out = [along([(0, 0, 0), (0.01, -long / 2, 0), (0, -long, 0)], 0.006, HEMP, ROPE, 5, 0)]
    for i in range(count):
        y, a = -long * (i + 1) / count, i * 2.4
        if what == 'onions':
            r = rng.uniform(0.034, 0.05)
            s = lathe([(1e-4, -r), (r * 0.7, -r * 0.75), (r, 0), (r * 0.6, r * 0.7), (r * 0.16, r * 1.1), (1e-4, r * 1.6)], 10, wear=np.zeros(6)).paint(['#a8652c', '#7f3550', '#b98a45'][i % 3], (0, 0.45, 1))
            out.append(s.turn('z', 0.5).move(math.cos(a) * r, y, math.sin(a) * r))
        else:
            r = rng.uniform(0.028, 0.036)
            s = lathe([(1e-4, -0.2), (r * 0.5, -0.17), (r, -0.1), (r * 0.8, -0.02), (r * 0.22, 0.05), (r * 1.3, 0.1), (1e-4, 0.105)], 10, wear=[0, 0, 0, 0, 0.3, 0.9, 0.5]).scale(1, 1, 0.42).paint('#8e8f86', (0.25, 0.4, 1))
            out.append(s.turn('y', a).turn('z', 0.35 * math.cos(a)).move(math.cos(a) * 0.03, y, math.sin(a) * 0.03))
    return join(out)


def books(rng, count=7):
    """A row of swollen log books along X."""
    out, x = [], 0.0
    for i in range(count):
        w, h, d = rng.uniform(0.026, 0.055), rng.uniform(0.17, 0.25), rng.uniform(0.12, 0.15)
        s = stick(h, w, d, rng, 0.002, 0.006).turn('z', PI / 2).paint(['#6d2f26', '#2f4d47', '#5d4a2c', '#38405e', '#5a3350'][int(rng.integers(5))], CLOTH, 0.2, rng)
        band = [stick(0.012, w + 0.004, d * 0.9, rng, 0, 0.002).turn('z', PI / 2).paint('#b08a42', BRASS).move(0, h * f, 0.007) for f in (0.2, 0.75)]
        b = join(s.move(0, h / 2, 0), band)
        out.append(b.turn('z', -0.2 if i == count - 1 else rng.uniform(-0.03, 0.03)).move(x + w / 2, 0, 0))
        x += w + 0.004
    return join(out).move(-x / 2, 0, 0)


def cask_rack(rng, casks):
    """Two casks lying on chocks along X, bungs to the front. `casks` makes one, standing, 0.42 wide and 0.6 high."""
    out = []
    for x in (-0.24, 0.24):
        out.append(casks(rng).move(0, -0.3, 0).turn('x', PI / 2).move(x, 0.3, 0))
        out.append(join(lathe([(0.012, 0), (0.014, 0.05), (1e-4, 0.052)], 8).paint(OLD_BRASS, BRASS).turn('x', PI / 2), tube([(0, -0.03, 0.045), (0, 0.045, 0.045)], 0.009, 6, 0.5).paint(OLD_BRASS, BRASS)).move(x, 0.16, 0.27))
    for z in (-0.2, 0.2):
        out.append(board(1.05, 0.1, 0.1, rng).paint(BEAM, WOOD, 0.1, rng).move(0, 0.05, z))
    return join(out)


# --- comforts --------------------------------------------------------------------------------------

def cloth(rng, wide, tall, colour, stripes=None, folds=3.0, hang=True, torn=0.0):
    """Cloth facing +Z: hung from its top edge at y = 0, or lying flat if not `hang`. `stripes` repeat across Y."""
    n, m, seed = 15, 13, int(rng.integers(999))
    X, Y = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, m), indexing='ij')
    ragged = torn * np.abs(noise(X * 4.7, seed)) * (Y > 0.99)
    P = np.stack([X * wide / 2 * (1 - 0.04 * Y), -tall * (Y - ragged) - 0.02 * (1 - X ** 2) * (Y < 0.01), 0.025 * np.sin(X * PI * folds + Y * 2) * (0.3 + Y) + 0.012 * noise(X * 3 + Y * 5, seed)], -1)
    if not hang:
        P = np.stack([P[..., 0], 0.012 + 0.006 * noise(X * 5 + Y * 6, seed), Y * tall - tall / 2], -1)
    uv = np.stack([X * wide / 2, Y * tall], -1)
    wear = np.where((np.abs(X) > 0.99) | (Y > 0.99), 0.9, 0.0)
    front = sheet(P, uv, wear, flip=True).paint(colour, CLOTH)
    if stripes:
        row = (np.arange(len(front)) % (m - 1))
        front.tint[:] = np.array([rgb(stripes[r % len(stripes)]) for r in row])[:, None]
    if not hang:
        return front
    back = sheet(P - (0, 0, 0.004), uv, wear)
    back.tint[:] = front.tint * 0.85
    back.mat[:] = CLOTH
    return join(front, back)


def rug(rng, wide, deep, stripes):
    s = cloth(rng, wide, deep, '#6d2f26', stripes, hang=False)
    if s.flat_normals[:, 1].mean() < 0:
        for f in ('co', 'uv', 'tint', 'wear'):
            setattr(s, f, getattr(s, f)[:, ::-1])
    fringe = [tube([(x, 0.012, z * deep / 2), (x + rng.uniform(-0.02, 0.02), 0.008, z * (deep / 2 + 0.06))], 0.005, 4).paint('#b39f74', ROPE) for z in (-1, 1) for x in np.arange(-wide / 2 + 0.02, wide / 2, 0.05)]
    return join(s, fringe)


def garment(rng, colour, stripes=None):
    """A shirt or a pair of drawers on a line. Origin on the line, facing +Z."""
    if rng.random() < 0.6:
        body = cloth(rng, 0.36, 0.42, colour, stripes, 2.0, torn=0.12)
        arms = [cloth(rng, 0.13, 0.3, colour, stripes, 1.0).turn('z', s * 0.45).move(s * 0.2, -0.01, 0.004) for s in (-1, 1)]
        out = join(body, arms)
    else:
        out = join(cloth(rng, 0.32, 0.16, colour, stripes, 1.5), *[cloth(rng, 0.15, 0.34, colour, stripes, 1.0, torn=0.2).move(s * 0.083, -0.14, 0.003) for s in (-1, 1)])
    pegs = [stick(0.06, 0.012, 0.014, rng, 0.001, 0.003).turn('z', PI / 2).paint('#b08e5c', WOOD).move(s * 0.12, 0.005, 0.01) for s in (-1, 1)]
    return join(out, pegs)


def poster(rng, wide=0.34, tall=0.46, kind=0):
    """A drawing pinned to the wall, facing +Z, centred: 0 the crew's hero, 1 a sea beast, 2 a star map."""
    from .props_kit import _grin, flat_paint
    s = cloth(rng, wide, tall, ['#cdb88a', '#b9a67c', '#26364a'][kind], folds=0.6).keep(slice(None))
    parts = [s.move(0, tall / 2, 0.004)]
    flat = lambda z: (lambda p, k: np.column_stack([p, np.full(len(p), z)]))
    if kind == 0:
        parts.append(flat_paint([np.asarray(l) * wide * 2.5 + (0, 0.02) for l in _grin()], flat(0.052)).paint('#7d2a1f', CLAY))
    elif kind == 1:
        a = np.linspace(0, TAU, 22)[:-1]
        parts.append(flat_paint([np.column_stack([np.cos(a) * wide * 0.2, 0.07 + np.sin(a) * tall * 0.17])], flat(0.052)).paint('#2f4d47', CLAY))
        for i in range(6):
            x = (i - 2.5) * wide * 0.11
            parts.append(tube(np.array([(x * 0.6, 0.02, 0.052), (x, -tall * 0.15, 0.054), (x * 1.5 + 0.015 * (-1) ** i, -tall * 0.34, 0.052)]), 0.006, 4).paint('#2f4d47', CLAY))
    else:
        for i in range(16):
            parts.append(ball(rng.uniform(0.003, 0.007), '#e8dca8', CLAY, 5).move(rng.uniform(-0.42, 0.42) * wide, rng.uniform(-0.42, 0.42) * tall, 0.05))
    for x in (-1, 1):
        parts.append(upright(rivet(0.008, '#9a6a2c', 6)).move(x * (wide / 2 - 0.02), tall / 2 - 0.02, 0.012))
    return join(parts)


def bunk(rng, long, deep, high, blanket, head=-1):
    """A built-in bunk, long side along X, open to +Z. Its bed is `high` up. `head` is the pillow's end."""
    out, wood = [], '#7a5c42'
    for s in (-1, 1):
        tall = high + (0.5 if s == head else 0.2)
        for i in range(3):
            z = (i - 1) * deep / 3
            out.append(board(tall - rng.uniform(0, 0.05), 0.05, deep / 3 - 0.01, rng, chips=0.7).turn('z', PI / 2).paint(wood, WOOD, 0.2, rng).move(s * (long / 2 - 0.03), tall / 2, z))
        out.append(board(deep + 0.05, 0.06, 0.08, rng).turn('y', PI / 2).paint(BEAM, WOOD, 0.1, rng).move(s * (long / 2 - 0.03), tall, 0))
    for s in (-1, 1):
        out.append(upright(board(long, 0.05, 0.19, rng, chips=0.8)).paint(wood, WOOD, 0.15, rng).move(0, high - 0.15, s * (deep / 2 - 0.025)))
    n, m, seed = 25, 11, int(rng.integers(999))

    def bedding(x0, x1, y, colour, over, puff, stripes=None):
        X, Z = np.meshgrid(np.linspace(x0, x1, n), np.linspace(-1, 1, m), indexing='ij')
        edge = np.clip((np.abs(Z) - 0.8) / 0.2, 0, 1)
        P = np.stack([X, y + puff * (1 - np.abs(Z) ** 4) + 0.02 * noise(X * 5 + Z * 2, seed) - over * edge ** 1.6, Z * (deep / 2 - 0.02 + (0.02 if over else 0))], -1)
        s = sheet(P, np.stack([X, Z * deep / 2], -1), np.where(np.abs(Z) > 0.9, 0.5, 0), flip=True).paint(colour, CLOTH)
        if s.flat_normals[:, 1].mean() < 0:
            for f in ('co', 'uv', 'tint', 'wear'):
                setattr(s, f, getattr(s, f)[:, ::-1])
        if stripes:
            row = np.arange(len(s)) // (m - 1)
            s.tint[:] = np.array([rgb(stripes[(r // 2) % len(stripes)]) for r in row])[:, None]
        return s
    a = long / 2 - 0.06
    out.append(bedding(-a, a, high - 0.08, '#a3946f', 0, 0.06))
    out.append(bedding(*((-a + 0.55, a) if head < 0 else (-a, a - 0.55)), high - 0.02, blanket[0], 0.17, 0.09, blanket))
    pillow = ball(0.2, '#b8aa85', CLOTH).scale(0.8, 0.36, 1.35)
    return join(out, pillow.move(head * (a - 0.24), high + 0.04, 0))


def trunk(rng, w=0.7, h=0.36, d=0.42):
    """A sea chest with a round lid."""
    out = [stick(w, h / 3 - 0.004, d, rng, 0.003, 0.006).paint('#6d4a30', WOOD, 0.2, rng).move(0, (i + 0.5) * h / 3, 0) for i in range(3)]
    a = np.linspace(0, PI, 8)
    X = np.array([-w / 2 - 0.01, -w / 2, w / 2, w / 2 + 0.01])
    lid = np.stack([np.column_stack([np.full(8, x), h + np.sin(a) * d * 0.33, np.cos(a) * d * 0.51]) for x in X])
    out.append(sheet(lid, np.stack(np.meshgrid(X, a * d * 0.5, indexing='ij'), -1), np.array([[0.9], [0.2], [0.2], [0.9]])).paint('#7d5636', WOOD))
    if out[-1].flat_normals[:, 1].mean() < 0:
        for f in ('co', 'uv', 'wear'):
            setattr(out[-1], f, getattr(out[-1], f)[:, ::-1])
    for s in (-1, 1):
        out.append(prism([(math.cos(t) * d * 0.51, math.sin(t) * d * 0.33) for t in a], 0.02, 0.004).paint('#7d5636', WOOD).turn('y', s * PI / 2).move(s * w / 2 - s * 0.01, h, 0))
        x = s * w * 0.32
        p = np.array([(x, h + math.sin(t) * d * 0.345, math.cos(t) * d * 0.525) for t in a])
        out.append(tube(np.concatenate([[(x, 0.02, d * 0.51)], p]), 0.014, 5, 0.6).paint(BLACK_IRON, IRON))
    out.append(prism([(-0.05, -0.07), (0.05, -0.07), (0.055, 0.03), (0, 0.05), (-0.055, 0.03)], 0.014, 0.004).paint(OLD_BRASS, BRASS).move(0, h - 0.01, d / 2))
    return join(out)


def horn(rng, long=0.42, r=0.2):
    """A speaking trumpet that brings in the sound of the sea. Mouth towards +Z, elbow at the origin."""
    p = [(0.022, 0), (0.026, long * 0.3), (0.045, long * 0.6), (0.09, long * 0.82), (r, long), (r * 1.03, long + 0.004), (r * 0.98, long + 0.006), (0.08, long * 0.83), (0.03, long * 0.6), (1e-4, long * 0.55)]
    s = upright(lathe(p, 22, wear=[0, 0, 0, 0, 1, 1, 0.6, 0, 0, 0])).paint(OLD_BRASS, BRASS)
    s.shade(lambda q: np.where((np.hypot(q[:, 0], q[:, 1]) < 0.06) & (q[:, 2] > long * 0.5), 0.25, 1.0))
    return join(s, along([(0, 0, 0.01), (0, -0.02, -0.06), (0, -0.14, -0.09), (0, -0.4, -0.09)], 0.024, OLD_BRASS, BRASS, 9))


def globe(rng, r=0.16):
    """The world, as goblins have it, in a brass ring."""
    s = ball(r, '#35606a', (0, 0.4, 1), 26).turn('z', 0.4)
    seed = int(rng.integers(999))
    s.shade(lambda p: np.where((noise(p[:, 0] * 11 + 3 * np.sin(p[:, 2] * 9), seed) + noise(p[:, 1] * 13 + p[:, 2] * 7, seed + 1))[:, None] > 0.25, [3.6, 1.5, 0.75], [1, 1, 1]))
    stand = lathe([(r * 0.8, 0), (r * 0.8, 0.018), (r * 0.5, 0.03), (0.02, 0.045), (0.02, 0.11)], 18).paint('#6d4a30', WOOD)
    return join(s.move(0, r + 0.12, 0), ringed(r * 1.12, 0.009, OLD_BRASS, BRASS, 6, 30).turn('z', 0.4).move(0, r + 0.12, 0), stand)


def helmet(rng):
    """A spare diving helmet, about 0.36 high, missing a window."""
    out = [lathe([(0.17, 0), (0.185, 0.01), (0.18, 0.04), (0.13, 0.07), (0.125, 0.09), (0.155, 0.13), (0.168, 0.2), (0.155, 0.28), (0.1, 0.345), (0.03, 0.365), (1e-4, 0.367)], 24).paint(OLD_COPPER, COPPER)]
    for a, r in ((0, 0.075), (1.5, 0.05), (-1.5, 0.05)):
        w = join(ringed(r, 0.014, OLD_BRASS, BRASS, 7, 20), upright(lathe([(r, 0), (1e-4, 0.01)], 18, wear=[0, 0])).paint('#0d1518', GLASS), *[tube([(x, -r, 0.02), (x, r, 0.02)], 0.005, 5, 0.5).paint(OLD_BRASS, BRASS) for x in (-r / 3, r / 3)])
        out.append(w.move(0, 0.21, 0.166).turn('y', a))
    for i in range(10):
        out.append(rivet(0.012, OLD_BRASS).move(0.155, 0.045, 0).turn('y', i / 10 * TAU))
    return wobble(join(out), 0.003, int(rng.integers(999)), 7)


def barnacles(rng, wide=0.6, tall=0.4, count=40):
    """What grows wherever it is always wet. A patch on a wall, facing +Z."""
    out = []
    for _ in range(count):
        a, k = rng.uniform(0, TAU), math.sqrt(rng.random())
        r = rng.uniform(0.012, 0.034) * (1.25 - k * 0.6)
        s = lathe([(r, 0), (r * 0.62, r * 0.9), (r * 0.5, r), (r * 0.36, r * 0.85), (1e-4, r * 0.3)], 7, wear=[0, 0.3, 1, 0.6, 0]).paint(['#8f8a78', '#77806f', '#a39a86'][int(rng.integers(3))], CLAY, 0.2, rng)
        inside = np.hypot(s.centres[:, 0], s.centres[:, 2]) < r * 0.4
        s.tint[inside] *= 0.25
        out.append(upright(s).move(math.cos(a) * k * wide / 2, math.sin(a) * k * tall / 2, 0))
    return join(out)


def bulbs(points, colours):
    """Little lamps along a drooping wire: the wire, and the glass that glows."""
    wire = tube(smooth_path(points, 0.08), 0.006, 4).paint('#1d1a20', CLOTH)
    path = smooth_path(points, 0.34)[1:-1]
    glass = [lathe([(1e-4, -0.055), (0.016, -0.048), (0.024, -0.026), (0.014, 0), (1e-4, 0.002)], 8, wear=np.zeros(5)).paint(np.asarray(rgb(colours[i % len(colours)])), CLAY).move(*(p - (0, 0.02, 0))) for i, p in enumerate(path)]
    caps = [lathe([(0.015, -0.022), (0.016, 0), (1e-4, 0.006)], 7).paint(OLD_BRASS, BRASS).move(*p) for p in path]
    return join(wire, caps), join(glass), path
