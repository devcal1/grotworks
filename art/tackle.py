"""What moves on the two sailing ships: public/models/tackle.glb. Names starting `our_` and `their_` are one ship's own."""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.hull import beam_between, upright
from grot.shape import BRASS, CLAY, CLOTH, IRON, ROPE, WOOD, board, bolt, join, lathe, noise, prism, rgb, rope, sheet, smooth_path, strap, tube

PI = math.pi
with open(os.environ['GROTWORKS_LEVEL']) as f:
    level = json.load(f)
SHIP, SIZES = level['ship'], level['shipSizes']
PORT, YARD = SIZES['port'], SIZES['yard']
HIGH = PORT['top'] - PORT['sill']
rng = np.random.default_rng(1400)
GILT = (0.7, 0.35, 1.0)
OAK, DARK, BLACK = '#a8662c', '#6b452a', '#33323a'
shapes = {}


def cord(points, r, colour='#a58a5c', sides=6):
    return tube(np.asarray(points, float), r, sides, 0.25).paint(colour, ROPE)


def wound(axis, at, r, turns, pitch, thick, colour='#a58a5c', steps=11):
    """Cord wound round a bar along an axis (0 x, 1 y, 2 z), its middle at `at`."""
    t = np.linspace(0, turns * 2 * PI, int(turns * steps))
    along = (t / (2 * PI) - turns / 2) * pitch
    p = np.zeros((len(t), 3))
    p[:, axis], p[:, (axis + 1) % 3], p[:, (axis + 2) % 3] = along, np.cos(t) * r, np.sin(t) * r
    return cord(p + at, thick, colour, 5)


# --- guns, pointing along +Z -------------------------------------------------------------------------

def gun(iron, band, mat, face):
    """About the pins it rests on. The goblins have given theirs a face, since it does the talking."""
    hoop = lambda z, r: [(r, z - 0.045), (r + 0.026, z - 0.035), (r + 0.03, z), (r + 0.026, z + 0.035), (r, z + 0.045)]
    line = [(1e-4, -1.06), (0.045, -1.05), (0.075, -1.0), (0.07, -0.95), (0.04, -0.915), (0.05, -0.89), (0.13, -0.86), (0.19, -0.8), (0.215, -0.75), (0.215, -0.7), (0.195, -0.68), *hoop(-0.45, 0.188), *hoop(0.0, 0.172), *hoop(0.42, 0.155),
            (0.138, 0.68), (0.142, 0.72), (0.175, 0.79), (0.185, 0.84), (0.178, 0.88), (0.155, 0.895), (0.1, 0.89), (0.088, 0.87), (0.085, 0.55), (1e-4, 0.55)]
    p = np.array(line)
    wear = np.array([0.7 if a > 0.17 or z < -0.88 else 0.15 for a, z in line])
    tube_ = lathe(p, 26, wear=wear).paint(iron, mat)
    tube_.shade(lambda q: np.where((q[:, 1] > 0.5) & (np.hypot(q[:, 0], q[:, 2]) < 0.089), 0.06, 1 + 0.12 * noise(q[:, 1] * 9 + q[:, 0] * 14, 4)))
    for z in (-0.45, 0.0, 0.42):  # Hoops of another metal.
        on = np.abs(tube_.centres[:, 1] - z) < 0.05
        tube_.tint[on] = np.asarray(rgb(band))
    bits = [tube_.turn('x', PI / 2)]
    for s in (-1, 1):
        bits.append(lathe([(0.052, 0), (0.052, 0.13), (0.045, 0.14), (1e-4, 0.142)], 12).turn('z', -s * PI / 2).move(s * 0.165, 0, 0).paint(iron, mat))
        # Two dolphins to lift it by. Or bent pipe.
        bits.append(tube(smooth_path([(s * 0.06, 0.15, -0.16), (s * 0.075, 0.25, -0.08), (s * 0.075, 0.25, 0.06), (s * 0.06, 0.15, 0.14)], 0.03), 0.02, 7, 0.5).paint(band, mat))
    bits.append(lathe([(0.03, 0), (0.035, 0.03), (0.02, 0.045), (0.012, 0.03), (1e-4, 0.03)], 9).paint(band, BRASS).move(0, 0.19, -0.6))
    if face:
        for s in (-1, 1):
            bits.append(more.ball(0.05, '#d8cba8', CLAY, 10).move(s * 0.085, 0.14, 0.6))
            bits.append(more.ball(0.022, '#141216', CLAY, 8).move(s * 0.09, 0.158, 0.638))
            bits.append(board(0.1, 0.02, 0.035, rng).paint(iron, mat).turn('z', -s * 0.5).move(s * 0.085, 0.2, 0.61))
        for i in range(11):  # Teeth, painted by someone thorough.
            a = i / 11 * 2 * PI
            tooth = prism([(-0.028, 0), (0.028, 0), (0, 0.055)], 0.008).paint('#d8cba8', CLAY)
            bits.append(tooth.turn('z', a + PI / 2).move(math.cos(a) * 0.165, math.sin(a) * 0.165, 0.888))
    return join(bits)


