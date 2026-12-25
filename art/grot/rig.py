"""
The goblin skeleton, posing, and skinned model files.

In the rest pose every bone's axes line up with the game's (X right, Y up, facing -Z), so a turn
about X always means nodding and about Y always means turning, whatever the bone.
Right is +X. Any replacement goblin needs these bone names and these clip names.
"""
import json
import struct
import numpy as np
from .pack import pack_positions

# Right-side joints; the left is mirrored. Rest pose: standing, arms out about 30 degrees.
SHOULDER, ELBOW, WRIST = np.array([.185, .765, .01]), np.array([.292, .60, .03]), np.array([.375, .42, -.02])
HIP, KNEE, ANKLE = np.array([.082, .40, .015]), np.array([.112, .235, -.02]), np.array([.125, .085, .025])
HAND_ALONG = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
HAND_FRONT = np.array([0, 0, -1.0]) - HAND_ALONG * -HAND_ALONG[2]
HAND_FRONT /= np.linalg.norm(HAND_FRONT)
HAND_PALM = np.cross(HAND_ALONG, HAND_FRONT)
if HAND_PALM[0] > 0:
    HAND_PALM = -HAND_PALM


def in_hand(along, front, palm):
    """A point in the right hand: metres past the wrist, towards the thumb side, and off the palm."""
    return WRIST + HAND_ALONG * along + HAND_FRONT * front + HAND_PALM * palm


# Knuckle, middle joint, tip.
DIGITS = {
    'thumb': (in_hand(.022, .036, .012), in_hand(.055, .068, .024), in_hand(.092, .078, .034)),
    'index': (in_hand(.086, .032, .002), in_hand(.130, .040, .010), in_hand(.170, .042, .026)),
    'middle': (in_hand(.092, .000, .002), in_hand(.140, .000, .010), in_hand(.184, .000, .028)),
    'ring': (in_hand(.084, -.031, .002), in_hand(.126, -.040, .010), in_hand(.162, -.043, .026)),
}
EAR, EAR_MID = np.array([.105, 1.025, -.075]), np.array([.21, 1.085, -.05])
EYE = np.array([.047, 1.022, -.2])
# What a face is pulled about by: brows, the corners of the mouth, and a jaw hinged below the ears.
BROW, LIP = np.array([.048, 1.062, -.205]), np.array([.064, .934, -.200])

_SIDES = {
    'clavicle': ('chest', [.05, .775, .02]), 'arm': ('clavicle', SHOULDER), 'forearm': ('arm', ELBOW),
    'hand': ('forearm', WRIST), 'grip': ('hand', in_hand(.075, .0, .030)),
    **{f'{d}{i + 1}': ('hand' if i == 0 else f'{d}1', DIGITS[d][i]) for d in DIGITS for i in range(2)},
    'thigh': ('hips', HIP), 'shin': ('thigh', KNEE), 'foot': ('shin', ANKLE),
    'ear': ('head', EAR), 'eartip': ('ear', EAR_MID), 'eye': ('head', EYE), 'lid': ('head', EYE),
    'brow': ('head', BROW), 'lip': ('head', LIP),
}
BONES = {
    'root': (None, [0, 0, 0]), 'hips': ('root', [0, .43, .02]), 'spine': ('hips', [0, .53, .03]),
    'chest': ('spine', [0, .65, .035]), 'neck': ('chest', [0, .83, .0]), 'head': ('neck', [0, .90, -.055]),
    'carry': ('chest', [0, .56, -.30]), 'jaw': ('head', [0, .965, -.085]),
}
for _s, _sign in (('_r', 1), ('_l', -1)):
    for _name, (_parent, _at) in _SIDES.items():
        BONES[_name + _s] = (_parent + _s if _parent in _SIDES else _parent, np.array(_at) * [_sign, 1, 1])
