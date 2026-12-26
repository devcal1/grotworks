"""Everything goblins have nailed, lashed and hung on the outside of the sub: public/models/rigging.glb."""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import cabin_kit as more, props_kit as kit
from grot.glb import write_glb
from grot.hull import RAW, flange, hung_coil, patch, upright
from grot.round import HULL, bow_spot, radius
from grot.shape import BRASS, CLAY, CLOTH, COPPER, IRON, ROPE, WOOD, board, bolt, join, lathe, noise, prism, rivet, rope, sheet, smooth_path, strap, tube

PI = math.pi
SKIN = 0.3  # As in subshell.ts.
AXIS = HULL['axis']
with open(os.environ['GROTWORKS_LEVEL']) as f:
    LEVEL = json.load(f)
SUB = LEVEL['sub']
rng = np.random.default_rng(77)
parts, glowing = [], []
TIMBER, DARK, RUST, OCHRE, TEAL = '#7d6246', '#4d3b30', '#8c4326', '#b58a45', '#3f6a68'


def put(*shapes):
    parts.extend(shapes)


def at(x, turn, out=0.0):
    """A place on the outer planks. `turn` is measured from the top, positive to starboard."""
    r = radius(x) + SKIN + out
    return np.array([x, AXIS + math.cos(turn) * r, math.sin(turn) * r])


def stand(s, x, turn, out=0.0, up=None):
    """Fix a thing made facing +Z, with +Y up, to the outer planks."""
    slope = float(radius(x + 0.01) - radius(x - 0.01)) / 0.02
    n = np.array([-slope, math.cos(turn), math.sin(turn)])
    n /= np.linalg.norm(n)
    up = np.array(up or ((0, 1, 0) if abs(math.sin(turn)) > 0.2 else (1, 0, 0)), float)
    up -= n * (up @ n)
    up /= np.linalg.norm(up)
    frame = np.stack([np.cross(up, n), up, n])
    p = at(x, turn, out)
    return s.warp(lambda q: q @ frame + p)


def plate(x0, x1, t0, t1, colour, mat=IRON):
    """A sheet of iron beaten to the hull and riveted down all round."""
    n, m = max(3, int((x1 - x0) / 0.25)), max(3, int(abs(t1 - t0) / 0.07))
    crook, seed = rng.uniform(-0.05, 0.05, 4), int(rng.integers(999))
    def spot(u, v, out=0.05):
        x = x0 + (x1 - x0) * u + crook[0] * v + crook[1] * (1 - v)
        return at(x, t0 + (t1 - t0) * v + (crook[2] * u + crook[3] * (1 - u)) * 0.4, out + 0.008 * float(noise(np.array([u * 5 + v * 7]), seed)[0]))
    us, vs = np.linspace(0, 1, n), np.linspace(0, 1, m)
    points = np.array([[spot(u, v) for v in vs] for u in us])
    uv = np.array([[(u * (x1 - x0), v * abs(t1 - t0) * 4) for v in vs] for u in us])
    wear = np.array([[0.8 if u in (0, 1) or v in (0, 1) else 0.1 for v in vs] for u in us])
    s = sheet(points, uv, wear)
    middle = np.array([(x0 + x1) / 2, AXIS, 0])
    if ((s.centres - middle) * s.flat_normals).sum() < 0:
        s = sheet(points, uv, wear, flip=True)
    rim = [spot(u, 0, 0.03) for u in us] + [spot(1, v, 0.03) for v in vs[1:]] + [spot(u, 1, 0.03) for u in us[::-1][1:]] + [spot(0, v, 0.03) for v in vs[::-1][1:]]
    put(s.paint(colour, mat, 0.08, rng), tube(np.array(rim), 0.022, 5, 0.7).paint(colour, mat))
    for u in np.linspace(0.05, 0.95, n):
        for v in (0.06, 0.94):
            put(more.ball(0.026, '#5a565e', IRON, 7).move(*spot(u, v, 0.06)))
    for v in np.linspace(0.06, 0.94, m)[1:-1]:
        for u in (0.05, 0.95):
            put(more.ball(0.026, '#5a565e', IRON, 7).move(*spot(u, v, 0.06)))


