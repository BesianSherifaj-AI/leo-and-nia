"""Robust weak-perspective bundle fit in millimetres, with a smooth displacement prior."""
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.distance import cdist
from scipy.spatial.transform import Rotation
from paint import fade
from points import template, points

ORIGIN = np.array([0,1600,0])
ANGLES = dict(front=(0,0), portrait=(0,0), left=(-36,0), right=(36,0),
              profile=(-90,0), reverse=(90,0), low=(0,16), high=(0,-16))
WEIGHT = dict(front=1,portrait=.42,left=.57,right=.57,profile=.29,reverse=.29,low=.18,high=.18)

def camera(p, xy, view):
    yaw,pitch=ANGLES[view]
    def matrix(q):
        return Rotation.from_euler('yxz',q[:3],degrees=True).as_matrix()[:2]*np.array([[q[3]],[-q[3]]])
    def fun(q):
        return np.r_[((p@matrix(q).T+q[4:])-xy).ravel(),(q[:3]-[yaw,pitch,0])*[.87,.73,.4]]
    q=np.array([yaw,pitch,0,3.,0,0])
    q[4:]=np.median(xy-p@matrix(q).T,axis=0)
    q=least_squares(fun,q,loss='soft_l1',f_scale=5).x
    return matrix(q),q[4:]

def bundle(who,head,refs=None):
    p=head['p']*1000-ORIGIN
    indices=template(p,who)
    refs=refs or points(who)
    names=list(indices)
    control=p[list(indices.values())]
    groups={v:([names.index(k) for k in r],np.array(list(r.values()))) for v,r in refs.items()}
    # A wide kernel moves whole fat pads and a local kernel fits feature rims.
    def kernel(q):
        d=cdist(q,control,'sqeuclidean')
        return .74*np.exp(-d/1260)+.26*np.exp(-d/139)
    k=kernel(control)
    coeff=np.zeros_like(control)
    for iteration in range(6):
        current=control+k@coeff
        A=[];B=[];cams={}
        for view,(ids,xys) in groups.items():
            R,t=cams[view]=camera(current[ids],xys,view)
            scale=np.linalg.norm(R[0])
            residual=np.linalg.norm((current[ids]@R.T+t-xys)/scale,axis=1)
            w=WEIGHT[view]/np.maximum(1,residual/(4 if view=='front' else 2.7))**.65
            # Brows indicate pigment location. Do not lift the forehead to chase a hair.
            w*=np.array([.48 if names[i][1:2] in ('b','j') else 1 for i in ids])
            A.append(np.kron(k[ids]*w[:,None],R/scale))
            B.append(((xys-control[ids]@R.T-t)*w[:,None]/scale).ravel())
        a,b=np.vstack(A),np.concatenate(B)
        reg=np.kron(k+.018*np.eye(len(k)),np.diag([.16,.16,.29]))
        coeff=np.linalg.solve(a.T@a+reg,a.T@b).reshape(-1,3)
    def warp(xyz):
        q=xyz*1000-ORIGIN
        x,y,z=q.T
        # Lock eye pivots, scalp and shared collar. The second term prevents
        # the two sockets from translating off the skeleton's fixed eyes.
        d=kernel(q)@coeff
        orbit=np.exp(-((abs(x)-30)/18)**4-(y/11)**4-((z-137)/19)**4)
        d*=1-orbit[:,None]*[.79,.60,.89]
        d*= (fade(y,-136,-97)*fade(y,69,33)*fade(z,13,53))[:,None]
        # Retain the mandibular angle under the ear. Straight-on silhouette
        # landmarks correspond to different surface vertices as the head turns.
        a=np.abs(x)
        jaw=np.exp(-((y+74)/29)**2)*fade(a,17,51)*fade(z,15,63)
        d[:,0]+=np.sign(x)*jaw*(1.05 if who=='leo' else 1.27)
        d[:,0]-=np.sign(x)*fade(a,53,68)*fade(z,49,85)*np.exp(-((y+26)/20)**2)*1.7
        d[:,2]-=np.exp(-((a-33)/24)**2-((y-12)/10)**2)*fade(z,110,138)*1.5
        # The corners of the visible aperture sit inside the last lid loop.
        # Fit this offset on both lid arcs together so a blink stays sealed.
        outer=fade(a,31,44)*fade(a,56,46)*np.exp(-(y/8)**2)*fade(z,102,126)
        d[:,1]-=outer*(1.38 if who=='leo' else 1.7)
        d[:,0]+=outer*(np.where(x<0,1.15,-.27) if who=='leo' else np.where(x<0,-.19,1.04))
        # Only move the commissures, leaving the lip seal and jaw pivot alone.
        corner=fade(a,9,24)*fade(a,42,27)*np.exp(-((y+62)/11)**2)*fade(z,113,134)
        d[:,0]+=corner*np.where(x>0,1.51 if who=='nia' else 1.22,-.24)
        d[:,1]+=corner*(-.48 if who=='nia' else .21)
        if who=='nia':
            # The neutral plate shows the outer rim of the ala above its
            # attachment. Preserve the septum while rounding the wings.
            wing=np.exp(-((a-15)/7.5)**2-((y+39)/8.8)**2)*fade(z,122,139)
            d[:,1]+=wing*2.08
            d[:,0]+=np.sign(x)*wing*.71
            chin=np.exp(-(x/21)**2-((y+101)/12)**2)*fade(z,83,118)
            d[:,1]-=chin*1.63
            d[:,0]+=chin*.58
        return xyz+d*.001
    fitted=warp(head['p'])*1000-ORIGIN
    report={}; samples={}
    for view,(ids,xys) in groups.items():
        src=fitted[[indices[names[i]] for i in ids]]
        R,t=cams[view]=camera(src,xys,view)
        err=np.linalg.norm(src@R.T+t-xys,axis=1)
        width=np.linalg.norm(R[0])*134
        report[view]=(len(ids),round(100*err.mean()/width,3),round(100*err.max()/width,3))
        samples[view]=(src,xys,R,t)
    return warp,samples,report
