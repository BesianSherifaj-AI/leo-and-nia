"""Bridge the fitted jaw to the body's frozen mid-neck ring."""
import numpy as np
from scipy.sparse import csr_matrix, eye
from scipy.sparse.linalg import spsolve
from glb import normals,unit


def neckline(path, neck):
    with np.load(path,allow_pickle=False) as z:
        base=z['positions'].astype(float)
        normal=z['normals']
        bones=z['bone_names'][z['joints']]
        weights=z['weights']
    p=neck['p']
    # Weld UV copies only for the solve. Keep the UVs and the top seam
    # exactly as they were on the two neighbouring facial partitions.
    q,first,inv=np.unique(p.round(7),axis=0,return_index=True,return_inverse=True)
    inv=inv.ravel()
    t=inv[neck['t']]
    edges=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    _,idx,count=np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True)
    boundary=edges[idx[count==1]]
    nxt=dict(boundary)
    start=q[boundary[:,0],1].argmin()
    ring=[boundary[start,0]]
    while nxt[ring[-1]]!=ring[0]:
        ring.append(nxt.pop(ring[-1]))
    assert len(ring)==50
    # Start at the front and follow the original winding, keeping the
    # sternomastoid on the same side of the throat throughout the join.
    ring=np.roll(ring,-np.argmax(q[ring,2]-abs(q[ring,0])*.56))
    assert q[ring[2],0]>q[ring[-2],0]
    n,m=len(ring),len(base)
    u=np.arange(n)*m/n
    def sample(v):
        return np.stack([np.interp(u,np.arange(m),a,period=m) for a in v.T],1)
    upper=sample(base)
    edge_n=sample(normal)
    upper[:,1]+=.0045
    upper[:,[0,2]]-=.0045*edge_n[:,1:2]*edge_n[:,[0,2]]
    # Harmonic coordinates distribute the changed length through the throat.
    # This avoids a hard fold where the old collar expanded onto the shoulders.
    i,j=edges.T
    dist=np.linalg.norm(q[i]-q[j],axis=1)
    A=csr_matrix((1/np.maximum(.002,dist),(i,j)),shape=(len(q),len(q)))
    A=A+A.T
    L=eye(len(q),format='csr')-A.multiply(1/np.asarray(A.sum(1))).tocsr()
    fixed=np.unique(boundary)
    free=np.setdiff1d(np.arange(len(q)),fixed)
    H=np.zeros((len(q),n))
    H[ring]=np.eye(n)
    H[free]=spsolve(L[free][:,free],-L[free][:,fixed]@H[fixed])
    f=H.sum(1)
    smooth=q.copy()
    smooth[ring]=upper
    smooth[free]=spsolve(L[free][:,free],-L[free][:,fixed]@smooth[fixed])
    # Blend the original tissue with the membrane, leaving both rims pinned.
    warped=q+H@(upper-q[ring])
    blend=.87+.13*f
    xyz=warped+(smooth-warped)*blend[:,None]
    p[:]+= (xyz-q)[inv]
    p[f[inv]==1]=xyz[inv[f[inv]==1]]
    bottom=len(p)
    # Advance on one ring at a time to avoid duplicate or zero-area triangles.
    strip=[]
    a=b=0
    while a<n or b<m:
        x,y=first[ring[a%n]],bottom+b%m
        if (a+.5)/n < (b+.5)/m:
            a+=1
            strip.append([first[ring[a%n]],x,y])
        else:
            b+=1
            strip.append([x,y,bottom+b%m])
    neck['p']=np.vstack((p,base))
    neck['t']=np.vstack((neck['t'],strip))
    neck['uv']=np.vstack((neck['uv'],np.c_[.5+3.6*base[:,0],.984+.065*base[:,2]]))
    for key in set(neck['w'])|set(bones.ravel()):
        low=(weights*(bones==key)).sum(1)
        old=neck['w'].get(key,np.zeros(bottom))
        neck['w'][key]=np.r_[old*(1-f[inv])+(H@sample(low[:,None]))[inv,0],low]
    for key,delta in neck['d'].items():
        neck['d'][key]=np.vstack((delta*(1-f[inv,None]),np.zeros_like(base)))
    weld=np.r_[inv,np.arange(m)+len(q)]
    ns=normals(neck['p'],neck['t'],weld)
    ns[:bottom]=unit(ns[:bottom]*f[inv,None]+neck['n']*(1-f[inv,None]))
    ns[bottom:]=normal
    neck['n']=ns
    return neck