NAMES = list(BONES)
PARENT = [NAMES.index(p) if p else -1 for p, _ in BONES.values()]
AT = np.array([at for _, at in BONES.values()], float)


# --- rotations as 3x3 matrices -----------------------------------------------------------------

def spin(axis, angle):
    a = np.array(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def euler(x=0, y=0, z=0):
    """Degrees: nod (+ is up), turn (+ is to its left), tilt."""
    x, y, z = np.radians([x, y, z])
    return spin((0, 1, 0), y) @ spin((1, 0, 0), x) @ spin((0, 0, 1), z)


def _frame(along, pole):
    a = along / np.linalg.norm(along)
    p = pole - a * (pole @ a)
    p /= np.linalg.norm(p)
    return np.column_stack([a, p, np.cross(a, p)])


def quaternion(m):
    w = np.array([1 + m[0, 0] + m[1, 1] + m[2, 2], 1 + m[0, 0] - m[1, 1] - m[2, 2],
                  1 - m[0, 0] + m[1, 1] - m[2, 2], 1 - m[0, 0] - m[1, 1] + m[2, 2]])
    i = int(np.argmax(w))
    s = np.sqrt(w[i]) * 2
    a, b, c = m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1]
    d, e, f = m[0, 1] + m[1, 0], m[0, 2] + m[2, 0], m[1, 2] + m[2, 1]
    return np.array([[a, b, c, s * s / 4], [s * s / 4, d, e, a], [d, s * s / 4, f, b], [e, f, s * s / 4, c]][i]) / s