def carriage():
    bits = [board(1.1, 0.1, 0.5, rng, chips=0.7, radius=0.015).turn('y', PI / 2).paint(OAK, WOOD, 0.1, rng).move(0, 0.3, 0)]
    for s in (-1, 1):
        cheek = np.array([(-0.55, 0.14), (0.5, 0.14), (0.52, 0.72), (0.4, 0.86), (0.13, 0.86), (0.06, 0.78), (-0.06, 0.78), (-0.12, 0.86), (-0.16, 0.84), (-0.18, 0.7), (-0.34, 0.68), (-0.36, 0.52), (-0.53, 0.5)])
        # A plate's outline runs across it; its back is at z = 0.
        flat = prism(cheek, 0.1, 0.012).paint('#7a3a2c' if s > 0 else '#7d5a3a', WOOD, 0.1, rng)
        bits.append(flat.turn('y', PI / 2 if s < 0 else -PI / 2).move(-0.31 if s < 0 else 0.31, 0, 0))
        for z in (-0.35, 0.36):
            wheel = lathe([(1e-4, -0.05), (0.13, -0.05), (0.145, -0.04), (0.145, 0.04), (0.13, 0.05), (0.05, 0.052), (0.045, 0.075), (1e-4, 0.078)], 18).turn('z', -s * PI / 2)
            bits.append(wheel.paint('#8a7052', WOOD, 0.12, rng).move(s * 0.37, 0.145, z))
            bits.append(lathe([(0.148, -0.018), (0.152, -0.014), (0.152, 0.014), (0.148, 0.018)], 18).turn('z', PI / 2).paint(BLACK, IRON).move(s * 0.37, 0.145, z))
        bits.append(upright(strap(0.3, 0.06, 0.012, rng, 2)).turn('y', s * PI / 2).move(s * 0.315, 0.62, 0.32))
        bits.append(more.ringed(0.05, 0.012, BLACK).turn('y', PI / 2).move(s * 0.335, 0.42, -0.2))
    for z in (-0.35, 0.36):
        bits.append(board(0.72, 0.08, 0.1, rng).paint(DARK, WOOD, 0.1, rng).move(0, 0.155, z))
    # The wedge that settles how high it points, and the great rope over its tail.
    bits.append(prism([(-0.14, 0), (0.18, 0), (-0.14, 0.13)], 0.2, 0.01).turn('y', PI / 2).move(-0.1, 0.35, -0.38).paint('#a08c62', WOOD))
    bits.append(rope(smooth_path([(-0.4, 0.45, 0.2), (-0.36, 0.5, -0.35), (-0.2, 0.56, -0.64), (0, 0.58, -0.7), (0.2, 0.56, -0.64), (0.36, 0.5, -0.35), (0.4, 0.45, 0.2)], 0.06), 0.026, '#a58a5c', step=2.0))
    return join(bits)


def lid(colour, trim, metal, crew):
    """Hung from the origin by its top edge, facing +Z."""
    bits = []
    for i in range(3):
        b = board(PORT['half'] * 2 + 0.05 - crew * rng.uniform(0, 0.04), 0.07, HIGH / 3 - 0.01, rng, chips=0.7 * crew, rough=0.008 * crew)
        bits.append(upright(b).paint(colour if not crew or i != 1 else '#a86c34', WOOD, 0.12 * crew + 0.02, rng).move(0, -(i + 0.5) * HIGH / 3, 0))
    for d in (-0.34, 0.34):
        for f in (1, -1):
            s = upright(strap(HIGH + 0.02, 0.085, 0.014, rng, 3, trim)).turn('z', PI / 2).move(d, -HIGH / 2 + 0.03, 0.034)
            s.mat[:] = metal
            bits.append(s if f > 0 else s.turn('y', PI).move(0, 0, 0))
        bits.append(tube([(d - 0.06, 0.03, 0.03), (d + 0.06, 0.03, 0.03)], 0.028, 8, 0.5).paint(trim, metal))
    bits.append(more.ringed(0.05, 0.012, BLACK).move(0, -HIGH + 0.18, 0.06))
    if crew:  # Seen with the port up, and so the wrong way round for everyone.
        bits.append(kit.flat_paint([np.asarray(l) * 2.0 for l in kit._grin()], lambda p, k: np.column_stack([p[:, 0], -p[:, 1] - HIGH / 2, np.full(len(p), -0.052)])).paint('#d8cba8', CLAY))
    else:
        bits.append(prism([(-0.13, -0.1), (0.13, -0.1), (0.02, 0.24)], 0.02).paint('#d0a23c', GILT).move(0, -HIGH / 2 - 0.03, 0.036))
    return join(bits)


for i, band in enumerate(('#8a6a3a', '#5a5862')):
    shapes[f'our_gun_{i}'] = gun('#34333b', band, IRON, True)
shapes['their_gun'] = gun('#b8863a', '#efece0', BRASS, False)
shapes['carriage'] = carriage()
shapes['our_lid'] = lid('#6b4868', '#3a3942', IRON, 1)
shapes['their_lid'] = lid('#a8322a', '#d0a23c', GILT, 0)
shapes['rammer'] = join(tube([(0, 0, 0), (0, 0, 1.5)], 0.02, 8, 0.3).paint('#a08c62', WOOD), lathe([(1e-4, -0.06), (0.05, -0.05), (0.075, -0.02), (0.075, 0.1), (0.05, 0.125), (0.02, 0.13)], 12).turn('x', PI / 2).paint('#c9bda0', CLOTH), more.hoop(lambda v: np.full(np.shape(v), 0.03), 0.13, 0.17, 0.006, 10).turn('x', PI / 2))


