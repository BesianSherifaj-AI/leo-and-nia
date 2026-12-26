"""Read positions from a glTF rest mesh, retaining the model's +Y up, +Z front."""
import json
import struct
import numpy as np


def surface(path, role):
    with open(path, 'rb') as f:
        magic, version, _, size, _ = struct.unpack('<4s4I', f.read(20))
        assert magic == b'glTF' and version == 2
        scene = json.loads(f.read(size))
        f.read(8)
        data = f.read()

    def array(index, n):
        a = scene['accessors'][index]
        view = scene['bufferViews'][a['bufferView']]
        dtype = np.dtype({5121:'u1', 5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']])
        return np.ndarray((a['count'], n), dtype, data,
                          view.get('byteOffset', 0) + a.get('byteOffset', 0),
                          (view.get('byteStride', n*dtype.itemsize), dtype.itemsize))

    choices = []
    for mesh in scene['meshes']:
        for p in mesh['primitives']:
            label = scene['materials'][p['material']].get('name', '').lower()
            name = mesh.get('name','').lower()
            if role.lower() == 'head':
                # Both halves of the face and the scalp share a bind frame.
                if name.startswith('far') or label not in ('head','scalp'):continue
            elif role.lower() not in (label,name):
                continue
            if 'indices' in p:
                points = array(p['attributes']['POSITION'], 3).astype(float)*1000
                choices.append((points, array(p['indices'], 1).reshape(-1, 3)))
    if not choices:
        raise ValueError(f'{path} has no {role} material. Supply --material with the new skin material name.')
    if role.lower()!='head':return max(choices, key=lambda pair: len(pair[0]))
    points, faces = [], []
    offset = 0
    for xyz, tri in choices:
        points.append(xyz)
        faces.append(tri.astype('i4')+offset)
        offset += len(xyz)
    return np.concatenate(points),np.concatenate(faces)
