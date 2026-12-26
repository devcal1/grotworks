"""
What is out there. Metres, Y up. Run with `hunter` or `giant`: each is a file in public/models.
The hunter faces +X with the tip of its nose at the origin, in pieces that the game moves: `trunk`, `skull` and `jaw`
(about the hinge of its mouth), and its left `frill` and `arm` (about where they join it; the right ones are mirrored).
The giant faces -Z, standing about the middle of its body: `giant`, and `eyes`, which shine. Its one long arm is in pieces that the
game moves, each running along +X from the joint it turns on: `upper`, `fore`, `palm` (about its middle, facing down) and a finger in
three, `near`, `mid` and `tip`, whose end shines.
Corners say other things than on built models:
  tint  how light the hide is, with shade in the creases; how much light comes through; how freely it trails
  wear  how much it is bone
See beast.ts and giant.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot.clay import F, ball, blend, chain, clay, limb, openness, surface
from grot.glb import write_glb
from grot.shape import Shape, join, noise, sheet, smooth_path, tube

PI = math.pi
rng = np.random.default_rng(14)
WHICH = sys.argv[sys.argv.index('--') + 1]
ramp = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
sided = lambda field: lambda p: field(np.column_stack([p[:, 0], p[:, 1], np.abs(p[:, 2])]).astype(F))


def hide(field, lo, hi, step, triangles, light=0.6, reaches=(0.05, 0.14, 0.32)):
    p, n, tris = surface(field, lo, hi, step, triangles)
    shade = np.clip(openness(field, p, n, reaches), 0, 1)
    v = np.broadcast_to(light(p) if callable(light) else light, len(p)) * (0.12 + 0.88 * shade ** 1.3) * (0.82 + 0.18 * n[:, 1])
    t = tris[:, [0, 1, 2, 2]]
    s = Shape(p[t].astype(float))
    s.tint = np.stack([np.clip(v, 0, 1), 0 * v, 0 * v], -1)[t]
    s.normals = lambda crease=42: None
    s.smooth = n[t]
    return s


def mark(s, light=0.5, thin=0.0, loose=0.0, bone=0.0):
    p = s.co.reshape(-1, 3)
    at = lambda v: np.broadcast_to(np.asarray(v(p) if callable(v) else v, float), len(p)).reshape(-1, 4)
    s.tint, s.wear = np.clip(np.stack([at(light), at(thin), at(loose)], -1), 0, 1), np.clip(at(bone), 0, 1).copy()
    return s


def whole(*parts):
    """Join, keeping the sculpted pieces' own normals."""
    flat = [q for p in parts for q in (p if isinstance(p, (list, tuple)) else [p])]
    out = join(flat)
    n = np.concatenate([q.smooth if hasattr(q, 'smooth') else q.normals() for q in flat])
    out.normals = lambda crease=42: n
    return out


def mirror(s):
    """The other side of something, across z = 0."""
    m = s.copy().scale(1, 1, -1)
    if hasattr(s, 'smooth'):
        m.smooth = (s.smooth * (1, 1, -1))[:, ::-1]
    return m


def both(grid, **marks):
    """A skin seen from either side."""
    return [mark(sheet(grid, grid[..., :2], flip=f), **marks) for f in (False, True)]


# --- the hunter ----------------------------------------------------------------------------------

SPINE = np.array([(-1.6, .10), (-2.6, .16), (-3.6, .22), (-4.8, .30), (-6.2, .24), (-8, .06), (-10, -.04), (-12, 0), (-14, .05), (-15.6, .08), (-16.8, .08)])
WIDE = np.array([(-1.6, .50), (-2.6, .60), (-3.6, .82), (-4.8, 1.02), (-6.2, .92), (-7.4, .76), (-8.8, .50), (-10.4, .42), (-12, .34), (-14, .20), (-15.6, .10), (-16.8, .04)])
DEEP = np.array([(-1.6, .55), (-2.6, .78), (-3.6, 1.10), (-4.8, 1.32), (-6.2, 1.18), (-7.4, .92), (-8.8, .62), (-10.4, .58), (-12, .52), (-14, .36), (-15.6, .20), (-16.8, .06)])
along = lambda table, x: np.interp(-x, -table[:, 0], table[:, 1])


