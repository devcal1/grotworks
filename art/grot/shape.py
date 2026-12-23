"""
Shapes made of quads, in game coordinates: metres, Y up, the same axes the game uses.

Every quad corner carries what the painted shader needs:
  uv     metres along the grain (u) and across it (v), never normalised
  tint   base colour, linear RGB
  wear   1 on edges that hands and boots have rubbed, 0 on flat faces
and every quad carries mat = (metal, roughness, brush), where brush is 0 for long wood-grain
strokes and 1 for short round ones. `part` keeps separate objects from being smoothed together;
`island` groups quads that share one continuous stretch of uv.
"""
import math
import numpy as np

WOOD = (0.0, 0.8, 0.0)
IRON = (0.85, 0.5, 1.0)
BRASS = (0.9, 0.35, 1.0)
COPPER = (0.9, 0.4, 1.0)
ROPE = (0.0, 0.95, 1.0)
CLOTH = (0.0, 0.95, 1.0)
CLAY = (0.0, 0.7, 1.0)

_next = [0]


def _fresh():
    _next[0] += 1
    return _next[0]


def rgb(hex_colour):
    """'#rrggbb' to linear RGB."""
    c = np.array([int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def noise(x, seed=0, octaves=2):
    """Smooth 1D noise in about -1..1, for wobbling anything. x may be an array."""
    x = np.asarray(x, float)
    total, size = np.zeros_like(x), 1.0
    for o in range(octaves):
        i = np.floor(x).astype(int)
        f = x - i
        f = f * f * (3 - 2 * f)
        h = lambda n: np.modf(np.abs(np.sin((n + seed * 57.31 + o * 131.7) * 12.9898) * 43758.5453))[0] * 2 - 1
        total += (h(i) * (1 - f) + h(i + 1) * f) * size
        x, size = x * 2.03 + 17.2, size * 0.5
    return total


class Shape:
    FIELDS = ('co', 'uv', 'tint', 'wear', 'mat', 'part', 'island')

    def __init__(self, co=None, uv=None, wear=None):
        n = 0 if co is None else len(co)
        self.co = np.zeros((0, 4, 3)) if co is None else np.asarray(co, float)
        self.uv = np.zeros((n, 4, 2)) if uv is None else np.asarray(uv, float)
        self.wear = np.zeros((n, 4)) if wear is None else np.asarray(wear, float)
        self.tint = np.ones((n, 4, 3)) * 0.5
        self.mat = np.tile(np.array(WOOD), (n, 1))
        self.part = np.full(n, _fresh())
        self.island = np.full(n, _fresh())

    def __len__(self):
        return len(self.co)

    def copy(self):
        """A separate object: gets its own part and islands."""
        s = Shape()
        for f in self.FIELDS:
            setattr(s, f, getattr(self, f).copy())
        for f in ('part', 'island'):
            old, index = np.unique(getattr(s, f), return_inverse=True)
            setattr(s, f, np.array([_fresh() for _ in old], dtype=int)[index] if len(old) else index)
        return s

    def weld(self):
        """Treat everything here as one object, so touching faces shade smoothly together."""
        self.part[:] = _fresh()
        return self

    # --- placing. Each changes the shape and returns it, so calls chain. ---
    def move(self, x=0, y=0, z=0):
        self.co = self.co + np.array([x, y, z])
        return self

    def scale(self, x, y=None, z=None):
        self.co = self.co * np.array([x, x if y is None else y, x if z is None else z])
        if x * (x if y is None else y) * (x if z is None else z) < 0:
            for f in ('co', 'uv', 'tint', 'wear'):
                setattr(self, f, getattr(self, f)[:, ::-1])
        return self

    def turn(self, axis, angle, about=(0, 0, 0)):
        """Rotate about 'x', 'y', 'z' or any vector, in radians, right-handed."""
        a = {'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis] if isinstance(axis, str) else axis
        a = np.array(a, float) / np.linalg.norm(a)
        k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
        m = np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k
        about = np.array(about, float)
        self.co = (self.co - about) @ m.T + about
        return self

    def warp(self, fn):
        """fn takes and returns an (N, 3) array of points."""
        self.co = np.asarray(fn(self.co.reshape(-1, 3).copy())).reshape(-1, 4, 3)
        return self

    def paint(self, colour, mat=None, vary=0.0, rng=None):
        """Colour as '#hex' or linear RGB. `vary` brightens or darkens the whole piece at random."""
        c = rgb(colour) if isinstance(colour, str) else np.asarray(colour, float)
        if vary and rng is not None:
            c = c * (1 + rng.uniform(-vary, vary)) * (1 + rng.uniform(-vary, vary, 3) * 0.2)
        self.tint[:] = c
        if mat is not None:
            self.mat[:] = mat
        return self

    def shade(self, fn):
        """Multiply tint by fn(points) -> (N,) or (N, 3)."""
        k = np.asarray(fn(self.co.reshape(-1, 3)))
        self.tint = self.tint * (k.reshape(-1, 4, 1) if k.ndim == 1 else k.reshape(-1, 4, 3))
        return self

    def keep(self, mask):
        """Drop quads where mask (one per quad) is False, such as backs nobody can see."""
        for f in self.FIELDS:
            setattr(self, f, getattr(self, f)[mask])
        return self

    @property
    def centres(self):
        return self.co.mean(1)

    @property
    def flat_normals(self):
        n = np.cross(self.co[:, 2] - self.co[:, 0], self.co[:, 3] - self.co[:, 1])
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def normals(self, crease=42):
        """Smooth corner normals, kept sharp across edges bent more than `crease` degrees."""
        face = np.cross(self.co[:, 2] - self.co[:, 0], self.co[:, 3] - self.co[:, 1])
        unit = self.flat_normals
        n = len(self)
        key = np.column_stack([np.repeat(self.part, 4), np.round(self.co.reshape(-1, 3) * 2e4).astype(np.int64)])
        _, group = np.unique(key, axis=0, return_inverse=True)
        group = group.ravel()
        order = np.argsort(group, kind='stable')
        counts = np.bincount(group)
        starts = np.concatenate([[0], np.cumsum(counts)[:-1]])
        out = np.zeros((n * 4, 3))
        limit = math.cos(math.radians(crease))
        for size in np.unique(counts):
            corners = order[starts[counts == size][:, None] + np.arange(size)]
            u, w = unit[corners // 4], face[corners // 4]
            near = np.einsum('gik,gjk->gij', u, u) > limit
            near |= np.eye(size, dtype=bool)
            out[corners.ravel()] = np.einsum('gij,gjk->gik', near.astype(float), w).reshape(-1, 3)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
        return out.reshape(n, 4, 3)


def join(*shapes):
    """Put shapes (or lists of them) together, still as separate parts."""
    flat = []
    for s in shapes:
        flat.extend(s if isinstance(s, (list, tuple)) else [s])
    out = Shape()
    if flat:
        for f in Shape.FIELDS:
            setattr(out, f, np.concatenate([getattr(s, f) for s in flat]))
    return out


# --- building blocks ---------------------------------------------------------------------------

def sheet(points, uv, wear=None, flip=False):
    """
    A surface from an (M, N, 3) grid of points with (M, N, 2) uv and (M, N) wear. It faces
    d(first index) x d(second index); `flip` turns it over.
    """
    P, uv = np.asarray(points, float), np.asarray(uv, float)
    wear = np.zeros(P.shape[:2]) if wear is None else np.broadcast_to(wear, P.shape[:2])
    quads = lambda a: np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], 2).reshape(-1, 4, *a.shape[2:])
    s = Shape(quads(P), quads(uv), quads(wear))
    if flip:
        for f in ('co', 'uv', 'wear'):
            setattr(s, f, getattr(s, f)[:, ::-1])
    return s


def _lines(half, radius, wear_width, step):
    """Grid lines across one side of a box: tight at the rounded edges, spaced by `step` between."""
    inner = half - radius
    band = min(wear_width, inner * 0.5)
    middle = np.linspace(-inner + band, inner - band, max(2, int(math.ceil(2 * (inner - band) / step)) + 1))
    edge = [half, half - radius * 0.35]
    return np.concatenate([[-e for e in edge], [-inner], middle, [inner], edge[::-1]])


def board(length, thick, wide, rng, radius=0.012, step=0.22, rough=0.004, bow=0.004, chips=0.35, wear_width=0.018):
    """
    A hand-cut timber centred on the origin: length along X, thickness along Y, width along Z.
    `rough` wobbles its edges, `bow` bends it, and `chips` (0..1) is how often edges are gouged.
    """
    half = np.array([length, thick, wide]) / 2
    radius = min(radius, half.min() * 0.6)
    lines = [_lines(half[0], radius, wear_width, step), _lines(half[1], radius, wear_width, 1), _lines(half[2], radius, wear_width, 0.12)]
    seed = int(rng.integers(1, 9999))
    shift = rng.uniform(0, 50, 2)
    out = []
    for axis in range(3):
        a, b = [i for i in range(3) if i != axis]
        for side in (-1, 1):
            A, B = np.meshgrid(lines[a], lines[b], indexing='ij')
            P = np.zeros((*A.shape, 3))
            P[..., a], P[..., b], P[..., axis] = A, B, side * half[axis]
            inner = np.clip(P, -(half - radius), half - radius)
            d = P - inner
            P = inner + d / np.maximum(np.linalg.norm(d, axis=-1, keepdims=True), 1e-9) * radius
            near = np.minimum(half[a] - np.abs(A), half[b] - np.abs(B))
            wear = np.clip(1 - (near - radius * 0.5) / wear_width, 0, 1)
            # Grain runs along X on every face except the sawn ends.
            u, v = (A, B) if axis != 0 else (B, A)
            uv = np.stack([u + shift[0] + axis * 3.1 + side, v + shift[1] + axis * 1.7 + side * 0.6], -1)
            # d(a) x d(b) is +axis for axes 0 and 2, and -axis for axis 1.
            out.append(sheet(P, uv, wear, flip=(side > 0) == (axis == 1)))
    s = join(out).weld()

    def crook(p):
        x, y, z = p.T
        sz, sy = z / half[2], y / half[1]
        # Each long edge wanders on its own.
        z = z + rough * (noise(x * 2.3 + 5, seed + (0)) * (sz > 0) * sz - noise(x * 2.3 + 9, seed + 3) * (sz < 0) * sz)
        y = y + rough * 0.6 * noise(x * 1.9 + sz * 0.7, seed + 7) * sy
        # Gouges bite into the long edges.
        for k, (ez, ey) in enumerate(((1, 1), (1, -1), (-1, 1), (-1, -1))):
            on = np.clip((sz * ez - 0.6) / 0.4, 0, 1) * np.clip((sy * ey - 0.2) / 0.8, 0, 1)
            bite = np.clip(noise(x * 3.7 + 31, seed + 20 + k) - (1 - chips), 0, 1) * on
            y, z = y - ey * bite * min(0.03, half[1] * 0.6), z - ez * bite * 0.02
        # Sawn ends are never square.
        x = x + np.clip(np.abs(x) / half[0] - 0.8, 0, 1) * 5 * rough * 1.6 * noise(sz * 1.4 + np.sign(x) * 4, seed + 11)
        t = x / half[0]
        y = y + bow * (1 - t * t) * (1 if seed % 2 else -1)
        z = z + bow * noise(t * 0.8, seed + 13)
        return np.column_stack([x, y, z])
    return s.warp(crook)


def _bends(points):
    """How sharply a 2D or 3D line turns at each point, 0..1. Convex or concave alike."""
    p = np.asarray(points, float)
    d = np.diff(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    bend = np.zeros(len(p))
    bend[1:-1] = np.clip((1 - (d[:-1] * d[1:]).sum(1)) * 1.6, 0, 1)
    return bend


def lathe(profile, segments=24, wear=None, arc=(0, 2 * math.pi)):
    """
    Spin (radius, height) points about Y. List the profile from bottom to top along the outside
    (then back down the inside for open vessels). Corners in the profile become worn edges.
    For crisp corners add points close to each side of them.
    """
    p = np.asarray(profile, float)
    wear = _bends(p) if wear is None else np.asarray(wear, float)
    a = np.linspace(*arc, segments + 1)
    P = np.stack([np.outer(np.cos(a), p[:, 0]), np.tile(p[:, 1], (len(a), 1)), -np.outer(np.sin(a), p[:, 0])], -1)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    A, V = np.meshgrid(a * max(p[:, 0].mean(), 0.01), run, indexing='ij')
    return sheet(P, np.stack([A, V], -1), np.tile(wear, (len(a), 1)))


def _frames(path):
    """Tangents and two steady perpendiculars along a 3D line."""
    p = np.asarray(path, float)
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    n = np.cross(t[0], (0, 1, 0) if abs(t[0][1]) < 0.9 else (1, 0, 0))
    ns = []
    for d in t:
        n = n - d * (n @ d)
        n = n / np.linalg.norm(n)
        ns.append(n)
    ns = np.array(ns)
    return t, ns, np.cross(t, ns)


def tube(path, radius, sides=10, wear=0.0, caps=True):
    """A round bar or pipe along a 3D line. `radius` may be one number or one per point."""
    p = np.asarray(path, float)
    r = np.broadcast_to(radius, len(p)).astype(float)
    wear = np.broadcast_to(wear, len(p)).astype(float)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    _, n, b = _frames(p)
    if caps:
        p, n, b = (np.concatenate([x[:1], x, x[-1:]]) for x in (p, n, b))
        r = np.concatenate([[1e-4], r, [1e-4]])
        run = np.concatenate([[-r[1]], run, [run[-1] + r[-2]]])
        wear = np.concatenate([[0], wear, [0]])
    a = np.linspace(0, 2 * math.pi, sides + 1)
    P = p[:, None] + (n[:, None] * np.cos(a)[None, :, None] + b[:, None] * np.sin(a)[None, :, None]) * r[:, None, None]
    U, V = np.meshgrid(run, a * r.max(), indexing='ij')
    return sheet(P, np.stack([U, V], -1), np.tile(wear[:, None], (1, sides + 1)), flip=True)


def smooth_path(points, step=0.03, closed=False):
    """A curve through the given points, resampled about every `step` metres."""
    p = np.asarray(points, float)
    q = np.concatenate([p[-1:], p, p[:2]]) if closed else np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    out = []
    for i in range(len(q) - 3):
        a, b, c, d = q[i:i + 4]
        t = np.linspace(0, 1, 12, endpoint=False)[:, None]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    dense = np.concatenate(out + [q[-2:-1]])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(dense, axis=0), axis=1))])
    s = np.linspace(0, run[-1], max(2, int(run[-1] / step) + 1))
    return np.column_stack([np.interp(s, run, dense[:, k]) for k in range(3)])


