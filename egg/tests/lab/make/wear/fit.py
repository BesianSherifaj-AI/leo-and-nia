from pathlib import Path
import json,struct,subprocess
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
WEB=ROOT/'egg/web'
SHARED=ROOT.parent/'share/person2'
DEST=WEB/'models/wear'
DEST.mkdir(exist_ok=True)

def unit(a):
    return a/np.maximum(1.e-9,np.linalg.norm(a,axis=-1,keepdims=True))

def normal(p,t):
    a,b,c=p[t].transpose(1,0,2)
    f=np.cross(b-a,c-a)
    return unit(np.stack([np.bincount(t.ravel(),np.repeat(x,3),minlength=len(p)) for x in f.T],1))

def glb(path):
    b=path.read_bytes()
    n=struct.unpack_from('<I',b,12)[0]
    g=json.loads(b[20:20+n]);buf=b[28+n:]
    def a(i):
        d=g['accessors'][i];v=g['bufferViews'][d['bufferView']]
        return np.frombuffer(buf,dtype={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[d['componentType']],offset=v.get('byteOffset',0)+d.get('byteOffset',0),count=d['count']*{'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}[d['type']]).reshape(d['count'],-1)
    s=g['skins'][0]; names=[g['nodes'][i]['name'] for i in s['joints']]
    frames=np.linalg.inv(a(s['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1))
    parts={}
    for m in g['meshes']:
        f=m['primitives'][0];d=f['attributes']
        if 'JOINTS_0' not in d:continue
        p,j,w=[a(d[k]) for k in ('POSITION','JOINTS_0','WEIGHTS_0')]
        parts[m['name']]=(p.astype(float),a(f['indices']).astype(int).reshape(-1,3),j,w)
    return names,frames[:,:3,3].astype(float),parts

def dense(j,w,n):
    a=np.zeros((len(j),n))
    np.add.at(a,(np.arange(len(j))[:,None],j),w)
    return a/np.maximum(1.e-9,a.sum(1,keepdims=True))

def top(w):
    j=np.argsort(-w,axis=1)[:,:4]
    a=np.take_along_axis(w,j,axis=1)
    assert np.all(a.sum(1)>0)
    return j.astype('u1'),a/a.sum(1,keepdims=True)

def weld(p,t,j,w,n):
    _,ind,idx=np.unique(p.round(5),axis=0,return_index=True,return_inverse=True)
    t=idx.ravel()[t];t=t[np.all(np.diff(np.sort(t,1),axis=1)!=0,axis=1)]
    return p[ind],t,dense(j[ind],w[ind],n)

def smooth(t,n):
    e=np.vstack((t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]))
    a=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)).tocsr()
    a+=a.T
    return a.multiply(1/np.maximum(1,a.sum(1))).tocsr()

def subdivide(p,t,w,soft):
    e,f=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_inverse=True)
    d,h,i=f.reshape(-1,3).T+len(p);a,b,c=t.T
    q=np.vstack((p,p[e].mean(1)));z=np.vstack((w,w[e].mean(1)))
    r=np.vstack([np.array(x).T for x in [(a,d,i),(b,h,d),(c,i,h),(d,h,i)]])
    m=smooth(r,len(q))
    return q+(m@q-q)*soft,r,z+(m@z-z)*.24
