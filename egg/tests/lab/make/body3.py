"""Build both dressed, animated Studio bodies from a team 40 shape directory."""
import os
os.environ.update(OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',MKL_NUM_THREADS='1')
from pathlib import Path
import argparse,time
import numpy as np
from boundary import MODELS
import anatomy3,weights3,lod3,pose3,glb,fibres,sculpts3
from rig import readglb

def soften_edges(d,near,w):
    # Thin turned edges at the armhole need a little space for compression.
    # Limit the change in the selected envelope to 3 mm and keep UVs,
    # material membership and every sample of the portrait seam.
    ids,t,uv,mat=near
    from scipy.spatial import cKDTree
    border=np.intersect1d(t[mat==0],t[mat==1])
    src=d['p'][ids]
    edge=cKDTree(src[border]).query(src)[0]
    strength=weights3.ramp(edge,.027,.004)
    strength*=weights3.ramp(src[:,1],d['R'][:,1].mean()-.027,d['R'][:,1].mean()-.056)
    region=np.flatnonzero(strength>.001)
    graph=weights3.surface_graph(t,len(ids))[region]
    q=src.copy()
    a=.68*strength[region,None]
    for _ in range(4):
        q[region]+=a*(graph@q-q[region])
    shift=q-src
    step=np.linalg.norm(shift,axis=1)
    d['p'][ids]+=shift*np.minimum(1,.00295/np.maximum(1e-12,step))[:,None]
    local=w[ids].copy()
    for _ in range(5):
        local[region]+=a*(graph@local-local[region])
    top=np.argpartition(-local,3,axis=1)[:,:4]
    limited=np.zeros_like(local)
    np.put_along_axis(limited,top,np.take_along_axis(local,top,axis=1),axis=1)
    w[ids]=limited/limited.sum(1,keepdims=True)

def split(d,level,w,J,deltas):
    ids,t,uv,mat=level
    result={}
    # Material seams and UV discontinuities duplicate samples only after
    # binding. Every copy receives exactly the same weights and corrections.

    for role,faces in [('Arms',mat==0),('Shirt',mat!=0)]:
        corners=t[faces].ravel()
        coords=uv[faces].reshape(-1,2)
        piece=np.repeat(mat[faces],3)
        key=np.column_stack([corners,piece,coords])
        _,ix,tri=np.unique(key,axis=0,return_index=True,return_inverse=True)
        selected=corners[ix];orig=ids[selected]
        normals=d['n'][orig].copy()
        seam=orig>=len(d['p'])-48
        normals[seam]=d['N'][orig[seam]-len(d['p'])]
        obj=dict(p=d['p'][orig],n=glb.unit(normals),uv=coords[ix],t=tri.reshape(-1,3),
                w={k:w[orig,i] for i,k in enumerate(J) if w[orig,i].max()>1e-8},
                d={k:delta[selected] for k,delta in deltas.items()},correctives=True)
        obj['ring']=seam
        obj['source']=orig
        if len(t)==45000:obj['poseNormals']={k:v[selected] for k,v in d['poseNormals'].items()}
        if role=='Shirt':obj['shorts']=(piece[ix]==2).astype('f')
        result[role]=obj
    return result

def build(folder,who,out):
    start=time.time()
    with np.load(folder/(who+'.npz'),allow_pickle=False) as a:d=dict(a)
    assert d['t'].shape[1]==3 and set(np.unique(d['mat']))=={0,1,2}
    assert np.allclose(d['p'][-48:],d['R'],atol=1.e-7)
    J,frames,parents,fit,marks,ref,digits=anatomy3.fit(who,d)
    w=weights3.bind(d,J,ref,digits)
    meshes=list(lod3.levels(d))
    soften_edges(d,meshes[0],w)
    ids=meshes[0][0]
    shapes=sculpts3.fair(who,meshes[0],d,w,J,pose3.shapes(d,J,ids))
    levels=[]
    for level in meshes:
        ix=np.searchsorted(ids,level[0])
        assert np.array_equal(ids[ix],level[0])
        levels.append(split(d,level,w,J,{k:delta[ix] for k,delta in shapes.items()}))
    near,mid,far=levels
    fibres.bake(who,near,J)
    # A compression hem constrains the surface underneath. A common falloff
    # at every copy also prevents a fibre field from everting the folded edge.
    interface=np.intersect1d(near['Arms']['source'],near['Shirt']['source'])
    from scipy.spatial import cKDTree
    distance=cKDTree(d['p'][interface]).query(d['p'])[0]
    for item in near.values():
        fade=weights3.ramp(distance[item['source']],.006,.034)
        fade[item['ring']]=0
        for v in item['gpu'].values():v[:,:3]*=fade[:,None]
    for tier in levels:
        cloth=tier['Shirt'];cloth.setdefault('gpu',{})['_SHORTS']=cloth['shorts']
    dest=out/f'body-{who}.glb'
    size=glb.export(dest,who,J,frames,parents,near,far,{},set(),fit=fit,mid=mid,landmarks=marks)
    g,read,_=readglb(dest)
    assert len(g['skins'][0]['joints'])==101 and len(g['meshes'])==6
    assert len(g['scenes'][0]['extras']['marks'])==24
    count=[]
    for tier in levels:
        count.append(sum(len(o['t']) for o in tier.values()))
        assert np.unique(tier['Arms']['p'][tier['Arms']['ring']],axis=0).shape==(48,3)
    assert count==[45000,18000,6000]
    print(who,count,len(J),'bones',size,'bytes',round(time.time()-start,2),'seconds',flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('shape',type=Path)
    parser.add_argument('--output',type=Path,default=MODELS)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    import tempfile
    with tempfile.TemporaryDirectory(dir=args.output) as tmp:
        for who in ('leo','nia'):build(args.shape,who,Path(tmp))
        for path in Path(tmp).glob('*.glb'):path.replace(args.output/path.name)

if __name__=='__main__':main()

