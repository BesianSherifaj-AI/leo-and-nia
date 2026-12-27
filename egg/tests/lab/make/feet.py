"""Foot relief and fitted toenails for the two adult rest meshes."""
import numpy as np
from deform import bell
from dress import ramp
from rig import merge


def _shape(p, ankle, male):
    # Work in millimetres on a mirrored copy of the foot. Keep the plantar
    # contacts and the two extrema used by glb.py for heel and toe markers.
    x,y,z = p.T.copy()
    tip,heel = z[y<35].max(),z[y<35].min()
    u = x-ankle[0]
    f = z-ankle[2]
    free = ramp(y,.15,5)*ramp(y,ankle[1],87)
    # The fibular tip sits lower and farther back than the tibial tip.
    outer = bell(y-77,13)*bell(f+6,16)*ramp(u,12,31)
    inner = bell(y-88,13)*bell(f-9,17)*ramp(u,-7,-22)
    hollow = bell(y-65,15)*bell(f-12,18)*ramp(u,15,34)
    p[:,0] += free*(2.8*outer-2.5*inner-1.85*hollow)
    # Concave planes either side of the Achilles above the heel cushion.
    tendon = u-(2 if male else 8)
    rear = free*bell(y-84,22)*ramp(f,-16,-41)*ramp(z-heel,0,9)
    p[:,2] += rear*(2.4*bell(abs(tendon)-15,8)-1.3*bell(tendon,7))
    arch = free*bell(f-55,38)*ramp(u,18,-21)*ramp(y,53,15)
    p[:,0] += 2.6*arch
    p[:,1] += 3.7*arch

    # Follow the arc of the phalanges. Bring the webs forward, rounding
    # the distal pads and lowering the high knuckles of the lesser toes.
    centres = [81,101,116,130,144] if male else [86,105,119,133,145]
    retreat = np.interp(x,centres,[0,0,8,16,20] if male else [0,1,9,16,24])
    d = tip-z-retreat
    toes = free*ramp(d,65,32)
    p[:,2] += 3.8*toes*ramp(y,.15,23)*ramp(d,3,26)*ramp(tip-z,0,18)
    small = ramp(x,centres[0],centres[1])
    p[:,1] += toes*((1.8 if male else 2.1)*bell(d-5,8)*ramp(y,3,12)*ramp(y,32,13)
                    -(.21+.12*small)*np.maximum(y-11,0)*ramp(y,10,27))
    # The medial cleft is wider than those between the lesser toes.
    for i,c in enumerate(centres):
        width = 13 if i==0 else 8
        p[:,0] += toes*(x-c)*(.12 if i==0 else .18)*bell(x-c,width)*bell(d-9,15)


# Bed centres in mm (lateral, height, setback from longest toe), inclination
# and dimensions in the local tangent plane. The pads slope more laterally.
_BEDS = {
    'leo': [(81.4,17,8.1,24,13.3,11.8), (101,16,5.9,29,8.5,8.3),
            (116,17,12.5,45,7.6,7.4), (130,17,18.7,56,7.2,6.8),
            (144,15,23.3,53,6.3,5.7)],
    'nia': [(86,18,8.2,20,12.3,10.6), (105,13,6.5,29,7.9,7.7),
            (119,14,13.4,43,7.3,7.0), (132.6,16,18.1,56,6.8,6.1),
            (144.3,16,27.5,49,5.7,5.1)]
}


def _plate(p,t,weights,bed,tip,side):
    x,y,back,angle,width,length = bed
    s,c = np.sin(np.radians(angle)),np.cos(np.radians(angle))
    normal = np.array([0,c,s])
    local = (p-[x,y,tip-back])@np.array([[1,0,0],[0,-s,c],normal]).T
    # Intersect each sample's normal ray with the actual simplified skin.
    # Taking the outer hit avoids the sole and any fold under the cuticle.
    a,b,c = local[t].transpose(1,0,2)
    def det(a,b):
        return a[...,0]*b[...,1]-a[...,1]*b[...,0]
    div = det(b-a,c-a)
    keep = abs(div)>1.e-8
    a,b,c,div,t = (v[keep] for v in (a,b,c,div,t))
    n = 6 if width>10 else 4
    v,u = np.mgrid[0:1:complex(n),-1:1:complex(n)]
    # Soft square tip, deeper curve at the cuticle.
    across = .5*width*u*(1-.18*(2*v-1)**4)
    along = length*(v-.5+u*u*(.16-.24*v))
    q = np.stack([across,along],2).reshape(-1,1,2)-a[:,:2]
    i,j = det(q,c-a)/div,det(b-a,q)/div
    bary = np.stack([1-i-j,i,j],2)
    depth = np.sum(bary*local[t,2],2)
    depth[bary.min(2)<-1.e-7] = -np.inf
    hit = depth.argmax(1)
    assert np.isfinite(depth.max(1)).all(),bed
    coeff = bary[np.arange(n*n),hit]
    tri = t[hit]
    top = np.einsum('ij,ijk->ik',coeff,p[tri])
    crown = ((1-u*u)*np.sin(np.pi*v)).ravel()
    top += (.51+.32*crown+.11*v.ravel()**4)[:,None]*normal
    grid = np.arange(n*n).reshape(n,n)
    edge = np.r_[grid[0,:-1],grid[:-1,-1],grid[-1,:0:-1],grid[:0:-1,0]]
    wall = top[edge]-1.0*normal
    uv = np.c_[.5+.45*u.ravel(),.05+.90*v.ravel()]
    faces = []
    for i in grid[:-1,:-1].flat:
        faces.extend([(i,i+n+1,i+1),(i,i+n,i+n+1)])
    for j,i in enumerate(edge):
        k = (j+1)%len(edge)
        faces.extend([(i,n*n+k,n*n+j),(i,edge[k],n*n+k)])
    w = {}
    for name,values in weights.items():
        blend = (values[tri]*coeff).sum(1)
        if blend.any():
            w[name] = np.r_[blend,blend[edge]]
    return dict(p=np.vstack([top,wall])*[side*.001,.001,.001],t=np.array(faces)[:,::side],
                uv=np.vstack([uv,uv[edge]]),w=w,d={})


def sculpt(who,parts,J):
    """Keep the leg topology and add ten skinned plates to the nail material."""
    legs = parts['Legs']
    p,t = legs['p'],legs['t']
    nails = [parts['Nails']]
    for suffix,side in [('_l',1),('_r',-1)]:
        scale = np.array([side*1000,1000,1000])
        ankle = J['foot'+suffix]*scale
        sel = (p[:,0]*side>0)&(p[:,1]<J['foot'+suffix][1])
        q = p[sel]*scale
        _shape(q,ankle,who=='leo')
        moved = q[:,1]>.15
        p[np.flatnonzero(sel)[moved]] = q[moved]/scale
        tip = q[q[:,1]<35,2].max()
        toes = sel&(p[:,2]*1000>tip-48)
        tri = t[toes[t].all(1)]
        ids,inv = np.unique(tri,return_inverse=True)
        weights = {k:w[ids] for k,w in legs['w'].items() if w[ids].any()}
        for bed in _BEDS[who]:
            nails.append(_plate(p[ids]*scale,inv.reshape(-1,3),weights,bed,tip,side))
    parts['Nails'] = merge(nails)
