"""Measure the live standing hem against W2 and the actual arm, in mm.

Intersect a ray perpendicular to the humerus at each point along the sewn
edge with the arm triangles. A distance to the nearest vertex would include
the gaps between vertices and overstate the clearance on a coarse mesh.
"""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np
import json,sys
from pathlib import Path

REFERENCE=Path(__file__).with_name('w2-cuffs.json')
SHIRTS={'tee':0,'knit-top':1,'training-shirt':4,'summer-dress':5}

def gap(rim,arm,faces,root,axis):
    # Include the midpoint of every edge. Duplicate vertices do not break
    # this test because the order is taken from the garment's topology.
    d=rim-root
    v=d-np.outer(d@axis,axis)
    length=np.linalg.norm(v,axis=1)
    ray=v/length[:,None]
    radial=arm-root
    h=radial@axis
    r=np.linalg.norm(radial-np.outer(h,axis),axis=1)
    lo,hi=(d@axis).min(),(d@axis).max()
    ids=faces[(h[faces].min(1)<=hi)&(h[faces].max(1)>=lo)&(r[faces].min(1)<.110)]
    a,b,c=arm[ids].transpose(1,0,2)
    e,f=b-a,c-a
    q=ray[:,None,:]
    p=np.cross(q,f)
    det=(p*e).sum(2)
    near=abs(det)<1.e-12
    det[near]=1.
    t=(rim-v)[:,None,:]-a
    u=(t*p).sum(2)/det
    k=np.cross(t,e)
    w=(q*k).sum(2)/det
    dist=(k*f).sum(2)/det
    good=(~near)&(u>=-1.e-6)&(w>=-1.e-6)&(u+w<=1.+1.e-6)&(dist>0.)
    hit=np.min(np.where(good,dist,np.inf),axis=1)
    if not np.isfinite(hit).all():
        raise ValueError('Missing skin under part of the hem')
    return (length-hit)*1000

def measure(folder,control=False):
    poses=json.loads((folder/'poses.json').read_text())
    result={}
    for who in ('leo','nia'):
        def read(key,n=3,dtype='f'):
            return np.fromfile(folder/(who+'-'+key),dtype=dtype).reshape(-1,n)
        stance=next(v for v in poses if v['who']==who and v['i']==0)
        joints=stance['joints']
        faces=read('Near_Arms.idx',3,'I')
        for name,look in SHIRTS.items():
            key='Wear_'+name
            cloth=read('0-'+name+'.pos',4)[:,:3]
            bind=read(key+'.bind')
            trim=read(key+'.trim',2)
            tri=read(key+'.idx',3,'I')
            edges=tri[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
            arm=read('0-Near_Arms-'+str(look)+'.pos',4)[:,:3]
            for side,sign in [('l',1),('r',-1)]:
                root=np.array(joints['upperarm_'+side])
                vector=np.array(joints['lowerarm_'+side])-root
                size=np.linalg.norm(vector)
                mask=(trim[:,1]==0)&(trim[:,0]>.999)&((bind[:,0]+.015)*sign>.085)
                ends=edges[mask[edges].all(1)]
                assert len(ends)==mask.sum() and len(ends)>=12
                length=float(np.linalg.norm(cloth[mask].mean(0)-root))
                item=who+' '+name+' '+side
                if control:
                    result[item]=round(length*1000,3)
                    continue
                rim=np.vstack((cloth[mask],cloth[ends].mean(1)))
                air=gap(rim,arm,faces,root,vector/size)
                result[item]=dict(length=round(length*1000,3),percent=round(100*length/size,2),
                    minGap=round(float(air.min()),3),maxGap=round(float(air.max()),3),samples=len(air))
    return result

def check(folder):
    data=measure(folder)
    ref=json.loads(REFERENCE.read_text())
    assert data.keys()==ref.keys()
    for k,row in data.items():
        row['w2']=ref[k]
        row['error']=round(100*(row['length']/ref[k]-1),4)
    (folder/'cuffs.json').write_text(json.dumps(data,indent=1)+'\n')
    return data

def verify(data):
    assert all(abs(row['error'])<=5 for row in data.values()),'Standing sleeve changed more than 5% from W2'
    assert all(0<=row['minGap']<=row['maxGap']<=20 for row in data.values()),'Hem intersects arm or has more than 20 mm of air'

if __name__=='__main__':
    folder=Path(sys.argv[1])
    if '--baseline' in sys.argv:
        if REFERENCE.exists():raise ValueError('Keep the existing W2 control')
        REFERENCE.write_text(json.dumps(measure(folder,True),indent=1)+'\n')
    else:
        result=check(folder)
        for k,v in result.items():print(k,v['w2'],v['length'],v['error'],v['minGap'],v['maxGap'])
        verify(result)
