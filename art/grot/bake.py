"""Packs every surface into one light map and bakes the room's still light into it with Cycles."""
import math
import os
import bpy
import numpy as np
from . import stage
from .shape import rgb

WARM = rgb('#ffc083')  # As in src/client/scene/lantern.ts.
AMBIENT = np.array([0.027, 0.018, 0.044])
TOP = 2.0  # The brightest stored light. The shader undoes sqrt(light / TOP).
FAST = bool(os.environ.get('GROTWORKS_FAST'))


def unwrap(shape, size, pad=3):
    """
    A light uv for every corner, v up. Islands are already flat in metres, so this only packs
    their rectangles onto shelves. Returns (quads, 4, 2) in 0..1.
    """
    _, isle = np.unique(shape.island, return_inverse=True)
    count = isle.max() + 1
    lo, hi = np.full((count, 2), np.inf), np.full((count, 2), -np.inf)
    for c in range(4):
        np.minimum.at(lo, isle, shape.uv[:, c])
        np.maximum.at(hi, isle, shape.uv[:, c])
    real = np.maximum(hi - lo, 1e-4)
    # Ropes, iron and blackness need little; boards need the most.
    detail = np.ones(count)
    detail[isle[(shape.mat[:, 1] > 0.9)]] = 0.4
    detail[isle[(shape.mat[:, 1] > 0.98)]] = 0.05
    detail[isle[(shape.mat[:, 0] > 0.5)]] = 0.7
    turned = real[:, 1] > real[:, 0]
    sides = np.where(turned[:, None], real[:, ::-1], real) * detail[:, None]

    def shelve(density):
        px = np.ceil(np.maximum(sides * density, 1)) + 1 + pad * 2
        if px[:, 0].max() > size:
            return None
        order = np.lexsort((-px[:, 0], -px[:, 1]))
        at, x, y, tall = np.zeros((count, 2)), 0, 0, 0
        shelves = []  # Each: y, height, used width.
        for i in order:
            w, h = px[i]
            for s in shelves:
                if s[2] + w <= size and s[1] >= h:
                    at[i] = s[2], s[0]
                    s[2] += w
                    break
            else:
                if y + h > size:
                    return None
                at[i] = 0, y
                shelves.append([y, h, w])
                y += h
            if len(shelves) > 60:
                shelves = [s for s in shelves if s[2] < size - 12]
        return at

    low, high = 10.0, 1000.0
    for _ in range(11):
        middle = (low + high) / 2
        low, high = (middle, high) if shelve(middle) is not None else (low, middle)
    at = shelve(low)
    local = (shape.uv - lo[isle][:, None]) / real[isle][:, None]
    local = np.where(turned[isle][:, None, None], local[..., ::-1], local)
    px = np.maximum(sides * low, 1)
    print(f'light map: {count} islands, {low:.0f} pixels a metre')
    return (at[isle][:, None] + pad + 0.5 + local * px[isle][:, None]) / size


