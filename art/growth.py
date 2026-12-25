"""
What grows, clings and creeps on the sea floor: public/models/growth.glb, one of each, standing on y = 0 and about a
metre tall or across. The game plants thousands of them, bends them, lights them and gives them their colours, so
corners here say other things than on built models:
  tint  how light the paint is, with shade in the creases; how far it is the second colour; how much it sways
  wear  how much of its own light it gives off
  mat   when it takes its turn to glow or move; whether it is a leg; unused
See seabed.ts and drifters.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import bake
from grot.glb import write_glb
from grot.shape import join, lathe, noise, sheet, smooth_path, tube

PI = math.pi
rng = np.random.default_rng(77)


def mark(s, light=0.6, second=0.0, sway=0.0, glow=0.0, turn=0.0, leg=0.0):
    """Say what a piece is. Each may be a number, or a function of its corners' places."""
    p = s.co.reshape(-1, 3)
    at = lambda v: np.broadcast_to(np.asarray(v(p) if callable(v) else v, float), len(p)).reshape(-1, 4)
    s.tint = np.stack([at(light), at(second), at(sway)], -1)
    s.wear = np.clip(at(glow), 0, 1).copy()
    s.mat[:] = (turn % 1, leg, 0)
    return s


def ball(r, sides=12, rows=7):
    a = np.linspace(-PI / 2, PI / 2, rows)
    return lathe([(max(1e-4, math.cos(t) * r), math.sin(t) * r) for t in a], sides)


def oval(r, sides=12, rows=7):
    return ball(1, sides, rows).scale(*r)


ramp = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
height = lambda p: p[:, 1]
made = {}

# Sponge: ribbed pipes that lean apart, hollow, with a lip that shines.
bits = []
for i in range(8):
    a, tall, wide = i * 2.1, 0.32 + ((i * 5) % 7) * 0.1, 0.06 + ((i * 3) % 4) * 0.018
    ys = [0, 0.12, 0.28, 0.45, 0.62, 0.78, 0.9, 0.97, 1.0, 1.01]
    rs = [0.72, 0.62, 0.7, 0.78, 0.82, 0.92, 1.05, 1.24, 1.34, 1.28]
    line = [(wide * r, y * tall) for r, y in zip(rs, ys)] + [(wide * 1.05, tall * 0.985), (wide * 0.82, tall * 0.9), (wide * 0.6, tall * 0.6)]
    s = lathe(line, 15)

    def rib(p, wide=wide, tall=tall, i=i):
        t = np.arctan2(p[:, 0], p[:, 2])
        up = p[:, 1] / tall
        k = 1 + 0.1 * np.cos(t * 5 + i) * ramp(up, 0, 0.3) * (1 - ramp(up, 0.93, 1)) + 0.07 * np.sin(up * 17 + i * 2) + 0.05 * np.sin(t * 3 + up * 5)
        return np.column_stack([p[:, 0] * k, p[:, 1], p[:, 2] * k])
    s.warp(rib)
    inner = np.arange(len(s)) % (len(line) - 1) >= 9
    mark(s, lambda p: 0.3 + 0.6 * (p[:, 1] / tall) ** 1.3 + 0.16 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 5 + i), lambda p: ramp(p[:, 1] / tall, 0.9, 1), 0, lambda p: ramp(p[:, 1] / tall, 0.86, 0.99), i * 0.29)
    s.tint[inner, :, 0] *= 0.35
    s.wear[inner] *= ramp(s.co[inner][..., 1] / tall, 0.55, 0.99)
    out = 0.12 + (i % 3) * 0.05 if i else 0
    bend = 0.16 + (i % 4) * 0.12
    s.warp(lambda p: p + np.column_stack([0 * p[:, 0], 0 * p[:, 0], bend * (p[:, 1] / tall) ** 1.6 * tall]))
    bits.append(s.turn('y', a).move(math.sin(a) * out, -0.03, math.cos(a) * out))
made['sponge'] = bits

