"""Continue the body ring's tangent into the nape and under the mandible."""
from functools import lru_cache
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
from refit import bell, fade


@lru_cache(maxsize=2)
def _rim(who):
    with np.load(Path(__file__).with_name('neck-'+who+'.npz'),allow_pickle=False) as ring:
        p=ring['positions'].astype(float)*1000
        nx,ny,nz=ring['normals'].T
    center=(p[12]+p[36])*.5
    x,y,z=(p-center).T
    angle=np.unwrap(np.arctan2(x,z))
    r=np.hypot(x,z)
    # Radius derivative along a vertical section of the body's skin.
    profile=np.c_[r,y,-ny*r/(nx*x+nz*z)]
    return center,CubicSpline(np.r_[angle,angle[0]+2*np.pi],
                              np.vstack((profile,profile[0])),bc_type='periodic')


def _shape(who,p):
    center,profile=_rim(who)
    x,y,z=(p*1000-center).T
    radius=np.maximum(.01,np.hypot(x,z))
    angle=np.arctan2(x,z)
    base,level,slope=profile(angle).T
    h=y-level
    # The old harmonic bridge turns inward abruptly on the short rear
    # panels. Ease off the taper as it meets the base of the skull.
    target=base+slope*h/np.hypot(1,h/52)
    front=z/radius
    leo=who=='leo'
    jaw=fade(front,.04,.93)
    end=86-jaw*(65 if leo else 50)
    strength=.91*fade(h,.2,4.5)*fade(h,end,.34*end)
    strength*=fade(radius-base,24,3)
    # The paired sternomastoids climb from the clavicles towards the
    # mastoids, with a shallow sulcus along their anterior edge.
    ridge=np.abs(angle)-(.65+.018*h)
    relief=(1.85 if leo else 1.45)*bell(ridge,.22)-.62*bell(ridge+.26,.17)
    relief*=fade(h,3,18)*fade(h,65,32)
    # Only the upper throat is on this mesh. Keep the small central
    # prominence and the hollow beneath it above the shared ring.
    relief+=bell(angle,.18)*((1.65 if leo else 1.05)*bell(h-(9 if leo else 14),5)
                             -.5*bell(h-5,3))*fade(h,1,5)
    dr=(target-radius)*strength+relief*fade(radius-base,22,5)
    dy=np.zeros_like(y)
    if leo:
        # Leave room for the moving underside of the jaw. Here the high
        # collar compresses several skin rows into a very short distance.
        side=np.abs(x)-28
        patch=bell(side,12)*bell(z-61,11)*bell(y-15,5.5)
        stretch=np.tanh(.60*(y-15)+.33*(z-61)+.08*side-.42)
        dy=1.7*stretch*patch*fade(y,0,8)*fade(y,40,28)*fade(z,32,45)*fade(z,90,76)
    return p+.001*np.c_[x*dr/radius,dy,z*dr/radius]


def throat(who,part,p,n):
    """Apply the same bind-space edit across all near and far partitions."""
    if part not in ('Neck','Head','Scalp'):
        return p,n
    center,_=_rim(who)
    active=p[:,1]*1000<center[1]+92
    if part=='Neck':
        active[-48:]=False
    q=p.copy()
    a=p[active].astype(float)
    q[active]=_shape(who,a)
    if n is None:
        return q,n
    # Preserve smooth normals across the UV and material cuts by applying
    # the inverse transpose of the same deformation to each copy.
    moved=np.any(q!=p,axis=1)
    a=p[moved].astype(float)
    jac=np.stack([(_shape(who,a+d)-_shape(who,a-d))/.00002
                  for d in np.eye(3)*.00001],axis=1)
    v=np.linalg.solve(jac,n[moved,:,None])[...,0]
    out=n.copy()
    out[moved]=v/np.linalg.norm(v,axis=1,keepdims=True)
    return q,out