def bake(shape, uv, size, fittings, path, glows=(), ghosts=None, fire=None, ambient=AMBIENT, samples=144, reach=2.2):
    """
    `fittings` are the room's lanterns and portholes. `glows` are small lights that never move: (place,
    colour, candela). `ghosts` stand in for things the game draws itself, so that they shade the room.
    `fire` lists lights the game brightens and dims together, baked into a map of their own: (place, candela), or
    for a window (place, watts, metres across, and a place it faces). Nothing further off than `reach` counts as shutting a place in.
    """
    scene = stage.clear()
    thing = stage.add('room', shape, uv)
    if ghosts is not None:
        stage.add('ghosts', ghosts)
    m = bpy.data.materials.new('bounce')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    tint = nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'tint'
    bounce = nodes.new('ShaderNodeBsdfDiffuse')
    links.new(tint.outputs[0], bounce.inputs[0])
    links.new(bounce.outputs[0], nodes['Material Output'].inputs[0])
    target = nodes.new('ShaderNodeTexImage')
    nodes.active = target
    thing.data.materials[0] = m
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 5
    scene.cycles.sample_clamp_indirect = 4
    scene.render.bake.margin = 4
    scene.render.bake.margin_type = 'EXTEND'
    world = bpy.data.worlds.new('dark')
    world.light_settings.distance = reach
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
    scene.world = world

    def run(kind, samples, passes=frozenset()):
        image = bpy.data.images.new(kind, size, size, float_buffer=True, is_data=True)
        target.image = image
        scene.cycles.samples = max(4, samples // 6) if FAST else samples
        extra = {'pass_filter': set(passes)} if passes else {}
        bpy.ops.object.bake(type=kind, use_clear=True, **extra)
        out = np.empty(size * size * 4, 'f4')
        image.pixels.foreach_get(out)
        bpy.data.images.remove(image)
        return out.reshape(size, size, 4)[..., :3]

    live, still = [], []
    for lamp in fittings['lanterns']:
        at = (lamp['x'], lamp['y'] - lamp['rope'], lamp['z'])
        candela = lamp.get('power', 15 if lamp['live'] else 5)
        (live if lamp['live'] else still).append(stage.light('POINT', at, rgb(lamp['tint']) if lamp.get('tint') else WARM, candela * 4 * math.pi, 0.05))
    for hole in fittings['portholes']:
        tilt, yaw = hole['tilt'], hole['yaw']
        n = np.array((math.sin(yaw) * math.cos(tilt), math.sin(tilt), math.cos(yaw) * math.cos(tilt)))
        at = np.array([hole['x'], hole['y'], hole['z']]) - n * 0.02
        # Aimed a little down, as if from the surface far above.
        glow = stage.light('AREA', at, (0.10, 0.62, 0.72), 26 * hole['radius'] ** 2, hole['radius'] * 1.8, at + n + (0, -0.35, 0))
        glow.data.shape = 'DISK'
        still.append(glow)

    for at, colour, candela in glows:
        still.append(stage.light('POINT', at, rgb(colour), candela * 4 * math.pi, 0.03))
    for lamp in live:
        lamp.hide_render = True
    light = run('DIFFUSE', samples, {'DIRECT', 'INDIRECT'})
    for lamp in live + still:
        lamp.hide_render = lamp not in live
    bounced = run('DIFFUSE', samples, {'INDIRECT'}) if live else np.zeros_like(light)
    open_air = np.clip(run('AO', 96), 0, 1)
    # Deeper hollows than real light would leave: under the deck, in corners, along the ceiling.
    light = light * (0.25 + 0.75 * open_air ** 0.7) + bounced * open_air * 0.85 + open_air ** 2 * np.asarray(ambient)
    print(f'light: median {np.median(light[light.sum(2) > 0], 0).round(3)}, brightest {np.percentile(light, 99.9):.2f}')

    def store(light, path, quality=92):
        wide = len(light)
        image = bpy.data.images.new('light', wide, wide, is_data=True)
        stored = np.ones((wide, wide, 4), 'f4')
        stored[..., :3] = np.sqrt(np.clip(light / TOP, 0, 1))
        image.pixels.foreach_set(stored.ravel())
        image.file_format = 'WEBP'
        image.filepath_raw = path + '.tmp.webp'
        image.save(quality=quality)
        os.replace(path + '.tmp.webp', path)
        print(f'{path}: {os.path.getsize(path) / 1e6:.1f} MB')
    store(light, path)
    if fire:
        for lamp in live + still:
            lamp.hide_render = True
        for at, strong, *window in fire:
            if window:
                stage.light('AREA', at, (1, 1, 1), strong, *window)
            else:
                stage.light('POINT', at, (1, 1, 1), strong * 4 * math.pi, 0.12)
        lit = run('DIFFUSE', samples, {'DIRECT', 'INDIRECT'}).mean(2, keepdims=True) * (0.4 + 0.6 * open_air[..., :1])
        # Half the size is plenty for one soft light.
        lit = (lit[::2, ::2] + lit[1::2, ::2] + lit[::2, 1::2] + lit[1::2, 1::2]) / 4
        store(np.repeat(lit, 3, 2), path.replace('.webp', '-fire.webp'), 85)
    # Which quads see any open air worth drawing?
    seen, spots = np.zeros(len(shape)), 0
    for spot in np.concatenate([uv.transpose(1, 0, 2), uv.mean(1)[None], (uv + uv.mean(1)[:, None]).transpose(1, 0, 2) / 2]):
        x, y = (np.clip(spot * size, 0, size - 1).astype(int)).T
        seen += open_air[y, x, 0]
        spots += 1
    return seen / spots > 0.045


def open_sky(shape, reach=1.6, samples=48):
    """How open to the air every corner is, 0 to 1, for things drawn out of doors with no light map."""
    scene = stage.clear()
    thing = stage.add('thing', shape)
    layer = thing.data.color_attributes.new('open', 'FLOAT_COLOR', 'CORNER')
    thing.data.color_attributes.active_color = layer
    world = bpy.data.worlds.new('sky')
    world.light_settings.distance = reach
    scene.world = world
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    scene.cycles.samples = 8 if FAST else samples
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    out = np.empty(len(shape) * 16, 'f4')
    thing.data.color_attributes['open'].data.foreach_get('color', out)
    return np.clip(out.reshape(-1, 4, 4)[..., 0], 0, 1)