def trunk(p):
    x, y, z = p.T
    w, h = along(WIDE, x), along(DEEP, x)
    mid = along(SPINE, x)
    v = (y - mid) / h
    # Narrow over the spine, slack below.
    w = w * (1 - 0.34 * ramp(v, 0.1, 1.0) - 0.12 * ramp(-v, 0.3, 1))
    k = np.sqrt((z / w) ** 2 + v ** 2)
    d = (k - 1) * np.minimum(w, h) * 0.86
    d = np.maximum(d, np.maximum(x + 1.7, -16.9 - x))
    side = ramp(np.abs(z) / w, 0.15, 0.6)
    # Starved: every rib shows, and the hollows between.
    ribs = np.cos((x + 0.34 * (y - mid) + 0.10 * np.sin(y * 3)) * 2 * PI / 0.56)
    d = d - 0.062 * np.sign(ribs) * np.abs(ribs) ** 0.7 * side * ramp(-x, 3.7, 4.6) * ramp(x, -8.3, -7.1) * ramp(v, -0.92, -0.45) * (1 - ramp(v, 0.45, 0.85))
    # The belly drawn up behind them, and the bones of the back.
    d = d + 0.16 * np.exp(-((x + 8.6) / 0.9) ** 2) * ramp(-v, -0.1, 0.8)
    d = d - 0.085 * np.cos(x * 2 * PI / 0.40) * ramp(v, 0.55, 1.0) * ramp(-x, 2.4, 3.4) * ramp(x, -15.5, -13)
    # Cords down the tail and folds round the neck.
    d = d - 0.03 * np.cos(np.arctan2(y - mid, np.abs(z)) * 7 + x * 0.5) * ramp(-x, 8.6, 10.5)
    d = d - 0.035 * np.sin((x + 0.3 * v) * 21) * ramp(-x, 2.0, 2.6) * ramp(x, -4.0, -3.3) * side
    # Slits that open and close behind the head.
    for g in range(4):
        slit = np.abs(x + 2.75 + g * 0.23 + 0.22 * v * v) / 0.05
        d = d + 0.10 * np.exp(-slit ** 2) * side * ramp(0.8 - np.abs(v + 0.1), 0, 0.4)
    # Blades of the shoulders and knobs of the hips.
    d = blend(d, ball((-4.35, .55, .60), (.62, .50, .26))(np.column_stack([x, y, np.abs(z)]).astype(F)), .22)
    d = blend(d, ball((-10.3, .30, .28), (.42, .30, .20))(np.column_stack([x, y, np.abs(z)]).astype(F)), .2)
    return d.astype(F)


# The sail along its back: long quills, and skin between them that has been torn for years.
def sail(from_x, to_x, count, tall, lean, seed, under=False, thin=0.75):
    xs = np.linspace(from_x, to_x, count)
    out, tips, feet = [], [], []
    for i, x in enumerate(xs):
        t = i / (count - 1)
        high = tall * math.sin(PI * (0.10 + 0.84 * t)) ** 0.8 * (0.78 + 0.3 * float(noise(i * 1.7, seed)))
        s = -1 if under else 1
        foot = np.array([x, along(SPINE, x) + s * along(DEEP, x) * 0.93, 0])
        tip = foot + np.array([-lean * high, s * high, 0.10 * float(noise(i * 2.3, seed + 4)) * high])
        line = np.stack([foot + (tip - foot) * k + np.array([-0.16 * high * k * k, 0, 0]) for k in np.linspace(0, 1, 9)])
        out.append(mark(tube(line, 0.036 * (1 - np.linspace(0, 1, 9)) ** 0.7 + 0.004, 6), 0.55, 0.1, lambda p, f=foot, h=high: 0.5 * np.abs(p[:, 1] - f[1]) / max(h, .1), 0.35))
        tips.append(line)
    for i in range(count - 1):
        a, b = tips[i], tips[i + 1]
        n = 11
        across = np.linspace(0, 1, n)
        # How far up the skin still reaches at each place between two quills.
        torn = 0.95 - 0.30 * np.sin(across * PI) ** 0.7 - 0.34 * np.clip(noise(across * 5 + i * 9.1, seed + 9), 0, 1) * np.sin(across * PI)
        grid = np.zeros((n, 9, 3))
        for j, u in enumerate(across):
            for k in range(9):
                e = k / 8 * torn[j] * 8
                q = lambda l: np.array([np.interp(e, np.arange(9), l[:, c]) for c in range(3)])
                grid[j, k] = q(a) * (1 - u) + q(b) * u + np.array([0, 0, 0.05 * math.sin(u * PI) * math.sin(k * 0.9 + i)])
        base = grid[:, :1].mean((0, 1))[1]
        out += both(grid, light=lambda p: 0.34 + 0.1 * noise(p[:, 0] * 9 + p[:, 1] * 3, seed), thin=thin, loose=lambda p, b=base, t=tall: 0.55 * np.clip(np.abs(p[:, 1] - b) / t, 0, 1))
    return out


