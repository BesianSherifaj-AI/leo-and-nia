"""Sew the cut panels over inset dressed forms in Blender. CPU only."""
from pathlib import Path
import sys
import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=48
scene.gravity=(0,-9.81,0)
scene.frame_start=1
scene.frame_end=12


def surface(name,p,t,edges=()):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(p.tolist(),list(edges),t.tolist())
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    return obj


def stack(faces,n,copies):
    return (faces+np.arange(copies)[:,None,None]*n).reshape(-1,faces.shape[1])


def settle(data,role):
    scene.frame_set(1)
    posed,owner,panels,faces,stitch,pin,form,hull=[data[role+k] for k in
        ('P','Owner','Panels','Faces','Stitch','Pin','Form','Hull')]
    copies,n,_=posed.shape
    # Put each complete garment beside the next one. A spring never
    # crosses between poses and only the matching form can touch it.
    offset=np.arange(copies)[:,None,None]*[2.4,0,0]
    shell=surface('Dressed fit',(form+offset).reshape(-1,3),stack(hull,n,copies))
    shell.modifiers.new('Support','COLLISION')
    shell.collision.thickness_outer=.0018
    shell.collision.thickness_inner=.002
    shell.collision.cloth_friction=4.
    # Cut a narrow opening between adjacent panels before sewing.
    initial=posed[:,owner].copy()
    rim=np.unique(stitch)
    for k in range(5):
        idx=rim[panels[rim]==k]
        direction=initial[:,panels==k].mean(1,keepdims=True)-initial[:,idx]
        initial[:,idx]+=.00175*direction/np.maximum(.012,np.linalg.norm(direction,axis=2,keepdims=True))
    vertices=(initial+offset).reshape(-1,3)
    obj=surface(role,vertices,stack(faces,len(owner),copies),stack(stitch,len(owner),copies).tolist())
    g=obj.vertex_groups.new(name='Bound edges')
    w=np.rint(np.tile(pin[owner],copies)*32).astype(int)
    for value in np.unique(w):
        g.add(np.flatnonzero(w==value).tolist(),float(value)/32.,'REPLACE')
    m=obj.modifiers.new('Sew and drape','CLOTH')
    c=m.settings
    shirt=role=='Shirt'
    c.quality=4
    c.mass=.20 if shirt else .36
    c.air_damping=2
    c.tension_stiffness=18 if shirt else 32
    c.compression_stiffness=7 if shirt else 14
    c.shear_stiffness=5 if shirt else 12
    c.bending_stiffness=.085 if shirt else .28
    c.vertex_group_mass=g.name
    c.pin_stiffness=18
    c.use_sewing_springs=True
    c.sewing_force_max=3.2
    c.shrink_min=-.034 if shirt else -.024
    m.collision_settings.use_collision=True
    m.collision_settings.collision_quality=2
    m.collision_settings.distance_min=.0017
    m.point_cache.frame_start=1
    m.point_cache.frame_end=scene.frame_end
    for i in range(1,scene.frame_end+1):
        scene.frame_set(i)
        bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    dst=np.empty(vertices.size,'f')
    obj.evaluated_get(graph).data.vertices.foreach_get('co',dst)
    moved=dst.reshape(copies,-1,3)-offset
    d=np.zeros_like(posed)
    # Each side of a sewn edge contributes to its original vertex.
    for i,q in enumerate(moved):
        np.add.at(d[i],owner,q)
    d=d/np.bincount(owner)[None,:,None]-posed
    assert np.isfinite(d).all() and np.max(abs(d))<.22
    mm=np.linalg.norm(d,axis=2)*1000
    print(role,copies,'poses, sewn edges',len(stitch),'mm 50 / 95 / max',np.percentile(mm,[50,95,100]).round(3),flush=True)
    for o in (obj,shell):
        mesh=o.data
        bpy.data.objects.remove(o,do_unlink=True)
        bpy.data.meshes.remove(mesh)
    return d.astype('f')


for arg in sys.argv[sys.argv.index('--')+1:]:
    path=Path(arg)
    with np.load(path) as data:
        np.savez(path.with_suffix('.fall.npz'),**{k:settle(data,k) for k in ('Shirt','Pants')})