# --- the harpoon and what throws it --------------------------------------------------------------------

def harpoon_gun(iron, band, mat, crew):
    """A length of drainpipe, near enough, on a fork."""
    p = [(1e-4, -0.42), (0.06, -0.41), (0.11, -0.37), (0.125, -0.3), (0.125, 0.0), (0.105, 0.05), (0.1, 0.55), (0.115, 0.6), (0.14, 0.72), (0.142, 0.76), (0.12, 0.775), (0.068, 0.77), (0.062, 0.4), (1e-4, 0.4)]
    t = lathe(p, 20, wear=[0.4, 0.4, 0.5, 0.6, 0.1, 0.4, 0.1, 0.3, 0.9, 0.9, 0.9, 0.5, 0, 0]).paint(iron, mat)
    t.shade(lambda q: np.where((q[:, 1] > 0.35) & (np.hypot(q[:, 0], q[:, 2]) < 0.07), 0.06, 1.0))
    bits = [t]
    for y in (0.5, 0.2, -0.1):
        bits.append(more.hoop(lambda v: np.where(np.asarray(v) > 0.05, 0.106, 0.127), y, y + 0.05, 0.014, 20, band))
    gun_ = join(bits).turn('x', PI / 2)
    bits = [gun_]
    for s in (-1, 1):
        bits.append(prism([(-0.06, -0.32), (0.06, -0.32), (0.085, 0.0), (0.05, 0.07), (-0.05, 0.07), (-0.085, 0.0)], 0.035, 0.006).turn('y', PI / 2).move(s * 0.165 - 0.0175, 0, 0.02).paint(BLACK, IRON))
        bits.append(lathe([(0.04, 0), (0.035, 0.025), (1e-4, 0.03)], 10).turn('z', -s * PI / 2).move(s * 0.183, 0, 0.02).paint(band, BRASS))
    bits.append(board(0.37, 0.05, 0.13, rng).paint(BLACK, IRON).move(0, -0.31, 0.02))
    # A stock to swing it by, bound where hands go, and sights nobody has used.
    bits.append(tube(smooth_path([(0, 0.0, -0.36), (0, -0.05, -0.52), (0, -0.14, -0.7), (0, -0.17, -0.84)], 0.05), 0.032, 10, 0.4).paint(OAK, WOOD))
    bits.append(more.ball(0.045, OAK, WOOD, 10).move(0, -0.175, -0.86))
    bits.append(tube([(0, 0.1, 0.68), (0, 0.19, 0.68)], 0.008, 5).paint(band, BRASS))
    bits.append(more.ringed(0.03, 0.007, band, BRASS, 5, 12).move(0, 0.2, -0.25))
    if crew:
        for s in (-1, 1):  # A shark, if it had been a drainpipe.
            bits.append(prism([(0, 0), (0.2, 0), (-0.06, 0.15)], 0.014, 0.003).turn('y', -s * PI / 2).turn('z', -s * 1.35).move(s * 0.1, 0.02, 0.32).paint('#4a5a62', IRON))
            bits.append(more.ball(0.034, '#d8cba8', CLAY, 8).move(s * 0.085, 0.085, 0.63))
            bits.append(more.ball(0.015, '#141216', CLAY, 6).move(s * 0.092, 0.095, 0.657))
        bits.append(prism([(-0.13, 0), (0.1, 0), (0.16, 0.17)], 0.014, 0.003).turn('y', PI / 2).move(-0.007, 0.12, 0.06).paint('#4a5a62', IRON))
    return join(bits)


def harpoon():
    """Along +X, about its middle."""
    bits = [tube([(-0.65, 0, 0), (0.42, 0, 0)], [0.022, 0.019], 9, 0.35).paint('#96784f', WOOD)]
    head = lathe([(0.026, 0), (0.026, 0.12), (0.016, 0.16), (0.045, 0.22), (0.04, 0.26), (1e-4, 0.42)], 8, wear=[0.4, 0.4, 0.3, 1, 0.9, 1]).turn('z', -PI / 2).move(0.3, 0, 0).paint('#8d8c96', IRON)
    bits.append(head)
    for s in (-1, 1):
        bits.append(prism([(0, 0), (0.05, 0), (-0.13, 0.085), (-0.12, 0.05)], 0.014, 0.003).turn('x', s * PI / 2).move(0.52, 0.007 * s, 0).paint('#8d8c96', IRON))
    bits.append(wound(0, (0.24, 0, 0), 0.026, 7, 0.018, 0.009))
    bits.append(more.ringed(0.035, 0.01, BLACK, IRON, 6, 14).move(-0.67, 0, 0))
    bits.append(prism([(0, 0), (0.12, 0), (0.05, 0.08), (-0.03, 0.09)], 0.006).paint('#a3412c', CLOTH).move(-0.6, 0.015, 0))
    return join(bits)


