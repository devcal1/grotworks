"""
Paints one brush texture, named on the command line, for the shader to lay over everything. It is a tile of overlapping strokes:
  red    how light or dark the paint is (0.5 is neutral)
  green  how thick the paint is, for catching light
  blue   where paint has rubbed off or cracks have opened (0 is sound)
"""
import os
import sys
import bpy
import numpy as np

SIZE = 1024
rng = np.random.default_rng(4)
name = sys.argv[sys.argv.index('--') + 1]


def tiled_noise(cells_x, cells_y, seed):
    """Smooth noise that repeats across the tile."""
    r = np.random.default_rng(seed)
    grid = r.uniform(-1, 1, (cells_y, cells_x))
    y, x = np.meshgrid(np.arange(SIZE) / SIZE * cells_y, np.arange(SIZE) / SIZE * cells_x, indexing='ij')
    iy, ix = y.astype(int), x.astype(int)
    fy, fx = y - iy, x - ix
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    g = lambda a, b: grid[a % cells_y, b % cells_x]
    return (g(iy, ix) * (1 - fx) + g(iy, ix + 1) * fx) * (1 - fy) + (g(iy + 1, ix) * (1 - fx) + g(iy + 1, ix + 1) * fx) * fy


def strokes(value, height, count, long, wide, angle, spread, tone, strength):
    """Lay `count` bristly strokes over the tile. Sizes are in pixels."""
    for _ in range(count):
        l, w = long * rng.uniform(0.5, 1.5), wide * rng.uniform(0.5, 1.6)
        a = angle + rng.normal(0, spread)
        across = int((l * abs(np.cos(a)) + w * abs(np.sin(a)) * 1.3) / 2) + 3
        down = int((l * abs(np.sin(a)) + w * abs(np.cos(a)) * 1.3) / 2) + 3
        cy, cx = rng.integers(0, SIZE, 2)
        y, x = np.mgrid[-down:down + 1, -across:across + 1].astype(float)
        u = (x * np.cos(a) + y * np.sin(a)) / (l / 2)
        v = (-x * np.sin(a) + y * np.cos(a)) / (w / 2)
        v = v + 0.25 * np.sin(u * 2.2 + rng.uniform(0, 6)) * rng.uniform(-1, 1)
        lanes = np.interp(v, np.linspace(-1.4, 1.4, 15), rng.uniform(-1, 1, 15))
        # Bristles lift off unevenly at the tail, leaving a dry, broken end.
        end = 1 - 0.45 * np.abs(lanes)
        mask = np.clip((1 - np.abs(v)) * w / 4, 0, 1) * np.clip((end - u) * l / 14, 0, 1) * np.clip((u + 1 - 0.1 * lanes) * l / 6, 0, 1)
        mask *= strength * rng.uniform(0.6, 1)
        rows, cols = np.arange(cy - down, cy + down + 1) % SIZE, np.arange(cx - across, cx + across + 1) % SIZE
        at = np.ix_(rows, cols)
        t = np.clip(0.5 + rng.normal(0, tone) + lanes * tone * 0.35, 0, 1)
        h = 0.5 + lanes * 0.25 + 0.25 * np.clip(np.abs(v) - 0.6, 0, 1)
        value[at] = value[at] * (1 - mask) + t * mask
        height[at] = height[at] * (1 - mask) + h * mask


def save(name, value, height, worn):
    # Blender images start at the bottom row.
    pixels = np.dstack([value, height, worn, np.ones_like(value)])[::-1]
    image = bpy.data.images.new(name, SIZE, SIZE, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(np.clip(pixels, 0, 1).astype(np.float32).ravel())
    path = f'public/textures/{name}.webp'
    settings = bpy.context.scene.render.image_settings
    settings.file_format, settings.quality, settings.color_mode = 'WEBP', 90, 'RGB'
    bpy.context.scene.view_settings.view_transform = 'Raw'
    image.save_render(path, scene=bpy.context.scene, quality=90)
    print(f'{path}: {os.path.getsize(path) / 1e3:.0f} kB')


blank = lambda: (np.full((SIZE, SIZE), 0.5), np.full((SIZE, SIZE), 0.5))

if name == 'brush-grain':
    # Wood: long strokes along the grain (across the picture), with splits.
    value, height = blank()
    strokes(value, height, 500, 620, 90, 0, 0.02, 0.17, 0.75)
    strokes(value, height, 1100, 380, 34, 0, 0.035, 0.18, 0.7)
    strokes(value, height, 1100, 260, 11, 0, 0.045, 0.24, 0.65)
    bend = tiled_noise(3, 4, 1) * 14 + tiled_noise(9, 6, 2) * 4
    cracks = np.zeros((SIZE, SIZE))
    xs = np.arange(SIZE)
    for _ in range(46):
        y0, x0, long = rng.uniform(0, SIZE), rng.integers(0, SIZE), int(rng.uniform(90, 420))
        t = np.linspace(0, 1, long)
        path = y0 + np.cumsum(rng.normal(0, 0.22, long)) + np.interp(t, np.linspace(0, 1, 6), rng.uniform(-5, 5, 6))
        half = rng.uniform(1.0, 3.4) * np.sin(t * np.pi) ** 0.7
        for d in range(-6, 7):
            rows = (np.round(path).astype(int) + d) % SIZE
            cols = (x0 + np.arange(long)) % SIZE
            cracks[rows, cols] = np.maximum(cracks[rows, cols], np.clip(half - np.abs(np.round(path) + d - path) + 0.5, 0, 1))
    rows = (np.arange(SIZE)[:, None] + bend.astype(int)) % SIZE
    cols = np.broadcast_to(xs, (SIZE, SIZE))
    save(name, value[rows, cols], height[rows, cols] * (1 - cracks[rows, cols] * 0.9), cracks[rows, cols])
else:
    # Everything else: short dabs in every direction, with scuffs.
    value, height = blank()
    strokes(value, height, 900, 190, 80, 0.6, 1.2, 0.16, 0.8)
    strokes(value, height, 2600, 100, 34, 0.6, 1.0, 0.17, 0.7)
    strokes(value, height, 2600, 60, 12, 0.6, 0.9, 0.2, 0.55)
    scuff = np.clip((tiled_noise(5, 5, 7) + tiled_noise(17, 17, 8) * 0.6 + tiled_noise(61, 61, 9) * 0.4 - 0.75) * 3, 0, 1)
    save(name, value, height, scuff)
