"""One Blender cloth solve for each size and cut, four collision forms."""
from pathlib import Path
import sys
import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=48
scene.gravity=(0,-9.81,0)
scene.frame_start=1
scene.frame_end=14

def mesh(name,p,t,edges=()):
    geom=bpy.data.meshes.new(name)
    geom.from_pydata(p.tolist(),list(edges),t.tolist())
    geom.update()
    obj=bpy.data.objects.new(name,geom)
    scene.collection.objects.link(obj)
    return obj

def stack(faces,n):
    return (faces+np.arange(4)[:,None,None]*n).reshape(-1,faces.shape[1])

def solve(path):
    scene.frame_set(1)
    with np.load(path,allow_pickle=False) as data:
        p,t,pin,label,body,fabric=[data[k] for k in ('pos','t','pin','label','form','fabric')]
        hull=data['hull'] if 'hull' in data else t
    # Cut along the side and armhole seams. Join duplicate vertices by sewing springs.
    face=np.sort(label[t],axis=1)[:,1]
    pairs,rev=np.unique(np.column_stack((t.ravel(),np.repeat(face,3))),axis=0,return_inverse=True)
    owner,panels=pairs.T
    seam=np.flatnonzero(np.diff(owner)==0)
    stitch=np.stack((seam,seam+1),1)
    offset=(np.arange(4)[:,None,None]*[2.6,0,0]).astype('f')
    shell=mesh('Studio fit',(body+offset).reshape(-1,3),stack(hull,body.shape[1]))
    shell.modifiers.new('Support','COLLISION')
    shell.collision.thickness_outer=.0018
    shell.collision.thickness_inner=.001
    shell.collision.cloth_friction=4
    q=p[:,owner].copy()
    for k in np.unique(panels):
        ids=np.unique(stitch[panels[stitch]==k])
        move=q[:,panels==k].mean(1,keepdims=True)-q[:,ids]
        q[:,ids]+=.001*move/np.maximum(.01,np.linalg.norm(move,axis=2,keepdims=True))
    q=(q+offset).reshape(-1,3)
    cloth=mesh(path.stem,q,stack(rev.reshape(-1,3),len(owner)),stack(stitch,len(owner)).tolist())
    group=cloth.vertex_groups.new(name='Seam anchors')
    vals=np.tile(np.rint(pin[owner]*32).astype(int),4)
    for v in np.unique(vals):group.add(np.flatnonzero(vals==v).tolist(),float(v)/32,'REPLACE')
    mod=cloth.modifiers.new('Sew and settle','CLOTH')
    c=mod.settings
    heavy=str(fabric) in ('denim','leather','wool')
    c.mass=.34 if heavy else .17
    c.quality=4;c.air_damping=2
    c.tension_stiffness=29 if heavy else 17
    c.compression_stiffness=13 if heavy else 6
    c.shear_stiffness=6 if heavy else 4
    c.bending_stiffness=.24 if heavy else .055
    c.vertex_group_mass=group.name
    c.pin_stiffness=22
    c.use_sewing_springs=True;c.sewing_force_max=2.3
    c.shrink_min=-.036 if heavy else -.046
    if '-jeans-' in path.stem:
        # Ease the pattern at the kneecap and instep, on a diagonal grain.
        local=p[1,owner]
        knee=.46 if path.stem.startswith('nia') else .496
        knee_zone=np.exp(-((local[:,1]-knee-local[:,2]*.32*np.sign(local[:,0]))/.061)**2)
        hem_zone=np.exp(-((local[:,1]-.159+local[:,2]*.32)/.039)**2)
        ease=cloth.vertex_groups.new(name='Bias ease')
        marks=np.tile(np.rint(np.maximum(knee_zone,hem_zone)*15).astype(int),4)
        for v in np.unique(marks):ease.add(np.flatnonzero(marks==v).tolist(),float(v)/15,'REPLACE')
        c.vertex_group_shrink=ease.name
        c.shrink_min=-.094;c.shrink_max=-.018
    mod.collision_settings.use_collision=True
    mod.collision_settings.collision_quality=2
    mod.collision_settings.distance_min=.002
    mod.point_cache.frame_start=1;mod.point_cache.frame_end=scene.frame_end
    for frame in range(1,scene.frame_end+1):
        scene.frame_set(frame);bpy.context.view_layer.update()
    v=np.empty(q.size,'f')
    cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices.foreach_get('co',v)
    result=np.zeros_like(p)
    for k,part in enumerate(v.reshape(4,-1,3)-offset):np.add.at(result[k],owner,part)
    delta=result/np.bincount(owner)[None,:,None]-p
    assert np.isfinite(delta).all()
    print('DRAPE',path.stem,len(owner),len(stitch),'seams, mm p50/p95/max',np.percentile(np.linalg.norm(delta,axis=2)*1000,[50,95,100]).round(2),flush=True)
    np.save(path.with_suffix('.drape.npy'),delta.astype('f'),allow_pickle=False)
    for obj in [cloth,shell]:
        data=obj.data
        bpy.data.objects.remove(obj,do_unlink=True);bpy.data.meshes.remove(data)

for arg in sys.argv[sys.argv.index('--')+1:]:solve(Path(arg))