def lantern(x, y, z, size=2.0):
    put(kit.lantern(np.random.default_rng(int(abs(x) * 10))).scale(size).move(x, y, z))
    glowing.append(lathe([(1e-4, -0.09), (0.05, -0.07), (0.062, 0.0), (0.045, 0.06), (1e-4, 0.085)], 10, wear=np.zeros(5)).paint((1.0, 0.55, 0.2), CLAY).scale(size).move(x, y, z))


def spar(a, b, r0, r1, colour=TIMBER, sides=9):
    put(tube(np.linspace(a, b, 7) + rng.uniform(-0.012, 0.012, (7, 3)), np.linspace(r0, r1, 7), sides, 0.25).paint(colour, WOOD, 0.1, rng))


def sag(a, b, drop, n=15):
    t = np.linspace(0, 1, n)[:, None]
    line = np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
    line[:, 1] -= drop * 4 * (t * (1 - t))[:, 0]
    return line


def mending():
    for a in ((-7.6, -6.3, 0.95, 1.38, '#5a4a44'), (-1.9, -0.4, 1.95, 2.32, RUST), (5.0, 6.9, 0.98, 1.3, '#4c4a52'), (8.6, 9.6, 1.75, 2.25, '#6b4a35'), (-9.6, -8.9, 1.2, 1.75, '#4c4a52'),
              (-6.2, -4.7, -1.42, -1.05, RUST), (0.2, 1.6, -1.95, -1.62, '#4c4a52'), (3.6, 4.7, -1.45, -1.12, '#6b4a35'), (8.6, 9.7, -1.4, -0.95, RUST), (-3.2, -2.0, -2.25, -1.9, '#5a4a44')):
        plate(*a)
    for x, turn, a, k in ((-2.2, 1.25, 0.3, 2), (2.9, 1.62, -0.25, 3), (7.2, 1.95, 0.4, 1), (-7.9, 1.95, -0.3, 2), (0.9, 0.85, 0.15, 1), (-0.9, -1.3, -0.3, 3), (6.0, -1.85, 0.35, 2), (-7.6, -1.6, 0.25, 2), (-4.6, -2.0, -0.2, 1)):
        put(stand(patch(rng, 0.85, 0.17, a, k).scale(1.7), x, turn, 0.01))


