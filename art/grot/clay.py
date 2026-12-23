"""
Sculpting for living things. A `field` is a function from (N, 3) points to signed distance,
negative inside. Fields are blended like clay, then turned into triangles in one go, so limbs
flow into bodies with no seams. Game coordinates: metres, Y up, facing -Z.
"""
from concurrent.futures import ThreadPoolExecutor
import numpy as np

F = np.float32


def blend(a, b, k):
    """Union of two distances, filled in smoothly over about `k` metres."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def carve(a, b, k):
    """Take b out of a, with a soft lip."""
    return -blend(-a, b, k)


def meet(a, b, k=0.0):
    return -blend(-a, -b, k)


def _oval(q, r):
    """Approximate distance to an ellipsoid (or ellipse) with radii r, for points already centred."""
    k0 = np.sqrt(((q / r) ** 2).sum(-1))
    k1 = np.sqrt(((q / (r * r)) ** 2).sum(-1))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def ball(at, r):
    at, r = np.array(at, F), np.broadcast_to(np.array(r, F), 3)
    return lambda p: _oval(p - at, r)


def limb(a, b, ra, rb=None):
    """A tapering rod with round ends."""
    a, b = np.array(a, F), np.array(b, F)
    rb = ra if rb is None else rb
    ab = b - a
    length = float(ab @ ab)

    def f(p):
        t = np.clip(((p - a) @ ab) / length, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
    return f


def chain(points, radii, k=0.0):
    """Rods end to end."""
    radii = np.broadcast_to(radii, len(points))
    rods = [limb(points[i], points[i + 1], float(radii[i]), float(radii[i + 1])) for i in range(len(points) - 1)]

    def f(p):
        d = rods[0](p)
        for rod in rods[1:]:
            d = blend(d, rod(p), k)
        return d
    return f


def loft(start, along, face, length, wide, thick, side=0.0, lift=0.0):
    """
    A blade such as an ear: runs `along` from `start`, flat side towards `face`. wide, thick, side
    (drift across) and lift (drift towards face) are numbers or lists spread evenly along it.
    """
    start = np.array(start, F)
    a = np.array(along, F)
    a /= np.linalg.norm(a)
    n = np.array(face, F)
    n = n - a * (n @ a)
    n /= np.linalg.norm(n)
    s = np.cross(n, a)

    def f(p):
        q = p - start
        u = q @ a
        t = np.clip(u / length, 0, 1)
        get = lambda v: np.interp(t, np.linspace(0, 1, len(v)), v).astype(F) if np.ndim(v) else F(v)
        w, h = get(wide), get(thick)
        x, y = q @ s - get(side), q @ n - get(lift)
        kx, ky = x / w, y / h
        k0 = np.sqrt(kx * kx + ky * ky)
        k1 = np.sqrt((kx / w) ** 2 + (ky / h) ** 2)
        d = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        over = np.maximum(np.maximum(-u, u - length), 0)
        return np.where(over > 0, np.hypot(np.maximum(d, 0), over) + np.minimum(d, 0) * (over <= 0), d)
    return f


def slab(at, half, soft=0.004, turn=0.0):
    """A box with rounded edges, turned about Z."""
    at, half = np.array(at, F), np.array(half, F) - soft
    c, s = np.cos(turn), np.sin(turn)
    spin = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], F)

    def f(p):
        q = np.abs((p - at) @ spin) - half
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - soft
    return f


def clay(*steps):
    """Build up a field. Steps are (field, k) to add or ('-', field, k) to carve away."""
    def f(p):
        d = None
        for step in steps:
            if step[0] == '-':
                d = carve(d, step[1](p), step[2])
            else:
                e = step[0](p)
                d = e if d is None else blend(d, e, step[1])
        return d
    return f


def mirrored(field):
    """Both sides at once: the field only needs to describe +X."""
    def f(p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        return field(q)
    return f


def gradient(field, p, e=0.0015):
    g = np.stack([field(p + d) - field(p - d) for d in np.eye(3, dtype=F) * F(e)], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def surface(field, lo, hi, step, triangles):
    """Points, normals and triangles where the field is zero, thinned to about `triangles`."""
    import bpy
    import openvdb
    lo, hi = np.array(lo, F), np.array(hi, F)
    block = 4
    n = np.ceil((hi - lo) / (step * block)).astype(int)
    axes = [lo[i] + (np.arange(n[i]) + 0.5) * step * block for i in range(3)]
    middle = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3).astype(F)
    rough = field(middle).reshape(n)
    near = np.abs(rough) < step * block * 2.2
    shell = 3 * step
    grid = np.where(rough > 0, F(shell), F(-shell))
    for axis in range(3):
        grid = np.repeat(grid, block, axis)
    cells = np.argwhere(near)
    inside = np.stack(np.meshgrid(*[np.arange(block)] * 3, indexing='ij'), -1).reshape(-1, 3)

    def fill(some):
        index = (some[:, None] * block + inside[None]).reshape(-1, 3)
        grid[tuple(index.T)] = np.clip(field((lo + (index + 0.5) * step).astype(F)), -shell, shell)
    # numpy lets go of Python's lock while it works; four goblins are usually built at once.
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(fill, np.array_split(cells, max(1, len(cells) // 1500))))
    volume = openvdb.FloatGrid(shell)
    volume.copyFromArray(grid.astype(F))
    p, _, quads = volume.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    p = (lo + (p + 0.5) * step).astype(float)
    tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    if triangles < len(tris):
        mesh = bpy.data.meshes.new('clay')
        mesh.from_pydata(p, [], tris.tolist())
        thing = bpy.data.objects.new('clay', mesh)
        bpy.context.scene.collection.objects.link(thing)
        thin = thing.modifiers.new('thin', 'DECIMATE')
        thin.ratio = triangles / len(tris)
        done = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        p = np.empty(len(done.vertices) * 3)
        done.vertices.foreach_get('co', p)
        p = p.reshape(-1, 3)
        done.calc_loop_triangles()
        tris = np.empty(len(done.loop_triangles) * 3, int)
        done.loop_triangles.foreach_get('vertices', tris)
        tris = tris.reshape(-1, 3)
        bpy.data.objects.remove(thing)
    p = p.astype(F)
    normal = gradient(field, p)
    p = p - normal * np.clip(field(p), -step, step)[:, None]
    return p, gradient(field, p), tris


def openness(field, p, normal, reaches=(0.012, 0.03, 0.07)):
    """1 on open skin, towards 0 down in creases and under clothes. Painted-in shadow."""
    return np.mean([np.clip(field(p + normal * F(r)) / r, 0, 1) for r in reaches], 0)


def sharpness(field, p, normal, reach=0.007):
    """Towards 1 on edges and thin places, 0 on broad flat ones."""
    return np.clip(1 + field(p - normal * F(reach)) / reach, 0, 1)