def ribbon(start, way, long, wide, seed):
    """A rag of skin trailing behind."""
    k = np.linspace(0, 1, 22)
    start, way = np.array(start, float), np.array(way, float)
    line = start + way * (k * long)[:, None] + np.column_stack([0 * k, 0.22 * noise(k * 2.6, seed) * k * long * 0.35, 0.22 * noise(k * 2.2, seed + 3) * k * long * 0.35])
    half = wide * (1 - k) ** 0.6 * (0.75 + 0.35 * noise(k * 9, seed + 5)) + 0.004
    grid = np.stack([line + np.column_stack([0 * k, half * e, 0.1 * half * e]) for e in (-1, 0, 1)], 1)
    return both(grid, light=0.32, thin=0.8, loose=lambda p: 0.35 + 0.65 * np.clip((start[0] - p[:, 0]) / long, 0, 1))


made = {}
if WHICH == 'hunter':
    body = hide(lambda p: trunk(p), (-17.2, -1.9, -1.5), (-1.5, 2.0, 1.5), 0.042, 34000, light=lambda p: 0.62 - 0.12 * ramp(p[:, 1], 0.2, 1.2) + 0.2 * ramp(-p[:, 1], 0.3, 1.1))
    made['trunk'] = whole(
    body, sail(-3.3, -9.4, 13, 1.75, 0.75, 3), sail(-11.2, -16.5, 11, 1.25, 0.9, 11), sail(-11.8, -16.4, 9, 1.0, 1.0, 17, under=True),
    *[ribbon((-16.0 - 0.1 * i, 0.08 + 0.10 * (i - 2), 0.02 * (i % 3 - 1)), (-1, 0.10 * (i - 2), 0.05 * (i % 3 - 1)), 1.7 + (i * 7 % 5) * 0.45, 0.13, 30 + i) for i in range(5)],
    *[ribbon((-5.4 - 0.62 * i, along(SPINE, -5.4 - .62 * i) - along(DEEP, -5.4 - .62 * i) * 0.96, 0.12 * (i % 2 * 2 - 1)), (-0.85, -0.5, 0), 0.7 + (i * 3 % 4) * 0.3, 0.07, 50 + i) for i in range(6)])

# The mouth turns about this place. Everything below is measured from it.
HINGE = np.array([-2.35, -0.02, 0])
LONG = 2.6


def tooth(at, way, long, r):
    at, way = np.array(at, float), np.array(way, float) / np.linalg.norm(way)
    k = np.linspace(0, 1, 7)
    # Each curves back into the mouth.
    line = at + way * (k * long)[:, None] + np.column_stack([-0.13 * long * k ** 2, 0 * k, 0 * k])
    return mark(tube(line, r * (1 - k) ** 0.75 + 0.0015, 7), lambda p: 0.55 + 0.4 * np.clip(np.linalg.norm(p - at, axis=1) / long, 0, 1), 0, 0, 1)


edge = lambda u: 0.66 * (1 - 0.62 * u ** 1.5) * np.sqrt(np.clip(1 - np.clip((u - 0.86) / 0.17, 0, 1) ** 2, 0, 1)) + 0.02


def skull(p):
    x, y, z = p.T
    u = np.clip(x / LONG, -0.2, 1.02)
    roof = np.interp(u, [-.2, 0, .18, .34, .5, .7, .88, 1.0], [.70, .78, .82, .74, .50, .36, .33, .22])
    w = edge(np.clip(u, 0, 1.0)) * np.where(u < 0, 0.96, 1)
    # A long vault over an arched palate.
    k = np.sqrt((z / w) ** 2 + (np.maximum(y, 0) / roof) ** 2)
    d = (k - 1) * np.minimum(w, roof) * 0.8
    palate = 0.03 + 0.26 * np.clip(1 - (z / (w * 0.86)) ** 2, 0, 1) * ramp(u, 1.0, 0.75)
    d = np.maximum(d, palate - y)
    d = np.maximum(d, np.maximum(-0.34 - x, x - LONG - 0.02))
    q = np.column_stack([x, y, np.abs(z)]).astype(F)
    # Brows, cheekbones, and a ridge down the nose.
    d = blend(d, chain([(.25, .60, .50), (.72, .70, .47), (1.18, .56, .36), (1.55, .38, .27)], [.13, .13, .09, .04], .06)(q), .12)
    d = blend(d, chain([(-.25, .22, .60), (.40, .22, .67), (1.1, .16, .53), (1.7, .12, .42)], [.15, .12, .07, .04], .05)(q), .10)
    d = blend(d, chain([(.9, .56, 0), (1.6, .40, 0), (2.3, .33, 0)], [.10, .06, .07], .06)(q), .10)
    # Eyes long since sunk, pits in the snout that feel the water shake, and nostrils.
    d = -blend(-d, ball((.80, .43, .60), (.23, .15, .19))(q), .07)
    d = -blend(-d, ball((.12, .48, .62), (.20, .11, .16))(q), .08)
    for i in range(6):
        d = -blend(-d, ball((1.22 + i * .20, .20 + .022 * (i % 2), edge((1.22 + i * .20) / LONG) * .93), .048 - i * .003)(q), .03)
    d = -blend(-d, chain([(2.32, .29, .10), (2.50, .20, .17)], [.035, .045])(q), .03)
    d = d - 0.012 * noise(x * 7 + y * 5, 5) - 0.012 * noise(z * 9 + x * 3, 8)
    return d.astype(F)


