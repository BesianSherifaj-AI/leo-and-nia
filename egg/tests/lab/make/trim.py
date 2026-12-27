"""Cut the two armholes through the settled surface and roll the knit edges."""
import numpy as np
from glb import normals
from dress import ramp
from deform import bell
import geometry,rig

def bind_top(who,parts):
    o=rig.merge([parts['Shirt'],parts['Shoulders']])
    p=o['p']
    x,y,z=p.T
    # Negative inside the fabric. The collar has its own material boundary.
    width=.166 if who=='leo' else .153
    side=abs(x)-width-.034*ramp(y,1.364,1.249)-.004*ramp(y,1.392,1.438)
    d=np.minimum(side,y-1.145)
    # Fair the cutting field on the welded surface before tracing its zero.
    # This removes tiny peninsulas at the axilla, even across the UV seam.
    from settle import neighbours
    from tailor import sewn
    first,ix,t=sewn(o)
    v=d[first].copy()
    avg=neighbours(t,len(first))
    width=ramp(np.abs(v),.048,.012)*ramp(np.abs(x[first]),.114,.139)
    for _ in range(5):v+=.54*width*(avg@v-v)
    d=v[ix]
    d[abs(d)<.00021]=0
    T=o['t'];n=len(parts['Shirt']['t'])
    faces=[[],[]];edges={};extra=[]
    for index,tri in enumerate(T):
        if np.max(abs(x[tri]))<.12:
            faces[int(index>=n)].append(tri);continue
        lo,hi=d[tri].min(),d[tri].max()
        if lo>=0 or hi<=0:
            faces[int(hi>0)].append(tri);continue
        paths=[[],[]]
        for a,b in zip(tri,tri[[1,2,0]]):
            if d[a]<=0:paths[0].append(a)
            if d[a]>=0:paths[1].append(a)
            if d[a]*d[b]<0:
                k=(min(a,b),max(a,b))
                if k not in edges:
                    edges[k]=len(p)+len(extra)
                    extra.append((a,b,d[a]/(d[a]-d[b])))
                for path in paths:path.append(edges[k])
        for i,path in enumerate(paths):
            for j in range(1,len(path)-1):faces[i].append([path[0],path[j],path[j+1]])
    a,b,f=np.array(extra).T;a=a.astype(int);b=b.astype(int)
    def split(v):
        s=f if v.ndim==1 else f[:,None]
        return np.concatenate((v,v[a]+(v[b]-v[a])*s))
    for k in ['p','uv']:o[k]=split(o[k])
    for k in ['w','d']:o[k]={name:split(v) for name,v in o[k].items()}
    p=o['p']
    # Edge thickness fades into jersey, with two shallow parallel seams.
    ix=np.unique(p.round(6),axis=0,return_inverse=True)[1].ravel()
    normal=normals(p,np.vstack(faces),ix)
    d=split(d)
    lip=(.002*bell(d+.004,.005)-.0008*bell(d+.012,.0025))*ramp(abs(p[:,0]),.12,.136)
    o['p']+=normal*lip[:,None]
    parts['Shirt'],parts['Shoulders']=[geometry.subset(o,np.array(t)) for t in faces]
    sx,sy,sz=parts['Shoulders']['p'].T
    parts['Shoulders']['uv']=np.c_[sx+.55*sz,sy-.69*sz]*4
    # A strip of the existing binding texture follows the new armhole.
    shirt=parts['Shirt']
    x,y,z=shirt['p'].T
    seam=d[np.unique(faces[0])]
    shirt['trim']=np.maximum(-seam,.06*ramp(abs(x),.131,.107))
