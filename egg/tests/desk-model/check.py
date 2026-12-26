"""Inspect the shipped GLB without Blender. Run py -3.11 egg/tests/desk-model/check.py."""
import json
import math
import struct
from pathlib import Path

HERE=Path(__file__).resolve().parent
data=(HERE.parents[1]/'web/models/computer.glb').read_bytes()
magic,version,size,n,tag=struct.unpack_from('<4sIII4s',data)
assert (magic,version,size,tag)==(b'glTF',2,len(data),b'JSON')
model=json.loads(data[20:20+n])
binary=memoryview(data)[28+n:]
nodes={node['name']:node for node in model['nodes']}
def primitives(name):
    return model['meshes'][nodes[name]['mesh']]['primitives']

def vec(name,semantic):
    primitive,=primitives(name)
    acc=model['accessors'][primitive['attributes'][semantic]]
    view=model['bufferViews'][acc['bufferView']]
    start=view.get('byteOffset',0)+acc.get('byteOffset',0)
    fmt='<'+int(acc['type'][-1])*'f'
    assert acc['componentType']==5126
    return [struct.unpack_from(fmt,binary,start+i*view.get('byteStride',struct.calcsize(fmt))) for i in range(acc['count'])]

def close(a,b):
    assert math.dist(a,b)<.00001,(a,b)

keys=json.loads((HERE/'keys.json').read_text())
assert len(keys)==68
materials=set()
for i,k in enumerate(keys):
    name='key_'+str(i)
    close(nodes[name]['translation'],(k['x'],k['y'],k['z']))
    pts=vec(name,'POSITION')
    assert abs(max(p[1] for p in pts))<1e-6
    assert max(p[0] for p in pts)-min(p[0] for p in pts)<k['width']*.019
    materials.add(primitives(name)[0]['material'])
assert len(materials)==1
for name,w,h in [('screen',.7084,.3985),('portrait',.30375,.54)]:
    pts=vec(name,'POSITION')
    assert len(pts)==4
    for p,uv,norm in zip(pts,vec(name,'TEXCOORD_0'),vec(name,'NORMAL')):
        close(p,((uv[0]-.5)*w,(.5-uv[1])*h,0))
        close(norm,(0,0,1))
for i,a in enumerate((.33,.33,.33-math.pi/2)):
    close(nodes['fan_'+str(i)]['rotation'],(0,math.sin(a/2),0,math.cos(a/2)))
close(nodes['chair']['translation'],(0,0,.70))
assert any(m['name']=='activity' and m.get('emissiveFactor') for m in model['materials'])
assert all('bufferView' in image for image in model['images'])
triangles=sum(model['accessors'][p['indices']]['count']//3 for name in nodes for p in primitives(name))
print(f'{len(nodes)} nodes, {triangles} triangles, {size} bytes. Key positions, panel UVs, axes and self-contained images OK.')