shapes['our_harpoon_gun'] = harpoon_gun('#4a5058', '#a8742f', IRON, True)
shapes['their_harpoon_gun'] = harpoon_gun('#b8863a', '#efece0', BRASS, False)
shapes['harpoon'] = harpoon()
shapes['harpoon_coil'] = join([cord(np.column_stack([np.full(21, 0.205 + (i % 2) * 0.034), -0.12 + np.cos(t := np.linspace(0, 2 * PI, 21)) * (0.2 - i * 0.012), 0.05 + i * 0.012 + np.sin(t) * (0.2 - i * 0.012)]), 0.02, ['#a08c62', '#8f7a52'][i % 2]) for i in range(6)])
shapes['harpoon_crank'] = join(lathe([(0.065, 0), (0.065, 0.02), (0.05, 0.03), (0.045, 0.1), (1e-4, 0.105)], 14).turn('z', PI / 2).move(-0.11, 0, 0).paint('#8f6330', BRASS), board(0.27, 0.03, 0.05, rng).turn('z', PI / 2).paint(BLACK, IRON).move(-0.22, 0.1, 0),
                               lathe([(0.018, 0), (0.026, 0.03), (0.026, 0.1), (0.02, 0.12), (1e-4, 0.125)], 10).turn('z', PI / 2).move(-0.235, 0.21, 0).paint('#96784f', WOOD))


# --- the bolt throwers on the rail, pointing along +Z about the pin they turn on ----------------------

def thrower(wood, trim, metal, crew):
    """A crossbow too big to carry. Its limbs, string and handle are separate, as they move."""
    bits = [board(1.02, 0.1, 0.13, rng, chips=0.7 * crew, radius=0.012).turn('y', PI / 2).paint(wood, WOOD, 0.1 * crew + 0.02, rng).move(0, 0.05, -0.05)]
    for s in (-1, 1):  # The trough a bolt lies in, and the yoke below it.
        bits.append(board(0.86, 0.045, 0.03, rng, chips=0.5 * crew).turn('y', PI / 2).paint(trim, WOOD, 0.08 * crew, rng).move(s * 0.042, 0.118, 0.0))
        bits.append(prism([(-0.05, -0.17), (0.05, -0.17), (0.06, 0.03), (0.03, 0.07), (-0.03, 0.07), (-0.06, 0.03)], 0.022, 0.005).turn('y', PI / 2).move(s * 0.09 - 0.011, 0.02, 0.0).paint(BLACK if crew else trim, metal))
        bits.append(lathe([(0.03, 0), (0.026, 0.02), (1e-4, 0.024)], 10).turn('z', -s * PI / 2).move(s * 0.1, 0.05, 0.0).paint('#a8742f', BRASS))
        # Handles at the tail to swing it by.
        bits.append(tube(smooth_path([(s * 0.03, 0.04, -0.5), (s * 0.12, 0.03, -0.55), (s * 0.17, -0.02, -0.63), (s * 0.17, -0.09, -0.68)], 0.04), 0.019, 8, 0.4).paint(BLACK if crew else '#a8742f', metal))
    bits.append(board(0.23, 0.035, 0.1, rng).paint(BLACK if crew else trim, metal).move(0, -0.15, 0.0))
    bits.append(board(0.2, 0.13, 0.11, rng, chips=0.6 * crew, radius=0.014).paint(trim, WOOD, 0.08 * crew, rng).move(0, 0.05, 0.42))
    for z in (0.28, -0.3):
        bits.append(more.hoop(lambda v: np.full(np.shape(v), 0.078), -0.025, 0.025, 0.008, 14, BLACK if crew else '#a8742f').turn('x', PI / 2).move(0, 0.05, z))
    if crew:  # Bound up where it split, with a grin at the end that does the biting.
        bits.append(wound(2, (0, 0.05, 0.12), 0.082, 5, 0.026, 0.012))
        for s in (-1, 1):
            bits.append(more.ball(0.03, '#d8cba8', CLAY, 8).move(s * 0.05, 0.13, 0.46))
            bits.append(more.ball(0.013, '#141216', CLAY, 6).move(s * 0.053, 0.139, 0.485))
        for i in range(5):
            bits.append(prism([(-0.016, 0), (0.016, 0), (0, -0.045)], 0.008).paint('#d8cba8', CLAY).move((i - 2) * 0.036, 0.06, 0.476))
    else:
        bits.append(more.ball(0.04, '#d0a23c', GILT, 10).move(0, 0.05, 0.5))
    return join(bits)


def limb(colour, metal, crew):
    """One arm of its bow, out along +X from beside the stock. Turned half about Z it is the other."""
    a = np.linspace(0, 1, 9)
    p = np.column_stack([0.07 + a * 0.5, np.zeros(9), 0.02 - 0.1 * a ** 2 + 0.05 * np.maximum(0, a - 0.8) * 5])
    bits = [tube(p, 0.034 - 0.017 * a, 9, 0.4).paint(colour, metal)]
    for k in (0.12, 0.2, 0.28) if crew else (0.16,):
        bits.append(wound(0, (0.07 + k * 0.5, 0, 0.02 - 0.1 * k ** 2), 0.034, 3, 0.012, 0.007, '#a58a5c' if crew else '#a8322a'))
    return join(bits)


