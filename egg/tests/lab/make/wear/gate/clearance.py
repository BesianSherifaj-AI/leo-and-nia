"""Measure post-shader clearance against worn panels and movement along the sleeve.

Run vertices.py first. Keeps separate counts for the hidden underlayer and drawable
body vertices. The strict test checks both. Seams and decorative trim are not shells.
"""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
from pathlib import Path
import json,sys,functools
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from winding import inside as enclosed

import cuffs as cuff_test

out=Path(os.environ.get('WEAR_PROBE',Path(__file__).resolve().parents[6]/'work'/'w3'/'measure'))
looks=[['tee','jeans','sneakers'],['knit-top','slim-jeans','boots'],['pullover','chinos','sneakers'],
       ['hoodie','jeans','sneakers'],['training-shirt','training-shorts','sneakers'],['summer-dress','boots']]
tops=[v[0] for v in looks]
def read(name,width=3,dtype='f'):
    return np.fromfile(out/name,dtype=dtype).reshape(-1,width)
def dot(a,b):
    return np.einsum('...i,...i->...',a,b)
def closure(t,n):
    # Close the natural openings for the inside test only. A query just
    # beneath an open cuff otherwise sees empty air along the arm axis.
    edges=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    _,ix,count=np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True)
    rim=edges[ix[count==1]]
    _,labels=connected_components(csr_matrix((np.ones(len(rim)),rim.T),(n,n)),directed=False)
    _,group=np.unique(labels[rim[:,0]],return_inverse=True)
    return np.column_stack((rim[:,::-1],group.ravel()+n)).astype('I')

def signed(q,p,t,cap=None,lap=False):
    # Exact closest point on each candidate triangle, including the three edges.
    # Use adjacent triangles rather than nearest vertices at a bent knee.
    a,b,c=p[t].transpose(1,0,2)
    v=b-a
    w=c-a
    n=np.cross(v,w)
    area=np.linalg.norm(n,axis=1)
    ok=area>1.e-10
    a,b,c,v,w,n=[x[ok] for x in [a,b,c,v,w,n]]
    n/=area[ok,None]
    tree=cKDTree((a+b+c)/3)
    result=[]
    for start in range(0,len(q),3072):
        x=q[start:start+3072,None]
        idx=tree.query(x[:,0],k=12)[1]
        r=x-a[idx]
        norm=n[idx]
        h=dot(r,norm)
        inside=np.ones(h.shape,bool)
        best=np.full_like(h,np.inf)
        for base,d in ((a,v),(b,c-b),(c,-w)):
            r=x-base[idx]
            e=d[idx]
            inside&=dot(np.cross(e,r),norm)>=0
            u=np.clip(dot(r,e)/np.maximum(1.e-15,dot(e,e)),0,1)
            gap=r-u[:,:,None]*e
            best=np.minimum(best,dot(gap,gap))
        d2=np.where(inside,h*h,best)
        k=np.argmin(d2,axis=1)
        sub=(np.arange(len(k)),k)
        result.append(np.sign(h[sub])*np.sqrt(d2[sub]))
    unsigned=np.abs(np.concatenate(result))
    # A normal on a fold can face an interior vertex. Use winding to tell
    # inside from outside independently of the nearest face orientation.
    if cap is not None and len(cap):
        group=cap[:,2]-len(p)
        centers=np.column_stack([np.bincount(group,axis[cap[:,0]]) for axis in p.T])
        centers/=np.bincount(group)[:,None]
        if lap:
            # A nonplanar dress opening surrounds the lower legs. The virtual
            # closure belongs under the rim. A flat fan through its mean
            # cuts through the hamstrings even when the skirt clears them.
            k=centers[:,1].argmin()
            centers[k,1]=p[cap[group==k,0],1].min()
        p=np.vstack((p,centers.astype(p.dtype)))
        t=np.vstack((t,cap))
    return np.where(enclosed(q,p,t),-unsigned,unsigned)

