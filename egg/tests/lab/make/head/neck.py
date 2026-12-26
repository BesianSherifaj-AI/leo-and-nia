"""Build a continuous neckline using the dressed rig's actual seam and cut deltas."""
import numpy as np
from scipy.spatial import cKDTree
from rig import readglb,merge
from glb import normals,unit

def pattern(path):
    """The collar strip of a dressed body, with its skinning and pose deltas."""
    g,get,_=readglb(path)
    skin=g['skins'][0]
    bones=[g['nodes'][i]['name'] for i in skin['joints']]
    bind=np.linalg.inv(get(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1))
    bottom=float(bind[bones.index('clavicle_l'),1,3])-.073
    seam=next(m for m in g['meshes'] if m['name']=='Near_CollarSkin')
    prim=seam['primitives'][0]
    a=prim['attributes']
    p=get(a['POSITION']).astype(float)
    t=get(prim['indices']).reshape(-1,3).astype(int)
    ids,weights=get(a['JOINTS_0']),get(a['WEIGHTS_0'])
    w={bones[j]:(weights*(ids==j)).sum(1).astype(float) for j in np.unique(ids)}
    moves=dict(zip(seam.get('extras',{}).get('targetNames',[]),prim.get('targets',[])))
    moves.update(seam['extras'].get('eggDeformations',{}))
    return bottom,p,t,w,{k:get(v['POSITION']).astype(float) for k,v in moves.items()}

def save(path,body):
    bottom,p,t,w,d=pattern(body)
    np.savez_compressed(path,bottom=bottom,p=p.astype('f4'),t=t.astype('u2'),
        **{'w.'+k:v.astype('f4') for k,v in w.items()},**{'d.'+k:v.astype('f4') for k,v in d.items()})

def neckline(path,neck):
    # Heads and bodies follow each other: the collar is fitted to this neck.
    # A stored strip keeps the neckline still however often both are rebuilt.
    if path.suffix=='.npz':
        z=np.load(path)
        bottom,p,t=float(z['bottom']),z['p'].astype(float),z['t'].astype(int)
        w,d=[{k[2:]:z[k].astype(float) for k in z.files if k.startswith(c)} for c in ('w.','d.')]
    else:
        bottom,p,t,w,d=pattern(path)
    # Use the archived neckline just as a pattern. Stitch to the actual new
    # throat including its skin weights. Opposite edges follow the shirt.
    e=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    _,ix,mult=np.unique(np.sort(e,axis=1),axis=0,return_index=True,return_counts=True)
    edge=e[ix[mult==1]]
    dist,near=cKDTree(neck['p']).query(p)
    top=dist<.00002
    assert top.sum()==50,(top.sum(),dist.min())
    outer=edge[~top[edge[:,0]]]
    assert len(outer)==50 and not top[outer].any()
    p[top]=neck['p'][near[top]]
    for k in set(w)|set(neck['w']):
        w.setdefault(k,np.zeros(len(p)))[top]=neck['w'].get(k,np.zeros(len(neck['p'])))[near[top]]
    for k in set(d)|set(neck['d']):
        transfer=neck['d'].get(k)
        d.setdefault(k,np.zeros_like(p))[top]=0 if transfer is None else transfer[near[top]]
    # Follow the opening inwards first so a folded shoulder or a raised arm
    # cannot expose an edge. End below both clavicles even for a high crew cut.
    a,b=outer.T
    ring={v:i for i,v in enumerate(a)}
    j=np.array([ring[v] for v in b])
    i=np.arange(len(a))
    positions=[p];tri=[t];lo,hi=a,b
    centre=np.array([0,bottom,.023])
    for depth,inset in ((.073,.13),(.38,.21),(1.,.32)):
        row=p[a].copy()
        row[:,[0,2]]+=(centre[[0,2]]-row[:,[0,2]])*inset
        row[:,1]+=(bottom-row[:,1])*depth
        left=i+sum(map(len,positions));right=left[j]
        tri.extend([np.c_[hi,lo,left],np.c_[hi,left,right]])
        positions.append(row)
        lo,hi=left,right
    cap=sum(map(len,positions))
    tri.append(np.c_[hi,lo,np.full(len(a),cap)])
    positions.append(centre[None])
    for k,v in w.items():
        w[k]=np.r_[v,v[a],v[a],v[a],v[a].mean()]
    for k,v in d.items():
        rows=[v[a]*[1-r,1-s,1-r] for s,r in ((.073,.13),(.38,.21),(1.,.32))]
        d[k]=np.vstack([v,*rows,[0,0,0]])
    p=np.vstack(positions)
    uv=np.c_[.5+3.6*p[:,0],.984+.065*p[:,2]]
    patch=dict(p=p,t=np.vstack(tri),w=w,d=d,uv=uv)
    out=merge([neck,patch])
    p=out['p']
    n=normals(p,out['t'],np.unique(p.round(6),axis=0,return_inverse=True)[1].ravel())
    # Average in world distance. Long strips in the neckline otherwise
    # leave alternating vertical bands under the house's window light.
    dist,idx=cKDTree(p).query(p,k=25)
    facing=np.einsum('ijk,ik->ij',n[idx],n)
    weight=np.maximum(0,facing)**3*np.exp(-.5*(dist/.018)**2)
    n=unit(.22*n+.78*unit(np.einsum('ij,ijk->ik',weight,n[idx])))
    # Preserve the shared normals on the boundary to the jaw.
    join=np.clip((neck['p'][:,1:2]-1.476)/.009,0,1)
    n[:len(join)]=unit(n[:len(join)]*(1-join)+neck['n']*join)
    out['n']=n
    return out
