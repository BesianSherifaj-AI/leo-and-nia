"""Signed moving volumes with bind-time cuts. No points are reselected during a pose."""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np,json,sys
from pathlib import Path
from scipy.spatial import cKDTree
from glb import unit
from boundary import SHARE

ROOT=Path('work/g2')
def read(who,folder):
    meta=json.loads((ROOT/(who+'-pose.json')).read_text())
    pos=np.asarray(meta['origin']);faces=np.array(meta['faces']).reshape(-1,3)
    points=np.fromfile(ROOT/(who+'-pose.bin'),'<f4').reshape(-1,len(pos),3).astype(float)
    with np.load(folder/(who+'.npz'),allow_pickle=False) as d:
        # Armhole fairing can shift samples by up to 3 mm. The arm labels
        # only partition the distal joints, outside this narrow band.
        dist,ids=cKDTree(d['p']).query(pos);assert dist.max()<.003
        arm=d['arm'][ids]
    J={k:np.array(v)*[-1,1,-1] for k,v in meta['joints'].items()}
    return meta,pos,faces,points,arm,J

def regions(p,arm,J):
    x,y,z=p.T
    yield 'body',np.ones(len(p))
    yield 'neck',y-J['neck_01'][1]+.013
    for s,sign in [('_l',1),('_r',-1)]:
        S,E,W,H,K,F,M=[J[k+s] for k in ('upperarm','lowerarm','hand','thigh','calf','foot','middle_01')]
        side=sign*(x-J['pelvis'][0])
        def intersect(*args):return np.minimum.reduce(args)
        def band(a,b,c,half):
            return half-np.abs((p-b)@unit(unit(b-a)+unit(c-b)))
        # Segment masks follow the original skin's connectivity, so a hand
        # resting close to the thigh never enters a leg volume.
        yield 'elbow'+s,intersect(side,arm-.5,band(S,E,W,.100))
        yield 'knee'+s,intersect(side,.5-arm,band(H,K,F,.112))
        yield 'wrist'+s,intersect(side,arm-.5,band(E,W,M,.046))
        yield 'hip'+s,intersect(side,.5-arm,.110-np.abs(y-H[1]))
        # Oblique plane through the axillary fold, capped distally at the arm.
        yield 'shoulder'+s,intersect(y-S[1]+.142,side-(abs(S[0]-J['pelvis'][0])-.074)+.18*(y-S[1]))

def measure(points,f,field):
    # Clip each triangle once. Interpolate these same edge points on every frame.
    ok=field[f]>0
    inside=f[ok.all(1)];cross=f[ok.any(1)&~ok.all(1)]
    edges={};out=[];n=points.shape[1]
    def split(a,b):
        k=(min(a,b),max(a,b))
        if k not in edges:edges[k]=n+len(edges)
        return edges[k]
    for tri in cross:
        poly=[]
        for i,b in enumerate(tri):
            a=tri[i-1]
            if (field[a]>0)!=(field[b]>0):poly.append(split(a,b))
            if field[b]>0:poly.append(b)
        for i in range(1,len(poly)-1):out.append([poly[0],poly[i],poly[i+1]])
    if out:
        inside=np.vstack([inside,out])
        a,b=np.asarray(list(edges)).T
        t=field[a]/(field[a]-field[b])
        extra=points[:,a]+(points[:,b]-points[:,a])*t[None,:,None]
    else:extra=np.empty((len(points),0,3))
    i=inside.ravel();j=np.roll(inside,-1,axis=1).ravel()
    _,ix,count=np.unique(np.minimum(i,j)*np.int64(n+len(edges))+np.maximum(i,j),return_index=True,return_counts=True)
    assert count.max()==2
    bound=ix[count==1];adj=dict(zip(i[bound],j[bound]))
    assert len(adj)==len(bound)
    fans=[];centers=[]
    while adj:
        first=next(iter(adj));a=first;ring=[]
        while True:
            b=adj.pop(a);ring.append(a);fans.append((b,a,n+len(edges)+len(centers)));a=b
            if a==first:break
        centers.append(np.stack([points[:,k] if k<n else extra[:,k-n] for k in ring],axis=1).mean(1))
    if fans:inside=np.vstack([inside,fans])
    vol=[]
    for frame,(q,c) in enumerate(zip(points,extra)):
        xyz=np.vstack([q,c,*[o[frame] for o in centers]])
        a,b,d=xyz[inside].transpose(1,0,2)
        vol.append(np.einsum('ij,ij->',a,np.cross(b,d))/6)
    assert min(vol)>0,(min(vol),vol[0])
    return np.array(vol)

def run(who,folder):
    meta,p,t,points,arm,J=read(who,folder)
    frames=meta['samples']
    for f in frames:f['volumePct']={}
    for name,field in regions(p,arm,J):
        vols=measure(points,t,field)
        change=100*(vols/vols[0]-1)
        for frame,value in zip(frames,change):frame['volumePct'][name]=round(float(value),3)
        print(who,name,'%.0f ml'% (vols[0]*1e6),'%+.2f'%min(change),frames[change.argmin()]['label'],'%+.2f'%max(change),frames[change.argmax()]['label'])
    return frames

if __name__=='__main__':
    folder=Path(sys.argv[1]) if len(sys.argv)>1 else SHARE/'shape-1'
    result={who:run(who,folder) for who in ['leo','nia']}
    (ROOT/'volumes.json').write_text(json.dumps(result,indent=1))