def bow():
    """She has a face: teeth all round the glass of her nose, above and below, and two lamps for eyes under heavy lids."""
    glass, front = LEVEL['bow'], 11.27
    def spot(u, y, out):
        side = np.clip((abs(u - 1.5) - 0.42) / 0.16, 0, 1) * np.sign(u - 1.5)  # Straight ahead in front, and swinging outwards past the corners.
        return bow_spot(u, y, SKIN, front, glass['x0']) + out * np.array([1 - 0.45 * abs(side), 0, 0.85 * side])

    for up, y, us in ((-1, glass['y1'] + 0.18, np.linspace(0.07, 2.93, 19)), (1, glass['y0'] - 0.18, np.linspace(0.14, 2.86, 16))):
        for i, u in enumerate(us):
            # Longest at the corners of the mouth, and short in front, where the pilot looks out.
            corner = abs(abs(u - 1.5) - 0.62) < 0.2
            long = [0.5, 0.34, 0.42, 0.3, 0.46][i % 5] * (1.45 if corner else 1.0) * (1.0 if up < 0 else 0.85)
            r = [0.13, 0.1, 0.115][i % 3] * (1.2 if corner else 1.0)
            t = np.linspace(0, 1, 7)
            # Out ahead of the hull, then hooked in over the glass.
            line = np.array([spot(u, y + up * long * k, 0.02 + 0.26 * math.sin(k * PI * 0.72)) for k in t])
            put(tube(line, np.maximum(r * (1 - t ** 1.5), 0.008), 8, 0.4).paint(['#efe2bc', '#dccb9e', '#f2e8c8'][i % 3], CLAY, 0.1, rng))
            put(tube(np.array([line[0] - (0, up * 0.06, 0), line[0] + (0, up * 0.05, 0)]), r * 1.4, 10, 0.6).paint('#34333b', IRON))
    for s in (-1, 1):
        x, turn = 9.85, s * 0.78
        eye = [upright(lathe([(0.2, -0.3), (0.34, -0.1), (0.44, 0.12), (0.47, 0.2), (0.45, 0.22), (0.41, 0.2), (0.38, 0.12), (1e-4, 0.1)], 24).paint('#a87434', BRASS))]
        eye += [upright(bolt(0.03)).move(math.cos(k * PI / 5) * 0.44, math.sin(k * PI / 5) * 0.44, 0.2) for k in range(10)]
        # A lid of hammered iron, tipped so that she scowls.
        lid = lathe([(0.52, 0.08), (0.53, 0.2), (0.45, 0.38), (0.26, 0.5), (1e-4, 0.53)], 24, arc=(0, PI)).paint('#4a4048', IRON, 0.1, rng)
        lid = upright(lid)
        if lid.centres[:, 1].mean() < 0:
            lid.turn('z', PI)
        eye.append(lid.turn('z', -s * 0.42).move(0, 0.02, 0))
        face = lambda q: q.turn('x', 0.25).turn('y', PI / 2 - s * 0.42).move(x + 0.32, float(at(x, turn)[1]) + 0.18, float(at(x, turn)[2]) + s * 0.05)
        put(face(join(eye)))
        glowing.append(face(upright(lathe([(0.37, 0.13), (0.3, 0.22), (0.16, 0.28), (1e-4, 0.3)], 20, wear=np.zeros(4)).paint((1.0, 0.62, 0.24), CLAY))))
        spar(at(x - 0.5, turn, -0.1), at(x + 0.1, turn, 0.2), 0.09, 0.08, '#34333b')


