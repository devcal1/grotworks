"""Writes shapes as compact .glb files. Blender's own exporter makes these about twice the size."""
import json
import struct
import numpy as np
from .pack import pack_positions


def _arrays(shape, light_uv):
    n = len(shape)
    co = shape.co.reshape(-1, 3).astype('<f4')
    normal = np.round(shape.normals().reshape(-1, 3) * 127).astype('i1')
    tint = np.clip(np.sqrt(np.clip(shape.tint.reshape(-1, 3), 0, 1)) * 255 + 0.5, 0, 255).astype('u1')
    wear = np.clip(shape.wear.reshape(-1, 1) * 255 + 0.5, 0, 255).astype('u1')
    mat = np.clip(np.repeat(shape.mat, 4, 0) * 255 + 0.5, 0, 255).astype('u1')
    # A random number per part lets the shader treat each plank differently.
    luck = ((np.repeat(shape.part, 4) * 97) % 251).astype('u1')[:, None]
    fields = [
        ('POSITION', co, 5126, 'VEC3', False),
        ('NORMAL', np.pad(normal, ((0, 0), (0, 1))), 5120, 'VEC3', True),
        ('TEXCOORD_0', shape.uv.reshape(-1, 2).astype('<f4'), 5126, 'VEC2', False),
        ('_TINT', np.hstack([tint, wear]), 5121, 'VEC4', True),
        ('_MAT', np.hstack([mat, luck]), 5121, 'VEC4', True),
    ]
    if light_uv is not None:
        fields.insert(3, ('TEXCOORD_1', np.round(np.clip(light_uv.reshape(-1, 2), 0, 1) * 65535).astype('<u2'), 5123, 'VEC2', True))
    raw = np.hstack([np.ascontiguousarray(a).view('u1').reshape(n * 4, -1) for _, a, *_ in fields])
    _, first, index = np.unique(raw.view([('', f'V{raw.shape[1]}')]).ravel(), return_index=True, return_inverse=True)
    order = np.argsort(first)
    place = np.empty_like(order)
    place[order] = np.arange(len(order))
    quads = place[index.ravel()].reshape(-1, 4)
    corners = shape.co
    triangles = []
    for tri in ((0, 1, 2), (0, 2, 3)):
        t = quads[:, tri]
        a, b, c = (corners[:, i] for i in tri)
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        triangles.append(t[area > 1e-10])
    kept = first[order]
    return [(name, a[kept], *rest) for name, a, *rest in fields], np.concatenate(triangles).astype('<u4').ravel()


def write_glb(path, shapes, light_uv=None):
    """shapes: {name: Shape}, each becoming a named node. light_uv: {name: (quads, 4, 2)}."""
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

    def add(data, component, kind, normalised=False, target=34962, count=None):
        blob.extend(b'\0' * (-len(blob) % 4))
        view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': data.nbytes, 'target': target}
        if target == 34962:
            view['byteStride'] = data.nbytes // len(data)
        views.append(view)
        accessor = {'bufferView': len(views) - 1, 'componentType': component, 'count': count or len(data), 'type': kind}
        if normalised:
            accessor['normalized'] = True
        blob.extend(data.tobytes())
        accessors.append(accessor)
        return accessor, len(accessors) - 1

    total = 0
    for name, shape in shapes.items():
        fields, index = _arrays(shape, (light_uv or {}).get(name))
        attributes = {}
        for field, data, component, kind, normalised in fields:
            if field == 'POSITION':
                data, unpack = pack_positions(data)
                component = 5123
            accessor, attributes[field] = add(data, component, kind, normalised)
            if field == 'POSITION':
                accessor['min'], accessor['max'] = data[:, :3].min(0).tolist(), data[:, :3].max(0).tolist()
        _, indices = add(index, 5125, 'SCALAR', target=34963)
        meshes.append({'name': name, 'primitives': [{'attributes': attributes, 'indices': indices, 'extras': unpack}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
        total += len(index) // 3
    blob.extend(b'\0' * (-len(blob) % 4))
    head = json.dumps({
        'asset': {'version': '2.0', 'generator': 'grotworks art'}, 'scene': 0,
        'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    }, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
        f.write(struct.pack('<I4s', len(head), b'JSON') + head)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(f'{path}: {total:,} triangles, {len(blob) / 1e6:.1f} MB')