def bolt_():
    """Along +X, about its middle: short, fat, and seen easily in the air."""
    bits = [tube([(-0.36, 0, 0), (0.24, 0, 0)], [0.018, 0.021], 8, 0.35).paint('#a98652', WOOD)]
    bits.append(lathe([(0.026, 0), (0.026, 0.05), (0.045, 0.09), (0.036, 0.13), (1e-4, 0.24)], 6, wear=[0.4, 0.4, 1, 0.9, 1]).turn('z', -PI / 2).move(0.2, 0, 0).paint('#8d8c96', IRON))
    for i in range(3):
        bits.append(prism([(0, 0), (0.2, 0), (0.03, 0.075), (-0.04, 0.075)], 0.007).paint('#c2452c', CLOTH).move(-0.34, 0.015, -0.0035).turn('x', i * 2 * PI / 3))
    return join(bits)


shapes['our_thrower'] = thrower(OAK, DARK, IRON, 1)
shapes['their_thrower'] = thrower('#efece0', '#a8322a', BRASS, 0)
shapes['our_limb'] = limb('#6a5f58', IRON, 1)
shapes['their_limb'] = limb('#b8863a', BRASS, 0)
shapes['bolt'] = bolt_()
shapes['thrower_crank'] = join(lathe([(0.04, 0), (0.04, 0.015), (0.028, 0.02), (0.024, 0.07), (1e-4, 0.072)], 12).turn('z', PI / 2).move(-0.07, 0, 0).paint('#8f6330', BRASS), board(0.15, 0.02, 0.03, rng).turn('z', PI / 2).paint(BLACK, IRON).move(-0.14, 0.06, 0), lathe([(0.014, 0), (0.019, 0.02), (0.019, 0.07), (1e-4, 0.085)], 9).turn('z', PI / 2).move(-0.15, 0.125, 0).paint('#96784f', WOOD))
for who, wood, band in (('our', OAK, BLACK), ('their', '#efece0', '#a8742f')):
    # From the deck up to the yoke.
    shapes[who + '_thrower_post'] = join(lathe([(0.15, 0), (0.15, 0.04), (0.1, 0.06), (0.075, 0.2), (0.065, 0.5), (0.085, 0.62), (0.085, 0.67), (1e-4, 0.68)], 12).paint(wood, WOOD, 0.08, rng), more.hoop(lambda v: np.full(np.shape(v), 0.072), 0.34, 0.4, 0.01, 12, band), tube([(0, 0.66, 0), (0, 0.72, 0)], 0.03, 8, 0.4).paint(band, IRON))


# --- sail, flag and wheel ----------------------------------------------------------------------------

REACH = YARD['x'] - SHIP['mast']['x']


def yard(colour, mat, iron, crew):
    """About the mast's middle at the yard's height; the spar is `REACH` before it, fattest amidships."""
    z = np.linspace(-YARD['long'] / 2, YARD['long'] / 2, 15)
    r = 0.105 - 0.045 * (np.abs(z) / z[-1]) ** 1.6
    crook = 0.04 * noise(z * 0.7, 5) * crew
    spar = tube(np.column_stack([np.full(15, REACH) + crook, crook * 0.7, z]), r, 12, 0.12).paint(colour, mat)
    bits = [spar]
    for s in (-1, 1):
        bits.append(beam_between(rng, (-0.12, 0.1, s * 0.25), (REACH + 0.08, 0.05, s * 0.25), 0.1, 0.08, DARK if crew else '#a8322a'))
        bits.append(wound(2, (REACH, 0, s * 0.42), 0.115, 5, 0.035, 0.018))
        bits.append(wound(2, (REACH, 0, s * (YARD['long'] * 0.47)), 0.075, 4, 0.03, 0.015))
        for k in (0.3, 0.62, 0.88):
            h = s * k * YARD['long'] / 2
            bits.append(more.hoop(lambda v, k=k: np.full(np.shape(v), 0.108 - 0.045 * k ** 1.6), -0.03, 0.03, 0.01, 12, iron).turn('x', PI / 2).move(REACH, 0, h))
        # A rope slung under it to stand on, and nobody ever has.
        a = np.linspace(0, 1, 9)
        bits.append(cord(np.column_stack([np.full(9, REACH - 0.09), -0.06 - 0.32 * np.sin(a * PI), s * (0.6 + a * (YARD['long'] * 0.44 - 0.6))]), 0.014))
    bits.append(more.hoop(lambda v: np.full(np.shape(v), 0.215), 0.04, 0.15, 0.022, 20, iron))
    if crew:  # Broken once. More than once.
        bits.append(tube([(REACH + 0.09, 0.03, 1.2), (REACH + 0.085, 0.05, 2.3)], 0.045, 8, 0.4).paint('#8a6844', WOOD))
        for h in (1.35, 1.75, 2.15):
            bits.append(wound(2, (REACH + 0.03, 0.02, h), 0.125, 4, 0.034, 0.016))
    return join(bits)