def tower():
    """A wheelhouse that was somebody's shed."""
    x, foot = 2.0, float(at(2, 0)[1]) - 0.25
    lean = lambda s: s.turn('z', 0.045).turn('x', 0.03).move(x, foot, 0)
    out, sides, r, tall = [], 12, 0.92, 1.75
    for k in range(sides):
        a = (k + 0.5) / sides * 2 * PI
        w = 2 * r * math.tan(PI / sides)
        stave = board(tall * rng.uniform(0.97, 1.04), 0.07, w * 0.97, rng, chips=0.7, step=0.45).turn('z', PI / 2)
        stave.paint([TIMBER, '#6a5340', TEAL, '#8a6a4c', '#5b4a40', TEAL][k % 6], WOOD, 0.14, rng)
        out.append(stave.move(-r - 0.0, tall / 2, 0).turn('y', a))
    for y in (0.35, 1.55):
        out.append(more.hoop(lambda v: np.full(np.shape(v), r + 0.05), y, y + 0.1, 0.014, 24))
    # A little window each side and one ahead, lit from inside.
    for a in (0.0, PI / 2, PI, -PI / 2):
        ring = join(more.ringed(0.22, 0.045, '#a87434', BRASS, 8, 22), tube([(-0.2, 0, 0.02), (0.2, 0, 0.02)], 0.014, 5).paint('#a87434', BRASS), tube([(0, -0.2, 0.02), (0, 0.2, 0.02)], 0.014, 5).paint('#a87434', BRASS))
        out.append(ring.move(0, 1.0, r + 0.05).turn('y', a))
        glowing.append(lean(upright(lathe([(0.2, 0), (1e-4, 0.01)], 18, wear=[0, 0]).paint((0.95, 0.42, 0.12), CLAY)).move(0, 1.0, r + 0.05).turn('y', a)))
    # Shingles, no two alike, and a tin patch.
    for row in range(5):
        rr, y = 1.16 - row * 0.23, tall - 0.05 + row * 0.2
        count = max(6, int(rr * 2 * PI / 0.24))
        for k in range(count):
            a = (k + 0.5 * (row % 2) + rng.uniform(-0.08, 0.08)) / count * 2 * PI
            tile = board(0.36, 0.03, 0.24 * rng.uniform(0.85, 1.05), rng, chips=0.8, step=0.3).paint(['#7a4436', '#8c5238', '#65403c', '#8f6a3a', '#5a4a52'][int(rng.integers(5))], WOOD, 0.2, rng)
            out.append(tile.turn('z', -0.72 + rng.uniform(-0.06, 0.06)).move(rr - 0.1, y + 0.05, 0).turn('y', a))
    out.append(lathe([(1.02, tall - 0.06), (0.06, tall + 0.92)], 14).paint('#1a1416', (0, 1, 0)))
    out.append(lathe([(0.2, tall + 0.82), (0.17, tall + 0.98), (0.07, tall + 1.06), (0.06, tall + 1.2), (1e-4, tall + 1.24)], 12).paint('#a87434', BRASS))
    # A tin fish that says which way the wind blows, wherever there is any.
    fish = prism([(-0.34, 0.0), (-0.5, 0.15), (-0.46, 0.0), (-0.52, -0.14), (-0.32, -0.04), (-0.1, -0.14), (0.16, -0.13), (0.36, -0.02), (0.18, 0.12), (-0.08, 0.14)], 0.03).paint('#a3412c', IRON, 0.1, rng)
    out += [tube([(0, tall + 1.2, 0), (0.02, tall + 1.75, 0)], 0.018, 6).paint('#2b2a30', IRON), fish.move(0.02, tall + 1.72, -0.015).turn('y', 0.5)]
    # The periscope, taped where it broke.
    scope = [(0.25, 1.2, 0.62), (0.25, 2.75, 0.68), (0.32, 2.95, 0.68), (0.62, 2.98, 0.68)]
    out += [more.along(scope, 0.075, '#a87434', BRASS, 12), more.hoop(lambda v: np.full(np.shape(v), 0.08), 2.2, 2.42, 0.012, 12, '#c9b98c').move(0.25, 0, 0.665), tube([(0.58, 2.98, 0.68), (0.7, 2.98, 0.68)], 0.11, 14, 0.7).paint('#34333b', IRON)]
    put(lean(join(out)))