# Stalks, each holding up a lamp in a frill of little leaves.
bits = []
for i in range(9):
    a, tall, out = i * 2.4, 0.2 + ((i * 5) % 9) * 0.078, 0.03 + math.sqrt(i) * 0.09
    r = 0.036 + ((i * 7) % 5) * 0.011
    foot = np.array([math.sin(a) * out, 0, math.cos(a) * out])
    head = foot * 1.7 + (0, tall, 0)
    line = smooth_path([foot - (0, 0.03, 0), foot * 1.05 + (0, tall * 0.5, 0), head], 0.05)
    k = np.linspace(0, 1, len(line))
    bits.append(mark(tube(line, 0.012 - 0.006 * k, 6), lambda p: 0.25 + 0.4 * p[:, 1] / tall, 0, lambda p: np.clip(p[:, 1], 0, 1) ** 2, 0.03, i * 0.41))
    way = foot * 0.7 + (0, tall, 0)
    lamp = lathe([(1e-4, -r * 0.7), (r * 0.6, -r * 0.62), (r * 0.98, -r * 0.1), (r, r * 0.3), (r * 0.78, r * 0.85), (r * 0.4, r * 1.2), (1e-4, r * 1.3)], 12)
    ribs = np.cos(np.arctan2(lamp.co[..., 0], lamp.co[..., 2]) * 6)
    mark(lamp, 0.8, 1, 0, 0, i * 0.41)
    # Brightest low down, where the light is, with darker seams.
    lamp.wear = np.clip((1.0 - 0.45 * ramp(lamp.co[..., 1], -r * 0.2, r * 1.3)) * (0.86 + 0.14 * ribs), 0, 1)
    parts = [lamp]
    for j in range(7):
        t = j / 7 * 2 * PI
        w = r * 0.42
        rows = np.array([(0.25, -0.75), (0.85, -0.72), (1.35, -0.35), (1.6, 0.25)]) * r
        half = np.array([0.5, 1, 0.8, 0.05]) * w
        grid = np.stack([np.column_stack([rows[:, 0], rows[:, 1], half * e]) for e in (-1, 1)], 1)
        for flip in (False, True):
            parts.append(mark(sheet(grid, grid[..., :2], flip=flip), 0.55, 0.35, 0, 0.12, i * 0.41).turn('y', t))
    s = join(parts).turn('z', -foot[0] * 1.6).turn('x', foot[2] * 1.6).move(*head)
    s.tint[..., 2] = np.clip(tall, 0, 1) ** 2
    bits.append(s)
made['lamps'] = bits


def branches(points, start, step, reach, kill, up=0.0):
    """Grow a tree towards scattered points. Returns the joints, who each grew from, and how thick each is."""
    nodes, parent = [np.array(q, float) for q in start], [-1] + list(range(len(start) - 1))
    points = np.array(points, float)
    for _ in range(400):
        if not len(points):
            break
        N = np.array(nodes)
        d = np.linalg.norm(points[:, None] - N[None], axis=2)
        near = d.argmin(1)
        far = d.min(1)
        pull = {}
        for k in np.flatnonzero(far < reach):
            pull.setdefault(int(near[k]), []).append((points[k] - N[near[k]]) / max(far[k], 1e-6))
        if not pull:
            break
        for n, ways in pull.items():
            w = np.mean(ways, 0) + np.array([0, up, 0]) + rng.normal(0, 0.12, 3) * (1, 1, 0)
            nodes.append(N[n] + w / max(np.linalg.norm(w), 1e-6) * step)
            parent.append(n)
        N = np.array(nodes)
        points = points[np.linalg.norm(points[:, None] - N[None], axis=2).min(1) > kill]
    tips = np.zeros(len(nodes))
    child = np.bincount([p for p in parent if p >= 0], minlength=len(nodes))
    for i in range(len(nodes) - 1, -1, -1):
        if child[i] == 0:
            tips[i] = 1
        if parent[i] >= 0:
            tips[parent[i]] += tips[i]
    return np.array(nodes), parent, tips


# A fan, a net of fine twigs in one curved sheet.
spots = []
while len(spots) < 330:
    x, y = rng.uniform(-0.78, 0.78), rng.uniform(0.1, 1.12)
    edge = (x / 0.76) ** 2 + ((y - 0.42) / 0.68) ** 2
    if edge < 1 and abs(x) < 0.12 + y * 1.35:
        spots.append((x, y, 0))
N, up_, tips = branches(spots, [(0, -0.04, 0), (0, 0.03, 0), (0.01, 0.1, 0)], 0.05, 0.4, 0.062)
curve = lambda q: q + np.column_stack([0 * q[:, 0], 0 * q[:, 0], np.sin(q[:, 0] * 2.4 + 0.5) * 0.12 * q[:, 1] + q[:, 0] ** 2 * 0.2])
N = curve(N)
bits = []
thick = lambda i: 0.0042 + 0.0021 * tips[i] ** 0.62
for i, p in enumerate(up_):
    if p < 0:
        continue
    s = tube([N[p], N[i]], [thick(p) if tips[p] < tips[i] * 1.6 else thick(i) * 1.12, thick(i)], 3, caps=False)
    if tips[i] == 1 and i not in up_:
        s = join(s, tube([N[i], N[i] + (N[i] - N[p]) * 0.25], [thick(i), 0.007], 3))
    out = float(np.hypot(N[i][0], N[i][1]))
    bits.append(mark(s, 0.4 + 0.4 * out, float(tips[i] < 3), lambda q: np.clip(q[:, 1], 0, 1) ** 2, (0.9 if i not in up_ else 0.12) * float(ramp(out, 0.35, 0.95)), out * 0.5))