def jaw(p):
    x, y, z = p.T
    long = LONG + 0.22
    u = np.clip(x / long, -0.1, 1.02)
    w = edge(np.clip(u, 0, 1)) * 1.02
    deep = np.interp(u, [-.1, 0, .2, .5, .8, 1.0], [.50, .56, .42, .27, .27, .20])
    k = np.sqrt((z / w) ** 2 + (np.minimum(y, 0) / deep) ** 2)
    d = (k - 1) * np.minimum(w, deep) * 0.8
    # Hollow down to the tongue.
    bed = -0.03 - 0.20 * np.clip(1 - (z / (w * 0.84)) ** 2, 0, 1) * ramp(u, 1.0, 0.8)
    d = np.maximum(d, y - bed)
    d = np.maximum(d, np.maximum(-0.22 - x, x - long - 0.02))
    q = np.column_stack([x, y, np.abs(z)]).astype(F)
    d = blend(d, chain([(-.15, .05, .58), (.2, -.10, .64), (1.0, -.13, .55), (2.0, -.12, .36)], [.17, .11, .07, .06], .05)(q), .09)
    d = blend(d, chain([(.3, -.21, 0), (1.2, -.17, 0), (1.75, -.13, 0)], [.13, .11, .04], .05)(q), .06)
    # Slack skin hung under it.
    d = blend(d, chain([(-.1, -.58, .10), (.5, -.60, .06), (1.2, -.40, 0)], [.16, .13, .06], .1)(q), .16)
    d = d - 0.02 * np.sin(z * 34) * ramp(-y, .22, .4) * ramp(1.9 - x, 0, .8) - 0.010 * noise(x * 8 + z * 4, 15)
    return d.astype(F)


def teeth(up, long_):
    out, side = [], 1 if up else -1
    count = 15 if up else 14
    for i in range(count):
        u = 0.20 + 0.76 * (i + (0 if up else 0.5)) / count
        for s in (-1, 1):
            luck = rng.random()
            size = (0.17 + 0.36 * luck ** 1.6) * (0.55 + 0.75 * u)
            x, z = u * long_, s * float(edge(np.array(u))) * 0.90
            out.append(tooth((x, 0.05 * side, z), (0.05 + 0.30 * u * rng.uniform(.3, 1.2), -side, s * rng.uniform(0.02, 0.30)), size, 0.026 + 0.018 * luck))
            if rng.random() < 0.55:
                out.append(tooth((x - 0.05, 0.05 * side, z * 0.80), (0, -side, -s * 0.15), size * 0.5, 0.018))
    for z, size in ((-.14, .50), (.13, .56), (0.0, .33)):
        out.append(tooth((long_ * 0.955, 0.05 * side, z), (0.28, -side, z * 0.7), size * (1 if up else 1.12), 0.036))
    return out


if WHICH == 'hunter':
    lens = []
    for s in (-1, 1):
        a, b = np.meshgrid(np.linspace(0, 2 * PI, 17), np.linspace(1e-3, PI / 2, 7), indexing='ij')
        grid = np.stack([.80 + .125 * np.sin(b) * np.cos(a), .43 + .095 * np.sin(b) * np.sin(a), s * (.505 + .075 * np.cos(b))], -1)
        # `wear` with `thin` says eye.
        lens.append(mark(sheet(grid, grid[..., :2], flip=s < 0), 1.0, 1.0, 0, 1.0))
    made['skull'] = whole(hide(skull, (-.6, -.2, -1.0), (2.9, 1.1, 1.0), 0.020, 17000, 0.66, (.03, .08, .2)), teeth(True, LONG), lens)
    made['jaw'] = whole(hide(jaw, (-.5, -1.0, -1.0), (3.1, .3, 1.0), 0.020, 11000, 0.62, (.03, .08, .2)), teeth(False, LONG + .22))