def rolled(colour, crew):
    """The sail bundled up along its yard, lashed every so often, about its own middle."""
    long = YARD['long'] * 0.92
    n, m = 85, 21
    z = np.linspace(-long / 2, long / 2, n)
    a = np.linspace(0, 2 * PI, m)
    Z, A = np.meshgrid(z, a, indexing='ij')
    lash = 0.78
    pinch = np.abs(np.sin(Z / lash * PI))
    fat = 0.15 + 0.1 * pinch ** 0.6
    fat = fat * np.clip((long / 2 + 0.05 - np.abs(Z)) / 0.3, 0.15, 1) ** 0.5
    # Folds run along it and gather towards each lashing.
    fold = np.sin(A * 5 + 1.6 * np.sin(Z * 1.7) + np.sin(Z * 4.1)) * 0.022 + 0.02 * noise(Z * 3 + np.cos(A) * 2 + np.sin(A) * 3, 8)
    R = fat + fold * (0.4 + 0.6 * pinch)
    P = np.stack([np.cos(A) * R * 0.95, np.sin(A) * R - 0.06 * pinch, Z], -1)
    P[:, -1] = P[:, 0]
    s = sheet(P, np.stack([A * 0.25, Z], -1), np.clip(fold * 12, 0, 0.35), flip=True).paint(colour, CLOTH)
    s.shade(lambda p: 0.86 + 5 * (np.hypot(p[:, 0], p[:, 1]) - 0.2) + 0.12 * noise(p[:, 2] * 2.2, 3))
    bits = [s]
    if crew:
        for h, tone in ((-2.9, '#6d5a72'), (0.4, '#7c4a38'), (2.6, '#5b6e5a')):
            on = (np.abs(s.centres[:, 2] - h) < 0.24) & (s.centres[:, 0] > 0)
            s.tint[on] *= np.asarray(rgb(tone)) / np.asarray(rgb(colour))
    for k in np.arange(-5, 6):
        bits.append(wound(2, (0, 0, k * lash), 0.165, 2.5, 0.035, 0.016))
        bits.append(cord(smooth_path([(0.16, -0.05, k * lash), (0.2, -0.2, k * lash + 0.02), (0.17, -0.34 - 0.05 * (k % 3), k * lash + 0.05)], 0.05), 0.011))
    return join(bits)


def banner(colour, paint, crew):
    """Flown from the origin towards -X, its foot at y = 0. The game sets it waving."""
    n, m = 25, 13
    u, v = np.linspace(0.1, 1.55, n), np.linspace(0, 0.92, m)
    U, V = np.meshgrid(u, v, indexing='ij')
    far = np.clip((U - 1.1) / 0.45, 0, 1)
    ragged = (0.28 * np.abs(noise(V * 9, 6)) + 0.08 * noise(V * 31, 7)) * far if crew else 0
    X = -(U - ragged) if crew else -(U - 0.35 * far * (1 - np.abs(V / 0.92 * 2 - 1)))
    Y = V + 0.02 * np.sin(U * 5)
    bits = []
    for f in (1, -1):
        s = sheet(np.stack([X, Y, np.full(X.shape, f * 0.006)], -1), np.stack([U, V], -1), flip=f > 0).paint(colour, CLOTH)
        bits.append(s.shade(lambda p: 1 + 0.25 * noise(p[:, 0] * 4 + p[:, 1] * 2, 3)))
        bits += paint(f)
    for y in (0.03, 0.46, 0.88):
        bits.append(more.ringed(0.04, 0.009, BLACK, IRON, 5, 12).turn('x', PI / 2).move(-0.11, y, 0))
    if crew:
        for x, y, w, tone in ((-0.35, 0.16, 0.14, '#5b4a62'), (-1.12, 0.72, 0.12, '#6b3a30')):
            for f in (1, -1):
                q = prism([(-w, -w * 0.8), (w * 0.9, -w), (w, w * 0.8), (-w * 0.8, w)], 0.003, 0.001).paint(tone, CLOTH)
                bits.append((q if f > 0 else q.turn('y', PI)).move(x, y, f * 0.007))
    return join(bits)


def skull(f):
    loops = [np.asarray(l) * 3.1 for l in kit._grin()]
    return [kit.flat_paint(loops, lambda p, k: np.column_stack([-0.76 + p[:, 0] * f, p[:, 1] + 0.5, np.full(len(p), f * 0.011)])).paint('#d8cba8', CLOTH)]


def hat(f):
    bits = [prism([(-0.27, -0.2), (0.27, -0.2), (0.13, 0.08), (0.05, 0.36), (-0.06, 0.08)], 0.004, 0.001), prism([(-0.31, -0.29), (0.31, -0.29), (0.31, -0.19), (-0.31, -0.19)], 0.004, 0.001)]
    return [(b if f > 0 else b.turn('y', PI)).paint('#efece0', CLOTH).move(-0.68, 0.46, f * 0.007) for b in bits]


def helm(crew):
    s = kit.wheel(np.random.default_rng(19), 0.44)
    if not crew:
        wood = s.mat[:, 0] < 0.5
        s.tint[wood] *= np.asarray(rgb('#d9b04a')) / np.asarray(rgb('#84552f'))
        s.mat[wood] = GILT
        return s
    # One spoke bound with cord, to tell by touch when the rudder is straight.
    return join(s, wound(1, (0, 0.53, 0), 0.03, 6, 0.02, 0.011, '#d9b878'))


shapes['our_yard'] = yard(OAK, WOOD, BLACK, 1)
shapes['their_yard'] = yard('#c9a469', WOOD, '#d0a23c', 0)
shapes['our_roll'] = rolled('#cdb27c', 1)
shapes['their_roll'] = rolled('#efece0', 0)
shapes['our_flag'] = banner('#1d1a20', skull, 1)
shapes['their_flag'] = banner('#a8322a', hat, 0)
shapes['our_helm'] = helm(1)
shapes['their_helm'] = helm(0)


# --- what the crew heaves on ---------------------------------------------------------------------------