made['fan'] = bits

# Coral like antlers, for the shallows.
spots = []
while len(spots) < 90:
    q = rng.uniform((-0.6, 0.15, -0.6), (0.6, 0.85, 0.6))
    if (q[0] ** 2 + q[2] ** 2) / 0.34 + ((q[1] - 0.2) / 0.62) ** 2 < 1:
        spots.append(q)
N, up_, tips = branches(spots, [(0, -0.05, 0), (0, 0.06, 0)], 0.1, 0.8, 0.13, 0.25)
bits = []
for i, p in enumerate(up_):
    if p < 0:
        continue
    r = lambda k: 0.03 + 0.012 * tips[k] ** 0.55
    end = i not in up_
    line, rr = [N[p], N[i]], [min(r(p), r(i) * 1.25), r(i)]
    if end:
        d = N[i] - N[p]
        line, rr = [N[p], N[i], N[i] + d * 0.3, N[i] + d * 0.45], [r(i), 0.03, 0.024, 0.008]
    bits.append(mark(tube(line, rr, 7), 0.62, (lambda q, a=N[p], b=N[i]: ramp(((q - a) @ (b - a)) / ((b - a) @ (b - a)), 0.6, 1.3)) if end else 0, 0, (lambda q, a=N[p], b=N[i]: 0.6 * ramp(((q - a) @ (b - a)) / ((b - a) @ (b - a)), 0.8, 1.4)) if end else 0, i * 0.17))
made['antler'] = bits

# An anemone: a folded foot, a mouth, and three rings of fingers.
foot = lathe([(0.3, -0.03), (0.2, 0.04), (0.17, 0.2), (0.19, 0.34), (0.25, 0.42), (0.24, 0.45), (0.12, 0.44), (0.05, 0.4), (1e-4, 0.38)], 18)
foot.warp(lambda p: p * np.column_stack([1 + 0.05 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 9)] * 1 + [np.ones(len(p))] + [1 + 0.05 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 9)]))
bits = [mark(foot, lambda p: 0.35 + 0.8 * p[:, 1], 0, lambda p: np.clip(p[:, 1], 0, 1) ** 2 * 0.4, lambda p: 0.25 * ramp(np.hypot(p[:, 0], p[:, 2]), 0.14, 0.02) * (p[:, 1] > 0.3))]
for i in range(42):
    a, ring = i * 2.39996, i / 42
    r0 = 0.09 + 0.14 * ring
    lean = 0.25 + 1.0 * ring
    long = 0.34 + 0.12 * math.sin(i * 1.7) + 0.08 * ring
    out = np.array([math.sin(a), 0, math.cos(a)])
    base = out * r0 + (0, 0.43, 0)
    mid = base + (out * math.sin(lean) + np.array([0, math.cos(lean), 0])) * long * 0.55
    tip = mid + (out * math.sin(lean * 0.45) + np.array([0, math.cos(lean * 0.45), 0])) * long * 0.5
    line = smooth_path([base, mid, tip], 0.11)
    k = np.linspace(0, 1, len(line))
    s = tube(line, 0.021 - 0.009 * k + 0.009 * ramp(k, 0.85, 1), 5)
    bits.append(mark(s, lambda p, b=base, g=long: 0.45 + 0.5 * np.linalg.norm(p - b, axis=1) / g, lambda p, b=base, g=long: ramp(np.linalg.norm(p - b, axis=1) / g, 0.75, 0.95), lambda p: np.clip(p[:, 1], 0, 1.2) ** 2, lambda p, b=base, g=long: ramp(np.linalg.norm(p - b, axis=1) / g, 0.6, 0.98), i * 0.07))
made['anemone'] = bits

# A whip that winds up into the dark, lit at every joint.
t = np.linspace(0, 1, 46)
line = np.column_stack([np.sin(t * 13) * 0.05 * ramp(t, 0, 0.3) + t ** 2 * 0.24, t, np.cos(t * 13) * 0.05 * ramp(t, 0, 0.3)])
bits = [mark(tube(line, 0.0085 - 0.0055 * t, 6), lambda p: 0.3 + 0.4 * p[:, 1], 0, lambda p: p[:, 1] ** 2, 0.02)]
for i in range(3, 46):
    a = i * 2.4
    q = line[i] + np.array([math.cos(a), 0.3, math.sin(a)]) * 0.009
    s = lathe([(1e-4, -0.004), (0.0052, 0.002), (0.006, 0.009), (1e-4, 0.013)], 6).turn('z', -1.1 * math.cos(a)).turn('x', 1.1 * math.sin(a)).move(*q)
    bits.append(mark(s, 0.7, 1, float(line[i][1]) ** 2, 0.95, t[i]))