def rope(points, radius=0.018, colour='#a58a5c', closed=False, strands=3, twist=None, step=1.1):
    """A twisted rope through the given points. The strands are real geometry. `step` is in radii."""
    path = smooth_path(points, step=radius * step, closed=closed)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    _, n, b = _frames(path)
    thick = np.full(len(path), radius)
    if not closed:
        path, n, b = (np.concatenate([x[:1], x, x[-1:]]) for x in (path, n, b))
        run, thick = np.concatenate([run[:1], run, run[-1:]]), np.concatenate([[1e-4], thick, [1e-4]])
    # Rows of points spiral with the strands, so ridges stay crisp with few quads.
    # This handedness puts each quad's fold along its short diagonal, which keeps it smooth.
    a = np.linspace(0, 2 * math.pi, strands * 4 + 1)
    spin = a[None] + run[:, None] / (twist or radius * 9) * 2 * math.pi
    lobe = np.tile(np.abs(np.cos(a * strands / 2)), (len(path), 1))
    r = thick[:, None] * (0.72 + 0.34 * lobe ** 0.7)
    P = path[:, None] + (n[:, None] * np.cos(spin)[..., None] + b[:, None] * np.sin(spin)[..., None]) * r[..., None]
    U, V = np.meshgrid(run, a * radius, indexing='ij')
    s = sheet(P, np.stack([U, V], -1), np.clip(lobe - 0.55, 0, 1), flip=True).paint(colour, ROPE)
    groove = (0.45 + 0.55 * lobe)[..., None]
    q = np.stack([groove[:-1, :-1], groove[1:, :-1], groove[1:, 1:], groove[:-1, 1:]], 2).reshape(-1, 4, 1)[:, ::-1]
    s.tint = s.tint * q
    return s


