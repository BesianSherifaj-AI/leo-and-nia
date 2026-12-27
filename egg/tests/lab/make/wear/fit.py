from pathlib import Path
import json,struct,sys,subprocess
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
WEB=ROOT/'egg/web'
SHARED=ROOT.parent/'share/person2'
WORK=ROOT/'work/wear'
WORK.mkdir(exist_ok=True,parents=True)
DEST=WEB/'models/wear'
DEST.mkdir(exist_ok=True)
PEOPLE=('leo','nia')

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

# Archive only the dressed pattern blocks. No source image or body skin.
def archive(who):
    names,joints,parts=glb(WEB/f'models/body-{who}.glb')
    out=dict(names=names,joints=joints)
    for part in ('Shirt','Pants','Shoes'):
        p,t,w=weld(*parts['Far_'+part],len(names));j,w=top(w)
        for k,v in zip('ptjw',(p.astype('f'),t.astype('u2'),j,w.astype('f'))):out[part+k]=v
    np.savez_compressed(HERE/(who+'.npz'),**out)

class Form:
    def __init__(self,who):
        self.who=who
        path=(SHARED if (SHARED/'READY-body').exists() else WEB/'models')/('body-'+who+'.glb')
        self.names,self.joints,self.body=glb(path)
        self.j=dict(zip(self.names,self.joints));self.blocks={}
        self.new='Near_Legs' in self.body
        with np.load(HERE/(who+'.npz'),allow_pickle=False) as data:
            ix=np.array([self.names.index(k) for k in data['names']])
            for part in ('Shirt','Pants','Shoes'):
                p,t,j,w=[data[part+k] for k in 'ptjw']
                w=dense(ix[j],w,len(self.names))
                p=p+w[:,ix]@(self.joints[ix]-data['joints'])
                t=t.astype(int)
                if self.new:
                    roles={'Shirt':['Shirt','Shoulders'],'Pants':['Pants','Legs'],'Shoes':['Legs']}[part]
                    skin=np.vstack([self.body['Near_'+r][0] for r in roles])
                    # Push only along the outward panel normal. Never pull a
                    # panel inside the body to match a smaller circumference.
                    n=normal(p,t);ds,near=cKDTree(skin).query(p,12)
                    need=((skin[near]-p[:,None])*n[:,None]).sum(2)
                    gap=np.max(np.where(ds<.039,need,-1),axis=1)
                    lift=(gap+.004).clip(0,.011)
                    m=smooth(t,len(p))
                    delta=lift[:,None]*n
                    for _ in range(3):delta=.42*delta+.58*(m@delta)
                    if part=='Shirt':delta*=np.clip((1.443-p[:,1])*12,0,1)[:,None]
                    p+=delta
                self.blocks[part]=p,t,w
    def pin(self,name,n):
        w=np.zeros((n,len(self.names)));w[:,self.names.index(name)]=1
        return w

def prepare(form):
    data={}
    for part in ('Shirt','Pants'):
        p,t,w=form.blocks[part];x,y,z=p.T
        # Split front, back, sleeves or legs at their actual seam vertices.
        a,b,c=p[t].mean(1).T
        if part=='Shirt':
            label=np.where((abs(a)>.19)&(b>1.15),2+(a>0),(c>.02).astype(int))
            label[b>1.425]=4
            pin=np.clip((y-1.305)*10,0,1)
        else:
            label=(a>0)*2+(c>.012);pin=np.clip((y-.76)*10,0,1)
            label[b>.865]=4
        pair,inv=np.unique(np.column_stack((t.ravel(),np.repeat(label,3))),axis=0,return_inverse=True)
        owner,panels=pair.T
        ids=np.flatnonzero(np.diff(owner)==0)
        stitch=np.stack((ids,ids+1),1)
        # Gravity and pressure after a raised leg / reaching arm, alongside rest.
        turn=(np.clip((.84-y)*2.5,0,1)*np.clip(x*20,0,1) if part=='Pants'
              else np.clip((abs(x)-.15)*6,0,1))
        move=p.copy();move[:,2]+=.08*turn;move[:,1]+=.025*turn
        q=np.stack((p,move))
        form_p=np.stack([v-normal(v,t)*.009 for v in q])
        for k,v in zip(('P','Owner','Panels','Faces','Stitch','Pin','Form','Hull'),
                       (q,owner,panels,inv.reshape(t.shape),stitch,pin,form_p,t)):
            data[part+k]=v
    np.savez(WORK/(form.who+'.npz'),**data)

if __name__=='__main__':
    if '--archive' in sys.argv:
        for name in PEOPLE:archive(name)
    for name in PEOPLE:prepare(Form(name))
    subprocess.run(['py','-3.11',str(ROOT.parent/'tools/bl.py'),str(HERE.parent/'fall.py'),
                    *[str(WORK/(who+'.npz')) for who in PEOPLE]],check=True,cwd=ROOT)
    subprocess.run([sys.executable,str(HERE/'sew.py')],check=True,cwd=ROOT)