made['whip'] = bits

# A feather standing in the silt.
bits = [mark(tube([(0, -0.1, 0), (0, 0.2, 0), (0.01, 0.6, 0), (0.0, 1, 0)], [0.022, 0.03, 0.018, 0.005], 8), 0.6, 0, lambda p: np.clip(p[:, 1], 0, 1) ** 2, 0.05)]
for i in range(17):
    y = 0.24 + i * 0.044
    long = 0.28 * math.sin(min(1, (i + 2) / 13) * PI * 0.62) * (1 - 0.65 * ramp(i, 9, 17))
    for side in (-1, 1):
        k = np.linspace(0, 1, 6)
        mid = np.column_stack([side * k * long, y + 0.12 * k ** 1.4 * (0.5 + long * 2), 0.05 * np.sin(k * PI)])
        half = (0.03 * np.sin(k * PI * 0.86 + 0.2) + 0.002)
        grid = np.stack([mid + np.outer(half * e, (0, 1, 0.5)) for e in (-1, 0, 1)], 1)
        for flip in (False, True):
            bits.append(mark(sheet(grid, grid[..., :2], flip=flip), lambda p: 0.45 + 1.3 * np.abs(p[:, 0]), lambda p, g=long: ramp(np.abs(p[:, 0]) / g, 0.3, 1), y ** 2, lambda p, g=long: 0.8 * ramp(np.abs(p[:, 0]) / g, 0.55, 1), i * 0.055))
made['feather'] = bits

# Worms in chalky tubes. `second` is 1 on the plume, which goes back in when somebody comes near.
bits = []
for i in range(9):
    a, out, tall = i * 2.4, 0.06 + math.sqrt(i) * 0.085, 0.45 + ((i * 4) % 9) * 0.065
    foot = np.array([math.sin(a) * out, -0.05, math.cos(a) * out])
    head = foot * 1.6 * (1, 0, 1) + (0, tall, 0)
    line = smooth_path([foot, foot * (1.1, 0, 1.1) + (0.03 * math.sin(i), tall * 0.5, 0.03 * math.cos(i * 3)), head], 0.07)
    k = np.linspace(0, 1, len(line))
    s = tube(line, (0.026 + 0.007 * k) * (1 + 0.1 * np.sin(np.arange(len(line)) * 2.4)), 9, caps=False)
    bits.append(mark(s, lambda p: 0.5 + 0.35 * np.clip(p[:, 1] / tall, 0, 1), 0, 0, 0, i * 0.11))
    bits.append(mark(lathe([(0.035, 0), (0.039, 0.012), (0.03, 0.014), (0.02, -0.06)], 9).move(*head), 0.5, 0, 0, 0, i * 0.11))
    for j in range(11):
        t = j * 2.4
        o = np.array([math.sin(t), 0, math.cos(t)]) * (0.3 + 0.7 * (j / 11))
        q = np.array([head + o * 0.01, head + o * 0.034 + (0, 0.07, 0), head + o * 0.06 + (0, 0.125, 0), head + o * 0.075 + (0, 0.15 - 0.03 * (j / 11), 0)])
        across = np.array([math.cos(t), 0, -math.sin(t)])
        half = np.array([0.006, 0.02, 0.017, 0.002])
        grid = np.stack([q + np.outer(half * e, across) for e in (-1, 1)], 1)
        for flip in (False, True):
            s = mark(sheet(grid, grid[..., :2], flip=flip), lambda p: 0.4 + 4 * np.clip(p[:, 1] - tall, 0, 0.15), 1, 0, lambda p: 0.8 * ramp(p[:, 1], tall + 0.06, tall + 0.15), i * 0.11)
            # Where it goes back to: how far below the mouth it hangs from, in its own measure.
            s.tint[..., 2] = tall
            s.uv = s.co[..., [0, 2]] - head[[0, 2]]
            bits.append(s)
made['worms'] = bits

# An eel that lives in the sand and stands up to eat.
t = np.linspace(0, 1, 26)
line = np.column_stack([0 * t, -0.15 + t * 1.02, 0 * t])
line[-7:] = [(0.0, 0.70, 0), (0.012, 0.76, 0), (0.04, 0.808, 0), (0.08, 0.83, 0), (0.12, 0.832, 0), (0.155, 0.824, 0), (0.18, 0.816, 0)]
line[:19, 1] = np.linspace(-0.2, 0.66, 19)
r = np.concatenate([np.linspace(0.018, 0.026, 19), [0.027, 0.029, 0.031, 0.034, 0.031, 0.023, 0.01]])
s = tube(line, r, 9)
bits = [mark(s, lambda p: 0.55 + 0.35 * (np.sin(p[:, 1] * 46 + p[:, 0] * 46) > 0.1), lambda p: (np.sin(p[:, 1] * 46 + p[:, 0] * 46) > 0.1) * 1.0, lambda p: np.clip(p[:, 1], 0, 1), 0)]
for e in (-1, 1):
    bits.append(mark(ball(0.0125, 8, 5).move(0.128, 0.846, e * 0.023), 0.03, 0, 0.84, 0.0))
    bits.append(mark(ball(0.005, 6, 4).move(0.133, 0.853, e * 0.032), 1, 0, 0.84, 0.7))