def anchor():
    """Hung by its ring from the origin."""
    iron = '#4a4954'
    shank = board(1.62, 0.13, 0.13, rng, step=0.12, rough=0.006, chips=0.4, radius=0.025).turn('z', PI / 2).move(0, -0.98, 0)
    shank.warp(lambda p: p * np.column_stack([1.25 - 0.35 * (p[:, 1] + 1.8) / 1.6, np.ones(len(p)), 1.25 - 0.35 * (p[:, 1] + 1.8) / 1.6]))
    bits = [more.ringed(0.13, 0.026, iron, IRON, 8, 22).move(0, -0.11, 0), shank.paint(iron, IRON, 0.1, rng)]
    stock = board(1.42, 0.17, 0.15, rng, step=0.12, chips=0.8, rough=0.01, radius=0.02).turn('y', PI / 2)
    bits.append(stock.warp(lambda p: p * np.column_stack([1.1 - 0.3 * np.abs(p[:, 2]), 1.1 - 0.3 * np.abs(p[:, 2]), np.ones(len(p))])).move(0, -0.36, 0).paint('#6b5642', WOOD, 0.1, rng))
    for z in (-0.5, -0.2, 0.2, 0.5):
        k = 1.13 - 0.3 * abs(z)
        band = board(0.05, 0.185 * k, 0.175 * k, rng, step=0.05, rough=0.002).turn('y', PI / 2).move(0, -0.36, z)
        bits.append(band.paint(BLACK, IRON))
    a = np.linspace(-1.12, 1.12, 21)
    arm = np.column_stack([np.sin(a) * 0.68, -1.12 - np.cos(a) * 0.68, np.zeros(21)])
    bits.append(tube(arm, 0.085 - 0.03 * np.abs(a), 10, 0.45).paint(iron, IRON))
    for s in (-1, 1):
        p = arm[-2 if s > 0 else 1]
        fluke = prism([(-0.17, -0.16), (0.17, -0.16), (0.1, 0.1), (0, 0.26), (-0.1, 0.1)], 0.035, 0.008)
        bits.append(fluke.turn('y', -s * PI / 2).turn('z', s * 0.42).move(p[0] - s * 0.05, p[1] + 0.03, 0).paint(iron, IRON))
    bits.append(more.barnacles(np.random.default_rng(8), 0.3, 0.5, 8).move(0, -1.35, 0.07))
    bits.append(wound(1, (0, -0.17, 0), 0.075, 4, 0.035, 0.018))
    return join(bits)


def drum():
    """The winch's, turning about X, with a handle at each end."""
    bits = [lathe([(0.15, -0.23), (0.215, -0.23), (0.22, -0.215), (0.21, -0.2), (0.15, -0.195), (0.15, 0.195), (0.21, 0.2), (0.22, 0.215), (0.215, 0.23), (0.15, 0.23)], 20).turn('z', PI / 2).paint('#8f6330', BRASS)]
    bits.append(wound(0, (0, 0, 0), 0.172, 8, 0.046, 0.025, '#d9b878', 16))
    bits.append(wound(0, (0.02, 0, 0), 0.198, 4, 0.05, 0.024, '#c4a468', 16))
    bits.append(tube([(-0.38, 0, 0), (0.38, 0, 0)], 0.03, 9, 0.4).paint(BLACK, IRON))
    for s in (-1, 1):
        bits.append(board(0.4, 0.045, 0.065, rng, step=0.1).turn('z', PI / 2).move(s * 0.365, s * 0.15, 0).paint(BLACK, IRON))
        bits.append(lathe([(0.02, 0), (0.032, 0.03), (0.036, 0.1), (0.028, 0.17), (0.034, 0.2), (1e-4, 0.21)], 11).turn('z', -s * PI / 2).move(s * 0.38, s * 0.31, 0).paint('#96784f', WOOD))
    return join(bits)


def windlass():
    """Turning about Z."""
    eight = lathe([(1e-4, -0.71), (0.19, -0.71), (0.2, -0.7), (0.2, -0.5), (0.18, -0.46), (0.18, 0.46), (0.2, 0.5), (0.2, 0.7), (0.19, 0.71), (1e-4, 0.71)], 8, wear=[0.2, 0.6, 0.8, 0.3, 0.7, 0.7, 0.3, 0.8, 0.6, 0.2]).turn('x', PI / 2).paint('#7d6246', WOOD, 0.1, rng)
    bits = [eight]
    for z in (-0.63, 0.63):
        teeth = [lathe([(0.2, -0.045), (0.245, -0.045), (0.25, -0.035), (0.25, 0.035), (0.245, 0.045), (0.2, 0.045)], 18).turn('x', PI / 2)]
        teeth += [board(0.06, 0.05, 0.08, rng, step=0.06).move(0.26, 0, 0).turn('z', k * PI / 6) for k in range(12)]
        bits.append(join(teeth).move(0, 0, z).paint(BLACK, IRON))
    for z, a in ((-0.44, 0.3), (-0.44, 0.3 + PI), (0.44, 1.87), (0.44, 1.87 + PI)):
        bar = tube([(0.12, 0, 0), (0.3, 0, 0), (0.62, 0, 0), (0.68, 0, 0)], [0.034, 0.036, 0.029, 0.034], 9, 0.45).paint('#a08c62', WOOD, 0.1, rng)
        bits.append(join(bar, wound(0, (0.55, 0, 0), 0.034, 5, 0.026, 0.012)).turn('z', a).move(0, 0, z))
    return join(bits)