def aloft():
    """Mast, stays, bunting, and the crew's colours."""
    foot, top = at(-2.4, 0, -0.1), at(-2.55, 0, 3.1)
    spar(foot, top, 0.12, 0.06)
    for y in (0.35, 0.5, 0.65, 2.2, 2.3):
        put(more.ringed(0.12 - y * 0.018, 0.02, '#a58a5c', ROPE, 6, 14).turn('x', PI / 2).move(-2.45, foot[1] + y, 0))
    yard = foot[1] + 2.5
    spar((-2.5, yard, -1.1), (-2.52, yard + 0.12, 1.15), 0.05, 0.04)
    # A barrel for whoever is made to keep watch.
    put(kit.barrel(np.random.default_rng(8), 0.62, 0.6, 'mended').move(-2.5, foot[1] + 1.5, 0.0))
    ends = [np.array((9.3, float(at(9.3, 0)[1]) + 0.05, 0)), np.array((-9.2, float(at(-9.2, 0)[1]) + 0.05, 0))]
    flags = ['#a3412c', '#c79a45', TEAL, '#8a7a9a', '#c9b98c']
    for e in ends:
        line = sag(top - (0, 0.1, 0), e, 0.55, 40)
        put(rope(line, 0.022, '#a58a5c', step=4.2))
        put(kit.ring(0.1, 0.03, 6, 14).paint('#34333b', IRON).turn('x', PI / 2).move(*e))
        for i, k in enumerate(range(3, 36, 3)):
            p, d = line[k], line[k + 1] - line[k]
            tilt = math.atan2(d[1], d[0])
            tag = prism([(-0.17, 0), (0.17, 0), (rng.uniform(-0.05, 0.05), -rng.uniform(0.32, 0.46))], 0.012, 0.003).paint(flags[i % 5], CLOTH, 0.1, rng)
            if rng.random() > 0.12:
                put(tag.turn('x', rng.uniform(-0.35, 0.35)).turn('z', tilt if d[0] > 0 else tilt - PI).move(*p))
    for s in (-1, 1):
        for x in (-3.4, -1.5):
            put(rope(sag(top - (0, 0.35, 0), at(x, s * 0.55, 0.03), 0.05, 8), 0.018, '#a58a5c', step=4.2))
    # The colours: a goblin's grin on a red rag.
    flag = more.cloth(rng, 1.25, 0.85, '#8c3324', ['#8c3324', '#8c3324', '#7a2c22'], 1.6, torn=0.22)
    bone = '#d8cba8'
    ink = [prism(q, 0.012, 0.002).paint(bone, CLOTH) for q in (
        [(-0.36, 0.12), (-0.62, 0.32), (-0.3, 0.27)], [(0.36, 0.12), (0.3, 0.27), (0.62, 0.32)],
        [(-0.3, 0.25), (-0.34, 0.0), (-0.2, -0.24), (0.2, -0.24), (0.34, 0.0), (0.3, 0.25), (0.0, 0.32)])]
    holes = [prism(q, 0.012, 0.002).paint('#2a1418', CLOTH) for q in ([(-0.23, 0.14), (-0.2, 0.03), (-0.06, 0.06)], [(0.23, 0.14), (0.06, 0.06), (0.2, 0.03)], [(-0.2, -0.05), (-0.12, -0.17), (0.12, -0.17), (0.2, -0.05), (0.07, -0.1), (-0.07, -0.1)])]
    face = lambda z, f: join(*[q.copy() for q in ink]).turn('y', f).move(0, -0.42, z)
    dark = lambda z, f: join(*[q.copy() for q in holes]).turn('y', f).move(0, -0.42, z)
    put(join(flag, face(0.04, 0), dark(0.052, 0), face(-0.045, PI), dark(-0.057, PI)).move(-3.24, float(top[1]) - 0.02, 0))
    lamp = SUB['riding']
    for p in lamp:
        lantern(p['x'], p['y'], p['z'])
    p = lamp[0]
    spar((top[0], top[1] - 0.12, 0), (p['x'] + 0.05, p['y'] + 0.72, 0), 0.03, 0.025, '#34333b')
    put(more.chain((p['x'], p['y'] + 0.72, 0), (p['x'], p['y'] + 0.5, 0), 0.03))
    p = lamp[1]
    spar(at(-10.3, 0, -0.1), (p['x'] + 0.1, p['y'] + 0.75, 0), 0.06, 0.045)
    spar((p['x'] + 0.45, p['y'] + 0.66, 0), (p['x'] - 0.12, p['y'] + 0.76, 0), 0.03, 0.025, '#34333b')
    put(more.chain((p['x'], p['y'] + 0.76, 0), (p['x'], p['y'] + 0.5, 0), 0.03))
    # A stovepipe in three lengths, none of them the same.
    f = at(-7.2, 0.08, -0.1)
    for a, b, r in (((0, 0, 0), (0.05, 0.75, 0), 0.2), ((0.05, 0.7, 0), (-0.02, 1.35, 0.03), 0.17), ((-0.02, 1.3, 0.03), (-0.45, 1.75, 0.06), 0.185)):
        put(tube([f + a, f + b], r, 14, 0.4).paint(['#34333b', RUST, '#4a4850'][int(r * 100) % 3], IRON))
        put(tube([f + b - (0, 0.04, 0), f + b + (0, 0.03, 0)], r + 0.03, 14, 0.8).paint('#2b2a30', IRON))
    put(lathe([(0.4, 0), (0.41, 0.03), (0.05, 0.2), (1e-4, 0.21)], 14).paint('#4a4850', IRON).turn('z', 0.5).move(*(f + (-0.62, 1.98, 0.06))))