def prism(outline, thick, bevel=0.004, wear=0.8):
    """
    A flat plate cut to a convex-ish (x, y) outline, listed anticlockwise, facing +Z with its
    back at z = 0. For iron straps, brackets and knees. It must be star-shaped about its middle.
    """
    p = np.asarray(outline, float)
    mid = p.mean(0)
    loop = np.concatenate([p, p[:1]])
    inward = mid - loop
    inward /= np.maximum(np.linalg.norm(inward, axis=1, keepdims=True), 1e-9)
    small = loop + inward * bevel
    smaller = loop + inward * min(bevel * 4, np.linalg.norm(p - mid, axis=1).min() * 0.5)
    ring = lambda q, z: np.column_stack([q, np.full(len(q), z)])
    rows = [ring(loop, 0), ring(loop, thick - bevel), ring(small, thick), ring(smaller, thick), ring(np.tile(mid, (len(loop), 1)), thick)]
    P = np.stack(rows, 1)
    uv = P[..., :2].copy()
    uv[:, 0] += (loop - mid) * 0.2
    return sheet(P, uv, np.array([0.2, wear, wear, 0, 0]))


def strap(length, wide, thick, rng, holes=0, colour='#2b2a30'):
    """A hammered iron strip along X, lying on y = 0 and facing +Y, with rivets if asked."""
    x = np.linspace(-length / 2, length / 2, max(3, int(length / 0.05)))
    seed = int(rng.integers(1, 9999))
    b = min(thick * 0.6, 0.004)
    half = wide / 2 * (1 + 0.05 * noise(x * 14, seed))
    top = thick * (1 + 0.15 * noise(x * 18, seed + 1))
    rows = [(-1, 0, 0), (-1, 1, -b), (-1, 1, 0), (1, 1, 0), (1, 1, -b), (1, 0, 0)]
    P = np.stack([np.column_stack([x, np.where(h, top + (dy if dy else 0), 0), s * (half - (b if h and not dy else 0))]) for s, h, dy in rows], 1)
    V = np.array([-wide / 2 - thick, -wide / 2 - b, -wide / 2, wide / 2, wide / 2 + b, wide / 2 + thick])
    uv = np.stack(np.meshgrid(x, V, indexing='ij'), -1)
    body = sheet(P, uv, np.array([0.1, 0.9, 0.8, 0.8, 0.9, 0.1]), flip=True)
    ends = []
    for e in (0, -1):
        ring = P[e]
        mid = np.tile(ring.mean(0), (len(ring), 1))
        ends.append(sheet(np.stack([ring, mid]), np.stack([ring[:, [2, 1]], mid[:, [2, 1]]]), 0.5, flip=e == 0))
    parts = [join(body, ends).weld().paint(colour, IRON)]
    for i in range(holes):
        at = (i + 0.5) / holes * length - length / 2
        parts.append(rivet(min(wide * 0.24, 0.016), colour).move(at, thick * 0.9, 0))
    return join(parts)


def rivet(radius=0.012, colour='#34323a', sides=8):
    """A domed rivet head standing on y = 0, facing +Y."""
    r = radius
    return lathe([(r, 0), (r * 0.98, r * 0.25), (r * 0.72, r * 0.6), (r * 0.35, r * 0.74), (1e-4, r * 0.76)], sides,
                 wear=[0, 0.5, 0.9, 0.9, 0.9]).paint(colour, IRON)


def bolt(radius=0.014, colour='#34323a'):
    """A hexagonal bolt head standing on y = 0, facing +Y."""
    r = radius
    return lathe([(r, 0), (r, r * 0.55), (r * 0.86, r * 0.7), (1e-4, r * 0.7)], 6, wear=[0, 0.9, 0.6, 0.2]).paint(colour, IRON)
