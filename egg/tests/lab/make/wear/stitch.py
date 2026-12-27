"""Blender worker. The flat rest key supplies the unstretched yarn lengths."""
from pathlib import Path
import sys,time
import bpy
import numpy as np

def mesh(name,p,t,edges=()):
    data=bpy.data.meshes.new(name)
    data.from_pydata(p.tolist(),list(edges),t.tolist())
    data.update()
    o=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o)
    return o

def simulate(path):
    started=time.monotonic()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.gravity=(0,-9.81,0)
    scene.render.fps=60
    with np.load(path,allow_pickle=False) as a:
        p,t,pin,body,hull=[a[k] for k in ('q','t','pin','body','hull')]
        stand='flat' in a
        if stand:flat,seams=a['flat'],a['seam']
        else:seams=np.empty((0,2),'i')
        heavy=bool(a['heavy'])
    shell=mesh('Frozen figure',body,hull)
    shell.modifiers.new('Body contact','COLLISION')
    shell.collision.thickness_outer=.001
    shell.collision.thickness_inner=.001
    shell.collision.cloth_friction=3
    o=mesh('Cut panels',p,t,seams.tolist())
    if stand:
        o.shape_key_add(name='Dressing jig')
        pattern=o.shape_key_add(name='Cutting table')
        pattern.data.foreach_set('co',np.ascontiguousarray(flat,'f').ravel())
        pattern.value=0.
    group=o.vertex_groups.new(name='Basting')
    wt=np.rint(pin*40).astype(int)
    for k in np.unique(wt):group.add(np.where(wt==k)[0].tolist(),k/40,'REPLACE')
    mod=o.modifiers.new('Stitch','CLOTH')
    c=mod.settings
    c.quality=5
    c.use_pressure=False
    if stand:
        c.rest_shape_key=pattern
        c.use_sewing_springs=True
        c.sewing_force_max=35.
    c.vertex_group_mass=group.name
    c.pin_stiffness=24
    c.mass=.265 if heavy else .145
    c.tension_stiffness=38 if heavy else 20
    c.compression_stiffness=29 if heavy else 11
    c.shear_stiffness=12 if heavy else 7
    c.bending_stiffness=.43 if heavy else .105
    c.air_damping=3
    collide=mod.collision_settings
    collide.distance_min=.003
    collide.collision_quality=3
    collide.use_collision=True
    mod.point_cache.frame_end=scene.frame_end=37 if stand else 14
    for frame in range(1,scene.frame_end+1):
        scene.frame_set(frame)
        bpy.context.view_layer.update()
    v=np.empty(p.size,'f')
    o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices.foreach_get('co',v)
    v=v.reshape(-1,3)
    assert np.isfinite(v).all() and np.max(np.abs(v))<16
    dist=lambda arr:np.round(np.percentile(np.linalg.norm(arr,axis=1),[50,95,100])*1000,2)
    print(path.stem,len(v),c.quality*(scene.frame_end-1),'steps',len(seams),'springs',
          'travel mm',dist(v-p),'seam mm',dist(v[seams[:,0]]-v[seams[:,1]]) if stand and len(seams) else '-',
          'seconds',round(time.monotonic()-started,2),flush=True)
    np.save(path.with_suffix('.npy'),v,allow_pickle=False)
for name in sys.argv[sys.argv.index('--')+1:]:simulate(Path(name))

# Record this worker's peak resident set, including Blender and all jobs.
if sys.platform=='win32':
    import ctypes as ct
    class Counters(ct.Structure):
        _fields_=[('cb',ct.c_ulong),('faults',ct.c_ulong),('peak',ct.c_size_t),
                  ('rest',ct.c_size_t*7)]
    count=Counters()
    count.cb=ct.sizeof(count)
    if ct.windll.psapi.GetProcessMemoryInfo(ct.c_void_p(-1),ct.byref(count),count.cb):
        print('Peak worker MiB',round(count.peak/1048576,1),flush=True)
        if count.peak>2_000_000_000:raise MemoryError('Split this job into smaller batches')