fin = np.stack([np.column_stack([-(0.016 + 0.024 * e * np.sin(np.linspace(0.15, 1, 14) * PI * 0.93)), np.linspace(0.1, 0.8, 14), 0 * np.arange(14)]) for e in (0, 1)], 1)
bits += [mark(sheet(fin, fin[..., :2], flip=f), 0.8, 0.6, lambda p: np.clip(p[:, 1], 0, 1), 0.06) for f in (False, True)]
made['eel'] = bits

# An urchin.
bits = [mark(oval((0.3, 0.24, 0.3), 14, 8).move(0, 0.2, 0), 0.3, 0)]
for i in range(110):
    y = 1 - 1.55 * (i + 0.5) / 110
    a = i * 2.39996
    n = np.array([math.cos(a) * math.sqrt(1 - y * y), y, math.sin(a) * math.sqrt(1 - y * y)])
    base = n * (0.28, 0.22, 0.28) + (0, 0.2, 0)
    bits.append(mark(tube([base, base + n * rng.uniform(0.24, 0.42)], [0.013, 0.002], 4, caps=False), lambda p: 0.25 + 1.2 * np.clip(np.linalg.norm(p - (0, 0.2, 0), axis=1) - 0.25, 0, 1), lambda p: ramp(np.linalg.norm(p - (0, 0.2, 0), axis=1), 0.35, 0.65), 0, lambda p: 0.5 * ramp(np.linalg.norm(p - (0, 0.2, 0), axis=1), 0.45, 0.7), i * 0.31))
made['urchin'] = bits

# A star with arms like whips.
bits = [mark(oval((0.13, 0.05, 0.13), 15, 6).move(0, 0.05, 0), lambda p: 0.5 + 2 * p[:, 1], lambda p: 0.5 + 0.5 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 5), 0, 0.15)]
for i in range(5):
    a = i / 5 * 2 * PI
    k = np.linspace(0, 1, 17)
    line = np.column_stack([np.sin(k * 5 + i * 1.9) * 0.13 * k, 0.045 + 0.05 * np.sin(k * 7 + i) * k * (1 - k), 0.08 + k * 0.62])
    s = tube(line, 0.034 * (1 - k * 0.86) * (1 + 0.16 * (np.arange(17) % 2)), 7).turn('y', a)
    bits.append(mark(s, lambda p: 0.75 - 0.35 * np.linalg.norm(p, axis=1), lambda p: 0.5 + 0.5 * np.sin(np.linalg.norm(p, axis=1) * 40), 0, lambda p: 0.55 * ramp(np.linalg.norm(p, axis=1), 0.35, 0.7), i * 0.2))
    for j in range(2, 16):
        for e in (-1, 1):
            q = line[j] + (e * 0.02 * (1 - k[j]), 0, 0)
            bits.append(mark(tube([q, q + (e * 0.05 * (1.1 - k[j]), 0.012, 0.02)], [0.005, 0.0015], 3, caps=False).turn('y', a), 0.6, 0.4, 0, 0.1, i * 0.2))
made['star'] = bits


def leg(points, r, turn, light=0.55):
    """Legs move by how far from the body they are."""
    line = smooth_path(points, 0.09)
    k = np.linspace(0, 1, len(line))
    return mark(tube(line, r * (1 - 0.72 * k), 6), light, lambda p: ramp(np.abs(p[:, 0]), 0.6, 1.1) * 0.7, lambda p: ramp(np.abs(p[:, 0]), 0.3, 1.1), 0, turn, 1)