if WHICH == 'hunter':
    # What it listens with: a ragged fan either side of its head, on the left (-Z) here, folded back along the neck.
    RAYS = 9
    fan, lines = [], []
    for i in range(RAYS):
        t = i / (RAYS - 1)
        a = -1.12 + 2.35 * t
        high = 1.75 * (0.72 + 0.34 * math.sin(PI * (0.15 + 0.75 * t))) * (0.9 + 0.12 * float(noise(i * 3.1, 60)))
        k = np.linspace(0, 1, 13)
        out = np.column_stack([-0.62 * high * k - 0.12 * high * k ** 2, high * math.sin(a) * k, -high * 0.55 * math.cos(a) * (k - 0.25 * k ** 2)])
        lines.append(out + np.array([0, 0.16 * math.sin(a), 0]))
        fan.append(mark(tube(lines[-1], 0.034 * (1 - k) ** 0.6 + 0.004, 6), 0.55, 0.1, lambda p: 0.4 * np.clip(-p[:, 0] / 1.3, 0, 1) ** 2, 0.3))
    for i in range(RAYS - 1):
        n = 9
        grid = np.zeros((n, 13, 3))
        for j, u in enumerate(np.linspace(0, 1, n)):
            far = 0.98 - 0.15 * math.sin(u * PI) ** 0.8 - 0.30 * max(0, float(noise(u * 4 + i * 7.7, 71))) * math.sin(u * PI)
            for c in range(13):
                e = c * far
                at = lambda l: np.array([np.interp(e, np.arange(13), l[:, q]) for q in range(3)])
                grid[j, c] = at(lines[i]) * (1 - u) + at(lines[i + 1]) * u + np.array([0.07 * math.sin(u * PI) * c / 12, 0, 0])
        fan += both(grid, light=lambda p: 0.36 + 0.12 * noise(p[:, 1] * 11, 5), thin=0.85, loose=lambda p: 0.4 * np.clip(-p[:, 0] / 1.3, 0, 1) ** 2)
    made['frill'] = whole(fan)

    # Its left arm, from the shoulder: too long, with a hand that is nearly a goblin's, the size of a goblin.
    elbow, wrist = np.array([-1.25, -1.15, -0.75]), np.array([0.55, -1.95, -0.95])
    steps = [(limb((0, 0, 0), elbow, .27, .13), 0), (ball((-.55, -.42, -.38), (.34, .26, .20)), .2), (ball(elbow, (.17, .16, .15)), .08),
             (limb(elbow, wrist, .125, .075), .08), (ball(elbow * .62 + wrist * .38, (.30, .13, .13)), .14), (ball(wrist, (.12, .10, .13)), .06), (ball(wrist + (.24, -.05, -.02), (.26, .08, .20)), .1)]
    knuckles, tips, claws = [], [], []
    for i in range(5):
        t = i / 4 - 0.5
        root = wrist + np.array([0.38 - 0.16 * abs(t) * 2, -0.05, 0.36 * t - .02]) if i else wrist + np.array([0.08, -0.06, -0.20])
        way = np.array([1.0 - 0.5 * abs(t), -0.20 - 0.10 * abs(t), 1.15 * t])
        way /= np.linalg.norm(way)
        size = [0.85, 1.30, 1.50, 1.42, 1.10][i]
        bend = [root + way * size * f + np.array([0, h, 0]) for f, h in ((0, 0), (.36, .10), (.68, .02), (1.0, -.22))]
        steps.append((chain(bend, [.062, .050, .040, .024], .02), .04))
        steps += [(ball(bend[j], .066 - .008 * j), .03) for j in (1, 2)]
        fine = smooth_path(bend, size / 10)
        tips.append(np.stack([np.array([np.interp(k, np.linspace(0, 1, len(fine)), fine[:, c]) for c in range(3)]) for k in np.linspace(0, 1, 10)]))
        hook = bend[-1] - bend[-2]
        claws.append(tooth(bend[-1] - hook * 0.1, hook + np.array([0, -.10, 0]), 0.30, 0.026))
    webs = []
    free = lambda p: 0.8 * np.clip((p[:, 0] - wrist[0]) / 1.9, 0, 1)
    for i in range(4):
        n = 7
        grid = np.zeros((n, 10, 3))
        for j, u in enumerate(np.linspace(0, 1, n)):
            far = 0.84 - 0.26 * math.sin(u * PI) ** 0.8 - 0.22 * max(0, float(noise(u * 4 + i * 5.3, 81)))
            for c in range(10):
                at = lambda l: np.array([np.interp(c * far, np.arange(10), l[:, q]) for q in range(3)])
                grid[j, c] = at(tips[i]) * (1 - u) + at(tips[i + 1]) * u - np.array([0, 0.06 * math.sin(u * PI) * c / 9, 0])
        webs += both(grid, light=0.36, thin=0.85, loose=free)
    arm = hide(clay(*steps), (-1.7, -2.7, -2.2), (2.9, .5, .6), 0.024, 13000, 0.6, (.03, .08, .2))
    arm.tint[..., 2] = free(arm.co.reshape(-1, 3)).reshape(-1, 4)
    made['arm'] = whole(arm, webs, claws, ribbon(elbow + (0, -.05, 0), (-.9, -.3, -.1), 1.2, .10, 90))

