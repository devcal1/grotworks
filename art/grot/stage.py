"""Shapes into Blender: for baking light, and for preview pictures of a model on its own."""
import math
import bpy
import numpy as np


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except TypeError:
            continue
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            break
    scene.view_settings.view_transform = 'Standard'
    return scene


def to_blender(p):
    """Game axes (Y up) to Blender axes (Z up)."""
    p = np.asarray(p, float)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def add(name, shape, light_uv=None):
    """A Blender object with a painted-looking material. Corners stay in the shape's order."""
    n = len(shape)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(n * 4)
    mesh.vertices.foreach_set('co', to_blender(shape.co).ravel())
    mesh.loops.add(n * 4)
    mesh.loops.foreach_set('vertex_index', np.arange(n * 4))
    mesh.polygons.add(n)
    mesh.polygons.foreach_set('loop_start', np.arange(n) * 4)
    mesh.polygons.foreach_set('use_smooth', np.ones(n, bool))
    mesh.update(calc_edges=True)
    mesh.normals_split_custom_set(to_blender(shape.normals()).reshape(-1, 3))
    for label, data in (('tint', shape.tint), ('wear', np.repeat(shape.wear[..., None], 3, 2)), ('mat', np.repeat(shape.mat[:, None], 4, 1))):
        layer = mesh.color_attributes.new(label, 'FLOAT_COLOR', 'CORNER')
        layer.data.foreach_set('color', np.concatenate([data.reshape(-1, 3), np.ones((n * 4, 1))], 1).ravel())
    if light_uv is not None:
        mesh.uv_layers.new(name='light').data.foreach_set('uv', light_uv.ravel())
    mesh.materials.append(paint())
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def paint():
    m = bpy.data.materials.get('paint')
    if m:
        return m
    m = bpy.data.materials.new('paint')
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes['Principled BSDF']
    get = {}
    for label in ('tint', 'wear', 'mat'):
        get[label] = nodes.new('ShaderNodeVertexColor')
        get[label].layer_name = label
    bright = nodes.new('ShaderNodeMix')
    bright.data_type, bright.blend_type = 'RGBA', 'SCREEN'
    bright.inputs[7].default_value = (0.12, 0.1, 0.08, 1)
    split = nodes.new('ShaderNodeSeparateColor')
    links.new(get['wear'].outputs[0], bright.inputs[0])
    links.new(get['tint'].outputs[0], bright.inputs[6])
    links.new(get['mat'].outputs[0], split.inputs[0])
    links.new(bright.outputs[2], shader.inputs['Base Color'])
    links.new(split.outputs[0], shader.inputs['Metallic'])
    links.new(split.outputs[1], shader.inputs['Roughness'])
    return m


def light(kind, at, colour, power, size=0.1, aim=None):
    data = bpy.data.lights.new('light', kind)
    data.color, data.energy = colour, power
    if kind == 'AREA':
        data.size = size
    else:
        data.shadow_soft_size = size
    thing = bpy.data.objects.new('light', data)
    thing.location = to_blender(at)
    if aim is not None:
        from mathutils import Vector
        thing.rotation_euler = (Vector(to_blender(aim)) - thing.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(thing)
    return thing


def picture(path, shapes, eye, target, lens=40, size=(900, 700), samples=48, lamps=None):
    """
    A quick render to judge a model by. `shapes` is a list of Shapes; eye and target are in game
    coordinates. Default lighting is a warm key and a purple fill, like the game's.
    """
    scene = clear()
    for i, s in enumerate(shapes):
        add(f'shape{i}', s)
    eye, target = np.array(eye, float), np.array(target, float)
    reach = np.linalg.norm(eye - target)
    if lamps is None:
        side = np.cross(target - eye, (0, 1, 0)) / reach
        light('POINT', eye - side * reach * 0.7 + np.array([0, reach * 0.6, 0]), (1, 0.62, 0.32), 60 * reach ** 2, 0.1 * reach)
        light('AREA', target + side * reach + np.array([0, reach * 0.3, 0]), (0.45, 0.35, 0.9), 30 * reach ** 2, reach, target)
    else:
        for lamp in lamps:
            light(*lamp)
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.05, 0.035, 0.08, 1)
    scene.world = world
    from mathutils import Vector
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens, cam.data.clip_start = lens, 0.02
    cam.location = to_blender(eye)
    cam.rotation_euler = (Vector(to_blender(target)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