def lashed():
    """Casks to keep her up, nets, an anchor, fenders, pipes, and rungs to climb."""
    for x, turn, style in ((-6.3, 0.86, 'roped'), (-4.75, 0.84, 'banded'), (4.55, 0.86, 'mended'), (6.05, 0.88, 'roped'), (-5.6, -0.86, 'banded'), (-1.6, -0.84, 'mended'), (-0.1, -0.84, 'roped'), (6.6, -0.88, 'banded')):
        cask = kit.barrel(rng, 0.82, 1.2, style).move(0, -0.6, 0)
        put(stand(cask.turn('z', rng.uniform(-0.05, 0.05)), x, turn, 0.42, up=(1, 0, 0)))
        for d in (-0.34, 0.34):
            a = np.linspace(0, 2 * PI, 25)
            loop = np.column_stack([np.cos(a) * 0.47, 0 * a + d, np.sin(a) * 0.47])
            put(stand(rope(loop, 0.03, '#a58a5c', step=4.2), x, turn, 0.42, up=(1, 0, 0)))
            put(rope(np.array([at(x + d, turn + k, 0.06 + 0.12 * math.exp(-(abs(k) * 9) ** 2)) for k in np.linspace(-0.24, 0.24, 9)]), 0.03, '#a58a5c', step=4.2))
    for x0, x1, t0, t1, floats in ((-1.0, 1.7, 1.02, 1.6, 7), (-9.0, -6.6, -1.35, -0.75, 6), (1.6, 3.4, -1.5, -1.05, 5)):
        n, m = 9, 6
        grid = lambda i, j: at(x0 + (x1 - x0) * i / n + 0.05 * math.sin(j * 2.1), t0 + (t1 - t0) * j / m + 0.03 * math.sin(i * 1.7), 0.07)
        for i in range(n + 1):
            for j in range(m):
                for k in ((i + 1, j + 1), (i - 1, j + 1)):
                    if 0 <= k[0] <= n:
                        put(tube(np.array([grid(i, j), grid(*k)]), 0.013, 4, 0, caps=False).paint('#8d7f5e', ROPE))
        for j in (0, m):
            put(rope(np.array([grid(i, j) for i in range(n + 1)]), 0.026, '#a58a5c', step=4.2))
        for i in range(floats):
            p = grid(int(rng.integers(n)), int(rng.integers(1, m)))
            r = rng.uniform(0.11, 0.18)
            away = (p - (p[0], AXIS, 0)) / np.linalg.norm(p - (p[0], AXIS, 0))
            put(more.ball(r, ['#3f8d82', '#7fae5a', '#b9763a', '#4d7fa0'][i % 4], more.GLASS).move(*(p + away * r)))
    # Anchors, one a side, neither a pair to the other.
    for s, x, tone in ((1, 8.0, '#3a3840'), (-1, 7.9, RUST)):
        hook = [tube([(0, -0.7, 0), (0, 0.62, 0)], 0.06, 9, 0.4), tube([(-0.36, 0.45, 0), (0.36, 0.45, 0)], 0.045, 8, 0.5),
                tube(np.column_stack([np.sin(np.linspace(-1.15, 1.15, 13)) * 0.62, -0.12 - np.cos(np.linspace(-1.15, 1.15, 13)) * 0.6, 0 * np.zeros(13)]), 0.055, 8, 0.4), kit.ring(0.13, 0.03, 6, 14).turn('x', PI / 2).move(0, 0.75, 0)]
        for e in (-1, 1):
            hook.append(prism([(-0.13, -0.08), (0.13, -0.08), (0, 0.24)], 0.05).turn('z', -e * 0.5).move(e * 0.57, -0.33, -0.025))
        put(stand(join(*[h.paint(tone, IRON, 0.08, rng) for h in hook]).turn('z', 0.12 * s), x, s * 1.9, 0.1))
        hawse = at(x, s * 1.42, 0.06)
        put(more.chain(at(x, s * 1.72, 0.14), hawse, 0.055), stand(more.ringed(0.15, 0.05, '#a87434', BRASS, 8, 18), x, s * 1.4, 0.04))
    for x, turn in ((3.6, 1.25), (-3.6, 1.3), (-3.4, -1.25), (5.4, -1.3)):
        put(stand(hung_coil(rng, 0.5, 0.3, 0.018).scale(1.8), x, turn, 0.02))
    # Pipes that come out, go along, and go back in.
    for s, x0, x1, t0, t1, r, tone, mat in ((1, -5.2, 1.4, 1.75, 1.8, 0.09, '#96502c', COPPER), (1, -2.4, 6.6, 1.88, 1.7, 0.06, '#4c5f55', IRON), (-1, -7.4, 0.2, 1.5, 1.62, 0.1, '#96502c', COPPER), (-1, 0.8, 7.0, 1.62, 1.56, 0.055, RUST, IRON)):
        xs = np.linspace(x0, x1, 12)
        line = np.array([at(x, s * (t0 + (t1 - t0) * i / 11), -0.05 if i in (0, 11) else r + 0.06) for i, x in enumerate(xs)])
        put(tube(smooth_path(line, 0.15), r, 11, 0.3).paint(tone, mat, 0.05, rng))
        for i in (1, 4, 7, 10):
            d = line[min(i + 1, 10)] - line[max(i - 1, 1)]
            d /= np.linalg.norm(d)
            put(tube(np.array([line[i] - d * 0.05, line[i] + d * 0.05]), r * 1.55, 11, 0.7).paint(tone, mat))
    for s in (-1, 1):
        for turn in np.arange(0.36, 1.5, 0.095):
            put(stand(join(tube([(-0.2, 0, 0.0), (-0.2, 0, 0.13), (0.2, 0, 0.13), (0.2, 0, 0.0)], 0.022, 6, 0.6)).paint('#4a4850', IRON), 2.05 + 0.04 * math.sin(turn * 9), s * turn, 0))


