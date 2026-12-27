"""Residual landmark fit on the final bind surface, distances in millimetres."""
import numpy as np
from scipy.spatial.distance import cdist
from refit import fit, fade, bell

ORIGIN = np.array([0.,1600.,0.])


def balance(p,lip):
    # Interpolate the measured displacement of corresponding loops through
    # the surrounding tissue. Moving just the red border leaves a hard ridge.
    q=fit(p,'Head','nia')[lip]*1000-ORIGIN
    other=q[:,(-np.arange(lip.shape[1]))%lip.shape[1]]*[-1,1,1]
    # Fit both sides together. A low-pass fit ignores irregular sampling of
    # the inner lining. Keep a tenth of the signed difference at rest.
    centre=(q+other)*.5
    delta=.45*(other-q)
    anchors=centre[1:8:2,::2].reshape(-1,3)
    def basis(v):
        return np.exp(-cdist(v/[9,6,7],anchors/[9,6,7],'sqeuclidean'))
    design=basis(q.reshape(-1,3))
    weights=np.linalg.solve(design.T@design+.012*np.eye(len(anchors)),design.T@delta.reshape(-1,3))
    def field(v):
        return basis(v)@weights
    return field


def form(p,who,part,mouth):
    if part=='Eye':return p
    x,y,z=(p*1000-ORIGIN).T
    a=abs(x)
    side=np.sign(x)
    if who=='leo':
        # Blend the underside of the jaw into the moving throat. The last
        # 48 points and their tangents belong to the common body seam.
        jaw=bell(y+108,12)*bell(z-103,20)*bell(a,41)*fade(y,-117,-109)
        return p+.001*np.c_[0*x,2.45*jaw,-1.15*jaw]
    front=fade(z,63,112)
    # Bring the chin up five millimetres over the 125 mm brow-to-chin span.
    lower=fade(y,-126,-108)*fade(z,45,105)
    rise=lower*(1.03*fade(-y,34,62)+3.96*fade(-y,70,106))
    if part in ('Tongue','Teeth'):
        return p+.001*np.c_[0*x,1.03+0*x,0*z]
    chin=bell(y+101,15)*front*fade(y,-124,-108)
    cheek=bell(a-36,17)*bell(y+26,15)*front*fade(y,-7,-17)
    jaw=bell(a-38,18)*bell(y+85,15)*fade(z,37,89)
    dx=side*fade(a,0,13)*(1.13*chin*bell(a-15,12)-.47*jaw+.51*cheek)
    dy=rise+.83*cheek+.28*jaw-.58*chin*bell(a-18,10)
    # Taper the ramus into the chin. Keep the lower corner soft in a turn.
    angle=bell(a-48,14)*bell(y+76,19)*fade(z,36,76)
    dx-=side*2.78*angle
    dy+=1.18*angle
    dz=1.93*cheek+.91*jaw-.66*chin
    # The helix turns in towards the skull without pulling the sideburn.
    ear=fade(a,54,65)*fade(z,70,49)*fade(z,-10,9)*fade(y,36,14)*fade(y,-68,-42)
    dx-=side*ear*(3.91+.12*(a-71))
    dy-=ear*.124*(y+18)
    dz-=ear*.124*(z-32)
    v=np.c_[dx,dy,dz]
    # Reduce the sharp upward hook and roll the upper vermilion slightly in.
    oral=fade(z,106,124)*fade(a,41,31)*fade(-y,39,52)*fade(-y,88,76)
    use=oral>0
    v[use]+=mouth(np.c_[x[use],y[use],z[use]])*oral[use,None]
    corner=bell(a-24,9)*bell(y+60,8)*oral
    v[:,1]-=1.16*corner+.19*bell(y+55,5)*bell(a,16)*oral
    # The middle of the lower border is a continuous arc. Soften the
    # two bosses either side of it without moving the line of contact.
    low=bell(y+71,4.6)*oral
    v[:,1]+=low*(.68*bell(a-9,6.8)-.13*bell(a,5))
    v[:,2]-=low*(.42*bell(a-7,8))
    # Carry a little of the cheek into the resting smile.
    inset=bell(a-29,5.8)*bell(y+58,6.1)*front
    v[:,2]+=.73*bell(a-36,10)*bell(y+46,13)*front-.15*inset
    v[:,2]+=1.12*corner-.49*bell(y+57,5)*bell(a,18)*oral
    return p+v*.001*fade(y,-126,-112)[:,None]


def finish(who,part,p,n,mouth):
    # Carry the smooth normals through the warp, including the duplicated
    # vertices shared by the two moving head sections and the static skull.
    warp=lambda x:form(x,who,part,mouth)
    q=warp(p)
    if n is None or part in ('Eye','Teeth','Tongue'):return q,n
    axes=np.eye(3)*.00001
    jac=np.stack([(warp(p+d)-warp(p-d))/.00002 for d in axes],axis=1)
    normal=np.linalg.solve(jac,n[...,None])[...,0]
    normal/=np.maximum(1.e-10,np.linalg.norm(normal,axis=1,keepdims=True))
    stay=(q==p).all(1)
    normal[stay]=n[stay]
    return q,normal


def cushion(who,head):
    # Over the zygomatic pad the cheek cannot collapse as far back as
    # the wet corner does. Spread the pull over the surrounding skin.
    # Restrict this correction to the smile, preserving single-sided poses.
    p=head['p']*1000-ORIGIN
    x,y,z=p.T
    a=abs(x)
    rim=head['masks']['lip']
    front=fade(z,103,129)*fade(y,-85,-67)*fade(y,-26,-43)
    free=front*(1-fade(rim,.015,.36))*(1-fade(head['masks']['cavity'],.01,.21))
    pad=fade(a,19,31)*fade(a,53,34)*free
    for side,sign in [('Left',1),('Right',-1)]:
        for name in ('mouthSmile','mouthLaugh'):
            d=head['d'][name+side]
            w=pad*fade(sign*x,4,16)*(.54 if who=='leo' else .83)
            # Slide the surface up the cheek along a rounded arc. The
            # surrounding plane travels less than the lip attachment.
            d[:,0]*=1-.28*w
            d[:,1]*=1-.18*w
            d[:,2]-=np.minimum(d[:,2],0)*.66*w
            # The bow unrolls slightly over the incisors at full stretch.
            upper=bell(x,16)*bell(y+57,4.1)*fade(sign*x,-8,8)*fade(z,122,137)
            d[:,1]+=.00057*upper*fade(rim,.05,.86)