# --- the giant -----------------------------------------------------------------------------------
# A back like a hill, on legs that could be taken for pillars of rock, until one follows them up.

if WHICH == 'giant':
    lumpy = lambda p, size, seed: noise(p[:, 0] / size + p[:, 2] / size * .6, seed) + noise(p[:, 1] / size - p[:, 2] / size * .5, seed + 7)
    shell = [(ball((0, 6, 6), (37, 15, 24)), 0), (ball((-12, 13, 10), (20, 11, 16)), 9), (ball((17, 10, 12), (18, 10, 15)), 9), (ball((3, -1, -12), (17, 11, 14)), 9), (ball((2, -5, -21), (10, 7.5, 8)), 6)]
    for x, h, r in ((-30, 9, 3), (-23, 13, 3.4), (-15, 17, 3.2), (-8, 14, 2.6), (-1, 19, 3.4), (7, 13, 2.8), (13, 18, 3.0), (21, 12, 3.4), (29, 9, 2.6)):
        base = 6 + 15 * math.sqrt(max(0.05, 1 - (x / 37) ** 2))
        shell.append((limb((x, base - 5, 8), (x * 1.12 + 1, base + h * .55, 11), r, r * .16), 3))
    LEGS = [(-24, 2, -6, -47, 34, -20, -60), (-30, 0, 6, -63, 27, 4, -84), (-24, 0, 18, -52, 38, 26, -66), (-12, -3, -12, -22, 9, -34, -30),
            (22, 2, -6, 41, 38, -18, 55), (30, 0, 8, 66, 24, 2, 80), (25, 0, 18, 50, 33, 28, 71), (13, -3, -12, 27, 6, -36, 33)]
    for i, (hx, hy, hz, kx, ky, kz, fx) in enumerate(LEGS):
        down = [(hx, hy, hz), (kx, ky, kz), ((kx * .4 + fx * .6), ky * .4 - 50, kz * 1.05), (fx, -165, kz * 1.1)]
        shell.append((chain(down, [5.6, 3.6, 3.3, 2.2], 2.5), 4))
        shell.append((ball((kx, ky + .6, kz), (4.8, 4.2, 4.4)), 2))
    rough = clay(*shell)
    giant = lambda p: (rough(p) - 0.75 * lumpy(p, 5.2, 3) - 0.4 * lumpy(p, 2.1, 9)).astype(F)
    stone = hide(giant, (-96, -166, -46), (94, 48, 44), 0.8, 26000, 0.6, (1.5, 4, 9))
    # Feelers hang from under its face, down out of sight.
    strings = []
    for i in range(17):
        x = -13 + i * 1.8 + rng.uniform(-.6, .6)
        top = np.array([x + 2, -8 - 2.5 * math.cos((x - 0) / 13), -22 + abs(x) * .45])
        drop = rng.uniform(26, 74)
        k = np.linspace(0, 1, 26)
        line = top + np.column_stack([1.7 * noise(k * 3.1, 100 + i) * k * 2 + x * .14 * k, -drop * k, 1.4 * noise(k * 2.6, 140 + i) * k * 2])
        strings.append(mark(tube(line, (0.62 + .5 * rng.random()) * (1 - k) ** .7 + .10, 7), 0.4, 0, lambda p, t=top[1]: np.clip((t - p[:, 1]) / 74, 0, 1)))
    made['giant'] = whole(stone, strings)
    # In a row, all much of a size, as windows are. `turn` puts out each in its time.
    eyes = []
    for i, (x, y, r) in enumerate(((-7.4, -2.6, 1.0), (-4.3, -1.6, 1.25), (-0.6, -1.2, 1.35), (3.4, -1.1, 1.4), (7.2, -1.8, 1.25), (10.6, -3.0, 1.0), (1.4, -4.9, .55), (4.9, -5.4, .5))):
        z = -32.0
        # Set on the skin, wherever that is.
        probe = np.column_stack([np.full(500, x), np.full(500, y), np.linspace(-45, 0, 500)]).astype(F)
        z = float(probe[np.argmax(giant(probe) < 0), 2])
        s = tube([(x, y, z - .5), (x, y, z - .1), (x, y, z + 1.2)], [r * .72, r, r], 18)
        eyes.append(mark(s, 1.0, 1.0, i / 8, 0))
    made['eyes'] = whole(eyes)

    # The arm. Bone and stone under a loose hide, thick at the joints, with something growing on it that trails.
    def member(points, radii, step, triangles, seed, size, rough, extra=()):
        core = clay((chain(points, radii, radii[0] * .5), 0), *extra)
        ridge = lambda p: core(p) - rough * noise(p[:, 0] / size + p[:, 1] / size * .5, seed) - rough * .6 * noise(p[:, 2] / size * 1.7 + p[:, 0] / size * .4, seed + 5)
        lo, hi = np.min(points, 0) - max(radii) * 1.6 - rough * 2, np.max(points, 0) + max(radii) * 1.6 + rough * 2
        return hide(lambda p: ridge(p).astype(F), tuple(lo), tuple(hi), step, triangles, 0.62, (rough, rough * 3, rough * 7))

    def weed(points, radii, many, long, seed):
        out, pts = [], np.array(points, float)
        far = np.linspace(0, 1, len(pts))
        for i in range(many):
            t = (i + .5 + rng.uniform(-.3, .3)) / many
            at = np.array([np.interp(t, far, pts[:, c]) for c in range(3)])
            r = np.interp(t, far, radii)
            side = rng.uniform(-.8, .8)
            top = at + np.array([0, -r * .8 * math.cos(side), r * .9 * math.sin(side)])
            k = np.linspace(0, 1, 12)
            drop = long * rng.uniform(.4, 1)
            line = top + np.column_stack([.12 * drop * noise(k * 2.4, seed + i) * k, -drop * k, .12 * drop * noise(k * 2.1, seed + 60 + i) * k])
            out.append(mark(tube(line, long * .022 * (1 - k) ** .7 + long * .003, 5), 0.42, 0, lambda p, t=top[1], d=drop: np.clip((t - p[:, 1]) / d, 0, 1)))
        return out

    # It is LONG metres from the shoulder to the elbow and as far again to the wrist. See giant.ts.
    LONG = 70
    line, size = [(0, 0, 0), (18, 1.6, 0), (44, .8, 0), (LONG, 0, 0)], [4.6, 3.5, 2.7, 3.2]
    made['upper'] = whole(member(line, size, 0.5, 9000, 31, 5, .5), weed(line, size, 11, 13, 200))
    line, size = [(0, 0, 0), (12, 1.0, 0), (42, .5, 0), (LONG, 0, 0)], [3.2, 2.9, 1.7, 1.5]
    made['fore'] = whole(member(line, size, 0.42, 9000, 41, 4, .4), weed(line, size, 13, 9, 300))
    # A broad hand with the knuckles standing out of its back.
    parts = [(ball((-.2, 0, 0), (3.1, .95, 2.7)), 0), (limb((-4.4, .1, 0), (-1.6, .1, 0), 1.25, 1.5), 1.2)]
    for z in (-2.1, -.7, .7, 2.1):
        parts += [(limb((-1.6, .5, z * .6), (2.5, .45, z), .5, .62), .5), (ball((2.5, .5, z), .74), .3)]
    parts.append((limb((-1.4, 0, 1.6), (-.4, -.1, 3.2), .8, .72), .6))
    field = clay(*parts)
    lump = lambda p: (field(p) - .10 * noise(p[:, 0] * 1.3 + p[:, 2] * .8, 51) - .06 * noise(p[:, 2] * 2.6 - p[:, 0], 57)).astype(F)
    made['palm'] = whole(hide(lump, (-6.2, -2.2, -4.2), (4, 2.2, 4.8), 0.1, 9000, 0.62, (.12, .35, .8)), weed([(-3, 0, 0), (2, 0, 0)], [1, .8], 7, 3.2, 400))
    # Fingers: knuckle, bone, knuckle.
    for name, long, a, b in (('near', 4.6, .66, .52), ('mid', 4.0, .56, .42)):
        made[name] = whole(member([(0, 0, 0), (long * .5, .1, 0), (long, 0, 0)], [a, a * .66, b], 0.075, 3000, 61, .9, .05), weed([(0, 0, 0), (long, 0, 0)], [a * .8, b * .8], 3, 1.8, 500))
    last = member([(0, 0, 0), (1.6, .06, 0), (3.0, -.25, 0), (3.7, -.62, 0)], [.46, .33, .30, .20], 0.05, 3000, 71, .8, .035)
    pad = tube([(2.95, -.62, 0), (3.02, -.55, 0), (3.1, -.3, 0)], [.10, .22, .26], 12)
    made['tip'] = whole(last, mark(pad, 1.0, 1.0, 0, 0))