class Pose:
    """One frame. Set turns, then say where hands and feet should be; arms and legs bend to suit."""

    def __init__(self):
        self.local = {n: np.eye(3) for n in NAMES}
        self.shift = np.zeros(3)
        self.goals = {}

    def turn(self, bone, x=0, y=0, z=0):
        self.local[bone] = self.local[bone] @ euler(x, y, z)
        return self

    def both(self, bone, x=0, y=0, z=0):
        """The same on both sides, mirrored. Values are for the right side."""
        self.turn(bone + '_r', x, y, z)
        return self.turn(bone + '_l', x, -y, -z)

    def move(self, x=0, y=0, z=0):
        self.shift = self.shift + [x, y, z]
        return self

    def foot(self, side, at, pitch=0, yaw=0, knee=(0, 0, -1)):
        """Ankle position in the room, toe pitch (+ is up) and which way the knee points."""
        self.goals['leg' + side] = (np.array(at, float), euler(pitch, yaw), np.array(knee, float), None)
        return self

    def hand(self, side, at, turn=None, elbow=None, on=None):
        """
        Wrist position; `turn` is the hand's rotation from rest, or None to follow the forearm.
        With `on`, both are relative to that bone, given in rest-pose coordinates.
        """
        sign = 1 if side == '_r' else -1
        pole = np.array(elbow, float) if elbow is not None else np.array([.5, -.25, .8])
        self.goals['arm' + side] = (np.array(at, float) * [sign, 1, 1], turn, pole * [sign, 1, 1], on)
        return self

    def curl(self, side, amount, thumb=None):
        """Close the fingers: 0 as sculpted, 1 a fist."""
        m = np.array([1 if side == '_r' else -1, 1, 1])
        for digit, joints in DIGITS.items():
            a = amount if digit != 'thumb' or thumb is None else thumb
            along = joints[1] - joints[0]
            axis = np.cross(along, HAND_PALM if digit != 'thumb' else HAND_PALM - HAND_FRONT * .9)
            if m[0] < 0:
                axis = axis * [1, -1, -1]
            for i, most in ((1, 78), (2, 88)) if digit != 'thumb' else ((1, 28), (2, 48)):
                self.local[f'{digit}{i}{side}'] = spin(axis, np.radians(most * a))
        return self

    def solve(self):
        """World rotations and positions, bending limbs to their goals."""
        turn, at = [None] * len(NAMES), np.zeros((len(NAMES), 3))
        limbs = {}
        for side in ('_r', '_l'):
            limbs['arm' + side] = ('arm' + side, 'forearm' + side, 'hand' + side)
            limbs['thigh' + side] = ('thigh' + side, 'shin' + side, 'foot' + side)
        for i, name in enumerate(NAMES):
            p = PARENT[i]
            if p < 0:
                turn[i], at[i] = self.local[name], AT[i]
                continue
            at[i] = at[p] + turn[p] @ (AT[i] - AT[p] + (self.shift if name == 'hips' else 0))
            goal = self.goals.get({'thigh': 'leg', 'arm': 'arm'}.get(name[:-2], '-') + name[-2:])
            if name in limbs and goal:
                target, end, pole, on = goal
                if on:
                    b = NAMES.index(on)
                    target, pole = at[b] + turn[b] @ (target - AT[b]), turn[b] @ pole
                    end = None if end is None else turn[b] @ end
                _, mid, tip = (NAMES.index(n) for n in limbs[name])
                r1, r2 = AT[mid] - AT[i], AT[tip] - AT[mid]
                l1, l2 = np.linalg.norm(r1), np.linalg.norm(r2)
                d = target - at[i]
                far = np.linalg.norm(d)
                d = d / far
                far = np.clip(far, abs(l1 - l2) + .02, (l1 + l2) * .995)
                side_way = pole - d * (pole @ d)
                side_way /= np.linalg.norm(side_way)
                c = np.clip((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1)
                knee = d * c * l1 + side_way * np.sqrt(1 - c * c) * l1
                # The direction the joint bulges in the rest pose.
                bulge = np.array([np.sign(AT[i][0]) * .5, -.25, .8]) if name[0] == 'a' else np.array([0, 0, -1.0])
                upper = _frame(knee, pole) @ _frame(r1, bulge).T
                lower = _frame(d * far - knee, pole) @ _frame(r2, bulge).T
                self.local[name] = turn[p].T @ upper
                self.local[limbs[name][1]] = upper.T @ lower
                if end is not None:
                    self.local[limbs[name][2]] = lower.T @ end
            turn[i] = turn[p] @ self.local[name]
        return turn, at


# --- files -------------------------------------------------------------------------------------

def write_rig(path, meshes=None, clips=None):
    """
    meshes: {name: dict(co, normal, tint, wear, mat, joints, weights, tris)}, and `shade` if the tint is shares of inks.
    clips: {name: (seconds, [Pose...], bones it moves or None for all)}, poses evenly spaced.
    """
    blob, views, accessors = bytearray(), [], []

    def add(data, component, kind, normalised=False, target=None, bounds=False):
        data = np.ascontiguousarray(data)
        blob.extend(b'\0' * (-len(blob) % 4))
        view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': data.nbytes}
        if target:
            view['target'] = target
        views.append(view)
        accessors.append({'bufferView': len(views) - 1, 'componentType': component, 'count': len(data), 'type': kind})
        if normalised:
            accessors[-1]['normalized'] = True
        if bounds:
            flat = data.reshape(len(data), -1)
            accessors[-1].update(min=flat.min(0).tolist(), max=flat.max(0).tolist())
        blob.extend(data.tobytes())
        return len(accessors) - 1

    nodes = []
    for i, name in enumerate(NAMES):
        kids = [j for j, p in enumerate(PARENT) if p == i]
        offset = AT[i] - (AT[PARENT[i]] if PARENT[i] >= 0 else 0)
        nodes.append({'name': name, 'translation': offset.round(5).tolist(), **({'children': kids} if kids else {})})
    out = {'asset': {'version': '2.0', 'generator': 'grotworks art'}, 'scene': 0, 'nodes': nodes}
    top = [0]
    said = []
    if meshes:
        inverse = np.tile(np.eye(4, dtype='<f4'), (len(NAMES), 1, 1))
        inverse[:, 3, :3] = -AT
        out['skins'] = [{'joints': list(range(len(NAMES))), 'skeleton': 0, 'inverseBindMatrices': add(inverse, 5126, 'MAT4')}]
        out['meshes'] = []
        byte = lambda a: np.clip(np.asarray(a) * 255 + .5, 0, 255).astype('u1')
        for name, m in meshes.items():
            steps, unpack = pack_positions(m['co'].astype('<f4'))
            attributes = {
                'POSITION': add(steps, 5123, 'VEC3', target=34962, bounds=True),
                'NORMAL': add(np.pad(np.round(m['normal'] * 127).astype('i1'), ((0, 0), (0, 1))), 5120, 'VEC3', True, 34962),
                '_TINT': add(byte(np.column_stack([np.sqrt(np.clip(m['tint'], 0, 1)), m['wear']])), 5121, 'VEC4', True, 34962),
                '_MAT': add(byte(m['mat']), 5121, 'VEC4', True, 34962),
                'JOINTS_0': add(m['joints'].astype('u1'), 5121, 'VEC4', target=34962),
                'WEIGHTS_0': add(m['weights'].astype('u1'), 5121, 'VEC4', True, 34962),
            }
            if 'shade' in m:
                attributes['_SHADE'] = add(byte(np.pad(m['shade'], ((0, 0), (0, 2)))), 5121, 'VEC4', True, 34962)
            views[accessors[attributes['NORMAL']]['bufferView']]['byteStride'] = 4
            place = accessors[attributes['POSITION']]
            views[place['bufferView']]['byteStride'] = 8
            place.update(min=place['min'][:3], max=place['max'][:3])
            index = add(m['tris'].astype('<u4').ravel(), 5125, 'SCALAR', target=34963)
            out['meshes'].append({'name': name, 'primitives': [{'attributes': attributes, 'indices': index, 'extras': unpack}]})
            nodes.append({'name': name, 'mesh': len(out['meshes']) - 1, 'skin': 0})
            top.append(len(nodes) - 1)
            said.append(f"{len(m['tris']):,} triangles")
    if clips:
        out['animations'] = []
        for name, (seconds, poses, moves) in clips.items():
            solved = [p.solve() and p for p in poses]
            times = add(np.linspace(0, seconds, len(poses)).astype('<f4'), 5126, 'SCALAR', bounds=True)
            samplers, channels = [], []

            def track(bone, path_, values, kind):
                samplers.append({'input': times, 'output': add(values.astype('<f4'), 5126, kind), 'interpolation': 'LINEAR'})
                channels.append({'sampler': len(samplers) - 1, 'target': {'node': NAMES.index(bone), 'path': path_}})
            for bone in NAMES:
                if moves is not None and bone not in moves:
                    continue
                if bone[:3] in ('ear', 'eye', 'lid', 'gri', 'roo', 'car', 'bro', 'lip', 'jaw'):
                    continue  # The game moves these itself, or they never move.
                q = np.array([quaternion(p.local[bone]) for p in solved])
                for i in range(1, len(q)):
                    if q[i] @ q[i - 1] < 0:
                        q[i] = -q[i]
                track(bone, 'rotation', q, 'VEC4')
                if bone == 'hips':
                    base = AT[1] - AT[0]
                    track(bone, 'translation', np.array([base + p.shift for p in solved]), 'VEC3')
            out['animations'].append({'name': name, 'samplers': samplers, 'channels': channels})
        said.append(f'{len(clips)} clips')
    blob.extend(b'\0' * (-len(blob) % 4))
    out.update(scenes=[{'nodes': top}], accessors=accessors, bufferViews=views, buffers=[{'byteLength': len(blob)}])
    head = json.dumps(out, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
        f.write(struct.pack('<I4s', len(head), b'JSON') + head)
        f.write(struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(f"{path}: {', '.join(said)}, {len(blob) / 1e6:.1f} MB")
