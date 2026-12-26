"""Even out the fitted surface in millimetres without sanding away the rims."""
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix
from glb import unit,normals
from paint import fade,bell

def relax(who,h):
    # The MPFB cage has particularly sparse cross-cheek edges. Restrict
    # smoothing to the normal direction so keypoints don't drift tangentially.
    p=h['p']*1000-[0,1600,0]
    _,rev=np.unique(p.round(4),axis=0,return_inverse=True)
    n=normals(p,h['t'],rev.ravel())
    x,y,z=p.T
    a=abs(x)
    side=fade(a,19,35)*fade(a,68,54)*fade(y,-110,-77)*fade(y,5,-17)*fade(z,54,103)
    philtrum=bell(x,23)*bell(y+48,9)*fade(z,120,140)
    tip=bell(x,12)*bell(y+30,16)*fade(z,138,151)
    # Keep the cheek crease in the smile morph. Releasing the mouth
    # brings the pad back to a continuous neutral arc.
    strength=np.clip(side*(.82 if who=='nia' else .57)+.38*philtrum+.48*tip,0,.93)
    strength*=1-np.maximum(h['masks']['lip'],h['masks']['cavity'])
    strength*=1-fade(h['masks']['lids'],.02,.25)
    ids=np.where(strength>.006)[0]
    dist,idx=cKDTree(p).query(p[ids],k=60)
    simil=np.einsum('ijk,ik->ij',n[idx],n[ids])
    sig=2.45+3.25*side[ids,None]
    w=np.exp(-.5*(dist/sig)**2)*fade(simil,.15,.8)
    w/=w.sum(1,keepdims=True)
    for _ in range(3):
        avg=np.einsum('ij,ijk->ik',w,p[idx])
        d=np.sum((avg-p[ids])*n[ids],axis=1)
        p[ids]+=n[ids]*np.clip(d*strength[ids],-.64,.64)[:,None]
    h['p']=(p+[0,1600,0])*.001

def soft_normals(h,who=None):
    # Average over the welded fan. This removes changes in specular strength
    # across triangulation diagonals but keeps the lash roots and mouth shut.
    p=h['p']*1000-[0,1600,0]
    q,rev=np.unique(p.round(4),axis=0,return_inverse=True)
    rev=rev.ravel()
    t=rev[h['t']]
    n=normals(q,t)
    edges=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    i,j=np.vstack((edges,edges[:,::-1])).T
    x,y,z=q.T
    a=abs(x)
    amount=.44+.32*fade(a,18,35)*fade(a,65,53)*fade(y,6,-21)
    amount*=1-.68*fade(a,60,73)*fade(z,80,52)
    amount*=1-.69*bell(y+1,8)*bell(a-30,18)
    amount*=1-.61*bell(y+37,8)*bell(x,16)
    w=fade((n[i]*n[j]).sum(1),.08,.85)
    rows=np.bincount(i,w,minlength=len(q))
    matrix=csr_matrix((w/np.maximum(rows[i],1.e-8),(i,j)),shape=(len(q),len(q)))
    for _ in range(2):
        n=unit(n*(1-amount[:,None])+(matrix@n)*amount[:,None])
    # The cage has long, almost vertical strips below the cheekbones.
    # Filter in millimetres so the normals don't inherit their spacing.
    cheek=fade(a,17,33)*fade(a,68,53)*fade(y,1,-17)*fade(y,-108,-80)*fade(z,49,92)
    nose=bell(x,14)*bell(y+26,15)*fade(z,127,146)*fade(y,-45,-36)
    gain=np.maximum(.98*cheek,.77*nose)
    ids=np.flatnonzero(gain>.01)
    dist,idx=cKDTree(q).query(q[ids],k=148)
    sig=3.1+6.2*cheek[ids,None]
    w=np.exp(-.5*(dist/sig)**2)*fade(np.einsum('ijk,ik->ij',n[idx],n[ids]),.29,.9)
    avg=unit(np.einsum('ij,ijk->ik',w,n[idx]))
    n[ids]=unit(n[ids]+(avg-n[ids])*gain[ids,None])
    if who!="nia":return n[rev]
    # In the narrow strips around the mouth the samples are much denser
    # on one side of each vertex. Compute the broad cheek normal by area
    # instead, limiting influence from inside the mouth and the jaw edge.
    area=np.linalg.norm(np.cross(q[t[:,1]]-q[t[:,0]],q[t[:,2]]-q[t[:,0]]),axis=1)
    mass=np.bincount(t.ravel(),np.repeat(area,3),minlength=len(q))
    mask=fade(a,21,35)*fade(a,61,50)*fade(y,-93,-73)*fade(y,-11,-34)*fade(z,73,98)
    ids=np.flatnonzero(mask>.006)
    dist,idx=cKDTree(q).query(q[ids],k=280)
    w=np.exp(-.5*(dist/12.5)**2)*mass[idx]*fade(np.einsum('ijk,ik->ij',n[idx],n[ids]),.23,.71)
    pad=unit(np.einsum('ij,ijk->ik',w,n[idx]))
    n[ids]=unit(n[ids]+(pad-n[ids])*(.86*mask[ids,None]))
    return n[rev]