@functools.lru_cache(None)
def pattern(who,name):
    base=who+'-Wear_'+name
    p=read(base+'.bind')
    trim=read(base+'.trim',2)
    t=read(base+'.idx',3,'I')
    panel=np.isin(trim[:,1],[0,2,3])
    t=t[panel[t].all(1)]
    # Hood folds, hem threads, drawcords and pockets are separate islands.
    # Keep the continuous panel for contact. Shoes comprise separate uppers,
    # vamps and soles so use all of their parts.
    if name not in ('boots','sneakers'):
        edge=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
        _,labels=connected_components(csr_matrix((np.ones(len(edge)),edge.T),(len(p),len(p))),directed=False)
        t=t[labels[t[:,0]]==np.bincount(labels).argmax()]
    body=np.vstack([read(who+'-Near_'+k+'.bind') for k in ['Arms','Shirt']])
    zone=np.vstack([read(who+'-Near_'+k+'.zone',2) for k in ['Arms','Shirt']])
    x,y,z=body.T
    arm=zone[:,0]>.5
    hip=.87528 if who=='nia' else .9378
    foot=name in ('boots','sneakers')
    sleeve=(trim[:,0]>.999)&(trim[:,1]==0)&(abs(p[:,0]+.015)>.087)
    if name in tops:
        rim=np.median(p[sleeve,1])
        neck=trim[:,1]==11
        assert neck.any() and sleeve.any()
        # Exclude intentionally open neckline, hands and the free hem.
        # The ordinary neckline is lower in front than at the nape.
        zc=z+.016
        c=zc/np.maximum(.001,np.hypot(x+.011,zc))
        level=(1.411 if who=='nia' else 1.534)-.034-.057*np.maximum(c,0)**1.65-.015*np.maximum(-c,0)**1.55
        low=hip-.016 if name!='summer-dress' else hip-.379
        use=np.where(arm,y>=rim+.010,(y>=low)&((y<=level-.018)|(abs(x+.011)>.118)))
    elif foot:
        use=~arm&(y<(.088 if name=='boots' else .056))
    else:
        use=~arm&(y<=hip+.008)&(y>=np.min(p[t,1])+.015)
    half=abs(p[:,0]+.021)
    hem=(trim[:,1]==13)&(half>.125)&(half<.157)&(p[:,1]<hip+.012)&(p[:,1]>hip-.093)
    return body,use,t,closure(t,len(p)),hem,[sleeve&((p[:,0]+.015)*side>0) for side in (1,-1)]
def length(q,mask,joints,side,long_sleeve):
    tip=q[mask].mean(0)
    shoulder,elbow=[np.array(joints[k+'_'+side]) for k in ('upperarm','lowerarm')]
    # For a long sleeve include the elbow, not a chord through a bent joint.
    if long_sleeve:return np.linalg.norm(elbow-shoulder)+np.linalg.norm(tip-elbow)
    return np.linalg.norm(tip-shoulder)
@functools.lru_cache(None)
def arm_vertices(who):
    return np.concatenate([read(who+'-Near_'+part+'.zone',2)[:,0]>.5 for part in ('Arms','Shirt')])

def opening(who,body,use,layer,name,q,cuffs,joints):
    # A sleeve is open. A vertex beyond its moving edge is bare arm, even
    # if the same vertex was behind the cuff in the bind pose. Conversely,
    # include newly covered skin as the facing travels over the arm.
    arm=arm_vertices(who)
    take=use.copy()
    gaps=[]
    bind=read(who+'-Wear_'+name+'.bind')
    for side,sign,mask in zip('lr',(1,-1),cuffs):
        base=np.array(joints['upperarm_'+side])
        axis=np.array(joints['lowerarm_'+side])-base
        axis/=np.linalg.norm(axis)
        x=np.cross([0,0,1],axis)
        x/=np.linalg.norm(x)
        z=np.cross(axis,x)
        center=q[mask].mean(0)
        edge=q[mask]-center
        theta=np.arctan2(edge@x,edge@z)
        band=arm&((body[:,0]+.015)*sign>0)&(abs(body[:,1]-np.median(bind[mask,1]))<.092)
        v=layer[band,:3]-center
        phi=np.arctan2(v@x,v@z)
        r=np.interp(phi,theta,np.hypot(edge@x,edge@z),period=2*np.pi)
        rho=np.minimum(1.,np.hypot(v@x,v@z)/np.maximum(.001,r))
        height=rho*np.interp(phi,theta,edge@axis,period=2*np.pi)
        depth=height-v@axis
        take[band]=depth>=0.
        # The rendered arm must overlap the sleeve at its moving edge.
        visible=layer[band,3]>=0
        gaps.append(float(max(depth[visible],default=-1)))
    return take,gaps

