"""Timber for out of doors, where nothing is seen from as near as in a room and there is far more of it: cut from fewer pieces."""
import math
import numpy as np
from .hull import aged, fillers, rows, splits, upright
from .shape import IRON, WOOD, join, lathe, noise, sheet, smooth_path


def _ring(tall, wide, r, worn):
    """Round a squared timber, corners taken off: (y, z, wear) at each line along it."""
    h, w = tall / 2, wide / 2
    out = []
    for (y, z), (dy, dz), long in (((h, -w), (0, 1), wide), ((h, w), (-1, 0), tall), ((-h, w), (0, -1), wide), ((-h, -w), (1, 0), tall)):
        steps = [(r, 0.75), (r + worn, 0.05), (long - r - worn, 0.05), (long - r, 0.75)] if long > 0.09 else [(r, 0.55), (long - r, 0.55)]
        out += [(y + dy * k, z + dz * k, wear) for k, wear in steps]
    return np.array(out + out[:1])


def board(length, thick, wide, rng, radius=0.012, step=0.22, rough=0.004, bow=0.004, chips=0.35, wear_width=0.018, crooked=True):
    """`shape.board` for out of doors: the same timber, from a quarter as much."""
    if not crooked:
        rough = bow = chips = 0
    radius = min(radius, min(thick, wide) * 0.3)
    ring = _ring(thick, wide, radius, wear_width)
    n = max(2, int(length / max(step * 1.5, 0.12 if step < 0.15 else 0.3)) + 1)
    xs = np.linspace(-length / 2, length / 2, n)
    X, K = np.meshgrid(xs, np.arange(len(ring)), indexing='ij')
    Y, Z, W = ring[K, 0].copy(), ring[K, 1].copy(), ring[K, 2].copy()
    W[[0, -1]] = np.maximum(W[[0, -1]], 0.5)
    seed = int(rng.integers(1, 9999))
    if rough or chips:
        sy, sz = np.sign(Y), np.sign(Z)
        Z += rough * noise(X * 2.3 + sz * 4, seed)
        Y += rough * 0.7 * noise(X * 1.9 + sy * 3, seed + 7) + bow * (1 - (X / length * 2) ** 2)
        bite = np.clip(noise(X * 3.7 + sy * 7 + sz * 13, seed + 20) - (1 - chips), 0, 1)
        Y -= sy * bite * min(0.03, thick * 0.3) * (sy > 0)
        Z -= sz * bite * 0.02
    round_ = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(ring[:, :2], axis=0).T))])
    shift = rng.uniform(0, 50, 2)
    P = np.stack([X, Y, Z], -1)
    bits = [sheet(P, np.stack([X + shift[0], round_[K] + shift[1]], -1), W, flip=True)]
    # Sawn ends, as a fan of strips from top to bottom.
    for i, way in ((0, True), (-1, False)):
        loop = P[i, :-1]
        m = len(loop)
        half_ = m // 2
        a, b = loop[:half_], loop[::-1][:m - half_][:half_]
        bits.append(sheet(np.stack([a, b]), np.stack([a, b])[..., [1, 2]] + shift, np.full((2, half_), 0.35), flip=way))
    return join(bits)


