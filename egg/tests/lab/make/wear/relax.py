"""Relax the final articulated knee and lap at the two deepest seated bends.

The rest mesh stays fixed. A screened membrane spreads sharp changes of
direction across adjacent yarns. Boundary rows slide along the hem and
the screen keeps the large gravity folds from flattening onto the thigh.
"""
from pathlib import Path
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
import json,struct,sys,zlib
import numpy as np
from scipy.spatial import cKDTree
from refine import fade,smooth

def samples(data,who,name,dress):
    def read(part,width=3,dtype='f'):
        return np.fromfile(data/(who+'-'+part),dtype=dtype).reshape(-1,width)
    key='Wear_'+name
    bind=read(key+'.bind')
    t=read(key+'.idx',3,'I')
    surface=read(key+'.trim',2)[:,1]==(2 if dress else 3)
    t=t[surface[t].all(1)]
    n=len(bind)
    mean=smooth(t,n)
    edges=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    unique,count=np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
    rim=unique[count==1]
    border=np.unique(rim)
    if dress:
        mask=fade(.846,.675,bind[:,1]*(1. if who=='nia' else .934))
    else:
        mask=fade(.198,.083,abs(bind[:,1]-(.465 if who=='nia' else .499)))
    mask*=surface
    result=[]
    for pose in (9,8):
        target=read(str(pose)+'-'+name+'.pos',4)[:,:3].astype(float)
        q=target.copy()
        for _ in range(24 if dress else 15):
            lap=mean@q-q
            # A free turn-up can shorten along its own edge. Averaging it
            # through adjacent rows would instead roll it up the leg.
            along=np.zeros_like(q)
            for a,b in (rim.T,rim[:,::-1].T):
                np.add.at(along,a,q[b]-q[a])
            lap[border]=.5*along[border]
            q+=mask[:,None]*(.48*lap+(.041 if dress else .072)*(target-q))
        shift=q-target
        # The stencil in the decoder is one third of a millimetre.
        limit=.030 if dress else .013
        shift*=np.minimum(1.,limit/np.maximum(.0001,np.linalg.norm(shift,axis=1)))[:,None]
        result.append(shift[surface])
    return cKDTree(bind[surface]),result

def bake(data,source,dest,name):
    dress=name=='summer-dress'
    raw=zlib.decompress((source/(name+'.bin')).read_bytes())
    at=4+struct.unpack_from('<I',raw)[0]
    meta=json.loads(raw[4:at])
    if meta.get('press')!=3:raise ValueError('Expected a fresh standing press')
    rows=[]
    for who in ('leo','nia'):
        tree,saved=samples(data,who,name,dress)
        for _ in range(3):
            n,k=struct.unpack_from('<II',raw,at)
            at+=8
            u=np.frombuffer(raw,'u1',n*36,at).reshape(n,36).copy()
            active=(u[:,19]&15)==(2 if dress else 3)
            bind=u[active,:6].copy().view('<i2')*.0001
            distance,neighbor=tree.query(bind,3)
            weights=1/(.000002+distance**2)
            weights/=weights.sum(1,keepdims=True)
            for channel,field in zip((20,24),saved):
                value=np.einsum('ij,ijk->ik',weights,field[neighbor])
                u[active,channel:channel+3]=np.rint(value*3000).clip(-127,127).astype('i1').view('u1')
            at+=n*36
            rows.append(struct.pack('<II',n,k)+u.tobytes()+raw[at:at+k*2])
            at+=k*2
    assert at==len(raw)
    meta['press']=6
    text=json.dumps(meta,separators=(',',':')).encode()
    text+=b' '*(-len(text)%4)
    blob=zlib.compress(struct.pack('<I',len(text))+text+b''.join(rows),7)
    (dest/(name+'.bin')).write_bytes(blob)
    print(name,len(blob))

if __name__=='__main__':
    data,source,dest=map(Path,sys.argv[1:])
    for name in ['summer-dress','jeans','slim-jeans','chinos']:
        bake(data,source,dest,name)