def growth():
    """Below the painted line everything is barnacles and weed."""
    for k in range(26):
        x, turn = rng.uniform(-9.2, 9.4), rng.choice([-1, 1]) * rng.uniform(2.05, 2.75)
        put(stand(more.barnacles(rng, 0.62, 0.4, 10).scale(rng.uniform(1.8, 2.8)), x, turn, 0.02))
    for k in range(70):
        x, turn = rng.uniform(-9.8, 9.8), rng.choice([-1, 1]) * rng.uniform(1.95, 2.7)
        root, long = at(x, turn, 0.01), rng.uniform(0.25, 0.8)
        t = np.linspace(0, 1, 6)
        line = root + np.column_stack([-0.5 * long * t, -long * t, 0.06 * np.sin(t * 5 + k) + 0.05 * np.sign(turn) * t])
        put(tube(line, np.maximum(0.03 * (1 - t), 0.004), 4, 0, caps=False).scale(1).paint(['#3f5a34', '#55703a', '#2f4d3a'][k % 3], CLOTH, 0.1, rng))


for build in (mending, bow, tower, aloft, lashed, growth):
    before = len(parts)
    build()
    print(f'{build.__name__}: {sum(len(p) for p in parts[before:]) * 2:,} triangles')
write_glb('public/models/rigging.glb', {'rigging': join(parts), 'glow': join(glowing)})