write_glb(f'public/models/{WHICH}.glb', made)
for n, s in made.items():
    print('public/', n, len(s), np.round(s.co.reshape(-1, 3).min(0), 1), np.round(s.co.reshape(-1, 3).max(0), 1))
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage
    from grot.shape import rgb

    def look(s):
        s = s.copy()
        v, thin, bone = s.tint[..., :1], s.tint[..., 1:2], s.wear[..., None]
        s.tint = v * (rgb('#6f6a78') * (1 - bone) + rgb('#e8dcb8') * bone) * (1 - .3 * thin)
        s.mat[:] = (0, 0.55, 1)
        return s
    folder = os.environ['GROTWORKS_LOOK']
    if WHICH == 'hunter':
        head = [look(made['skull']).turn('z', .22).move(*HINGE), look(made['jaw']).turn('z', -.38).move(*HINGE)]
        shoulder, neck = np.array([-4.5, -.55, -.62]), np.array([-2.55, .1, -.52])
        frill, arm_ = look(made['frill']).turn('y', .5).move(*neck), look(made['arm']).move(*shoulder)
        show = [look(made['trunk']), *head, frill, mirror(frill), arm_, mirror(arm_)]
        stage.picture(f'{folder}/hunter-side.png', show, (-7.5, 1.5, -19), (-8, -.3, 0), 34, (1600, 620), 16)
        stage.picture(f'{folder}/hunter-face.png', show, (6.2, .9, -4.0), (-2, -.2, 0), 40, (1100, 850), 16)
    else:
        lamps = [('AREA', (0, 20, 160), (.4, .8, .8), 900000, 160, (0, 0, 0)), ('AREA', (-90, 90, -120), (.6, .6, 1), 300000, 60, (0, 0, 0))]
        def posed(curl, spread=.12):
            out = [look(made['palm'])]
            for i, z in enumerate((-2.1, -.7, .7, 2.1, 3.2)):
                at, turn = np.array([2.5, .4, z] if i < 4 else [-.4, -.1, z], float), 0
                yaw = -(z / 2.1) * spread if i < 4 else -.95
                for name, long in (('near', 4.6), ('mid', 4.0), ('tip', 0)):
                    turn -= curl
                    out.append(look(made[name]).turn('z', turn).turn('y', yaw).move(*at))
                    at = at + np.array([math.cos(turn) * math.cos(yaw), math.sin(turn), -math.cos(turn) * math.sin(yaw)]) * long
            return out
        close = [('AREA', (4, 14, -14), (1, .9, .8), 9000, 9, (3, 0, 0)), ('AREA', (-12, 6, 14), (.4, .7, 1), 5000, 9, (3, 0, 0))]
        stage.picture(f'{folder}/giant-hand.png', posed(.22), (13, 9, -21), (4, -1, 0), 34, (1300, 850), 16, close)
        stage.picture(f'{folder}/giant-fist.png', posed(.75), (13, 9, -21), (3, -2, 0), 34, (1300, 850), 16, close)
        stage.picture(f'{folder}/giant-arm.png', [look(made['upper']), look(made['fore']).move(70, 0, 0)], (70, 25, -150), (70, -3, 0), 50, (1500, 600), 16, [('AREA', (70, 60, -80), (1, .9, .8), 400000, 60, (70, 0, 0))])
        stage.picture(f'{folder}/giant.png', [look(made['giant']), look(made['eyes'])], (0, -25, -120), (0, -10, 0), 32, (1500, 850), 16, lamps)