def evaluate():
    poses=json.loads((out/'poses.json').read_text())
    rows=[];tape={};hems={};overlap=[]
    if all(any(p['who']==who and p['i']==0 for p in poses) for who in ('leo','nia')):
        edges=cuff_test.check(out)
        print('Standing W2 error (%)',max(abs(a['error']) for a in edges.values()),
              'maximum air (mm)',max(a['maxGap'] for a in edges.values()))
        cuff_test.verify(edges)
    for pose in poses:
        who=pose['who']
        prefix=who+'-'+str(pose['i'])+'-'
        seen=set()
        for k,look in enumerate(looks):
            layer=np.vstack([read(prefix+'Near_'+part+'-'+str(k)+'.pos',4) for part in ('Arms','Shirt')])
            for name in look:
                if name in seen:continue
                seen.add(name)
                body,use,t,cap,hem,cuffs=pattern(who,name)
                q=read(prefix+name+'.pos',4)[:,:3]
                if name in tops and pose['i'] in (0,3):
                    if name!='summer-dress':
                        assert hem.any()
                        hems.setdefault(who+' '+name,{})[pose['i']]=float(np.median(q[hem,1]))
                    for mask,side in zip(cuffs,'lr'):
                        key=who+' '+name+' '+side
                        tape.setdefault(key,{})[pose['i']]=float(length(q,mask,pose['joints'],side,name in ('hoodie','pullover')))
                if name in ('tee','knit-top','training-shirt') or name=='summer-dress' and pose['i']==0:
                    use,gaps=opening(who,body,use,layer,name,q,cuffs,pose['joints'])
                    overlap.extend(gaps)
                pts=layer[use,:3]
                active=layer[use,3]>=0
                assert np.isfinite(pts).all() and np.isfinite(q).all() and len(pts)>50
                d=signed(pts,q,t,cap,name=="summer-dress" and max(pose["signal"][:2])>.5)*1000
                breach=d>2
                def summary(on):
                    selected=np.flatnonzero(on)
                    if not len(selected):return [0,0,0,None]
                    worst=selected[np.argmax(d[selected])]
                    return [int(on.sum()),int((on&breach).sum()),round(float(d[worst]),2),
                        (body[use][worst]*1000).round().astype(int).tolist()]
                rows.append([who,pose['label'],name,summary(active),summary(~active)])
        print(who,pose['label'],sum(r[3][1] for r in rows[-12:]),flush=True)
    lifts={k:pair[3]-pair[0] for k,pair in hems.items() if len(pair)==2}
    changes={k:abs(pair[3]/pair[0]-1) for k,pair in tape.items() if len(pair)==2}
    counts=[sum(r[i][1] for r in rows) for i in [3,4]]
    report={'covered':sum(r[3][0]+r[4][0] for r in rows),'visible_misses':counts[0],'masked_misses':counts[1],
            'minCuffOverlap':min(overlap),'hemLift':lifts,'sleeveChange':changes,'tape':tape,'rows':rows}
    (out/'clearance.json').write_text(json.dumps(report,indent=1))
    print('vertices',report['covered'],'outside by >2 mm',counts,'max sleeve change',max(changes.values(),default=None))
    if '--sample' not in sys.argv:
        assert len(rows)==384 and len(changes)==24,'Run all 16 poses on both wearers'
        assert len(lifts)==10 and all(.040<=dy<=.080 for dy in lifts.values()),'Side seam lift outside 4 to 8 cm'
        assert max(changes.values())<.06,'Sleeve excursion reached six percent'
        assert min(overlap)>0,'Cuff detached from the arm'
        assert not sum(counts),'Body penetration above 2 mm. See clearance.json'
if __name__=='__main__':evaluate()
