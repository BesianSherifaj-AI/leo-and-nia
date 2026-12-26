"""Settle sewn patterns in Blender in the nine sampled engine poses.

Run through tools/bl.py with one or two input .npz paths. The soft pin
field is a fitting constraint on the garment. No skin mannequin is built.
"""
from pathlib import Path
import sys
import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=40
scene.gravity=(0, -9.81, 0)  # patterns and sampled poses are glTF Y up
scene.frame_start=1
scene.frame_end=10


def settle(path):
    data=np.load(path)
    objects={}
    scene.frame_set(1)
    for role in ('Shirt','Pants'):
        p,t,pin=[data[role+k] for k in ('P','T','Pin')]
        n=len(pin)
        # Place all samples on separate islands. They never collide with
        # one another. The joined UV splits share their sewing constraints.
        vertices=(p+np.arange(len(p))[:,None,None]*[2.,0.,0.]).reshape(-1,3)
        faces=(t+np.arange(len(p))[:,None,None]*n).reshape(-1,3)
        mesh=bpy.data.meshes.new(role)
        mesh.from_pydata(vertices.tolist(),[],faces.tolist())
        mesh.update()
        o=bpy.data.objects.new(role,mesh)
        scene.collection.objects.link(o)
        g=o.vertex_groups.new(name='Bound edges')
        weights=np.rint(np.tile(pin,len(p))*32).astype(int)
        for w in np.unique(weights):
            g.add(np.flatnonzero(weights==w).tolist(),w/32.,'REPLACE')
        m=o.modifiers.new('Relax along the grain','CLOTH')
        c=m.settings
        shirt=role=='Shirt'
        c.quality=4
        c.mass=.23 if shirt else .37
        c.air_damping=3
        c.tension_stiffness=18 if shirt else 32
        c.compression_stiffness=8 if shirt else 15
        c.shear_stiffness=5 if shirt else 12
        c.bending_stiffness=.115 if shirt else .32
        c.vertex_group_mass=g.name
        c.pin_stiffness=18
        c.shrink_min=-.021 if shirt else -.013
        m.collision_settings.use_collision=False
        m.point_cache.frame_start=1
        m.point_cache.frame_end=scene.frame_end
        objects[role]=(o,vertices,p.shape)
    for i in range(1,scene.frame_end+1):
        scene.frame_set(i)
        bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    out={}
    for role,(o,vertices,shape) in objects.items():
        dst=np.empty(vertices.size,'f')
        o.evaluated_get(graph).data.vertices.foreach_get('co',dst)
        d=(dst.reshape(-1,3)-vertices).reshape(shape)
        assert np.isfinite(d).all()
        print(role,len(d),'samples, displacement mm (p50 p95 max)',np.percentile(np.linalg.norm(d,axis=-1)*1000,[50,95,100]).round(3),flush=True)
        out[role]=d.astype('f')
    np.savez(path.with_suffix('.fall.npz'),**out)
    for o,_,_ in objects.values():
        mesh=o.data
        bpy.data.objects.remove(o,do_unlink=True)
        bpy.data.meshes.remove(mesh)


for arg in sys.argv[sys.argv.index('--')+1:]:
    settle(Path(arg))