def sweep(rng, path, tall, wide, colour, step=0.16, mat=WOOD, crooked=True):
    """A timber sawn to a curve in her middle plane, or any other: `path` is its middle line, `wide` across the curve's plane."""
    line = smooth_path(path, 0.04)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    s = board(run[-1], tall, wide, rng, step=step, rough=0.006, bow=0, chips=0.5, wear_width=0.03, radius=0.02, crooked=crooked)
    t = np.gradient(line, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    ends_ = line[-1] - line[0]
    middle = line[len(line) // 2] - (line[0] + line[-1]) / 2
    flat = np.cross(ends_, middle if np.linalg.norm(middle) > 0.02 else (0, 0, 1))
    flat = flat / np.linalg.norm(flat) if np.linalg.norm(flat) > 1e-6 else np.array((0, 0, 1.0))
    n = np.cross(flat, t)

    def bend(p):
        k = p[:, 0] + run[-1] / 2
        at, up, way = (np.column_stack([np.interp(k, run, f[:, i]) for i in range(3)]) for f in (line, n, t))
        over = np.where(k < 0, k, np.maximum(k - run[-1], 0))[:, None]
        return at + way * over + up * p[:, 1:2] + flat * p[:, 2:3]
    return s.warp(bend).paint(colour, mat, 0.08, rng)


def timber(rng, a, b, tall, wide, colour, mat=WOOD, vary=0.13):
    """A squared timber from one place to another."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    s = board(np.linalg.norm(d), tall, wide, rng, step=0.35, rough=0.007, chips=0.5, wear_width=0.026, radius=0.018)
    return s.turn('z', math.atan2(d[1], math.hypot(d[0], d[2]))).turn('y', math.atan2(-d[2], d[0])).move(*((a + b) / 2)).paint(colour, mat, vary, rng)


def rough_planks(rng, u0, u1, v0, v1, colour, lo=0.2, hi=0.38, long=(1.2, 3.0), nails=True, vary=0.34, lean=0.085):
    """A wall, facing +Z, of whatever boards there were."""
    out, last = [], ()
    edges = rows(rng, v0, v1, lo, hi)
    for a, b in zip(edges, edges[1:]):
        cuts = splits(rng, u0, u1, *long, last)
        last = cuts[1:-1]
        cuts = fillers(rng, cuts)
        for c, d in zip(cuts, cuts[1:]):
            wide, l = b - a - rng.uniform(0.008, 0.022), d - c - rng.uniform(0.006, 0.022)
            r, w = 0.012, 0.024
            ys = np.array([-wide / 2, -wide / 2, -wide / 2 + r, -wide / 2 + r + w, wide / 2 - r - w, wide / 2 - r, wide / 2, wide / 2])
            zs = np.array([-0.045, -r, 0, 0, 0, 0, -r, -0.045])
            ws = np.array([0, 0.6, 0.8, 0, 0, 0.8, 0.6, 0])
            xs = np.concatenate([[-l / 2, -l / 2, -l / 2 + r], np.linspace(-l / 2 + r + w, l / 2 - r - w, max(2, int(l / 0.42) + 1)), [l / 2 - r, l / 2, l / 2]])
            X, Y = np.meshgrid(xs, ys, indexing='ij')
            end = np.zeros(X.shape)
            end[[0, -1]], end[[1, -2]] = -0.045, -r
            Z = np.minimum(np.tile(zs, (len(xs), 1)), end)
            W = np.tile(ws, (len(xs), 1))
            W[[1, 2, -3, -2]] = np.maximum(W[[1, 2, -3, -2]], 0.6)
            seed = int(rng.integers(1, 9999))
            side = np.sign(Y)
            bite = np.clip(noise(X * 3.7 + side * 9, seed + 20) - 0.4, 0, 1) * (np.abs(Y) > wide / 2 - r - w - 0.001)
            Yd = Y + 0.011 * noise(X * 2.3 + side * 4, seed) - side * bite * 0.02 + 0.006 * noise(X * 0.8, seed + 5)
            Z = Z - bite * 0.018 + 0.006 * noise(X * 1.9 + side, seed + 7) - rng.uniform(0, lean) * (Y - 0) * 0.5
            Xd = X + np.clip(np.abs(X) / (l / 2) - 0.8, 0, 1) * 5 * 0.013 * noise(Y / wide * 2.8 + np.sign(X) * 4, seed + 11)
            shift = rng.uniform(0, 50, 2)
            s = sheet(np.stack([Xd, Yd, Z], -1), np.stack([X, Y], -1) + shift, W)
            s.turn('z', rng.uniform(-1, 1) * min(0.012, 0.012 / l)).move((c + d) / 2, (a + b) / 2, rng.uniform(-0.014, 0.012))
            out.append(aged(s.paint(colour, WOOD), rng, vary))
            if nails:
                for e in (c + 0.06, d - 0.06):
                    for y in (a + (b - a) * 0.27, a + (b - a) * 0.75):
                        q = rng.uniform(0.01, 0.015)
                        out.append(upright(lathe([(q, 0), (1e-4, q * 0.6)], 6, wear=[0, 0.5]).paint('#29262b', IRON)).move(e + rng.uniform(-0.02, 0.02), y + rng.uniform(-0.02, 0.02), 0.004))
    return join(out)