# A crab, with one claw larger than is sensible.
shell = oval((0.5, 0.24, 0.38), 20, 10)
shell.warp(lambda p: np.column_stack([p[:, 0], p[:, 1] * (1 + 0.12 * np.sin(p[:, 0] * 11) * np.cos(p[:, 2] * 12)) - 0.1 * np.abs(p[:, 0]) ** 2, p[:, 2] * (1 + 0.05 * np.cos(p[:, 0] * 22) * (p[:, 2] > 0))]))
bits = [mark(shell.move(0, 0.42, 0), lambda p: 0.35 + 0.8 * np.clip(p[:, 1] - 0.3, 0, 1) + 0.12 * np.sin(p[:, 0] * 17) * np.sin(p[:, 2] * 15), lambda p: ramp(p[:, 1], 0.38, 0.28), 0, 0)]
for e in (-1, 1):
    for i in range(4):
        z = (i - 1.7) * 0.2
        bits.append(leg([(e * 0.4, 0.36, z * 0.8), (e * 0.68, 0.62 - abs(i - 1.5) * 0.04, z * 1.4), (e * 0.95, 0.34, z * 1.9), (e * 1.12, 0.0, z * 2.1)], 0.062, i / 4 + (0.125 if e > 0 else 0)))
    big = 1.35 if e > 0 else 0.85
    bits.append(mark(tube(smooth_path([(e * 0.36, 0.38, 0.22), (e * 0.62, 0.44, 0.42), (e * 0.5, 0.42, 0.62)], 0.06), 0.07 * big ** 0.5, 7), 0.6, 0.1))
    claw = oval((0.13 * big, 0.11 * big, 0.2 * big), 12, 8).move(e * 0.46, 0.43, 0.74)
    bits.append(mark(claw, lambda p: 0.45 + 0.7 * (p[:, 1] - 0.3), 0.15))
    for d, x in ((1, 0.05), (-1, -0.05)):
        bits.append(mark(tube(smooth_path([(e * 0.46 + x * big, 0.43, 0.74 + 0.14 * big), (e * 0.46 + x * 1.9 * big, 0.44, 0.74 + 0.27 * big), (e * 0.46 + x * 0.3 * big, 0.43, 0.74 + 0.4 * big)], 0.05), [*np.linspace(0.055, 0.012, len(smooth_path([(e * 0.46 + x * big, 0.43, 0.74 + 0.14 * big), (e * 0.46 + x * 1.9 * big, 0.44, 0.74 + 0.27 * big), (e * 0.46 + x * 0.3 * big, 0.43, 0.74 + 0.4 * big)], 0.05))) * big ** 0.5], 7), 0.75, lambda p, g=big: ramp(p[:, 2], 0.74 + 0.2 * g, 0.74 + 0.4 * g)))
    bits.append(mark(tube([(e * 0.13, 0.5, 0.33), (e * 0.17, 0.68, 0.4)], [0.022, 0.018], 6), 0.6))
    bits.append(mark(ball(0.05, 10, 6).move(e * 0.17, 0.7, 0.41), 0.1, 1, 0, 0.75))
made['crab'] = bits