def cover(i):
    """Over a ladder's hole. Shut, along -X from its hinge with its top level with the deck."""
    c = SHIP['covers'][i]
    long, wide = c['x1'] - c['x0'], c['z1'] - c['z0']
    bits = []
    for b in range(5):
        w = wide / 5
        bits.append(board(long - 0.024 - rng.uniform(0, 0.02), 0.055, w - 0.012, rng, chips=0.8, rough=0.007).move(-long / 2, -0.0275, -wide / 2 + (b + 0.5) * w).paint(['#7d6042', '#6f5338', '#876a49', '#54708a' if i else '#7a3a2c'][(b * 2 + i) % 4], WOOD, 0.14, rng))
    for x in (-long + 0.16, -0.16):
        bits.append(board(wide - 0.06, 0.05, 0.11, rng, chips=0.6).turn('y', PI / 2).move(x, -0.08, 0).paint('#5a4430', WOOD, 0.1, rng))
    for z in (-wide / 2 + 0.14, wide / 2 - 0.14):
        bits.append(strap(0.36, 0.06, 0.012, rng, 3).move(-0.14, 0, z))
        bits.append(tube([(0.01, 0.004, z - 0.05), (0.01, 0.004, z + 0.05)], 0.018, 7, 0.5).paint(BLACK, IRON))
    bits.append(kit.ring(0.055, 0.011, 6, 16).paint(BLACK, IRON).move(-long + 0.17, 0.014, 0))
    bits.append(rope([(-long + 0.13, 0.02, -0.03), (-long + 0.05, 0.025, 0.02), (-long + 0.1, 0.03, 0.12)], 0.012, '#a58a5c', step=2))
    return join(bits)


def life_line():
    """Looped on a peg under her rail, spread along Z."""
    r_ = np.random.default_rng(72)
    bits = []
    for k in range(8):
        r, lean = 0.17 + r_.uniform(-0.02, 0.03), r_.uniform(-0.12, 0.12)
        t = np.linspace(0, 2 * PI, 23)[:-1]
        x, y = np.cos(t) * r, np.sin(t) * r * 1.25 - r * 0.75
        bits.append(rope(np.column_stack([x * math.cos(lean) - y * math.sin(lean) + r_.uniform(-0.02, 0.02), x * math.sin(lean) + y * math.cos(lean), np.full(22, (k - 3.5) * 0.022)]), 0.018, ['#b89a64', '#a58653', '#c4a468'][k % 3], closed=True, step=2.2))
    bits.append(wound(2, (0, -0.02, 0), 0.032, 1.2, 0.05, 0.016, '#a3412c'))
    bits.append(tube([(0, 0.05, -0.13), (0, 0.05, 0.13)], 0.028, 9, 0.5).paint('#5a4430', WOOD))
    return join(bits)


def coaming():
    """A low wall on deck round whatever has been brought up, its middle at the origin."""
    x, z = 0.9, 0.695
    bits = []
    for s in (-1, 1):
        bits.append(upright(board(2 * x + 0.1, 0.07, 0.17, rng, chips=0.8, rough=0.008)).move(0, 0.085, s * z).paint('#8a6c4a', WOOD, 0.12, rng))
        bits.append(upright(board(2 * z + 0.1, 0.07, 0.17, rng, chips=0.8, rough=0.008)).turn('y', PI / 2).move(s * x, 0.085, 0).paint('#7d5f40', WOOD, 0.12, rng))
        for t in (-1, 1):
            bits.append(lathe([(0.055, 0), (0.055, 0.2), (0.065, 0.21), (0.04, 0.25), (1e-4, 0.255)], 10).move(s * x, 0, t * z).paint('#8f6330', BRASS))
    return join(bits)


post = lathe([(0.18, 0), (0.18, 0.045), (0.12, 0.07), (0.1, 0.12), (0.115, 0.2), (0.085, 0.3), (0.075, 0.62), (0.09, 0.8), (0.115, 0.83), (0.115, 0.87), (0.075, 0.89), (0.07, 1.12)], 16).paint(OAK, WOOD, 0.08, rng)
post.uv = post.uv[..., ::-1]
shapes['compass_post'] = join(post, more.hoop(lambda v: np.full(np.shape(v), 0.082), 0.42, 0.48, 0.008, 16))
# A length of running rope, which the game stretches to fit.
shapes['line'] = rope([(0, -4, 0), (0, 0, 0), (0, 4, 0)], 0.022, '#b8965c', step=4.5)
shapes['anchor'] = anchor()
shapes['drum'] = drum()
shapes['windlass'] = windlass()
shapes['cable'] = join([rope(np.column_stack([np.cos(t := np.linspace(0, 2 * PI, 17)[:-1]) * 0.245, np.sin(t) * 0.245, np.full(16, -0.27 + i * 0.108)]), 0.055, ['#8f7a52', '#a08a60'][i % 2], closed=True, step=1.8) for i in range(6)])
for i in range(2):
    shapes[f'cover_{i}'] = cover(i)
shapes['life_line'] = life_line()
shapes['coaming'] = coaming()
print({k: len(v) * 2 for k, v in shapes.items()})
write_glb('public/models/tackle.glb', shapes)
