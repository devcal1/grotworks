"""Living things made of several sculpted surfaces, each with a colour of its own. Sculpted facing -Z and turned to face +X."""
import numpy as np
from .clay import openness, sharpness, surface
from .shape import Shape, noise, rgb


class Piece:
    """Several sculpted surfaces that move as one. Shadow in the creases is painted in, from all of them together."""

    def __init__(self):
        self.made, self.fields = [], []

    def add(self, field, box, step, triangles, colour, rough=.85, metal=0., wear=1., thin=0.):
        self.fields.append(field)
        self.made.append((field, box, step, triangles, colour, rough, metal, wear, thin))
        return self

    def shape(self, about=(0, 0, 0)):
        whole = lambda p: np.minimum.reduce([f(p) for f in self.fields])
        co, normal, tint, worn, mat = [], [], [], [], []
        for field, box, step, triangles, colour, rough, metal, wear, thin in self.made:
            p, n, tris = surface(field, *box, step * 1.2, int(triangles * .5))
            open_ = np.clip(openness(whole, p, n), 0, 1)
            c = np.tile(rgb(colour), (len(p), 1)) if isinstance(colour, str) else colour(p, n)
            c = c * (1 + .18 * n[:, 1:2]) * (1 - (1 - open_)[:, None] * [.60, .70, .56])
            w = np.clip((sharpness(field, p, n) - .45) * 1.6, 0, 1) * wear * open_
            m = np.tile([metal, rough, thin, 0], (len(p), 1))
            # Three corners, the last of them twice, make a quad that the model writer turns back into a triangle.
            t = tris[:, [0, 1, 2, 2]]
            for out, data in ((co, p), (normal, n), (tint, c), (worn, w), (mat, m)):
                out.append(data[t])
        s = Shape(np.concatenate(co) - np.asarray(about, float))
        n = np.concatenate(normal)
        turn = lambda q: np.stack([-q[..., 2], q[..., 1], q[..., 0]], -1)
        s.co, n = turn(s.co), turn(n)
        s.tint, s.wear, s.mat = np.concatenate(tint), np.concatenate(worn), np.concatenate(mat)[:, 0, :3]
        s.normals = lambda crease=42: n
        return s


def painted(base, *spots):
    """A colour with others laid softly over it: (colour, where, reach, amount)."""
    def f(p, n):
        c = np.tile(rgb(base), (len(p), 1)) * (1 + .10 * noise(p[:, 0] * 23 + p[:, 1] * 31 + p[:, 2] * 19, 3))[:, None]
        for colour, at, reach, amount in spots:
            q = np.column_stack([np.abs(p[:, 0]), p[:, 1:]])
            k = np.exp(-(np.linalg.norm(q - at, axis=1) / reach) ** 2)[:, None] * amount
            c = c + (rgb(colour) - c) * k
        return c
    return f