# A woodlouse the size of a boot, all plates, for where it is too deep for crabs.
bits = []
for i in range(11):
    k = i / 10
    wide, tall = 0.42 * math.sin((0.16 + 0.8 * k) * PI) ** 0.55, 0.34 * math.sin((0.14 + 0.8 * k) * PI) ** 0.6
    a = np.linspace(-PI / 2 * 1.12, PI / 2 * 1.12, 15)
    z0 = 0.72 - k * 1.36
    rows = [(1.0, 0.03), (1.03, -0.02), (1.05, -0.1), (0.94, -0.17)]
    grid = np.stack([np.column_stack([np.sin(a) * wide * f, 0.1 + np.cos(a) * tall * f, np.full(15, z0 + dz) - 0.05 * np.abs(np.sin(a)) ** 3]) for f, dz in rows], 1)
    s = sheet(grid, grid[..., :2])
    if s.flat_normals[len(s) // 2][1] < 0:
        s = sheet(grid, grid[..., :2], flip=True)
    bits.append(mark(s, lambda p, z=z0: 0.4 + 0.5 * ramp(p[:, 2], z + 0.03, z - 0.12), lambda p: ramp(p[:, 1], 0.16, 0.05), 0, lambda p, z=z0: 0.4 * ramp(p[:, 2], z - 0.09, z - 0.13) * ramp(np.abs(p[:, 0]), 0.1, 0.35), k))
    if 1 < i < 9:
        for e in (-1, 1):
            bits.append(leg([(e * wide * 0.8, 0.12, z0 - 0.05), (e * (wide + 0.14), 0.16, z0 - 0.05), (e * (wide + 0.22), 0.0, z0 - 0.1)], 0.026, k * 2 + (0.5 if e > 0 else 0), 0.7))
for e in (-1, 1):
    bits.append(mark(tube(smooth_path([(e * 0.08, 0.16, 0.68), (e * 0.26, 0.24, 0.95), (e * 0.5, 0.08, 1.12)], 0.08), 0.012, 4), 0.6))
    bits.append(mark(oval((0.055, 0.035, 0.06), 9, 6).move(e * 0.13, 0.2, 0.69), 0.1, 1, 0, 0.9))
    tail = np.array([[(e * x, 0.07, z) for x, z in ((0.02, -0.72), (0.05, -1.02))], [(e * x, 0.09, z) for x, z in ((0.2, -0.68), (0.2, -0.98))]])
    bits += [mark(sheet(tail, tail[..., :2], flip=f), 0.5, 0.4) for f in (False, True)]
made['louse'] = bits

# A clam ajar, with ruffled lips and a pearl.
bits = []
for up in (1, -1):
    rows, sides = 9, 40
    a = np.linspace(0, 2 * PI, sides + 1)
    grid = []
    for j in range(rows):
        f = j / (rows - 1)
        g = f ** 0.8
        wave = np.cos(a * 9) * np.clip(np.sin(a), -0.25, 1)
        x, z = np.cos(a) * 0.62 * g * (1 + 0.05 * wave * f), np.sin(a) * 0.5 * g * (1 + 0.08 * wave * f)
        y = 0.34 * np.sqrt(np.maximum(0, 1 - f ** 2.2)) + 0.055 * wave * f ** 2 - 0.02 * np.sin(f * 30)
        grid.append(np.column_stack([x, y, z]))
    grid = np.stack(grid, 1)
    for inner in (False, True):
        s = sheet(grid * (1, 0.86, 1) if inner else grid, grid[..., [0, 2]], flip=not inner)
        if (s.flat_normals[:, 1].mean() < 0) != inner:
            s = sheet(grid * (1, 0.86, 1) if inner else grid, grid[..., [0, 2]], flip=inner)
        mark(s, lambda p: (0.35 if inner else 0.6) + 0.22 * np.sin(np.hypot(p[:, 0], p[:, 2]) * 44), 0, 0, 0)
        if up < 0:
            s.scale(1, -1, 1)
        s.move(0, 0, 0.5).turn('x', -0.62 if up > 0 else 0.05).move(0, 0.3, -0.5)
        bits.append(s)
a = np.linspace(0.12, PI - 0.12, 60)
for f0, f1, lift in ((0.62, 0.99, 0.06), (0.5, 0.9, 0.12)):
    grid = np.stack([np.column_stack([np.cos(a) * 0.6 * f, 0.3 + lift * k + 0.05 * k * np.sin(a * 23 + f0 * 9), np.sin(a) * 0.5 * f - 0.02]) for k, f in ((0, f0 * 0.6), (0.5, f0), (1, f1))], 1)
    bits += [mark(sheet(grid, grid[..., [0, 2]], flip=f), lambda p: 0.6 + 0.3 * np.sin(p[:, 0] * 34), 1, 0, 0.32) for f in (False, True)]
bits.append(mark(ball(0.1, 16, 10).move(0, 0.43, 0.12), 1, 0, 0, 1))
made['clam'] = bits

# A nautilus, for the trench: a striped shell and a beard. Swims shell first, along -X.
t = np.linspace(0, 1, 90)
turns = t * 2.35 * 2 * PI
r = 0.045 * np.exp(turns * 0.158)
line = np.column_stack([-np.cos(turns) * r, np.sin(turns) * r, 0 * t])
s = tube(line, r * 0.82, 14)
s.warp(lambda p: p * (1, 1, 0.82))
end = line[-1]
bits = [mark(s, 0.85, lambda p: ramp(np.sin(np.hypot(p[:, 0], p[:, 1]) * 9 + np.arctan2(p[:, 1], p[:, 0]) * 11), -0.15, 0.25) * ramp(p[:, 1] - 0.4 * p[:, 0], -0.32, -0.08), 0, 0.1)]
way = line[-1] - line[-2]
way /= np.linalg.norm(way)
side = np.array([way[1], -way[0], 0])
for i in range(26):
    a = i * 2.4
    o = (side * math.cos(a) + np.array([0, 0, 1]) * math.sin(a)) * 0.17 * math.sqrt((i + 1) / 26)
    q = smooth_path([end - way * 0.05 + o, end + way * 0.16 + o * 1.25, end + way * (0.3 + 0.1 * math.sin(i)) + o * 1.7 - (0, 0.05, 0)], 0.07)
    bits.append(mark(tube(q, np.linspace(0.02, 0.006, len(q)), 5), 0.65, 0.35, lambda p, e=end: np.clip(np.linalg.norm(p - e, axis=1) * 2, 0, 1), lambda p, e=end: 0.5 * ramp(np.linalg.norm(p - e, axis=1), 0.2, 0.42), i * 0.04))
for e in (-1, 1):
    bits.append(mark(ball(0.055, 12, 8).move(*(end - way * 0.02 + side * 0.03 + (0, 0, e * 0.21))), 0.7, 0))
    bits.append(mark(ball(0.028, 8, 6).move(*(end - way * 0.02 + side * 0.03 + (0, 0, e * 0.25))), 0.02, 0))
hood = oval((0.15, 0.2, 0.2), 14, 8).move(*(end - side * 0.1 - way * 0.02))
bits.append(mark(hood, 0.5, lambda p: 0.5 + 0.5 * np.sin(p[:, 1] * 50) * np.sin(p[:, 2] * 40), 0, 0.05))
made['nautilus'] = bits

# A seahorse, facing +X, for the kelp.
line = smooth_path([(0.16, 0.86, 0), (0.05, 0.92, 0), (-0.05, 0.84, 0), (-0.05, 0.7, 0), (0.03, 0.52, 0), (0.05, 0.36, 0), (-0.03, 0.2, 0), (-0.08, 0.06, 0), (0.0, -0.05, 0), (0.09, 0.0, 0), (0.07, 0.08, 0), (0.02, 0.06, 0)], 0.022)
run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
r = np.interp(run / run[-1], [0, 0.05, 0.1, 0.2, 0.32, 0.45, 0.6, 0.8, 1], [0.045, 0.075, 0.066, 0.05, 0.105, 0.09, 0.045, 0.022, 0.006]) * (1 + 0.1 * (np.arange(len(run)) % 3 == 0))
s = tube(line, r, 9)
s.warp(lambda p: p * (1, 1, 0.8))
bits = [mark(s, lambda p: 0.5 + 0.35 * p[:, 1] + 0.1 * np.sin(p[:, 1] * 70), lambda p: ramp(p[:, 0], 0.03, 0.13) * (p[:, 1] < 0.75), lambda p: np.clip(0.75 - p[:, 1], 0, 1), 0.04)]
bits.append(mark(tube([(0.13, 0.85, 0), (0.25, 0.8, 0), (0.33, 0.765, 0), (0.345, 0.76, 0)], [0.045, 0.021, 0.023, 0.03], 8), 0.65, 0.2))
for e in (-1, 1):
    bits.append(mark(ball(0.024, 10, 6).move(0.13, 0.885, e * 0.05), 0.9, 0.6))
    bits.append(mark(ball(0.013, 8, 5).move(0.138, 0.887, e * 0.067), 0.02, 0))
for i in range(7):
    a = 0.4 + i * 0.36
    q = np.array([0.03 - math.sin(a) * 0.05, 0.93 + math.cos(a) * 0.035, 0]) if i < 4 else np.array([-0.12 + (i - 4) * 0.02, 0.86 - (i - 4) * 0.13, 0])
    d = np.array([-math.sin(a) * 0.6, math.cos(a), 0]) if i < 4 else np.array([-1, 0.25, 0])
    bits.append(mark(tube([q, q + d * 0.055], [0.014, 0.002], 5, caps=False), 0.7, 1, 0, 0.3))
k = np.linspace(0, 1, 8)
fin = np.stack([np.column_stack([-0.055 - e * 0.13 * np.sin(k * PI) ** 0.6 + 0.09 * (k - 0.5) ** 2 * 0, 0.42 + k * 0.24, 0 * k]) for e in (0, 0.5, 1)], 1)
fin[..., 0] += np.interp(fin[..., 1], [0.42, 0.54, 0.66], [-0.02, -0.02, -0.04])
bits += [mark(sheet(fin, fin[..., :2], flip=f), lambda p: 0.7 + 0.2 * np.sin(p[:, 1] * 120), 0.8, 0, 0.15, 0.5, 1) for f in (False, True)]
made['seahorse'] = bits

# Shade for all of them at once, each standing well clear of the next.
names = list(made)
whole = {n: join(b) for n, b in made.items()}
row = join([whole[n].copy().move(i * 6, 0, 0) for i, n in enumerate(names)])
sky = bake.open_sky(row, 0.22, 24)
first = 0
for n in names:
    s = whole[n]
    s.tint[..., 0] = np.clip(s.tint[..., 0], 0, 1) * (0.3 + 0.7 * sky[first:first + len(s)])
    first += len(s)
write_glb('public/models/growth.glb', whole)
for n in names:
    print('public/', n, len(whole[n]) * 2)
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    from grot.shape import rgb
    show = []
    for i, n in enumerate(names):
        s = whole[n].copy()
        v, second, glow = s.tint[..., :1], s.tint[..., 1:2], s.wear[..., None]
        s.tint = v * (rgb('#8a5a78') * (1 - second) + rgb('#e0a868') * second) * (1 - glow) + glow * rgb('#50e8e0')
        s.mat[:] = (0, 0.7, 1)
        show.append(s.move((i % 6) * 1.7, 0, (i // 6) * 1.9))
    stage.picture(f"{os.environ['GROTWORKS_LOOK']}/growth.png", show, (4.2, 5.2, 10.5), (4.2, 0.2, 2.0), 38, (1500, 950), 12)
